import type { VercelRequest, VercelResponse } from '@vercel/node';

export type Req = VercelRequest;
export type Res = VercelResponse;

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function clientIp(req: Req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket?.remoteAddress || '';
}

export const userAgent = (req: Req) => String(req.headers['user-agent'] || '').slice(0, 300);

/** Short, human-readable browser and device description from a User-Agent string. */
export function describeUA(ua: string) {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\/|CriOS\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Other';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /iPhone|iPad|iPod/.test(ua)
      ? 'iOS'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Unknown OS';
  const device = /iPad|Tablet/.test(ua) ? 'Tablet' : /Mobi|iPhone|Android/.test(ua) ? 'Mobile' : 'Desktop';
  return { browser: `${browser} on ${os}`, device };
}

export function send(res: Res, status: number, body?: unknown) {
  res.setHeader('Cache-Control', 'no-store');
  if (body === undefined) return res.status(status).end();
  return res.status(status).json(body);
}

/** Request body as an object (Vercel parses JSON for us). */
export function bodyOf(req: Req): Record<string, unknown> {
  const b = req.body;
  if (b && typeof b === 'object' && !Array.isArray(b)) return b as Record<string, unknown>;
  throw new HttpError(400, 'Send a JSON body.');
}

/** Blocks cross-site form posts: state-changing requests must come from this site's own pages. */
export function requireSameOrigin(req: Req) {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const origin = String(req.headers.origin || '');
  let host = '';
  try {
    host = new URL(origin).host;
  } catch {
    /* empty or invalid origin */
  }
  if (!host || host !== String(req.headers.host)) throw new HttpError(403, 'Request blocked.');
}

export const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function requireStr(v: unknown, label: string, min: number, max: number) {
  const s = str(v, max + 1);
  if (s.length < min || s.length > max) throw new HttpError(400, `${label} must be ${min}–${max} characters.`);
  return s;
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
