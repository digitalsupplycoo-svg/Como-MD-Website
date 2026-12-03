import { useEffect, useState, type ReactNode } from 'react';
import { LogOut } from 'lucide-react';
import { LogoLockup } from '../components/Logo';
import { Link, useRouter } from '../router';
import Activity from './Activity';
import Analytics from './Analytics';
import { AuthFrame, ChangePassword, Login, ResetPage } from './Auth';
import Employees from './Employees';
import Roles from './Roles';
import { api, can, hasAdminAccess, type Me } from './api';
import { Badge, Button, Card, roleTone, Spinner } from './ui';

/** Header shared by every signed-in page. */
function Shell({ me, onSignOut, children, wide }: { me: Me; onSignOut: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-svh bg-[#F7F7F8] text-[#191919]">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link to="/staff" aria-label="COMO MD STAFF home" className="flex items-center gap-3">
            <LogoLockup />
            <span className="hidden rounded-md bg-[#191919] px-2 py-0.5 text-[11px] font-medium tracking-[0.15em] text-white sm:inline">STAFF</span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-4">
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-sm font-medium">{me.fullName}</p>
              <p className="text-xs text-[#191919]/55">{me.role.name}</p>
            </div>
            <Button variant="secondary" small onClick={onSignOut}>
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className={`mx-auto px-4 py-8 sm:px-8 ${wide ? 'max-w-7xl' : 'max-w-3xl'}`}>{children}</main>
    </div>
  );
}

function Portal({ me }: { me: Me }) {
  const rows: [string, string][] = [
    ['Employee ID', me.employeeNo],
    ['Email', me.email],
    ['Department', me.department || '—'],
    ['Job title', me.jobTitle || '—'],
  ];
  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#191919]/50">COMO MD STAFF</p>
        <h1 className="mt-2 font-serif text-4xl font-normal tracking-tight">Welcome, {me.fullName.split(' ')[0]}</h1>
      </div>

      <Card className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Your account</h2>
          <Badge tone={roleTone(me.role.key)}>{me.role.name}</Badge>
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-[#191919]/50">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {hasAdminAccess(me) && (
        <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-base font-semibold">Admin dashboard</h2>
            <p className="mt-1 text-sm text-[#191919]/60">Employees, roles, login activity and website analytics.</p>
          </div>
          <Link to="/staff/admin" className="inline-flex items-center justify-center rounded-lg bg-[#191919] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#191919]/90">
            Open dashboard
          </Link>
        </Card>
      )}

      <Card className="p-5 sm:p-6">
        <h2 className="text-base font-semibold">Change password</h2>
        <p className="mb-4 mt-1 text-sm text-[#191919]/60">Changing it signs you out of all other devices.</p>
        <ChangePassword />
      </Card>
    </div>
  );
}

const sections = [
  { id: 'employees', label: 'Employees', need: 'employees.view' },
  { id: 'roles', label: 'Roles', need: 'employees.view' },
  { id: 'activity', label: 'Activity', need: ['activity.view', 'audit.view'] },
  { id: 'analytics', label: 'Analytics', need: 'analytics.view' },
] as const;

const allowed = (me: Me, need: string | readonly string[]) => (Array.isArray(need) ? need.some((p) => can(me, p)) : can(me, need as string));

function Admin({ me, path }: { me: Me; path: string }) {
  const visible = sections.filter((s) => allowed(me, s.need));
  const current = visible.find((s) => path === `/staff/admin/${s.id}`) ?? visible[0];

  // /staff/admin on its own goes to the first section this person may use.
  useEffect(() => {
    if (current && path !== `/staff/admin/${current.id}`) window.history.replaceState(null, '', `/staff/admin/${current.id}`);
  }, [current, path]);

  if (!current) return null;
  return (
    <div className="grid gap-6 lg:grid-cols-[13rem_1fr]">
      <nav aria-label="Admin sections" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:px-0 lg:sticky lg:top-6 lg:self-start">
        <ul className="flex gap-1.5 lg:flex-col">
          {visible.map((s) => (
            <li key={s.id}>
              <Link
                to={`/staff/admin/${s.id}`}
                aria-current={s.id === current.id ? 'page' : undefined}
                className={`block whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-medium transition-colors duration-200 ${
                  s.id === current.id ? 'bg-[#191919] text-white' : 'text-[#191919]/75 hover:bg-black/5'
                }`}
              >
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0">
        {current.id === 'employees' && <Employees me={me} />}
        {current.id === 'roles' && <Roles me={me} />}
        {current.id === 'activity' && <Activity me={me} />}
        {current.id === 'analytics' && <Analytics />}
      </div>
    </div>
  );
}

export default function Staff() {
  const { route, navigate } = useRouter();
  const path = route.path.replace(/\/+$/, '') || '/staff';
  const isReset = path === '/staff/reset';
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  useEffect(() => {
    if (isReset) return;
    api<{ user: Me }>('GET', 'auth/me')
      .then((r) => setMe(r.user))
      .catch(() => setMe(null));
  }, [isReset]);

  async function signOut() {
    await api('POST', 'auth/logout').catch(() => undefined);
    setMe(null);
    navigate('/staff');
  }

  if (isReset) return <ResetPage />;
  if (me === undefined)
    return (
      <AuthFrame title="COMO MD STAFF">
        <Spinner />
      </AuthFrame>
    );
  if (me === null) return <Login onSignedIn={setMe} />;

  if (me.mustChangePassword)
    return (
      <AuthFrame title="Choose a new password" intro={`Hello ${me.fullName.split(' ')[0]}. For your security, set a new password before you continue.`}>
        <ChangePassword forced onDone={() => setMe({ ...me, mustChangePassword: false })} />
      </AuthFrame>
    );

  if (path.startsWith('/staff/admin')) {
    return (
      <Shell me={me} onSignOut={signOut} wide>
        {hasAdminAccess(me) ? (
          <Admin me={me} path={path} />
        ) : (
          <Card className="mx-auto max-w-md p-8 text-center">
            <h1 className="font-serif text-2xl font-normal">Not authorised</h1>
            <p className="mt-2 text-sm text-[#191919]/65">Your role does not include the admin dashboard.</p>
            <Link to="/staff" className="mt-5 inline-block text-sm font-medium text-[#2F56B4] hover:underline">
              Back to your account
            </Link>
          </Card>
        )}
      </Shell>
    );
  }

  return (
    <Shell me={me} onSignOut={signOut}>
      <Portal me={me} />
    </Shell>
  );
}
