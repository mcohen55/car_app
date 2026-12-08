import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle, ArrowLeft, BookOpen, Check, CheckCircle2, ChevronRight, CircleDollarSign, Clock, ExternalLink, Hammer,
  Info, Lightbulb, Loader2, Stethoscope, Package, PlayCircle, RefreshCw, Search, ShieldAlert, Sparkles, Store, Trash2, Wrench,
} from 'lucide-react';
import { db, type SavedDiagnosis, type SavedGuide, type Vehicle } from '../db';
import { useVehicles, vehicleTitle } from '../state/vehicle';
import { useDueList } from '../state/useDue';
import { Empty, Modal, fmtDate } from '../components/ui';
import {
  RATING, findExcerpts, fmtDollars, fmtMinutes, requestGuide, topicFromParams, topicKey,
  type DiyRating, type Excerpt, type Guide, type GuideSource,
} from '../lib/guide';
import { pageImageUrl, preparePageImages, youtubeId } from '../lib/pageImages';
import { manualForVehicle, searchManual, type SearchHit } from '../lib/manual';
import { DTC_LIBRARY } from '../data/dtcCodes';
import type { Manual } from '../db';
import { LIKELIHOOD } from '../lib/diagnose';
import './guides.css';
import './diagnose.css';

async function manualUids(ex: Excerpt[]): Promise<Record<number, string>> {
  const out: Record<number, string> = {};
  for (const e of ex) {
    const uid = e.manualId ? (await db.manuals.get(e.manualId))?.uid : undefined;
    if (uid) out[e.page] = uid;
  }
  return out;
}

/** A picture of one manual page; tap to see it full size. Shows nothing if no device has drawn it yet. */
function ManualFigure({ manual, page, label, onZoom }: { manual?: Manual; page: number; label?: string; onZoom: (url: string, page: number) => void }) {
  const [url, setUrl] = useState<string | null>();
  useEffect(() => {
    let live = true;
    if (manual) void pageImageUrl(manual, page).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [manual, page]);
  if (!manual || url === null) return null;
  return (
    <button className="figure" onClick={() => url && onZoom(url, page)} disabled={!url} aria-label={`Show manual page ${label ?? page} full size`}>
      {url ? <img src={url} alt={`Manual page ${label ?? page}`} loading="lazy" onError={() => setUrl(null)} /> : <span className="figure-loading"><Loader2 size={18} className="spin" /></span>}
      <span className="figure-cap"><BookOpen size={11} />Manual p. {label ?? page}</span>
    </button>
  );
}

function Zoom({ url, page, onClose, onOpenManual }: { url: string; page: number; onClose: () => void; onOpenManual: () => void }) {
  return (
    <Modal wide title={`Manual page ${page}`} onClose={onClose} footer={<><button className="btn ghost" onClick={onOpenManual}><BookOpen size={15} />Open in manual</button><button className="btn primary" onClick={onClose}>Done</button></>}>
      <div className="zoom-wrap"><img src={url} alt={`Manual page ${page}`} /></div>
    </Modal>
  );
}

// ---------- small pieces ----------

function Wrenches({ rating, size = 16 }: { rating: DiyRating; size?: number }) {
  const n = RATING[rating].wrenches;
  return (
    <span className="wrenches" aria-hidden>
      {[1, 2, 3, 4].map((i) => <Wrench key={i} size={size} className={i <= n ? 'on' : ''} />)}
    </span>
  );
}

export function RatingPill({ rating }: { rating: DiyRating }) {
  const r = RATING[rating];
  return <span className={`pill ${r.tone}`} title={r.blurb}><Wrenches rating={rating} size={12} />{r.label}</span>;
}

function Meter({ label, value, hint }: { label: string; value: number; hint: string }) {
  const v = Math.min(5, Math.max(1, Math.round(value)));
  const tone = v >= 5 ? 'bad' : v >= 4 ? 'warn' : '';
  return (
    <div className="meter" title={hint}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="small dim">{label}</span>
        <span className="small faint">{v} of 5</span>
      </div>
      <div className={`segs ${tone}`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= v ? 'on' : ''} />)}</div>
    </div>
  );
}

function Fact({ icon, label, value, sub }: { icon: ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="fact">
      <div className="fact-icon">{icon}</div>
      <div>
        <div className="stat-label">{label}</div>
        <div className="fact-value">{value}</div>
        {sub && <div className="small faint">{sub}</div>}
      </div>
    </div>
  );
}

function SourceChip({ src, onManual }: { src?: GuideSource; onManual: (page: number) => void }) {
  if (!src) return null;
  if (src.kind === 'manual')
    return <button className="src-chip" onClick={() => onManual(src.page)}><BookOpen size={12} />Manual p. {src.page}</button>;
  return (
    <a className="src-chip" href={src.url} target="_blank" rel="noreferrer" title={src.title}>
      {src.kind === 'video' ? <PlayCircle size={12} /> : <ExternalLink size={12} />}
      {hostOf(src.url) || src.title}
    </a>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

function List({ items }: { items: string[] }) {
  return <ul className="tight">{items.map((s, i) => <li key={i}>{s}</li>)}</ul>;
}

// ---------- home: ask + saved guides ----------

const SEV_DOT: Record<string, string> = { high: 'overdue', medium: 'soon', low: 'info', unknown: '' };

function codeMatches(q: string): { code: string; title: string; severity: string }[] {
  const t = q.trim().toUpperCase();
  if (!t) return [];
  const words = t.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const out: { code: string; title: string; severity: string }[] = [];
  for (const [code, info] of Object.entries(DTC_LIBRARY)) {
    const title = info.title.toLowerCase();
    if (code.startsWith(t) || (words.length && words.every((w) => title.includes(w)))) out.push({ code, title: info.title, severity: info.severity });
    if (out.length >= 4) break;
  }
  return out;
}

/** One search for everything: saved guides, manual pages and trouble codes. */
export function GuidesHome() {
  const { vehicles, active } = useVehicles();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const due = useDueList(active);
  const lastScan = useLiveQuery(async () => (active ? (await db.scans.where('vehicleId').equals(active.id).reverse().sortBy('date'))[0] : undefined), [active?.id]);
  const guides = useLiveQuery(() => (active ? db.guides.where('vehicleId').equals(active.id).reverse().sortBy('createdAt') : []), [active?.id]);
  const manual = useLiveQuery(() => manualForVehicle(active), [active?.id, active?.manualId]);
  const checks = useLiveQuery(() => (active ? db.diagnoses.where('vehicleId').equals(active.id).reverse().sortBy('createdAt') : []), [active?.id]);
  const [pages, setPages] = useState<SearchHit[]>([]);

  const query = q.trim();
  useEffect(() => {
    if (!manual?.indexed || query.length < 2) return setPages([]);
    let live = true;
    const t = setTimeout(() => void searchManual(manual.id, query, 4).then((h) => live && setPages(h)), 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [manual?.id, manual?.indexed, query]);

  if (vehicles === undefined) return null;
  if (!active) return <Navigate to="/" replace />;

  const codes = lastScan && !lastScan.cleared ? [...new Set([...lastScan.stored, ...lastScan.pending])] : [];
  const dueSoon = (due ?? []).filter((d) => d.state === 'overdue' || d.state === 'soon').slice(0, 3);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const guideHits = query ? (guides ?? []).filter((g) => words.every((w) => `${g.guide.title} ${g.topic.code ?? ''} ${g.topic.text}`.toLowerCase().includes(w))) : guides ?? [];
  const codeHits = codeMatches(query);
  const checkHits = (checks ?? []).filter((c) => !query || words.every((w) => `${c.diagnosis.title} ${c.symptom}`.toLowerCase().includes(w)));
  const checkRow = (c: SavedDiagnosis) => (
    <Link key={c.id} to={`/fix/symptom/${c.id}`} className="group-row">
      <Stethoscope size={17} className="faint" style={{ flex: 'none' }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block' }}>{c.diagnosis.title}</span>
        <span className="row-sub one-line">{c.diagnosis.causes[0] ? `${LIKELIHOOD[c.diagnosis.causes[0].likelihood].label}: ${c.diagnosis.causes[0].name}` : c.symptom}</span>
      </span>
      <ChevronRight size={16} className="chev" />
    </Link>
  );
  const go = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (query) nav(`/fix/new?q=${encodeURIComponent(query)}`);
  };
  const guideRow = (g: SavedGuide) => (
    <Link key={g.id} to={`/fix/${g.id}`} className="group-row">
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block' }}>{g.guide.title}</span>
        <span className="row-sub">{RATING[g.guide.rating].short} · {fmtMinutes(g.guide.time_minutes_low, g.guide.time_minutes_high)}</span>
      </span>
      {g.done.length > 0 && <span className="dim small">{g.done.length} of {g.guide.steps.length}</span>}
      <ChevronRight size={16} className="chev" />
    </Link>
  );

  return (
    <>
      <h1>Fix</h1>
      <form onSubmit={go} className="search-field">
        <Search size={18} />
        <input aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Problem, code or part" maxLength={300} />
      </form>

      {query ? (
        <>
          {guideHits.length > 0 && <section className="section"><div className="group-title">Guides</div><div className="group">{guideHits.slice(0, 5).map(guideRow)}</div></section>}
          {pages.length > 0 && (
            <section className="section">
              <div className="group-title">Manual</div>
              <div className="group">
                {pages.map((h) => (
                  <Link key={h.page} to={`/manual?page=${h.page}`} className="group-row">
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block' }}>{h.title || `Page ${h.label ?? h.page}`}</span>
                      <span className="row-sub one-line">{h.snippet}</span>
                    </span>
                    <span className="dim small">p. {h.label ?? h.page}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {codeHits.length > 0 && (
            <section className="section">
              <div className="group-title">Codes</div>
              <div className="group">
                {codeHits.map((c) => (
                  <Link key={c.code} to={`/fix/new?code=${c.code}`} className="group-row">
                    <i className={`status-dot ${SEV_DOT[c.severity]}`} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block' }}>{c.title}</span>
                      <span className="row-sub mono">{c.code}</span>
                    </span>
                    <ChevronRight size={16} className="chev" />
                  </Link>
                ))}
              </div>
            </section>
          )}
          {checkHits.length > 0 && <section className="section"><div className="group-title">Symptom checks</div><div className="group">{checkHits.slice(0, 5).map(checkRow)}</div></section>}
          <div className="row wrap" style={{ gap: 10 }}>
            <button className="btn lg new-guide" onClick={() => go()}><Sparkles size={18} />New guide for “{query}”</button>
            <Link className="btn lg ghost" to={`/fix/symptom?q=${encodeURIComponent(query)}`}><Stethoscope size={18} />Not sure what’s wrong? Find likely causes</Link>
          </div>
        </>
      ) : (
        <>
          <Link to="/fix/symptom" className="card dx-entry">
            <span className="dx-entry-icon"><Stethoscope size={22} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <b>Hear a noise or feel something off?</b>
              <span className="small dim">Describe it, answer a few quick questions, and see the likely causes for your {active.model}, most likely first.</span>
            </span>
            <ChevronRight size={18} className="chev" />
          </Link>
          {(codes.length > 0 || dueSoon.length > 0) && (
            <section className="section">
              <div className="group-title">{codes.length ? 'Check engine' : 'Due soon'}</div>
              <div className="group">
                {codes.map((c) => (
                  <Link key={c} to={`/fix/new?code=${c}`} className="group-row">
                    <i className={`status-dot ${SEV_DOT[DTC_LIBRARY[c]?.severity ?? 'unknown']}`} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block' }}>{DTC_LIBRARY[c]?.title ?? 'Trouble code'}</span>
                      <span className="row-sub mono">{c}</span>
                    </span>
                    <ChevronRight size={16} className="chev" />
                  </Link>
                ))}
                {dueSoon.map((d) => (
                  <Link key={d.item.id} to={`/fix/new?item=${d.item.id}`} className="group-row">
                    <i className={`status-dot ${d.state}`} />
                    <span style={{ flex: 1 }}>{d.item.name}</span>
                    <ChevronRight size={16} className="chev" />
                  </Link>
                ))}
              </div>
            </section>
          )}
          {checkHits.length > 0 && <section className="section"><div className="group-title">Symptom checks</div><div className="group">{checkHits.slice(0, 5).map(checkRow)}</div></section>}
          {guideHits.length > 0 && <section className="section"><div className="group-title">Guides</div><div className="group">{guideHits.map(guideRow)}</div></section>}
          {!guideHits.length && !codes.length && (
            <section className="section">
              <div className="group-title">Common first fixes</div>
              <div className="chip-row wrap">
                {STARTERS.map((t) => <Link key={t} to={`/fix/new?q=${encodeURIComponent(t)}`} className="chip">{t}</Link>)}
              </div>
            </section>
          )}
          <div className="group">
            <Link to="/diagnostics" className="group-row"><span style={{ flex: 1 }}><span style={{ display: 'block' }}>Trouble codes</span><span className="row-sub">Read the check-engine light{lastScan ? '' : ' with your adapter'}</span></span><ChevronRight size={16} className="chev" /></Link>
            <Link to="/manual" className="group-row"><span style={{ flex: 1 }}><span style={{ display: 'block' }}>Manual</span><span className="row-sub">{manual ? `${manual.pageCount} pages, searchable` : 'Add your car’s manual to search it'}</span></span><ChevronRight size={16} className="chev" /></Link>
          </div>
        </>
      )}
    </>
  );
}

/** Problems new owners most often start with; each opens a new guide. */
const STARTERS = ['Check engine light is on', 'Brakes squeal', 'Battery keeps dying', 'Replace wiper blades', 'Replace cabin air filter'];

// ---------- new guide: confirm, then write ----------

export function GuideStart() {
  const { active } = useVehicles();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const topic = useMemo(() => topicFromParams(params, active), [params, active]);
  const key = topic && topicKey(topic);
  const existing = useLiveQuery(
    async () => (active && key ? ((await db.guides.where('topicKey').equals(key).filter((g) => g.vehicleId === active.id).first()) ?? null) : null),
    [active?.id, key],
  );
  const [excerpts, setExcerpts] = useState<Excerpt[]>();
  const [steps, setSteps] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (active && topic) void findExcerpts(active, topic).then(setExcerpts);
  }, [active, topic]);
  useEffect(() => () => abort.current?.abort(), []);

  if (!active) return <Navigate to="/fix" replace />;
  if (!topic) return <Navigate to="/fix" replace />;
  if (existing === undefined) return null;
  if (existing && !running) return <Navigate to={`/fix/${existing.id}`} replace />;

  const start = async () => {
    setRunning(true);
    setError(undefined);
    setSteps(['Starting']);
    abort.current = new AbortController();
    try {
      const ex = excerpts ?? (await findExcerpts(active, topic));
      const { guide, usage } = await requestGuide(active, topic, ex, (t) => setSteps((s) => [...s, t]), abort.current.signal);
      const id = (await db.guides.add({
        vehicleId: active.id, topicKey: key!, topic, guide, usage, manualPages: ex.map((e) => e.page), manualFor: await manualUids(ex), createdAt: new Date().toISOString(), done: [],
      } as never)) as number;
      // Draw the cited pages while the PDF is here, so the phone can show them too.
      const byManual = new Map<number, number[]>();
      ex.forEach((e) => e.manualId && byManual.set(e.manualId, [...(byManual.get(e.manualId) ?? []), e.page]));
      byManual.forEach((pages, m) => void preparePageImages(m, pages));
      nav(`/fix/${id}`, { replace: true });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message);
      setRunning(false);
    }
  };

  return (
    <>
      <Link to="/fix" className="btn ghost sm back"><ArrowLeft size={15} />Repair guides</Link>
      <div className="card stack start-card" style={{ gap: 16 }}>
        <div>
          <div className="stat-label">{topic.kind === 'code' ? 'Trouble code' : topic.kind === 'maintenance' ? 'Maintenance' : 'Your problem'}</div>
          <h1 style={{ marginTop: 6 }}>{topic.code && <span className="code-chip" style={{ marginRight: 10, verticalAlign: 3 }}>{topic.code}</span>}{topic.kind === 'problem' ? `“${topic.text}”` : topic.text}</h1>
          <p className="dim" style={{ marginTop: 6 }}>{vehicleTitle(active)}{active.engine ? ` · ${active.engine}` : ''} · {active.odometer.toLocaleString('en-US')} mi</p>
        </div>

        {!running && (
          <>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <BookOpen size={18} className="faint" style={{ flex: 'none', marginTop: 2 }} />
              <div className="small">
                {excerpts === undefined ? 'Looking through your manual…' : excerpts.length ? (
                  <>Found <b>{excerpts.length} pages</b> in your manual about this{excerpts.some((e) => e.label) ? ` (${excerpts.filter((e) => e.label).slice(0, 5).map((e) => e.label).join(', ')}${excerpts.filter((e) => e.label).length > 5 ? '…' : ''})` : ''}. The guide is built on these first, then checked against trusted online sources.</>
                ) : (
                  <>No pages in your manual matched, so the guide will rely on online sources. <Link to="/manual">Add a manual</Link> for better guides.</>
                )}
              </div>
            </div>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <Clock size={18} className="faint" style={{ flex: 'none', marginTop: 2 }} />
              <div className="small">Writing takes 1 to 3 minutes and costs about 30¢. It's saved to your account, so opening it again is free.</div>
            </div>
            {error && <div className="banner bad"><AlertTriangle size={18} color="var(--bad)" /><div className="small">{error}</div></div>}
            <div className="row wrap">
              <button className="btn primary lg" onClick={start} disabled={excerpts === undefined}><Sparkles size={17} />{error ? 'Try again' : 'Write my guide'}</button>
              <Link to="/fix" className="btn ghost lg">Cancel</Link>
            </div>
          </>
        )}

        {running && (
          <>
            <ol className="progress-steps">
              {steps.map((s, i) => (
                <li key={i} className={i === steps.length - 1 ? 'now' : 'done'}>
                  {i === steps.length - 1 ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
                  <span>{s}</span>
                </li>
              ))}
            </ol>
            <p className="small faint">You can leave this page open. It usually takes a minute or two.</p>
            <div><button className="btn ghost" onClick={() => { abort.current?.abort(); setRunning(false); }}>Stop</button></div>
          </>
        )}
      </div>
    </>
  );
}

// ---------- a saved guide ----------

export function GuideView() {
  const { id } = useParams();
  const nav = useNavigate();
  const { vehicles } = useVehicles();
  const saved = useLiveQuery(async () => (await db.guides.get(Number(id))) ?? null, [id]);
  const [confirm, setConfirm] = useState<'delete' | 'redo'>();
  const [zoom, setZoom] = useState<{ url: string; page: number }>();
  const manuals = useLiveQuery(() => db.manuals.toArray(), []);
  if (saved === undefined) return null;
  if (!saved) return <div className="card"><Empty icon={<Hammer size={22} />} title="Guide not found"><Link to="/fix" className="btn primary">All guides</Link></Empty></div>;

  const vehicle = vehicles?.find((v) => v.id === saved.vehicleId);
  const g = saved.guide;
  const bySrc = new Map(g.sources.map((s) => [s.id, s]));
  const openManual = (page: number) => nav(`/manual?page=${page}`);
  const manualFor = (page: number) =>
    manuals?.find((m) => m.uid && m.uid === saved.manualFor?.[page]) ?? manuals?.find((m) => m.id === vehicle?.manualId) ?? manuals?.find((m) => m.indexed && m.vehicleId === vehicle?.id);
  const video = g.sources.find((s) => s.kind === 'video' && youtubeId(s.url));
  const videoId = video && youtubeId(video.url);
  const figures = (ids: string[]) => {
    const pages = [...new Set(ids.map((id) => bySrc.get(id)).filter((s) => s?.kind === 'manual' && s.page > 0).map((s) => s!.page))];
    if (!pages.length) return null;
    return (
      <div className="figures">
        {pages.slice(0, 3).map((p) => <ManualFigure key={p} manual={manualFor(p)} page={p} onZoom={(url, page) => setZoom({ url, page })} />)}
      </div>
    );
  };
  const toggle = (i: number) => {
    const done = saved.done.includes(i) ? saved.done.filter((x) => x !== i) : [...saved.done, i];
    void db.guides.update(saved.id, { done });
  };
  const remove = async () => {
    await db.guides.delete(saved.id);
    nav('/fix', { replace: true });
  };
  const redo = async () => {
    const params = saved.topic.kind === 'code' ? `code=${saved.topic.code}` : saved.topic.kind === 'maintenance' ? `item=${saved.topic.itemId}` : `q=${encodeURIComponent(saved.topic.text)}`;
    await db.guides.delete(saved.id);
    nav(`/fix/new?${params}`, { replace: true });
  };

  return (
    <div className="guide">
      <Link to="/fix" className="btn ghost sm back"><ArrowLeft size={15} />Repair guides</Link>
      <header className="stack" style={{ gap: 6 }}>
        <div className="small dim">{vehicle ? vehicleTitle(vehicle) : ''}{saved.topic.code ? ` · ${saved.topic.code}` : ''}</div>
        <h1>{g.title}</h1>
        <p className="dim lead">{g.summary}</p>
      </header>

      {g.rating === 'pro' && (
        <div className="banner bad"><Store size={18} color="var(--bad)" /><div className="small"><b>We recommend a shop for this one.</b> The steps are here so you know what the job involves and what to ask for.</div></div>
      )}

      <section className={`card rating-card tone-${RATING[g.rating].tone}`}>
        <div className="rating-head">
          <Wrenches rating={g.rating} size={22} />
          <div>
            <div className="rating-label">{RATING[g.rating].label}</div>
            <div className="small dim">{RATING[g.rating].blurb}</div>
          </div>
        </div>
        <div className="rating-body">
          <List items={g.rating_reasons} />
          <div className="meters">
            <Meter label="Tools needed" value={g.skill_factors.tools} hint="1 = basic hand tools, 5 = shop equipment" />
            <Meter label="Hard to reach" value={g.skill_factors.access} hint="1 = right there, 5 = major disassembly" />
            <Meter label="Physical effort" value={g.skill_factors.physical} hint="1 = light, 5 = heavy or under the car" />
            <Meter label="Risk if done wrong" value={g.skill_factors.risk} hint="1 = hard to get wrong, 5 = dangerous or expensive" />
          </div>
        </div>
      </section>

      <section className="facts">
        <Fact icon={<Clock size={18} />} label="Time" value={fmtMinutes(g.time_minutes_low, g.time_minutes_high)} sub="for a first-timer" />
        <Fact icon={<Package size={18} />} label="Parts" value={fmtDollars(g.diy_cost_low, g.diy_cost_high)} sub="doing it yourself" />
        <Fact icon={<Store size={18} />} label="At a shop" value={fmtDollars(g.shop_cost_low, g.shop_cost_high)} sub="parts and labor" />
        <Fact icon={<CircleDollarSign size={18} />} label="You could save" value={`$${Math.max(0, g.shop_cost_low - g.diy_cost_high)}–${Math.max(0, g.shop_cost_high - g.diy_cost_low)}`} sub="rough estimate" />
      </section>

      {g.diagnosis_first.length > 0 && (
        <section className="card">
          <div className="card-head"><h2><Search size={17} className="h-icon" />First, make sure this is the problem</h2></div>
          <List items={g.diagnosis_first} />
        </section>
      )}

      <div className="grid grid-2">
        {g.safety.length > 0 && (
          <section className="banner warn stacked">
            <div className="row"><ShieldAlert size={18} color="var(--warn)" /><b>Before you start</b></div>
            <List items={g.safety} />
          </section>
        )}
        {g.stop_and_call_a_pro_if.length > 0 && (
          <section className="banner bad stacked">
            <div className="row"><AlertTriangle size={18} color="var(--bad)" /><b>Stop and call a shop if</b></div>
            <List items={g.stop_and_call_a_pro_if} />
          </section>
        )}
      </div>

      <div className="grid grid-2">
        <section className="card">
          <div className="card-head"><h2><Wrench size={17} className="h-icon" />Tools</h2></div>
          <ul className="kit">
            {g.tools.map((t, i) => (
              <li key={i}>
                <span>{t.name}{t.special && <span className="pill warn tiny">Special tool</span>}</span>
                {t.note && <span className="small faint">{t.note}</span>}
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <div className="card-head"><h2><Package size={17} className="h-icon" />Parts and supplies</h2></div>
          {g.parts.length ? (
            <ul className="kit">
              {g.parts.map((p, i) => (
                <li key={i}>
                  <span>{p.quantity && <b>{p.quantity} × </b>}{p.name}</span>
                  {(p.part_number || p.note) && <span className="small faint">{p.part_number && <span className="mono">{p.part_number}</span>}{p.part_number && p.note ? ' · ' : ''}{p.note}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="small dim">No parts needed.</p>}
        </section>
      </div>

      {g.specs.length > 0 && (
        <section className="card">
          <div className="card-head"><h2>Specs</h2></div>
          <dl className="specs">
            {g.specs.map((s, i) => (
              <div key={i} className="spec">
                <dt>{s.item}</dt>
                <dd className={s.value.length <= 24 ? 'short' : ''}>{s.value}</dd>
                <div className="spec-src"><SourceChip src={bySrc.get(s.source)} onManual={openManual} /></div>
              </div>
            ))}
          </dl>
        </section>
      )}

      {video && videoId && (
        <section className="card">
          <div className="card-head"><h2><PlayCircle size={17} className="h-icon" />Watch it done</h2></div>
          <div className="video">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${videoId}?rel=0`}
              title={video.title}
              loading="lazy"
              allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
          <p className="small faint" style={{ marginTop: 8 }}>{video.title} · {hostOf(video.url)}. Videos may show a different year or trim, so follow the steps below where they differ.</p>
        </section>
      )}

      <section className="stack" style={{ gap: 12 }}>
        <div className="row steps-head">
          <h2>Steps</h2>
          <span className="spacer" />
          <span className="small dim">{saved.done.length} of {g.steps.length} done</span>
        </div>
        <div className="bar"><i style={{ width: `${(saved.done.length / Math.max(1, g.steps.length)) * 100}%` }} /></div>
        <ol className="steps">
          {g.steps.map((s, i) => {
            const done = saved.done.includes(i);
            return (
              <li key={i} className={`card step ${done ? 'done' : ''}`}>
                <button className="step-check" onClick={() => toggle(i)} aria-pressed={done} aria-label={`Step ${i + 1} ${done ? 'done' : 'not done'}`}>
                  {done ? <Check size={18} /> : i + 1}
                </button>
                <div className="step-body">
                  <h3>{s.title}</h3>
                  <p>{s.detail}</p>
                  {s.warning && <div className="callout warn"><AlertTriangle size={15} />{s.warning}</div>}
                  {s.tip && <div className="callout info"><Lightbulb size={15} />{s.tip}</div>}
                  {figures(s.sources)}
                  {s.sources.length > 0 && <div className="row wrap" style={{ gap: 6 }}>{s.sources.map((id) => <SourceChip key={id} src={bySrc.get(id)} onManual={openManual} />)}</div>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {g.check_your_work.length > 0 && (
        <section className="card">
          <div className="card-head"><h2><CheckCircle2 size={17} className="h-icon" />Check your work</h2></div>
          <List items={g.check_your_work} />
        </section>
      )}

      <section className="card">
        <div className="card-head"><h2>Sources</h2></div>
        <ul className="kit">
          {g.sources.map((s) => (
            <li key={s.id}>
              {s.kind === 'manual' ? (
                <button className="link-btn" onClick={() => openManual(s.page)}><BookOpen size={14} />{s.title || 'Your manual'}, page {s.page}</button>
              ) : (
                <a href={s.url} target="_blank" rel="noreferrer" className="link-btn">{s.kind === 'video' ? <PlayCircle size={14} /> : <ExternalLink size={14} />}{s.title}</a>
              )}
              {s.kind !== 'manual' && <span className="small faint">{hostOf(s.url)}</span>}
            </li>
          ))}
        </ul>
        {g.caveats && <div className="banner small" style={{ marginTop: 14 }}><Info size={16} color="var(--info)" /><div>{g.caveats}</div></div>}
      </section>

      <footer className="guide-foot">
        <p className="small faint">
          Written {fmtDate(saved.createdAt)} by AI from your manual and online sources{saved.usage ? ` · cost $${saved.usage.costUsd.toFixed(2)}` : ''}.
          AI can make mistakes. Double-check torque values and fluid types against your manual, and stop if something doesn't match what you see.
        </p>
        <div className="row wrap">
          <button className="btn ghost sm" onClick={() => setConfirm('redo')}><RefreshCw size={14} />Write a new version</button>
          <button className="btn ghost sm danger" onClick={() => setConfirm('delete')}><Trash2 size={14} />Delete</button>
        </div>
      </footer>

      {zoom && <Zoom url={zoom.url} page={zoom.page} onClose={() => setZoom(undefined)} onOpenManual={() => openManual(zoom.page)} />}

      {confirm && (
        <Modal
          title={confirm === 'delete' ? 'Delete this guide?' : 'Write a new version?'}
          onClose={() => setConfirm(undefined)}
          footer={<><button className="btn ghost" onClick={() => setConfirm(undefined)}>Cancel</button><button className={`btn ${confirm === 'delete' ? 'danger' : 'primary'}`} onClick={confirm === 'delete' ? remove : redo}>{confirm === 'delete' ? 'Delete' : 'Replace it'}</button></>}
        >
          <p>{confirm === 'delete' ? 'It is removed from all your devices. You can write it again later for about 30¢.' : 'This replaces the guide and your ticked-off steps with a freshly written one, for about 30¢.'}</p>
        </Modal>
      )}
    </div>
  );
}

export type { Guide, Vehicle, SavedGuide };
