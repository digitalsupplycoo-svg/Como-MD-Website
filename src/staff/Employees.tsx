import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Plus, Search } from 'lucide-react';
import { api, ApiError, canManage, can, fmtDate, fmtDateTime, type Employee, type Me } from './api';
import { Badge, Button, Card, ErrorNote, Field, Input, Modal, roleTone, Select, Spinner, useDebounced } from './ui';

type RoleOption = { key: string; name: string; rank: number };
type SetupLink = { url: string; expiresInHours: number };

function CopyLink({ link, intro }: { link: SetupLink; intro: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3">
      <p className="text-sm text-[#191919]/75">{intro}</p>
      <div className="rounded-lg bg-[#F4F3F3] p-3 text-xs break-all text-[#191919]">{link.url}</div>
      <Button
        variant="secondary"
        onClick={async () => {
          await navigator.clipboard.writeText(link.url).catch(() => undefined);
          setCopied(true);
        }}
      >
        {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        {copied ? 'Copied' : 'Copy link'}
      </Button>
      <p className="text-xs text-[#191919]/55">
        Works once and expires in {link.expiresInHours} hours. Send it to the employee yourself, for example on WhatsApp. It is shown only now.
      </p>
    </div>
  );
}

function EmployeeForm({
  me,
  roles,
  existing,
  onClose,
  onSaved,
}: {
  me: Me;
  roles: RoleOption[];
  existing?: Employee;
  onClose: () => void;
  onSaved: (link?: SetupLink, name?: string) => void;
}) {
  const [f, setF] = useState({
    fullName: existing?.fullName ?? '',
    email: existing?.email ?? '',
    department: existing?.department ?? '',
    jobTitle: existing?.jobTitle ?? '',
    role: existing?.role.key ?? 'employee',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const self = existing?.id === me.id;
  const assignable = roles.filter((r) => canManage(me, r.rank));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (existing) {
        const body: Record<string, string> = { ...f };
        if (self) delete body.role;
        await api('PATCH', `admin/employees/${existing.id}`, body);
        onSaved();
      } else {
        const r = await api<{ setupLink: SetupLink; employee: Employee }>('POST', 'admin/employees', f);
        onSaved(r.setupLink, r.employee.fullName);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={existing ? `Edit ${existing.fullName}` : 'Add employee'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <ErrorNote>{error}</ErrorNote>
        <Field label="Full name">
          <Input required minLength={2} maxLength={100} value={f.fullName} onChange={set('fullName')} autoFocus />
        </Field>
        <Field label="Email" hint={existing ? undefined : 'They sign in with this address.'}>
          <Input type="email" required value={f.email} onChange={set('email')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Department">
            <Input maxLength={80} value={f.department} onChange={set('department')} />
          </Field>
          <Field label="Job title">
            <Input maxLength={80} value={f.jobTitle} onChange={set('jobTitle')} />
          </Field>
        </div>
        <Field label="Role" hint={self ? 'You cannot change your own role.' : undefined}>
          <Select value={f.role} onChange={set('role')} disabled={self}>
            {(self ? roles : assignable).map((r) => (
              <option key={r.key} value={r.key}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : existing ? 'Save changes' : 'Create employee'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteDialog({ target, onClose, onDone }: { target: Employee; onClose: () => void; onDone: () => void }) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Delete this account?" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-[#191919]/80">
          <strong>{target.fullName}</strong> ({target.employeeNo}) will be deleted for good and signed out everywhere. Their login history stays in the logs. If you may need the account again, deactivate it instead.
        </p>
        <ErrorNote>{error}</ErrorNote>
        <Field label={`Type ${target.employeeNo} to confirm`}>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={busy || typed !== target.employeeNo}
            onClick={async () => {
              setBusy(true);
              try {
                await api('DELETE', `admin/employees/${target.id}`, { confirm: typed });
                onDone();
              } catch (err) {
                setError(err instanceof ApiError ? err.message : 'Could not delete.');
                setBusy(false);
              }
            }}
          >
            Delete account
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default function Employees({ me }: { me: Me }) {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [department, setDepartment] = useState('');
  const dq = useDebounced(q);

  const [rows, setRows] = useState<Employee[] | null>(null);
  const [departments, setDepartments] = useState<string[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [form, setForm] = useState<{ existing?: Employee } | null>(null);
  const [link, setLink] = useState<{ link: SetupLink; title: string; intro: string } | null>(null);
  const [del, setDel] = useState<Employee | null>(null);

  const manage = can(me, 'employees.manage');

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ q: dq, role, status, department });
    for (const [k, v] of [...qs]) if (!v) qs.delete(k);
    try {
      const r = await api<{ employees: Employee[]; departments: string[] }>('GET', `admin/employees?${qs}`);
      setRows(r.employees);
      setDepartments(r.departments);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load employees.');
    }
  }, [dq, role, status, department]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    api<{ roles: RoleOption[] }>('GET', 'admin/roles').then((r) => setRoles(r.roles)).catch(() => undefined);
  }, []);

  async function act(fn: () => Promise<unknown>, done: string) {
    setError('');
    try {
      await fn();
      setNotice(done);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed.');
    }
  }

  const toggleActive = (e: Employee) => act(() => api('PATCH', `admin/employees/${e.id}`, { active: !e.active }), `${e.fullName} is now ${e.active ? 'deactivated' : 'active'}.`);

  async function resetLink(e: Employee) {
    setError('');
    try {
      const r = await api<{ link: SetupLink }>('POST', `admin/employees/${e.id}/reset-link`);
      setLink({ link: r.link, title: `Password reset for ${e.fullName}`, intro: `${e.fullName} was signed out everywhere. Send them this link so they can choose a new password.` });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the link.');
    }
  }

  const actions = (e: Employee) => {
    const ok = manage && canManage(me, e.role.rank);
    const self = e.id === me.id;
    if (!ok) return <span className="text-xs text-[#191919]/40">View only</span>;
    return (
      <div className="flex flex-wrap gap-1.5">
        <Button variant="secondary" small onClick={() => setForm({ existing: e })}>
          Edit
        </Button>
        {!self && (
          <>
            <Button variant="secondary" small onClick={() => resetLink(e)} disabled={!e.active}>
              Reset password
            </Button>
            <Button variant="secondary" small onClick={() => toggleActive(e)}>
              {e.active ? 'Deactivate' : 'Activate'}
            </Button>
            <Button variant="ghost" small className="!text-red-700 hover:!bg-red-50" onClick={() => setDel(e)}>
              Delete
            </Button>
          </>
        )}
      </div>
    );
  };

  const status_ = (e: Employee) => (e.active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>);

  return (
    <section aria-labelledby="emp-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="emp-title" className="font-serif text-3xl font-normal tracking-tight">
            Employees
          </h2>
          <p className="mt-1 text-sm text-[#191919]/60">{rows ? `${rows.length} ${rows.length === 1 ? 'account' : 'accounts'}` : ' '}</p>
        </div>
        {manage && (
          <Button onClick={() => setForm({})}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add employee
          </Button>
        )}
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_11rem_10rem_12rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#191919]/40" aria-hidden="true" />
          <Input aria-label="Search employees" placeholder="Search name, email, ID, department…" value={q} onChange={(e) => setQ(e.target.value)} className="!pl-9" />
        </div>
        <Select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">All roles</option>
          {roles.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </Select>
        <Select aria-label="Filter by department" value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </Select>
      </div>

      <div className="mt-4 space-y-3">
        <ErrorNote>{error}</ErrorNote>
        {notice && (
          <p role="status" className="rounded-lg bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            {notice}
          </p>
        )}
      </div>

      {!rows ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Card className="mt-4 p-8 text-center text-sm text-[#191919]/60">No employees match. Change the search or filters{manage ? ', or add a new employee' : ''}.</Card>
      ) : (
        <>
          {/* Wide screens: table */}
          <Card className="mt-4 hidden overflow-hidden md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F4F3F3] text-xs uppercase tracking-wider text-[#191919]/55">
                <tr>
                  {['Employee', 'Department', 'Role', 'Status', 'Last login', 'Actions'].map((h) => (
                    <th key={h} scope="col" className="px-4 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {rows.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium">{e.fullName}</p>
                      <p className="text-xs text-[#191919]/55">{e.email}</p>
                      <p className="mt-0.5 text-xs tabular-nums text-[#191919]/45">{e.employeeNo}</p>
                    </td>
                    <td className="px-4 py-3">
                      {e.department || '—'}
                      <p className="text-xs text-[#191919]/55">{e.jobTitle}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={roleTone(e.role.key)}>{e.role.name}</Badge>
                    </td>
                    <td className="px-4 py-3">{status_(e)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-[#191919]/70">{e.lastLoginAt ? fmtDateTime(e.lastLoginAt) : e.mustChangePassword ? 'Not signed in yet' : 'Never'}</td>
                    <td className="min-w-[12rem] px-4 py-3">{actions(e)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Phones: cards */}
          <ul className="mt-4 space-y-3 md:hidden">
            {rows.map((e) => (
              <li key={e.id}>
                <Card className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{e.fullName}</p>
                      <p className="truncate text-xs text-[#191919]/55">{e.email}</p>
                    </div>
                    {status_(e)}
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                    <dt className="text-[#191919]/50">ID</dt>
                    <dd className="tabular-nums">{e.employeeNo}</dd>
                    <dt className="text-[#191919]/50">Role</dt>
                    <dd>
                      <Badge tone={roleTone(e.role.key)}>{e.role.name}</Badge>
                    </dd>
                    <dt className="text-[#191919]/50">Department</dt>
                    <dd>{[e.department, e.jobTitle].filter(Boolean).join(' · ') || '—'}</dd>
                    <dt className="text-[#191919]/50">Created</dt>
                    <dd>{fmtDate(e.createdAt)}</dd>
                    <dt className="text-[#191919]/50">Last login</dt>
                    <dd>{e.lastLoginAt ? fmtDateTime(e.lastLoginAt) : 'Never'}</dd>
                  </dl>
                  <div className="mt-3 border-t border-gray-200 pt-3">{actions(e)}</div>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      {form && (
        <EmployeeForm
          me={me}
          roles={roles}
          existing={form.existing}
          onClose={() => setForm(null)}
          onSaved={(l, name) => {
            setForm(null);
            if (l) setLink({ link: l, title: 'Employee created', intro: `${name} can set their password with this link, then sign in at /staff.` });
            setNotice(form.existing ? 'Changes saved.' : '');
            load();
          }}
        />
      )}
      {link && (
        <Modal title={link.title} onClose={() => setLink(null)}>
          <CopyLink link={link.link} intro={link.intro} />
        </Modal>
      )}
      {del && (
        <DeleteDialog
          target={del}
          onClose={() => setDel(null)}
          onDone={() => {
            setNotice(`${del.fullName} was deleted.`);
            setDel(null);
            load();
          }}
        />
      )}
    </section>
  );
}
