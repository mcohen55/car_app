import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, CheckCircle2, ChevronRight, Download, Info, Search, Trash2 } from 'lucide-react';
import { db } from '../db';
import { fmtDuration, fmtValue, tripInsights, type TripSeries } from '../lib/carscanner';
import { useVehicles } from '../state/vehicle';
import { driveSummary, driveWhen, mpgHistory, type MpgHistory } from '../lib/drives';
import { CarScannerImportModal } from '../components/CarScannerImport';
import { ConfirmModal, Empty } from '../components/ui';

/** mm:ss (or h:mm:ss) into the drive. */
const clock = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

// ---------- all drives for the car ----------

/** Fuel economy by month, with the usual and the latest drives side by side. */
function MpgCard({ h }: { h: MpgHistory }) {
  const max = Math.max(...h.months.map((m) => m.mpg));
  const lo = Math.max(0, Math.min(...h.months.map((m) => m.mpg)) * 0.8);
  return (
    <section className="section">
      <div className="group-title">Fuel economy</div>
      <div className="card">
        <div className="row wrap" style={{ gap: 28, marginBottom: 14 }}>
          <div className="stack" style={{ gap: 2 }}><span className="stat-label">Your usual</span><span className="stat-value">{h.usual}<small>mpg</small></span></div>
          {h.recent != null && <div className="stack" style={{ gap: 2 }}><span className="stat-label">Last {h.recentDrives} drives</span><span className="stat-value" style={{ color: h.note ? 'var(--warn)' : undefined }}>{h.recent}<small>mpg</small></span></div>}
        </div>
        {h.note && <div className="banner warn" style={{ marginBottom: 14 }}><AlertTriangle size={18} color="var(--warn)" /><div className="small">{h.note}</div></div>}
        {h.months.length > 1 && (
          <div className="mpg-bars" role="img" aria-label={`Fuel economy by month: ${h.months.map((m) => `${m.label} ${m.mpg} mpg`).join(', ')}`}>
            {h.months.map((m) => (
              <div key={m.key} className="mpg-bar" title={`${m.label}: ${m.mpg} mpg over ${m.miles} miles`}>
                <span className="small num">{m.mpg}</span>
                <i style={{ height: `${Math.max(6, ((m.mpg - lo) / (max - lo || 1)) * 72)}%` }} />
                <span className="small faint">{m.label}</span>
              </div>
            ))}
          </div>
        )}
        <p className="small faint" style={{ margin: '10px 0 0' }}>From drives of a mile or more, weighted by distance.</p>
      </div>
    </section>
  );
}

export function DrivesPage() {
  const { active } = useVehicles();
  const [importing, setImporting] = useState(false);
  const trips = useLiveQuery(() => (active ? db.trips.where('vehicleId').equals(active.id).reverse().sortBy('startedAt') : []), [active?.id]);
  const mpg = useMemo(() => (trips ? mpgHistory(trips) : undefined), [trips]);
  if (!active) return <Navigate to="/" replace />;
  return (
    <>
      <div className="page-head">
        <h1>Drives</h1>
        <button className="btn primary" onClick={() => setImporting(true)}><Download size={16} />Import from Car Scanner</button>
      </div>
      {mpg && <MpgCard h={mpg} />}
      {trips?.length ? (
        <div className="group">
          {trips.map((t) => (
            <Link key={t.id} to={`/car/drives/${t.id}`} className="group-row">
              <span className="stack" style={{ gap: 0, flex: 1, minWidth: 0 }}>
                <span>{driveWhen(t)}</span>
                <span className="small dim">{driveSummary(t)}</span>
              </span>
              {t.source === 'carscanner' && <span className="pill">Car Scanner</span>}
              <ChevronRight size={16} className="chev" />
            </Link>
          ))}
        </div>
      ) : (
        trips && <div className="card"><Empty icon={<Download size={22} />} title="No drives yet"><p className="small dim">Connect on the Drive tab while you drive, or import a recording from Car Scanner.</p></Empty></div>
      )}
      {importing && <CarScannerImportModal vehicle={active} onClose={() => setImporting(false)} />}
    </>
  );
}

// ---------- one drive ----------

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const COLORS = ['#e8620c', '#0063cc', '#248a3d', '#8e44ad', '#b25f00', '#d70015', '#00838f', '#5f6b7a'];

function Chart({ s, grid, color, cursor, setCursor, showAxis }: { s: TripSeries; grid: number[]; color: string; cursor?: number; setCursor: (i?: number) => void; showAxis: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const H = 96;
  const n = grid.length;
  const pad = (s.max - s.min) * 0.08 || Math.max(1, Math.abs(s.max) * 0.05);
  const lo = s.min - pad;
  const hi = s.max + pad;
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * w : 0);
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;

  const { line, area } = useMemo(() => {
    if (!w) return { line: '', area: '' };
    let line = '';
    let area = '';
    let run: [number, number][] = [];
    let gap = 0;
    const flush = () => {
      if (run.length) {
        line += run.map(([a, b], j) => `${j ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join('');
        area += `M${run[0][0].toFixed(1)},${H}` + run.map(([a, b]) => `L${a.toFixed(1)},${b.toFixed(1)}`).join('') + `L${run[run.length - 1][0].toFixed(1)},${H}Z`;
      }
      run = [];
    };
    for (let i = 0; i < n; i++) {
      const v = s.v[i];
      if (v == null) {
        // Short gaps (a sensor polled less often) are joined; long ones break the line.
        if (++gap > Math.max(6, n * 0.03)) flush();
        continue;
      }
      gap = 0;
      run.push([x(i), y(v)]);
    }
    flush();
    return { line, area };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, s, n]);

  // Nearest reading to the cursor, so a sparsely polled sensor still shows a value.
  const at = useMemo(() => {
    if (cursor == null) return undefined;
    for (let d = 0; d < n; d++) {
      const a = s.v[cursor - d];
      if (a != null) return a;
      const b = s.v[cursor + d];
      if (b != null) return b;
    }
    return undefined;
  }, [cursor, s, n]);

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setCursor(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))));
  };
  const ticks = useMemo(() => {
    const dur = grid[n - 1] || 1;
    const stepMin = [1, 2, 5, 10, 15, 30, 60, 120].find((m) => dur / 60 / m <= 6) ?? 240;
    const out: number[] = [];
    for (let t = 0; t <= dur; t += stepMin * 60) out.push(t);
    return out;
  }, [grid, n]);

  return (
    <div className="chart">
      <div className="chart-head">
        <span className="chart-dot" style={{ background: color }} />
        <span className="chart-name">{s.label}</span>
        <span className="chart-now num">
          {fmtValue(at ?? s.avg, s.unit)}
          <small>{s.unit}{at == null ? ' avg' : ''}</small>
        </span>
      </div>
      <div ref={ref} className="chart-plot" onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => e.pointerType === 'mouse' && setCursor(undefined)}>
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label={`${s.label}: from ${fmtValue(s.min, s.unit)} to ${fmtValue(s.max, s.unit)} ${s.unit}, average ${fmtValue(s.avg, s.unit)}`}>
            <path d={area} fill={color} opacity={0.1} />
            <path d={line} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
            {cursor != null && <line x1={x(cursor)} x2={x(cursor)} y1={0} y2={H} stroke="var(--text-faint)" strokeWidth={1} strokeDasharray="3 3" />}
            {cursor != null && at != null && <circle cx={x(cursor)} cy={y(at)} r={3.5} fill={color} stroke="var(--bg-elev)" strokeWidth={1.5} />}
          </svg>
        )}
      </div>
      <div className="chart-foot small faint num">
        <span>Low {fmtValue(s.min, s.unit)}</span>
        <span>Avg {fmtValue(s.avg, s.unit)}</span>
        <span>High {fmtValue(s.max, s.unit)}</span>
      </div>
      {showAxis && w > 0 && (
        <div className="chart-axis small faint num" aria-hidden="true">
          {ticks.map((t) => <span key={t} style={{ left: `${(t / (grid[n - 1] || 1)) * 100}%` }}>{clock(t)}</span>)}
        </div>
      )}
    </div>
  );
}

/** The drive's path from GPS, drawn on its own (no map tiles), with the graph cursor shown as a dot. */
function Route({ lat, lon, cursor }: { lat: TripSeries; lon: TripSeries; cursor?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const pts = useMemo(() => {
    const out: { i: number; la: number; lo: number }[] = [];
    for (let i = 0; i < lat.v.length; i++) {
      const la = lat.v[i];
      const lo = lon.v[i];
      if (la != null && lo != null) out.push({ i, la, lo });
    }
    return out;
  }, [lat, lon]);
  if (pts.length < 2) return null;
  const k = Math.cos(((lat.min + lat.max) / 2) * (Math.PI / 180)); // shrink longitude away from the equator
  const spanX = Math.max((lon.max - lon.min) * k, 1e-5);
  const spanY = Math.max(lat.max - lat.min, 1e-5);
  const H = Math.max(140, Math.min(280, w ? (w * spanY) / spanX : 200));
  const pad = 12;
  const scale = Math.min((w - pad * 2) / spanX, (H - pad * 2) / spanY);
  const ox = (w - spanX * scale) / 2;
  const oy = (H - spanY * scale) / 2;
  const px = (lo: number) => ox + (lo - lon.min) * k * scale;
  const py = (la: number) => H - oy - (la - lat.min) * scale;
  const d = pts.map((p, j) => `${j ? 'L' : 'M'}${px(p.lo).toFixed(1)},${py(p.la).toFixed(1)}`).join('');
  const near = cursor == null ? undefined : pts.reduce((b, p) => (Math.abs(p.i - cursor) < Math.abs(b.i - cursor) ? p : b), pts[0]);
  const a = pts[0];
  const z = pts[pts.length - 1];
  return (
    <div ref={ref} className="card route">
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label="Route of this drive">
          <path d={d} fill="none" stroke="var(--accent)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={px(a.lo)} cy={py(a.la)} r={5} fill="var(--ok)" stroke="var(--bg-elev)" strokeWidth={2} />
          <circle cx={px(z.lo)} cy={py(z.la)} r={5} fill="var(--bad)" stroke="var(--bg-elev)" strokeWidth={2} />
          {near && <circle cx={px(near.lo)} cy={py(near.la)} r={6} fill="var(--text)" stroke="var(--bg-elev)" strokeWidth={2} />}
        </svg>
      )}
      <div className="row small faint" style={{ gap: 14 }}><span><i className="route-key" style={{ background: 'var(--ok)' }} />Start</span><span><i className="route-key" style={{ background: 'var(--bad)' }} />End</span>{cursor != null && <span><i className="route-key" style={{ background: 'var(--text)' }} />Graph cursor</span>}</div>
    </div>
  );
}

const INSIGHT_ICON = { ok: <CheckCircle2 size={18} color="var(--ok)" />, warn: <AlertTriangle size={18} color="var(--warn)" />, bad: <AlertTriangle size={18} color="var(--bad)" /> };

export function DriveView() {
  const { id } = useParams();
  const nav = useNavigate();
  const trip = useLiveQuery(() => db.trips.get(Number(id)), [id]);
  const [picked, setPicked] = useState<string[]>();
  const [cursor, setCursor] = useState<number>();
  const [filter, setFilter] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const rec = trip?.recording;
  const graphable = useMemo(() => (rec?.series ?? []).filter((s) => s.n > 1 && s.max !== s.min && !/^(latitude|longitude)$/i.test(s.label)), [rec]);
  const shown = picked ?? graphable.slice(0, 4).map((s) => s.key);
  const notes = useMemo(() => tripInsights(rec, trip?.durationSec), [rec, trip?.durationSec]);
  const lat = rec?.series.find((s) => /^latitude$/i.test(s.label));
  const lon = rec?.series.find((s) => /^longitude$/i.test(s.label));

  if (trip === undefined) return null;
  if (trip === null || !trip) return <Navigate to="/car/drives" replace />;

  const toggle = (k: string) => setPicked(shown.includes(k) ? shown.filter((x) => x !== k) : [...shown, k]);
  const tiles: [string, string][] = [
    ['Miles', trip.miles.toFixed(1)],
    ['Time', trip.durationSec ? fmtDuration(trip.durationSec) : fmtDuration((new Date(trip.endedAt).getTime() - new Date(trip.startedAt).getTime()) / 1000)],
    ...(trip.avgMpg ? [['MPG', String(trip.avgMpg)] as [string, string]] : []),
    ...(trip.avgMph ? [['Avg speed', `${Math.round(trip.avgMph)} mph`] as [string, string]] : []),
    ...(trip.maxMph ? [['Top speed', `${trip.maxMph} mph`] as [string, string]] : []),
    ...(trip.maxRpm ? [['Max RPM', trip.maxRpm.toLocaleString('en-US')] as [string, string]] : []),
    ...(trip.idleSec != null ? [['Idling', fmtDuration(trip.idleSec)] as [string, string]] : []),
    ...(trip.maxCoolantF ? [['Hottest coolant', `${trip.maxCoolantF}°F`] as [string, string]] : []),
  ];
  const q = filter.trim().toLowerCase();
  const table = (rec?.series ?? []).filter((s) => !/^(latitude|longitude)$/i.test(s.label) && (!q || s.label.toLowerCase().includes(q)));
  const charts = shown.map((k) => graphable.find((s) => s.key === k)).filter((s): s is TripSeries => !!s);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Drive</h1>
          <p className="dim">{driveWhen(trip, true)}{trip.source === 'carscanner' ? ' · from Car Scanner' : rec ? ' · recorded in WrenchRookie' : ''}</p>
        </div>
        <button className="btn ghost danger sm" onClick={() => setConfirmDelete(true)}><Trash2 size={15} />Delete</button>
      </div>

      <div className="tiles drive-tiles">
        {tiles.map(([k, v]) => <div key={k} className="tile"><span className="stat-label">{k}</span><span className="tile-value">{v}</span></div>)}
      </div>

      {rec ? (
        <>
          <section className="section">
            <div className="group-title">Worth a look</div>
            <div className="group">
              {notes.map((n) => (
                <div key={n.title} className="group-row" style={{ alignItems: 'flex-start' }}>
                  <span style={{ marginTop: 2 }}>{INSIGHT_ICON[n.level]}</span>
                  <span className="stack" style={{ gap: 2 }}><b>{n.title}</b><span className="small dim">{n.detail}</span></span>
                </div>
              ))}
            </div>
          </section>

          <section className="section">
            <div className="group-title">Graphs<span className="small faint" style={{ fontWeight: 400 }}>{cursor != null ? `At ${clock(rec.grid[cursor])} into the drive` : 'Touch a graph to read values'}</span></div>
            <div className="chip-row" role="group" aria-label="Sensors to graph">
              {graphable.map((s) => (
                <button key={s.key} className={`chip ${shown.includes(s.key) ? 'on' : ''}`} aria-pressed={shown.includes(s.key)} onClick={() => toggle(s.key)}>{s.label}</button>
              ))}
            </div>
            {lat && lon && <Route lat={lat} lon={lon} cursor={cursor} />}
            <div className="card charts">
              {charts.length ? charts.map((s, i) => <Chart key={s.key} s={s} grid={rec.grid} color={COLORS[graphable.indexOf(s) % COLORS.length]} cursor={cursor} setCursor={setCursor} showAxis={i === charts.length - 1} />) : <p className="small dim">Pick a sensor above to graph it.</p>}
            </div>
          </section>

          <section className="section">
            <div className="group-title">All sensors<span className="small faint" style={{ fontWeight: 400 }}>{table.length} recorded</span></div>
            {table.length > 8 && (
              <div style={{ position: 'relative' }}>
                <Search size={16} className="faint" style={{ position: 'absolute', left: 12, top: 12 }} />
                <input className="input" style={{ paddingLeft: 36 }} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a sensor" />
              </div>
            )}
            <div className="card sensor-table-wrap">
              <table className="sensor-table num">
                <thead><tr><th>Sensor</th><th>Low</th><th>Avg</th><th>High</th></tr></thead>
                <tbody>
                  {table.map((s) => (
                    <tr key={s.key} onClick={() => graphable.includes(s) && !shown.includes(s.key) && toggle(s.key)} className={graphable.includes(s) ? 'clickable' : ''}>
                      <td>{s.label}{s.unit && <span className="faint"> {s.unit}</span>}</td>
                      <td>{fmtValue(s.min, s.unit)}</td>
                      <td>{fmtValue(s.avg, s.unit)}</td>
                      <td>{fmtValue(s.max, s.unit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <div className="banner"><Info size={18} /><div className="small">This drive was recorded before version 1.5.0, which kept the totals only. Drives recorded now, and drives imported from Car Scanner, keep every sensor with graphs.</div></div>
      )}

      {confirmDelete && (
        <ConfirmModal
          title="Delete this drive?"
          body="It's removed from this car on all your devices."
          confirmLabel="Delete"
          onConfirm={async () => {
            await db.trips.delete(trip.id);
            nav('/car/drives', { replace: true });
          }}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}
