import { createHash } from 'node:crypto';
import { dbSecret, q } from './_lib/db.js';
import { clientIp, describeUA, userAgent, type Req, type Res } from './_lib/http.js';

// Privacy: no cookie, no IP address stored. The "visitor" is a hash of IP + browser + day + a server secret,
// so the same person on two different days looks like two different visitors and cannot be tracked over time.
const BOT = /bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|curl|wget|python|node-fetch|axios|facebookexternalhit/i;
const PATH = /^\/[a-z0-9/_-]{0,100}$/;

function sourceOf(ref: unknown, host: string) {
  if (typeof ref !== 'string' || !ref) return 'Direct';
  try {
    const h = new URL(ref).hostname.replace(/^www\./, '');
    return h === host.replace(/^www\./, '').split(':')[0] ? 'Direct' : h.slice(0, 80);
  } catch {
    return 'Direct';
  }
}

export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();

  try {
    const ua = userAgent(req);
    const origin = String(req.headers.origin || '');
    const host = String(req.headers.host || '');
    if (!ua || BOT.test(ua) || (origin && new URL(origin).host !== host)) return res.status(204).end();

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const path = typeof body?.path === 'string' ? body.path.split(/[?#]/)[0].replace(/(.)\/+$/, '$1') : '';
    if (!PATH.test(path) || path.startsWith('/staff') || path.startsWith('/api')) return res.status(204).end();

    const [{ day }] = await q(`select (now() at time zone 'Asia/Dubai')::date::text as day`);
    const visitor = createHash('sha256')
      .update(`${dbSecret}|${day}|${clientIp(req)}|${ua}`)
      .digest('hex')
      .slice(0, 16);
    const country = String(req.headers['x-vercel-ip-country'] || '').toUpperCase();

    await q(`insert into page_hits (day, path, source, country, device, visitor) values ($1, $2, $3, $4, $5, $6)`, [
      day,
      path,
      sourceOf(body?.ref, host),
      /^[A-Z]{2}$/.test(country) ? country : null,
      describeUA(ua).device,
      visitor,
    ]);
  } catch (err) {
    // analytics must never break the website, but failures should be visible in the function logs
    console.error('hit failed', err);
  }
  return res.status(204).end();
}
