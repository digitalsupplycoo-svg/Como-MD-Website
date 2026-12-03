// Creates the first Super Admin (there is no public sign-up) and prints a one-time setup link.
// Usage: node scripts/create-super-admin.mjs "Full Name" email@example.com https://your-site.example
//        (the third argument is the site address the link should point to)
import { createHash, randomBytes } from 'node:crypto';
import { query } from './db.mjs';

const [fullName, rawEmail, site] = process.argv.slice(2);
const email = (rawEmail || '').trim().toLowerCase();
if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !/^https?:\/\//.test(site || '')) {
  console.error('Usage: node scripts/create-super-admin.mjs "Full Name" email@example.com https://your-site.example');
  process.exit(1);
}

const [{ n }] = await query(`select count(*)::int n from employees where role_key = 'super_admin'`);
if (n > 0) {
  console.error('A Super Admin already exists. Create more accounts from /staff/admin.');
  process.exit(1);
}

// Unusable password until the owner opens the link below and chooses their own.
const unusable = `scrypt$${randomBytes(16).toString('base64')}$${randomBytes(64).toString('base64')}`;
const [emp] = await query(
  `insert into employees (full_name, email, department, job_title, role_key, password_hash)
   values ($1, $2, 'Management', 'Owner', 'super_admin', $3) returning id, employee_no`,
  [fullName.trim(), email, unusable],
);
const token = randomBytes(32).toString('base64url');
await query(
  `insert into password_resets (employee_id, token_hash, expires_at) values ($1, $2, now() + interval '72 hours')`,
  [emp.id, createHash('sha256').update(token).digest('hex')],
);
await query(`insert into audit_logs (actor_name, action, target, detail) values ('system', 'employee.create', $1, $2)`, [
  emp.employee_no,
  JSON.stringify({ fullName, email, role: 'super_admin', via: 'create-super-admin script' }),
]);

console.log(`Created ${emp.employee_no} (${email}).`);
console.log(`Open this link within 72 hours to choose a password:\n${site.replace(/\/$/, '')}/staff/reset?token=${token}`);
