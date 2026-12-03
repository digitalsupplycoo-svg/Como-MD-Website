// Applies db/*.sql in order, once each. Usage: node scripts/migrate.mjs
import fs from 'node:fs';
import path from 'node:path';
import { client, query, root_dir } from './db.mjs';

await query('create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())');
const done = new Set((await query('select name from _migrations')).map((r) => r.name));
const dir = path.join(root_dir, 'db');

for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
  if (done.has(file)) continue;
  const statements = fs
    .readFileSync(path.join(dir, file), 'utf8')
    .split(/;\s*$/m)
    .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean);
  // One transaction per file, so a failure leaves nothing half-applied.
  await client.transaction([
    ...statements.map((s) => client.query(s)),
    client.query('insert into _migrations (name) values ($1)', [file]),
  ]);
  console.log('applied', file);
}
console.log('database is up to date');
