import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from './api';
import { Card, ErrorNote, Select, Spinner } from './ui';

type Count = { name: string; visitors: number; views: number };
type Data = {
  days: number;
  totals: { visitors: number; views: number };
  daily: { day: string; visitors: number; views: number }[];
  monthly: { month: string; visitors: number; views: number }[];
  countries: Count[];
  sources: Count[];
  pages: Count[];
  devices: Count[];
};

const n = (v: number) => v.toLocaleString('en-GB');
const regions = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
const countryName = (code: string) => (code === 'Unknown' ? 'Unknown' : (regions?.of(code) ?? code));

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-medium uppercase tracking-wider text-[#191919]/50">{label}</p>
      <p className="mt-2 font-serif text-4xl font-normal tabular-nums">{value}</p>
      {note && <p className="mt-1 text-xs text-[#191919]/50">{note}</p>}
    </Card>
  );
}

/** Bar chart drawn with plain SVG. Light bar = page views, dark bar = visitors. */
function Bars({ items, label }: { items: { key: string; short: string; visitors: number; views: number }[]; label: string }) {
  const max = Math.max(1, ...items.map((i) => i.views));
  const W = 720;
  const H = 200;
  const gap = items.length > 40 ? 1 : 3;
  const bw = (W - gap * (items.length - 1)) / items.length;
  const step = Math.ceil(items.length / 8);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label={label} className="w-full">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1="0" x2={W} y1={H - H * f} y2={H - H * f} stroke="#E5E7EB" strokeWidth="1" />
        ))}
        {items.map((i, idx) => {
          const x = idx * (bw + gap);
          const hv = (i.views / max) * H;
          const hu = (i.visitors / max) * H;
          return (
            <g key={i.key}>
              <title>{`${i.key}: ${i.views} views, ${i.visitors} visitors`}</title>
              <rect x={x} y={H - hv} width={bw} height={Math.max(hv, i.views ? 1.5 : 0)} rx="1.5" fill="#C7D2EC" />
              <rect x={x} y={H - hu} width={bw} height={Math.max(hu, i.visitors ? 1.5 : 0)} rx="1.5" fill="#2F56B4" />
              {idx % step === 0 && (
                <text x={x + bw / 2} y={H + 16} textAnchor="middle" fontSize="11" fill="#6B7280">
                  {i.short}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex gap-4 text-xs text-[#191919]/60">
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-sm bg-[#2F56B4]" /> Visitors
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="h-2.5 w-2.5 rounded-sm bg-[#C7D2EC]" /> Page views
        </span>
      </figcaption>
    </figure>
  );
}

function Ranking({ title, rows, name = (s: string) => s }: { title: string; rows: Count[]; name?: (s: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.views));
  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-[#191919]/50">No data yet.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {rows.map((r) => (
            <li key={r.name}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate">{name(r.name)}</span>
                <span className="shrink-0 tabular-nums text-[#191919]/65">
                  {n(r.views)} <span className="text-xs text-[#191919]/40">views</span>
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#F4F3F3]">
                <div className="h-full rounded-full bg-[#2F56B4]" style={{ width: `${(r.views / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function Analytics() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    api<Data>('GET', `admin/analytics?days=${days}`)
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load analytics.'));
  }, [days]);

  const daily = useMemo(
    () => (data?.daily ?? []).map((d) => ({ key: d.day, short: d.day.slice(5).replace('-', '/'), visitors: d.visitors, views: d.views })),
    [data],
  );
  const monthly = useMemo(
    () =>
      (data?.monthly ?? []).map((m) => ({
        key: m.month,
        short: new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }),
        visitors: m.visitors,
        views: m.views,
      })),
    [data],
  );

  return (
    <section aria-labelledby="an-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="an-title" className="font-serif text-3xl font-normal tracking-tight">
            Website analytics
          </h2>
          <p className="mt-1 text-sm text-[#191919]/60">Public website traffic. No cookies and no IP addresses are stored. Countries are estimated.</p>
        </div>
        <div className="w-44">
          <Select aria-label="Time range" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 12 months</option>
          </Select>
        </div>
      </div>

      <div className="mt-4">
        <ErrorNote>{error}</ErrorNote>
      </div>
      {!data ? (
        !error && <Spinner />
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Visitors" value={n(data.totals.visitors)} note="Counted once per person per day" />
            <Stat label="Page views" value={n(data.totals.views)} />
            <Stat label="Pages per visit" value={data.totals.visitors ? (data.totals.views / data.totals.visitors).toFixed(1) : '—'} />
          </div>

          <Card className="p-5">
            <h3 className="text-sm font-semibold">Daily traffic</h3>
            <div className="mt-3">
              <Bars items={daily} label={`Daily visitors and page views, last ${data.days} days`} />
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="text-sm font-semibold">Monthly traffic (last 12 months)</h3>
            <div className="mt-3">
              <Bars items={monthly} label="Monthly visitors and page views" />
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Ranking title="Most visited pages" rows={data.pages} />
            <Ranking title="Traffic sources" rows={data.sources} />
            <Ranking title="Visitor countries (estimated)" rows={data.countries} name={countryName} />
            <Ranking title="Device categories" rows={data.devices} />
          </div>
        </div>
      )}
    </section>
  );
}
