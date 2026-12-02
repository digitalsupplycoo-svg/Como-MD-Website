import { useEffect, useState } from 'react';
import { api, ApiError, can, type Me } from './api';
import { Badge, Button, Card, ErrorNote, roleTone, Spinner } from './ui';

type RoleRow = { key: string; name: string; rank: number; permissions: string[] };
type Perm = { key: string; label: string };

export default function Roles({ me }: { me: Me }) {
  const [roles, setRoles] = useState<RoleRow[] | null>(null);
  const [perms, setPerms] = useState<Perm[]>([]);
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const edit = can(me, 'roles.manage');

  const load = () =>
    api<{ roles: RoleRow[]; permissions: Perm[] }>('GET', 'admin/roles')
      .then((r) => {
        setRoles(r.roles);
        setPerms(r.permissions);
        setDraft(Object.fromEntries(r.roles.map((x) => [x.key, x.permissions])));
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load roles.'));
  useEffect(() => {
    load();
  }, []);

  async function save(key: string) {
    setError('');
    setNotice('');
    try {
      await api('PUT', `admin/roles/${key}`, { permissions: draft[key] });
      setNotice('Permissions saved. They apply immediately.');
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save.');
    }
  }

  if (!roles) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;

  return (
    <section aria-labelledby="roles-title">
      <h2 id="roles-title" className="font-serif text-3xl font-normal tracking-tight">
        Roles and permissions
      </h2>
      <p className="mt-1 text-sm text-[#191919]/60">
        {edit ? 'Choose what each role can do.' : 'What each role can do.'} A role can only manage accounts ranked below it. Super Admin always has every permission.
      </p>
      <div className="mt-4 space-y-3">
        <ErrorNote>{error}</ErrorNote>
        {notice && (
          <p role="status" className="rounded-lg bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            {notice}
          </p>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {roles.map((r) => {
          const locked = r.key === 'super_admin';
          const dirty = JSON.stringify([...draft[r.key]].sort()) !== JSON.stringify([...r.permissions].sort());
          return (
            <Card key={r.key} className="p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-medium">
                  <Badge tone={roleTone(r.key)}>{r.name}</Badge>
                </h3>
                {edit && !locked && (
                  <Button small disabled={!dirty} onClick={() => save(r.key)}>
                    Save
                  </Button>
                )}
              </div>
              <fieldset className="mt-4 space-y-2.5" disabled={!edit || locked}>
                <legend className="sr-only">Permissions for {r.name}</legend>
                {perms.map((p) => (
                  <label key={p.key} className="flex items-start gap-2.5 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 rounded border-gray-300 accent-[#191919]"
                      checked={draft[r.key]?.includes(p.key) ?? false}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          [r.key]: e.target.checked ? [...d[r.key], p.key] : d[r.key].filter((k) => k !== p.key),
                        }))
                      }
                    />
                    <span className={locked || !edit ? 'text-[#191919]/70' : ''}>{p.label}</span>
                  </label>
                ))}
              </fieldset>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
