-- COMO MD STAFF: employees, roles, sessions, logs and website analytics.

create table roles (
  key  text primary key,
  name text not null,
  rank int  not null            -- higher rank manages lower ranks only
);

create table permissions (
  key   text primary key,
  label text not null
);

create table role_permissions (
  role_key       text not null references roles(key) on delete cascade,
  permission_key text not null references permissions(key) on delete cascade,
  primary key (role_key, permission_key)
);

create sequence employee_no_seq start 1;

create table employees (
  id                   uuid primary key default gen_random_uuid(),
  employee_no          text not null unique default ('CMD-' || lpad(nextval('employee_no_seq')::text, 4, '0')),
  full_name            text not null,
  email                text not null,
  department           text not null default '',
  job_title            text not null default '',
  role_key             text not null references roles(key),
  active               boolean not null default true,
  password_hash        text not null,
  must_change_password boolean not null default true,
  created_at           timestamptz not null default now(),
  last_login_at        timestamptz
);
create unique index employees_email_key on employees (lower(email));

create table sessions (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references employees(id) on delete cascade,
  token_hash   text not null unique,
  activity_id  bigint,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at   timestamptz not null
);
create index sessions_employee_idx on sessions (employee_id);

create table password_resets (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

-- One row per login attempt (successful or not); logout_at is filled when the session ends.
create table login_activity (
  id            bigserial primary key,
  employee_id   uuid references employees(id) on delete set null,
  employee_no   text,
  employee_name text,
  email         text not null,
  success       boolean not null,
  reason        text,
  ip            text,
  browser       text,
  device        text,
  created_at    timestamptz not null default now(),
  logout_at     timestamptz
);
create index login_activity_created_idx on login_activity (created_at desc);
create index login_activity_email_idx on login_activity (lower(email), created_at desc);
create index login_activity_ip_idx on login_activity (ip, created_at desc);

create table audit_logs (
  id         bigserial primary key,
  actor_id   uuid references employees(id) on delete set null,
  actor_name text,
  action     text not null,
  target     text,
  detail     jsonb,
  ip         text,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on audit_logs (created_at desc);

-- Public website traffic. No IP address, no cookie: the visitor is a daily-rotating hash.
create table page_hits (
  id         bigserial primary key,
  day        date not null,
  path       text not null,
  source     text not null,
  country    text,
  device     text not null,
  visitor    text not null,
  created_at timestamptz not null default now()
);
create index page_hits_day_idx on page_hits (day);

insert into roles (key, name, rank) values
  ('super_admin', 'Super Admin', 4),
  ('admin',       'Admin',       3),
  ('manager',     'Manager',     2),
  ('employee',    'Employee',    1);

insert into permissions (key, label) values
  ('employees.view',   'View employees'),
  ('employees.manage', 'Create, edit, deactivate and delete employees'),
  ('roles.manage',     'Change which permissions each role has'),
  ('activity.view',    'View login activity'),
  ('audit.view',       'View the administrative audit log'),
  ('analytics.view',   'View website analytics');

insert into role_permissions (role_key, permission_key)
select 'super_admin', key from permissions;
insert into role_permissions (role_key, permission_key) values
  ('admin', 'employees.view'), ('admin', 'employees.manage'), ('admin', 'activity.view'),
  ('admin', 'audit.view'), ('admin', 'analytics.view'),
  ('manager', 'employees.view'), ('manager', 'activity.view'), ('manager', 'analytics.view');
