import { randomBytes } from 'node:crypto';
import { audit, hashPassword, need, newToken, revokeSessions, sha256, type User } from './auth.js';
import { q } from './db.js';
import { bodyOf, clientIp, EMAIL, HttpError, requireStr, str, type Req, type Res } from './http.js';

const EMP_SELECT = `
  select e.id, e.employee_no, e.full_name, e.email, e.department, e.job_title, e.role_key, r.name role_name,
         r.rank role_rank, e.active, e.must_change_password, e.created_at, e.last_login_at
    from employees e join roles r on r.key = e.role_key`;

const empJson = (r: Record<string, any>) => ({
  id: r.id,
  employeeNo: r.employee_no,
  fullName: r.full_name,
  email: r.email,
  department: r.department,
  jobTitle: r.job_title,
  role: { key: r.role_key, name: r.role_name, rank: r.role_rank },
  active: r.active,
  mustChangePassword: r.must_change_password,
  createdAt: r.created_at,
  lastLoginAt: r.last_login_at,
});

/** Super admins manage everyone; others manage only roles ranked below their own. */
const canManageRank = (actor: User, rank: number) => actor.role.rank >= 4 || rank < actor.role.rank;

async function getEmployee(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, 'Employee not found.');
  const [r] = await q(`${EMP_SELECT} where e.id = $1`, [id]);
  if (!r) throw new HttpError(404, 'Employee not found.');
  return r;
}

async function roleRank(key: string) {
  const [r] = await q('select rank from roles where key = $1', [key]);
  if (!r) throw new HttpError(400, 'Unknown role.');
  return r.rank as number;
}

async function activeSuperAdmins() {
  const [r] = await q(`select count(*)::int n from employees where role_key = 'super_admin' and active`);
  return r.n as number;
}

function origin(req: Req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  return `${proto}://${req.headers.host}`;
}

async function makeResetLink(req: Req, employeeId: string, hours: number) {
  const token = newToken();
  await q(`update password_resets set used_at = now() where employee_id = $1 and used_at is null`, [employeeId]);
  await q(`insert into password_resets (employee_id, token_hash, expires_at) values ($1, $2, now() + ($3 || ' hours')::interval)`, [
    employeeId,
    sha256(token),
    String(hours),
  ]);
  return { url: `${origin(req)}/staff/reset?token=${token}`, expiresInHours: hours };
}

// ---- employees ----

export async function listEmployees(req: Req, _res: Res, user: User) {
  need(user, 'employees.view');
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace('?', `$${params.length}`));
  };
  const search = str(req.query.q, 100);
  if (search) {
    params.push(like(search));
    const i = params.length;
    where.push(`(e.full_name ilike $${i} or e.email ilike $${i} or e.employee_no ilike $${i} or e.department ilike $${i} or e.job_title ilike $${i})`);
  }
  if (req.query.role) add('e.role_key = ?', str(req.query.role, 30));
  if (req.query.status === 'active') where.push('e.active');
  if (req.query.status === 'inactive') where.push('not e.active');
  if (req.query.department) add('e.department = ?', str(req.query.department, 80));

  const rows = await q(`${EMP_SELECT} ${where.length ? 'where ' + where.join(' and ') : ''} order by e.employee_no limit 500`, params);
  const departments = await q(`select distinct department from employees where department <> '' order by 1`);
  return { employees: rows.map(empJson), departments: departments.map((d) => d.department) };
}

export async function createEmployee(req: Req, _res: Res, user: User) {
  need(user, 'employees.manage');
  const b = bodyOf(req);
  const fullName = requireStr(b.fullName, 'Full name', 2, 100);
  const email = str(b.email, 200).toLowerCase();
  if (!EMAIL.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  const department = str(b.department, 80);
  const jobTitle = str(b.jobTitle, 80);
  const roleKey = str(b.role, 30);
  if (!canManageRank(user, await roleRank(roleKey))) throw new HttpError(403, 'You cannot assign that role.');

  try {
    // The password is unusable until the employee sets their own through the setup link.
    const [e] = await q(
      `insert into employees (full_name, email, department, job_title, role_key, password_hash)
       values ($1, $2, $3, $4, $5, $6) returning id, employee_no`,
      [fullName, email, department, jobTitle, roleKey, await hashPassword(randomBytes(32).toString('hex'))],
    );
    const link = await makeResetLink(req, e.id, 72);
    await audit(user, 'employee.create', e.employee_no, { fullName, email, role: roleKey }, clientIp(req));
    return { employee: empJson(await getEmployee(e.id)), setupLink: link };
  } catch (err: any) {
    if (err?.code === '23505') throw new HttpError(409, 'An employee with this email already exists.');
    throw err;
  }
}

export async function updateEmployee(req: Req, _res: Res, user: User, id: string) {
  need(user, 'employees.manage');
  const target = await getEmployee(id);
  if (!canManageRank(user, target.role_rank)) throw new HttpError(403, 'You cannot manage this account.');
  const b = bodyOf(req);
  const self = target.id === user.id;

  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (col: string, v: unknown) => {
    params.push(v);
    sets.push(`${col} = $${params.length}`);
  };
  const changes: Record<string, unknown> = {};

  if (b.fullName !== undefined) set('full_name', (changes.fullName = requireStr(b.fullName, 'Full name', 2, 100)));
  if (b.email !== undefined) {
    const email = str(b.email, 200).toLowerCase();
    if (!EMAIL.test(email)) throw new HttpError(400, 'Enter a valid email address.');
    set('email', (changes.email = email));
  }
  if (b.department !== undefined) set('department', (changes.department = str(b.department, 80)));
  if (b.jobTitle !== undefined) set('job_title', (changes.jobTitle = str(b.jobTitle, 80)));
  if (b.role !== undefined && b.role !== target.role_key) {
    if (self) throw new HttpError(400, 'You cannot change your own role.');
    const key = str(b.role, 30);
    if (!canManageRank(user, await roleRank(key))) throw new HttpError(403, 'You cannot assign that role.');
    if (target.role_key === 'super_admin' && (await activeSuperAdmins()) <= 1) throw new HttpError(400, 'There must be at least one active Super Admin.');
    set('role_key', (changes.role = key));
  }
  if (b.active !== undefined && b.active !== target.active) {
    if (typeof b.active !== 'boolean') throw new HttpError(400, 'Invalid status.');
    if (self) throw new HttpError(400, 'You cannot deactivate your own account.');
    if (!b.active && target.role_key === 'super_admin' && (await activeSuperAdmins()) <= 1)
      throw new HttpError(400, 'There must be at least one active Super Admin.');
    set('active', (changes.active = b.active));
  }
  if (!sets.length) return { employee: empJson(target) };

  try {
    params.push(id);
    await q(`update employees set ${sets.join(', ')} where id = $${params.length}`, params);
  } catch (err: any) {
    if (err?.code === '23505') throw new HttpError(409, 'An employee with this email already exists.');
    throw err;
  }
  if (changes.active === false) await revokeSessions(id);
  const action = changes.active === true ? 'employee.activate' : changes.active === false ? 'employee.deactivate' : 'employee.update';
  await audit(user, action, target.employee_no, changes, clientIp(req));
  return { employee: empJson(await getEmployee(id)) };
}

export async function deleteEmployee(req: Req, _res: Res, user: User, id: string) {
  need(user, 'employees.manage');
  const target = await getEmployee(id);
  if (target.id === user.id) throw new HttpError(400, 'You cannot delete your own account.');
  if (!canManageRank(user, target.role_rank)) throw new HttpError(403, 'You cannot manage this account.');
  if (target.role_key === 'super_admin' && target.active && (await activeSuperAdmins()) <= 1)
    throw new HttpError(400, 'There must be at least one active Super Admin.');
  if (str(bodyOf(req).confirm, 20) !== target.employee_no) throw new HttpError(400, 'Type the employee ID to confirm.');

  await q('delete from employees where id = $1', [id]);
  await audit(user, 'employee.delete', target.employee_no, { fullName: target.full_name, email: target.email }, clientIp(req));
  return { ok: true };
}

export async function resetLink(req: Req, _res: Res, user: User, id: string) {
  need(user, 'employees.manage');
  const target = await getEmployee(id);
  if (target.id === user.id) throw new HttpError(400, 'Use “Change password” for your own account.');
  if (!canManageRank(user, target.role_rank)) throw new HttpError(403, 'You cannot manage this account.');
  if (!target.active) throw new HttpError(400, 'Activate the account first.');

  const link = await makeResetLink(req, id, 24);
  await revokeSessions(id);
  await audit(user, 'password.reset_link', target.employee_no, null, clientIp(req));
  return { link };
}

// ---- roles and permissions ----

export async function listRoles(_req: Req, _res: Res, user: User) {
  need(user, 'employees.view');
  const roles = await q(
    `select r.key, r.name, r.rank, array(select permission_key from role_permissions rp where rp.role_key = r.key order by 1) permissions
       from roles r order by r.rank desc`,
  );
  const permissions = await q('select key, label from permissions order by key');
  return { roles, permissions };
}

export async function setRolePermissions(req: Req, _res: Res, user: User, key: string) {
  need(user, 'roles.manage');
  if (key === 'super_admin') throw new HttpError(400, 'Super Admin always has every permission.');
  const [role] = await q('select key, rank from roles where key = $1', [key]);
  if (!role) throw new HttpError(404, 'Role not found.');
  const all = (await q('select key from permissions')).map((p) => p.key as string);
  const wanted = bodyOf(req).permissions;
  if (!Array.isArray(wanted) || wanted.some((p) => typeof p !== 'string' || !all.includes(p))) throw new HttpError(400, 'Invalid permissions.');

  await q('delete from role_permissions where role_key = $1', [key]);
  if (wanted.length) await q('insert into role_permissions (role_key, permission_key) select $1, unnest($2::text[])', [key, wanted]);
  await audit(user, 'role.permissions', key, { permissions: wanted }, clientIp(req));
  return { ok: true };
}

// ---- logs ----

const PAGE = 50;

function dateRange(req: Req, column: string, where: string[], params: unknown[]) {
  const from = str(req.query.from, 10);
  const to = str(req.query.to, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    params.push(from);
    where.push(`${column} >= ($${params.length}::date at time zone 'Asia/Dubai')`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    params.push(to);
    where.push(`${column} < (($${params.length}::date + 1) at time zone 'Asia/Dubai')`);
  }
}

const like = (s: string) => `%${s.replace(/[%_\\]/g, '\\$&')}%`;

export async function loginActivity(req: Req, _res: Res, user: User) {
  need(user, 'activity.view');
  const where: string[] = [];
  const params: unknown[] = [];
  const search = str(req.query.q, 100);
  if (search) {
    params.push(like(search));
    where.push(`(employee_name ilike $${params.length} or employee_no ilike $${params.length} or email ilike $${params.length} or ip ilike $${params.length})`);
  }
  if (req.query.result === 'success') where.push('success');
  if (req.query.result === 'failed') where.push('not success');
  dateRange(req, 'created_at', where, params);
  const clause = where.length ? 'where ' + where.join(' and ') : '';
  const page = Math.max(1, parseInt(str(req.query.page, 6)) || 1);

  const [{ n }] = await q(`select count(*)::int n from login_activity ${clause}`, params);
  const rows = await q(
    `select id, employee_no, employee_name, email, success, reason, ip, browser, device, created_at, logout_at
       from login_activity ${clause} order by created_at desc limit ${PAGE} offset ${(page - 1) * PAGE}`,
    params,
  );
  return { rows, total: n, page, pageSize: PAGE };
}

export async function auditLog(req: Req, _res: Res, user: User) {
  need(user, 'audit.view');
  const where: string[] = [];
  const params: unknown[] = [];
  const search = str(req.query.q, 100);
  if (search) {
    params.push(like(search));
    where.push(`(actor_name ilike $${params.length} or target ilike $${params.length} or action ilike $${params.length} or ip ilike $${params.length})`);
  }
  dateRange(req, 'created_at', where, params);
  const clause = where.length ? 'where ' + where.join(' and ') : '';
  const page = Math.max(1, parseInt(str(req.query.page, 6)) || 1);

  const [{ n }] = await q(`select count(*)::int n from audit_logs ${clause}`, params);
  const rows = await q(
    `select id, actor_name, action, target, detail, ip, created_at from audit_logs ${clause}
      order by created_at desc limit ${PAGE} offset ${(page - 1) * PAGE}`,
    params,
  );
  return { rows, total: n, page, pageSize: PAGE };
}

// ---- website analytics ----

export async function analytics(req: Req, _res: Res, user: User) {
  need(user, 'analytics.view');
  const days = [7, 30, 90, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const range = `day >= (now() at time zone 'Asia/Dubai')::date - ($1::int - 1)`;
  const top = (col: string, n = 8) =>
    q(`select coalesce(${col}, 'Unknown') as name, count(distinct day::text || visitor)::int as visitors, count(*)::int as views
         from page_hits where ${range} group by 1 order by 3 desc limit ${n}`, [days]);

  const [totals] = await q(`select count(distinct day::text || visitor)::int as visitors, count(*)::int as views from page_hits where ${range}`, [days]);
  const daily = await q(
    `select d::date::text as day, coalesce(v.visitors, 0)::int as visitors, coalesce(v.views, 0)::int as views
       from generate_series((now() at time zone 'Asia/Dubai')::date - ($1::int - 1), (now() at time zone 'Asia/Dubai')::date, '1 day') d
       left join (select day, count(distinct visitor) visitors, count(*) views from page_hits group by day) v on v.day = d::date
      order by 1`,
    [days],
  );
  const monthly = await q(
    `with this_month as (select date_trunc('month', (now() at time zone 'Asia/Dubai')::date)::date as m)
     select to_char(g::date, 'YYYY-MM') as month, coalesce(v.visitors, 0)::int as visitors, coalesce(v.views, 0)::int as views
       from this_month, generate_series(m - interval '11 months', m, interval '1 month') g
       left join (select date_trunc('month', day)::date as mo, count(distinct day::text || visitor) as visitors, count(*) as views
                    from page_hits group by 1) v on v.mo = g::date
      order by 1`,
  );
  return {
    days,
    totals,
    daily,
    monthly,
    countries: await top('country'),
    sources: await top('source'),
    pages: await top('path', 10),
    devices: await top('device', 4),
  };
}
