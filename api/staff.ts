import { currentUser, type User } from './_lib/auth.js';
import { HttpError, requireSameOrigin, send, type Req, type Res } from './_lib/http.js';
import * as admin from './_lib/routes-admin.js';
import * as auth from './_lib/routes-auth.js';

type Handler = (req: Req, res: Res, user: User, ...params: string[]) => unknown | Promise<unknown>;
type Route = { method: string; pattern: RegExp; handler: Handler; access: 'public' | 'user' | 'passwordOk' };

// 'public' = no session needed. 'passwordOk' = signed in, even if a new password is still required.
// 'user' = signed in and the password is already set. Admin handlers also check their own permission.
const routes: Route[] = [
  { method: 'POST', pattern: /^auth\/login$/, handler: auth.login as Handler, access: 'public' },
  { method: 'POST', pattern: /^auth\/reset$/, handler: auth.resetWithToken as Handler, access: 'public' },
  { method: 'GET', pattern: /^auth\/reset-info$/, handler: auth.resetInfo as Handler, access: 'public' },
  { method: 'POST', pattern: /^auth\/logout$/, handler: auth.logout, access: 'passwordOk' },
  { method: 'GET', pattern: /^auth\/me$/, handler: auth.me, access: 'passwordOk' },
  { method: 'POST', pattern: /^auth\/change-password$/, handler: auth.changePassword, access: 'passwordOk' },

  { method: 'GET', pattern: /^admin\/employees$/, handler: admin.listEmployees, access: 'user' },
  { method: 'POST', pattern: /^admin\/employees$/, handler: admin.createEmployee, access: 'user' },
  { method: 'PATCH', pattern: /^admin\/employees\/([^/]+)$/, handler: admin.updateEmployee, access: 'user' },
  { method: 'DELETE', pattern: /^admin\/employees\/([^/]+)$/, handler: admin.deleteEmployee, access: 'user' },
  { method: 'POST', pattern: /^admin\/employees\/([^/]+)\/reset-link$/, handler: admin.resetLink, access: 'user' },
  { method: 'GET', pattern: /^admin\/roles$/, handler: admin.listRoles, access: 'user' },
  { method: 'PUT', pattern: /^admin\/roles\/([^/]+)$/, handler: admin.setRolePermissions, access: 'user' },
  { method: 'GET', pattern: /^admin\/activity$/, handler: admin.loginActivity, access: 'user' },
  { method: 'GET', pattern: /^admin\/audit$/, handler: admin.auditLog, access: 'user' },
  { method: 'GET', pattern: /^admin\/analytics$/, handler: admin.analytics, access: 'user' },
];

export default async function handler(req: Req, res: Res) {
  try {
    requireSameOrigin(req);
    // The rewrite in vercel.json sends every /api/staff/* URL here; the real path is read from the URL itself.
    const path = new URL(req.url ?? '', 'http://x').pathname.replace(/^\/api\/staff\/?/, '').replace(/\/+$/, '');
    const method = req.method ?? 'GET';

    let matched: { route: Route; params: string[] } | undefined;
    let pathKnown = false;
    for (const route of routes) {
      const m = path.match(route.pattern);
      if (!m) continue;
      pathKnown = true;
      if (route.method === method) matched = { route, params: m.slice(1) };
    }
    if (!matched) throw new HttpError(pathKnown ? 405 : 404, (pathKnown ? 'Method not allowed.' : 'Not found.'));

    const { route, params } = matched;
    let user: User | null = null;
    if (route.access !== 'public') {
      user = await currentUser(req);
      if (!user) throw new HttpError(401, 'Please sign in.');
      if (route.access === 'user' && user.mustChangePassword) throw new HttpError(403, 'Set a new password first.');
    }

    return send(res, 200, await route.handler(req, res, user as User, ...params));
  } catch (err) {
    if (err instanceof HttpError) return send(res, err.status, { error: err.message });
    console.error('staff api error', err);
    return send(res, 500, { error: 'Something went wrong. Please try again.' });
  }
}
