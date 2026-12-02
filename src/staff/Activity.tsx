import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api, ApiError, can, fmtDateTime, type Me } from './api';
import { Badge, Button, Card, ErrorNote, Input, Select, Spinner, useDebounced } from './ui';

type Login = {
  id: number;
  employee_no: string | null;
  employee_name: string | null;
  email: string;
  success: boolean;
  reason: string | null;
  ip: string | null;
  browser: string | null;
  device: string | null;
  created_at: string;
  logout_at: string | null;
};
type AuditRow = { id: number; actor_name: string | null; action: string; target: string | null; detail: Record<string, unknown> | null; ip: string | null; created_at: string };
type Page<T> = { rows: T[]; total: number; page: number; pageSize: number };

const reasonText: Record<string, string> = {
  bad_password: 'Wrong password',
  unknown_user: 'Unknown email',
  inactive: 'Account inactive',
  rate_limited: 'Blocked: too many attempts',
};

const actionText: Record<string, string> = {
  'employee.create': 'Created employee',
  'employee.update': 'Edited employee',
  'employee.activate': 'Activated account',
  'employee.deactivate': 'Deactivated account',
  'employee.delete': 'Deleted employee',
  'password.reset_link': 'Made a password reset link',
  'password.reset_completed': 'Password set from a reset link',
  'password.change': 'Changed own password',
  'role.permissions': 'Changed role permissions',
};

function Filters({
  q,
  setQ,
  from,
  setFrom,
  to,
  setTo,
  children,
}: {
  q: string;
  setQ: (v: string) => void;
  from: string;
  setFrom: (v: string) => void;
  to: string;
  setTo: (v: string) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_10rem_9.5rem_9.5rem_auto]">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#191919]/40" aria-hidden="true" />
        <Input aria-label="Search" placeholder="Search name, ID, email, IP…" value={q} onChange={(e) => setQ(e.target.value)} className="!pl-9" />
      </div>
      {children ?? <span />}
      <Input aria-label="From date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      <Input aria-label="To date" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
      {(q || from || to) && (
        <Button
          variant="ghost"
          onClick={() => {
            setQ('');
            setFrom('');
            setTo('');
          }}
        >
          Clear
        </Button>
      )}
    </div>
  );
}

function Pager({ p, onPage }: { p: Page<unknown>; onPage: (n: number) => void }) {
  const pages = Math.max(1, Math.ceil(p.total / p.pageSize));
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-[#191919]/65">
      <span>
        {p.total} {p.total === 1 ? 'record' : 'records'}
      </span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" small disabled={p.page <= 1} onClick={() => onPage(p.page - 1)}>
          Previous
        </Button>
        <span className="tabular-nums">
          {p.page} / {pages}
        </span>
        <Button variant="secondary" small disabled={p.page >= pages} onClick={() => onPage(p.page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

function useLog<T>(endpoint: string, params: Record<string, string>) {
  const [data, setData] = useState<Page<T> | null>(null);
  const [error, setError] = useState('');
  const key = JSON.stringify(params);
  const load = useCallback(() => {
    const qs = new URLSearchParams(JSON.parse(key));
    for (const [k, v] of [...qs]) if (!v) qs.delete(k);
    api<Page<T>>('GET', `${endpoint}?${qs}`)
      .then((r) => {
        setData(r);
        setError('');
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load.'));
  }, [endpoint, key]);
  useEffect(load, [load]);
  return { data, error };
}

function LoginLog() {
  const [q, setQ] = useState('');
  const [result, setResult] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, result, from, to]);
  const { data, error } = useLog<Login>('admin/activity', { q: dq, result, from, to, page: String(page) });

  return (
    <>
      <Filters q={q} setQ={setQ} from={from} setFrom={setFrom} to={to} setTo={setTo}>
        <Select aria-label="Result" value={result} onChange={(e) => setResult(e.target.value)}>
          <option value="">All attempts</option>
          <option value="success">Successful</option>
          <option value="failed">Failed</option>
        </Select>
      </Filters>
      <div className="mt-4">
        <ErrorNote>{error}</ErrorNote>
      </div>
      {!data ? (
        <Spinner />
      ) : data.rows.length === 0 ? (
        <Card className="mt-4 p-8 text-center text-sm text-[#191919]/60">No login activity matches.</Card>
      ) : (
        <>
          <Card className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[56rem] text-left text-sm">
              <thead className="bg-[#F4F3F3] text-xs uppercase tracking-wider text-[#191919]/55">
                <tr>
                  {['Signed in', 'Employee', 'Result', 'IP address', 'Browser', 'Device', 'Signed out'].map((h) => (
                    <th key={h} scope="col" className="px-4 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {data.rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-xs">{fmtDateTime(r.created_at)}</td>
                    <td className="px-4 py-3">
                      {r.employee_name ? (
                        <>
                          <p className="font-medium">{r.employee_name}</p>
                          <p className="text-xs text-[#191919]/55">{r.employee_no}</p>
                        </>
                      ) : (
                        <p className="text-xs text-[#191919]/70">{r.email}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {r.success ? <Badge tone="green">Success</Badge> : <Badge tone="red">{reasonText[r.reason ?? ''] ?? 'Failed'}</Badge>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums">{r.ip || '—'}</td>
                    <td className="px-4 py-3 text-xs">{r.browser || '—'}</td>
                    <td className="px-4 py-3 text-xs">{r.device || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">{r.success ? (r.logout_at ? fmtDateTime(r.logout_at) : <span className="text-[#191919]/45">Still signed in or timed out</span>) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pager p={data} onPage={setPage} />
        </>
      )}
    </>
  );
}

function AuditLog() {
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, from, to]);
  const { data, error } = useLog<AuditRow>('admin/audit', { q: dq, from, to, page: String(page) });

  const detail = (d: AuditRow['detail']) =>
    d
      ? Object.entries(d)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
          .join(' · ')
      : '';

  return (
    <>
      <Filters q={q} setQ={setQ} from={from} setFrom={setFrom} to={to} setTo={setTo} />
      <div className="mt-4">
        <ErrorNote>{error}</ErrorNote>
      </div>
      {!data ? (
        <Spinner />
      ) : data.rows.length === 0 ? (
        <Card className="mt-4 p-8 text-center text-sm text-[#191919]/60">No administrative actions match.</Card>
      ) : (
        <>
          <Card className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead className="bg-[#F4F3F3] text-xs uppercase tracking-wider text-[#191919]/55">
                <tr>
                  {['When', 'Who', 'Action', 'Target', 'Details', 'IP address'].map((h) => (
                    <th key={h} scope="col" className="px-4 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {data.rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-xs">{fmtDateTime(r.created_at)}</td>
                    <td className="px-4 py-3">{r.actor_name ?? 'System'}</td>
                    <td className="px-4 py-3">{actionText[r.action] ?? r.action}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums">{r.target ?? '—'}</td>
                    <td className="max-w-xs px-4 py-3 text-xs text-[#191919]/70">{detail(r.detail) || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums">{r.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Pager p={data} onPage={setPage} />
        </>
      )}
    </>
  );
}

export default function Activity({ me }: { me: Me }) {
  const tabs = [
    can(me, 'activity.view') && { id: 'login', label: 'Login activity' },
    can(me, 'audit.view') && { id: 'audit', label: 'Admin actions' },
  ].filter(Boolean) as { id: string; label: string }[];
  const [tab, setTab] = useState(tabs[0]?.id ?? 'login');

  return (
    <section aria-labelledby="act-title">
      <h2 id="act-title" className="font-serif text-3xl font-normal tracking-tight">
        Activity and security
      </h2>
      <p className="mt-1 text-sm text-[#191919]/60">Sign-ins, failed attempts and important administrative actions. Kept for 12 months.</p>
      {tabs.length > 1 && (
        <div role="tablist" aria-label="Log type" className="mt-5 inline-flex rounded-lg bg-[#F4F3F3] p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-md px-4 py-2 text-sm font-medium transition-colors duration-200 ${tab === t.id ? 'bg-white shadow-sm' : 'text-[#191919]/60 hover:text-[#191919]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      {tab === 'login' ? <LoginLog /> : <AuditLog />}
    </section>
  );
}
