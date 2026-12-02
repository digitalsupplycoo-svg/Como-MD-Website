import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { q } from './db.js';
import { HttpError, type Req } from './http.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

export const COOKIE = 'staff_session';
export const SESSION_HOURS = 12;
const IDLE_HOURS = 2;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [alg, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

// Compared against when the email is unknown, so the response time does not reveal which emails exist.
let dummy: Promise<string> | undefined;
export const dummyHash = () => (dummy ??= hashPassword('not-a-real-password'));

export function checkNewPassword(password: unknown, email: string) {
  if (typeof password !== 'string' || password.length < 10 || password.length > 200)
    throw new HttpError(400, 'Password must be 10–200 characters.');
  const name = email.split('@')[0].toLowerCase();
  if (name.length >= 4 && password.toLowerCase().includes(name))
    throw new HttpError(400, 'Password must not contain your email name.');
  return password;
}

export const sessionCookie = (token: string, hours = SESSION_HOURS) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${Math.round(hours * 3600)}`;
export const clearCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export type User = {
  id: string;
  employeeNo: string;
  fullName: string;
  email: string;
  department: string;
  jobTitle: string;
  role: { key: string; name: string; rank: number };
  permissions: string[];
  mustChangePassword: boolean;
  sessionId: string;
  activityId: number | null;
};

function readCookie(req: Req) {
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`));
  return m?.[1];
}

/** The signed-in employee for this request, or null. Checked on the server for every request. */
export async function currentUser(req: Req): Promise<User | null> {
  const token = readCookie(req);
  if (!token) return null;
  const rows = await q(
    `select s.id sid, s.activity_id, s.last_seen_at, e.id, e.employee_no, e.full_name, e.email, e.department,
            e.job_title, e.must_change_password, r.key role_key, r.name role_name, r.rank role_rank,
            array(select permission_key from role_permissions rp where rp.role_key = r.key) permissions
       from sessions s
       join employees e on e.id = s.employee_id and e.active
       join roles r on r.key = e.role_key
      where s.token_hash = $1 and s.expires_at > now()
        and s.last_seen_at > now() - ($2 || ' hours')::interval`,
    [sha256(token), String(IDLE_HOURS)],
  );
  const r = rows[0];
  if (!r) return null;
  if (Date.now() - new Date(r.last_seen_at).getTime() > 5 * 60_000)
    await q('update sessions set last_seen_at = now() where id = $1', [r.sid]);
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
    sessionId: r.sid,
    activityId: r.activity_id ? Number(r.activity_id) : null,
  };
}

export function need(user: User, permission: string) {
  if (!user.permissions.includes(permission)) throw new HttpError(403, 'You do not have permission to do that.');
}

export const revokeSessions = (employeeId: string, exceptSessionId?: string) =>
  q('delete from sessions where employee_id = $1 and ($2::uuid is null or id <> $2)', [employeeId, exceptSessionId ?? null]);

export async function audit(
  actor: Pick<User, 'id' | 'fullName'> | null,
  action: string,
  target: string | null,
  detail: unknown,
  ip: string,
) {
  await q('insert into audit_logs (actor_id, actor_name, action, target, detail, ip) values ($1, $2, $3, $4, $5, $6)', [
    actor?.id ?? null,
    actor?.fullName ?? null,
    action,
    target,
    detail ? JSON.stringify(detail) : null,
    ip,
  ]);
}
