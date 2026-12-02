import { useEffect, useState, type FormEvent } from 'react';
import { LogoLockup } from '../components/Logo';
import { useRouter } from '../router';
import { api, ApiError, type Me } from './api';
import { Button, Card, ErrorNote, Field, Input, Spinner } from './ui';

/** Centered card used by every signed-out screen. */
export function AuthFrame({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-svh place-items-center bg-[#F4F3F3] px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <LogoLockup />
        </div>
        <Card className="p-6 sm:p-8">
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#191919]/50">COMO MD STAFF</p>
          <h1 className="mt-2 font-serif text-3xl font-normal tracking-tight text-[#191919]">{title}</h1>
          {intro && <p className="mt-2 text-sm text-[#191919]/65">{intro}</p>}
          <div className="mt-6">{children}</div>
        </Card>
        <p className="mt-5 text-center text-xs text-[#191919]/50">Private system for COMO M D General Trading LLC employees.</p>
      </div>
    </main>
  );
}

export function Login({ onSignedIn }: { onSignedIn: (me: Me) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { user } = await api<{ user: Me }>('POST', 'auth/login', { email, password });
      onSignedIn(user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in.');
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Staff sign in" intro="Use the email and password given to you by COMO MD.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <ErrorNote>{error}</ErrorNote>
        <Field label="Email">
          <Input type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" disabled={busy || !email || !password} className="w-full">
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
      <div className="mt-5 text-center text-sm">
        <button type="button" onClick={() => setForgot((v) => !v)} aria-expanded={forgot} className="text-[#2F56B4] underline-offset-4 hover:underline">
          Forgot your password?
        </button>
        {forgot && (
          <p className="mt-3 rounded-lg bg-[#F4F3F3] px-3.5 py-3 text-left text-[#191919]/75">
            Ask your administrator for a password reset link. It works once and expires after 24 hours.
          </p>
        )}
      </div>
    </AuthFrame>
  );
}

/** Choose a new password: used from the portal, when an administrator requires it, and from reset links. */
function NewPasswordFields({
  needCurrent,
  busy,
  error,
  onSubmit,
  submitLabel,
}: {
  needCurrent: boolean;
  busy: boolean;
  error: string;
  onSubmit: (current: string, password: string) => void;
  submitLabel: string;
}) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const mismatch = confirm !== '' && confirm !== password;
  const ready = password.length >= 10 && password === confirm && (!needCurrent || current !== '');

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSubmit(current, password);
      }}
      className="space-y-4"
      noValidate
    >
      <ErrorNote>{error}</ErrorNote>
      {needCurrent && (
        <Field label="Current password">
          <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
      )}
      <Field label="New password" hint="At least 10 characters. Do not include your email name.">
        <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label="Repeat new password" error={mismatch ? 'The passwords do not match.' : undefined}>
        <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      <Button type="submit" disabled={busy || !ready} className="w-full sm:w-auto">
        {busy ? 'Saving…' : submitLabel}
      </Button>
    </form>
  );
}

export function ChangePassword({ forced, onDone }: { forced?: boolean; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function save(current: string, password: string) {
    setBusy(true);
    setError('');
    try {
      await api('POST', 'auth/change-password', { current, password });
      setSaved(true);
      onDone?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the password.');
    } finally {
      setBusy(false);
    }
  }

  if (saved && !forced) return <p role="status" className="rounded-lg bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">Password changed. Your other sessions were signed out.</p>;
  return <NewPasswordFields needCurrent busy={busy} error={error} onSubmit={save} submitLabel="Change password" />;
}

export function ResetPage() {
  const { navigate } = useRouter();
  const token = typeof window === 'undefined' ? '' : (new URLSearchParams(window.location.search).get('token') ?? '');
  const [name, setName] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    api<{ fullName: string }>('GET', `auth/reset-info?token=${encodeURIComponent(token)}`)
      .then((r) => setName(r.fullName))
      .catch((e) => setProblem(e instanceof ApiError ? e.message : 'This link is not valid.'));
  }, [token]);

  async function save(_current: string, password: string) {
    setBusy(true);
    setError('');
    try {
      await api('POST', 'auth/reset', { token, password });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not set the password.');
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <AuthFrame title="Password saved" intro="You can now sign in with your new password.">
        <Button onClick={() => navigate('/staff')} className="w-full">
          Go to sign in
        </Button>
      </AuthFrame>
    );
  if (problem)
    return (
      <AuthFrame title="Link not valid">
        <ErrorNote>{problem}</ErrorNote>
      </AuthFrame>
    );
  if (name === null)
    return (
      <AuthFrame title="Set your password">
        <Spinner />
      </AuthFrame>
    );
  return (
    <AuthFrame title="Set your password" intro={`Welcome, ${name}. Choose a password to use from now on.`}>
      <NewPasswordFields needCurrent={false} busy={busy} error={error} onSubmit={save} submitLabel="Save password" />
    </AuthFrame>
  );
}
