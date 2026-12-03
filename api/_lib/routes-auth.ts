import {
  audit,
  checkNewPassword,
  clearCookie,
  dummyHash,
  hashPassword,
  newToken,
  revokeSessions,
  SESSION_HOURS,
  sessionCookie,
  sha256,
  verifyPassword,
  type User,
} from './auth.js';
import { q } from './db.js';
import { bodyOf, clientIp, describeUA, EMAIL, HttpError, str, userAgent, type Req, type Res } from './http.js';

const WINDOW = '15 minutes';
const MAX_FAILS_PER_EMAIL = 5;
const MAX_FAILS_PER_IP = 20;

const publicUser = ({ sessionId: _s, activityId: _a, ...user }: User) => user;

async function loadUser(employeeId: string, sessionId: string, activityId: number | null): Promise<User> {
  const [r] = await q(
    `select e.id, e.employee_no, e.full_name, e.email, e.department, e.job_title, e.must_change_password,
            r.key role_key, r.name role_name, r.rank role_rank,
            array(select permission_key from role_permissions rp where rp.role_key = r.key) permissions
       from employees e join roles r on r.key = e.role_key where e.id = $1`,
    [employeeId],
  );
  return {
    id: r.id,
    employeeNo: r.employee_no,
    fullName: r.full_name,
    email: r.email,
    department: r.department,
    jobTitle: r.job_title,
    role: { key: r.role_key, name: r.role_name, rank: r.role_rank },
    permissions: r.permissions,
    mustChangePassword: r.must_change_password,
    sessionId,
    activityId,
  };
}

export async function login(req: Req, res: Res) {
  const body = bodyOf(req);
  const email = str(body.email, 200).toLowerCase();
  const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
  const ip = clientIp(req);
  const ua = describeUA(userAgent(req));

  if (!EMAIL.test(email) || !password) throw new HttpError(400, 'Enter your email and password.');

  // Rate limit: too many recent failures for this email or from this address.
  const [counts] = await q(
    `select count(*) filter (where lower(email) = $1)::int by_email, count(*) filter (where ip = $2)::int by_ip
       from login_activity
      where not success and reason in ('bad_password', 'unknown_user', 'inactive')
        and created_at > now() - $3::interval`,
    [email, ip, WINDOW],
  );
  if (counts.by_email >= MAX_FAILS_PER_EMAIL || counts.by_ip >= MAX_FAILS_PER_IP) {
    await q(
      `insert into login_activity (email, success, reason, ip, browser, device) values ($1, false, 'rate_limited', $2, $3, $4)`,
      [email, ip, ua.browser, ua.device],
    );
    throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
  }

  const [emp] = await q('select id, employee_no, full_name, password_hash, active from employees where lower(email) = $1', [email]);
  const ok = await verifyPassword(password, emp?.password_hash ?? (await dummyHash()));

  if (!emp || !ok || !emp.active) {
    const reason = !emp ? 'unknown_user' : !ok ? 'bad_password' : 'inactive';
    await q(
      `insert into login_activity (employee_id, employee_no, employee_name, email, success, reason, ip, browser, device)
       values ($1, $2, $3, $4, false, $5, $6, $7, $8)`,
      [emp?.id ?? null, emp?.employee_no ?? null, emp?.full_name ?? null, email, reason, ip, ua.browser, ua.device],
    );
    throw new HttpError(401, 'Incorrect email or password.');
  }

  const [act] = await q(
    `insert into login_activity (employee_id, employee_no, employee_name, email, success, ip, browser, device)
     values ($1, $2, $3, $4, true, $5, $6, $7) returning id`,
    [emp.id, emp.employee_no, emp.full_name, email, ip, ua.browser, ua.device],
  );
  const token = newToken();
  const [session] = await q(
    `insert into sessions (employee_id, token_hash, activity_id, expires_at)
     values ($1, $2, $3, now() + ($4 || ' hours')::interval) returning id`,
    [emp.id, sha256(token), act.id, String(SESSION_HOURS)],
  );
  await q('update employees set last_login_at = now() where id = $1', [emp.id]);
  // Old logs are deleted after 12 months.
  if (Math.random() < 0.05) {
    await q(`delete from login_activity where created_at < now() - interval '12 months'`);
    await q(`delete from audit_logs where created_at < now() - interval '12 months'`);
    await q(`delete from page_hits where day < current_date - 366`);
  }

  res.setHeader('Set-Cookie', sessionCookie(token));
  return { user: publicUser(await loadUser(emp.id, session.id, Number(act.id))) };
}

export async function logout(req: Req, res: Res, user: User) {
  if (user.activityId) await q('update login_activity set logout_at = now() where id = $1 and logout_at is null', [user.activityId]);
  await q('delete from sessions where id = $1', [user.sessionId]);
  res.setHeader('Set-Cookie', clearCookie);
  return { ok: true };
}

export const me = (_req: Req, _res: Res, user: User) => ({ user: publicUser(user) });

export async function changePassword(req: Req, res: Res, user: User) {
  const body = bodyOf(req);
  const [row] = await q('select password_hash from employees where id = $1', [user.id]);
  if (typeof body.current !== 'string' || !(await verifyPassword(body.current, row.password_hash)))
    throw new HttpError(400, 'Your current password is incorrect.');
  const next = checkNewPassword(body.password, user.email);
  if (next === body.current) throw new HttpError(400, 'Choose a different password.');

  await q('update employees set password_hash = $1, must_change_password = false where id = $2', [await hashPassword(next), user.id]);
  await revokeSessions(user.id, user.sessionId);
  await audit(user, 'password.change', user.employeeNo, null, clientIp(req));
  return { ok: true };
}

/** Sets a new password from a one-time link made by an administrator. */
export async function resetWithToken(req: Req, res: Res) {
  const body = bodyOf(req);
  const token = str(body.token, 100);
  if (!token) throw new HttpError(400, 'This link is not valid.');

  const [r] = await q(
    `select pr.id, e.id employee_id, e.email, e.employee_no, e.full_name, e.active
       from password_resets pr join employees e on e.id = pr.employee_id
      where pr.token_hash = $1 and pr.used_at is null and pr.expires_at > now()`,
    [sha256(token)],
  );
  if (!r || !r.active) throw new HttpError(400, 'This link has expired or was already used. Ask your administrator for a new one.');

  const password = checkNewPassword(body.password, r.email);
  await q('update employees set password_hash = $1, must_change_password = false where id = $2', [await hashPassword(password), r.employee_id]);
  await q('update password_resets set used_at = now() where employee_id = $1 and used_at is null', [r.employee_id]);
  await revokeSessions(r.employee_id);
  await audit({ id: r.employee_id, fullName: r.full_name }, 'password.reset_completed', r.employee_no, null, clientIp(req));
  return { ok: true };
}

/** Lets the reset page show whose password it is changing, without revealing anything else. */
export async function resetInfo(req: Req) {
  const token = str(req.query.token, 100);
  const [r] = await q(
    `select e.full_name from password_resets pr join employees e on e.id = pr.employee_id
      where pr.token_hash = $1 and pr.used_at is null and pr.expires_at > now() and e.active`,
    [sha256(token)],
  );
  if (!r) throw new HttpError(404, 'This link has expired or was already used. Ask your administrator for a new one.');
  return { fullName: r.full_name };
}
