export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Calls the staff API. Throws ApiError with the server's plain-English message on failure. */
export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/staff/${path}`, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Something went wrong. Please try again.');
  return data as T;
}

export type Role = { key: string; name: string; rank: number };

export type Me = {
  id: string;
  employeeNo: string;
  fullName: string;
  email: string;
  department: string;
  jobTitle: string;
  role: Role;
  permissions: string[];
  mustChangePassword: boolean;
};

export type Employee = {
  id: string;
  employeeNo: string;
  fullName: string;
  email: string;
  department: string;
  jobTitle: string;
  role: Role;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
};

export const can = (me: Me, permission: string) => me.permissions.includes(permission);
export const hasAdminAccess = (me: Me) =>
  ['employees.view', 'activity.view', 'audit.view', 'analytics.view'].some((p) => can(me, p));

/** Super admins manage everyone; everyone else only roles ranked below their own (the server enforces this too). */
export const canManage = (me: Me, rank: number) => me.role.rank >= 4 || rank < me.role.rank;

const dubai = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', ...opts });
const dateTime = dubai({ day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dateOnly = dubai({ day: '2-digit', month: 'short', year: 'numeric' });

export const fmtDateTime = (iso?: string | null) => (iso ? dateTime.format(new Date(iso)) : '—');
export const fmtDate = (iso?: string | null) => (iso ? dateOnly.format(new Date(iso)) : '—');
