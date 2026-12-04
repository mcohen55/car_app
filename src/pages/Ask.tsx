import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArrowLeft, ArrowUp, BookOpen, Check, ChevronRight, ExternalLink, Globe, Hammer, Loader2, MessageCircleQuestion, PlayCircle, Sparkles, Trash2 } from 'lucide-react';
import { db, type Manual, type SavedAnswer } from '../db';
import { useVehicles, vehicleTitle } from '../state/vehicle';
import { Empty, Modal, fmtDate } from '../components/ui';
import { ask, fmtCost, splitCitations, type AnswerSource } from '../lib/ask';
import { ManualFigure, Zoom } from './Guides';
import './guides.css';
import './ask.css';

const EXAMPLES = ['What oil does it take, and how much?', 'How do I reset the oil life reminder?', 'What does the orange wrench light mean?', 'What size wiper blades does it use?'];

const shortName = (v: { nickname?: string; model: string }) => v.nickname || v.model;

/** The question box: grows with the text, Enter sends, Shift+Enter makes a new line. */
function QuestionBox({ value, onChange, onSubmit, disabled, placeholder, autoFocus }: { value: string; onChange: (s: string) => void; onSubmit: () => void; disabled?: boolean; placeholder: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);
  return (
    <form
      className="ask-box"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim() && !disabled) onSubmit();
      }}
    >
      <textarea
        ref={ref}
        rows={1}
        value={value}
        autoFocus={autoFocus}
        maxLength={500}
        aria-label="Your question"
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (value.trim() && !disabled) onSubmit();
          }
        }}
        disabled={disabled}
      />
      <button type="submit" className="ask-send" disabled={disabled || !value.trim()} aria-label="Ask">
        <ArrowUp size={20} strokeWidth={2.5} />
      </button>
    </form>
  );
}

const ago = (iso: string) => {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days < 1) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days < 7) return d.toLocaleDateString([], { weekday: 'short' });
  return fmtDate(iso);
};

export function AnswerRow({ a }: { a: SavedAnswer }) {
  return (
    <Link to={`/ask/${a.id}`} className="group-row">
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="one-line">{a.question}</span>
        <span className="row-sub one-line">{a.answer.headline}</span>
      </span>
      <span className="dim small" style={{ flex: 'none' }}>{ago(a.createdAt)}</span>
      <ChevronRight size={16} className="chev" />
    </Link>
  );
}

// ---------- ask: the question box, progress, and past questions ----------

export function AskPage() {
  const { vehicles, active } = useVehicles();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [asked, setAsked] = useState<string>();
  const [steps, setSteps] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const abort = useRef<AbortController | null>(null);
  const past = useLiveQuery(() => (active ? db.answers.where('vehicleId').equals(active.id).reverse().sortBy('createdAt') : []), [active?.id]);
  const hasManual = useLiveQuery(async () => (active ? (await db.manuals.toArray()).some((m) => m.indexed && (m.vehicleId === active.id || m.id === active.manualId)) : false), [active?.id]);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => setQ(params.get('q') ?? ''), [params]);

  if (vehicles === undefined) return null;
  if (!active) return <Navigate to="/" replace />;

  const running = asked !== undefined && !error;
  const start = async (question = q.trim()) => {
    if (!question) return;
    setAsked(question);
    setError(undefined);
    setSteps([]);
    abort.current = new AbortController();
    try {
      const id = await ask(active, question, (t) => setSteps((s) => (s[s.length - 1] === t ? s : [...s, t])), abort.current.signal);
      nav(`/ask/${id}`, { replace: true });
    } catch (e) {
      if ((e as Error).name === 'AbortError') setAsked(undefined);
      else setError((e as Error).message);
    }
  };
  const stop = () => {
    abort.current?.abort();
    setAsked(undefined);
  };

  return (
    <div className="ask-page">
      <header className="ask-head">
        <div className="ask-icon"><MessageCircleQuestion size={26} /></div>
        <h1>Ask about your {shortName(active)}</h1>
        <p className="dim">Answers come from your {vehicleTitle(active)} manual first, then trusted sites online, with the pages and links they used.</p>
      </header>

      {asked === undefined ? (
        <>
          <QuestionBox value={q} onChange={setQ} onSubmit={() => void start()} placeholder="Ask anything about this car" autoFocus />
          <p className="small faint ask-note">
            Each answer takes about 20–60 seconds and costs roughly 10–40¢. It's saved to your account, so reading it again is free.
            {hasManual === false && <> No manual is added for this car yet, so answers will use online sources only. <Link to="/manual">Add a manual</Link>.</>}
          </p>
          {!q.trim() && (
            <div className="chips ask-examples">
              {EXAMPLES.map((e) => <button key={e} className="chip" onClick={() => setQ(e)}>{e}</button>)}
            </div>
          )}
        </>
      ) : (
        <section className="card stack ask-working" style={{ gap: 14 }}>
          <div className="you-asked">{asked}</div>
          {error ? (
            <>
              <div className="banner bad"><AlertTriangle size={18} color="var(--bad)" /><div className="small">{error}</div></div>
              <div className="row wrap">
                <button className="btn primary" onClick={() => void start(asked)}>Try again</button>
                <button className="btn ghost" onClick={() => { setAsked(undefined); setError(undefined); setQ(asked); }}>Edit question</button>
              </div>
            </>
          ) : (
            <>
              <ol className="progress-steps">
                {(steps.length ? steps : ['Starting']).map((s, i, all) => (
                  <li key={i} className={i === all.length - 1 ? 'now' : 'done'}>
                    {i === all.length - 1 ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
              <div><button className="btn ghost sm" onClick={stop}>Stop</button></div>
            </>
          )}
        </section>
      )}

      {!running && past && past.length > 0 && (
        <section className="section">
          <div className="group-title">Your questions</div>
          <div className="group">{past.map((a) => <AnswerRow key={a.id} a={a} />)}</div>
        </section>
      )}
    </div>
  );
}

// ---------- one saved answer ----------

const CONFIDENCE: Record<string, { label: string; tone: string }> = {
  high: { label: 'From your manual', tone: 'ok' },
  medium: { label: 'From trusted sources', tone: 'info' },
  low: { label: 'Double-check this', tone: 'warn' },
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

function Cite({ src, onManual }: { src?: AnswerSource; onManual: (page: number) => void }) {
  if (!src) return null;
  if (src.kind === 'manual')
    return <button className="cite" onClick={() => onManual(src.page)} title={src.title}><BookOpen size={11} />p. {src.page}</button>;
  return (
    <a className="cite" href={src.url} target="_blank" rel="noreferrer" title={src.title}>
      {src.kind === 'video' ? <PlayCircle size={11} /> : <Globe size={11} />}
      {hostOf(src.url) || 'web'}
    </a>
  );
}

function WithCites({ text, cite }: { text: string; cite: (id: string) => ReactNode }) {
  return <>{splitCitations(text).map((p, i) => ('cite' in p ? <span key={i}>{cite(p.cite)}</span> : <span key={i}>{p.text}</span>))}</>;
}

export function AnswerView() {
  const { id } = useParams();
  const nav = useNavigate();
  const { vehicles } = useVehicles();
  const saved = useLiveQuery(async () => (await db.answers.get(Number(id))) ?? null, [id]);
  const manuals = useLiveQuery(() => db.manuals.toArray(), []);
  const [zoom, setZoom] = useState<{ url: string; page: number }>();
  const [confirm, setConfirm] = useState(false);
  const [next, setNext] = useState('');

  if (saved === undefined) return null;
  if (!saved) return <div className="card"><Empty icon={<MessageCircleQuestion size={22} />} title="Answer not found"><Link to="/ask" className="btn primary">Ask a question</Link></Empty></div>;

  const vehicle = vehicles?.find((v) => v.id === saved.vehicleId);
  const a = saved.answer;
  const bySrc = new Map(a.sources.map((s) => [s.id, s]));
  const openManual = (page: number) => nav(`/manual?page=${page}`);
  const cite = (sid: string) => <Cite src={bySrc.get(sid)} onManual={openManual} />;
  const manualFor = (page: number): Manual | undefined =>
    manuals?.find((m) => m.uid && m.uid === saved.manualFor?.[page]) ?? manuals?.find((m) => m.id === vehicle?.manualId) ?? manuals?.find((m) => m.indexed && m.vehicleId === vehicle?.id);
  const manualPages = [...new Set(a.sources.filter((s) => s.kind === 'manual' && s.page > 0).map((s) => s.page))];
  const web = a.sources.filter((s) => s.kind !== 'manual');
  const conf = CONFIDENCE[a.confidence] ?? CONFIDENCE.medium;
  const askNext = (question: string) => nav(`/ask?q=${encodeURIComponent(question)}`);
  const remove = async () => {
    await db.answers.delete(saved.id);
    nav('/ask', { replace: true });
  };

  return (
    <div className="answer">
      <Link to="/ask" className="btn ghost sm back"><ArrowLeft size={15} />Questions</Link>

      <div className="you-asked">{saved.question}</div>

      <section className="card answer-card">
        <h1 className="answer-headline">{a.headline}</h1>
        <div className={`conf tone-${conf.tone}`}>
          <i className={`status-dot ${conf.tone === 'warn' ? 'soon' : conf.tone}`} />
          <span><b>{conf.label}.</b> {a.confidence_note}</span>
        </div>

        {a.facts.length > 0 && (
          <dl className="answer-facts">
            {a.facts.map((f, i) => (
              <div key={i} className="answer-fact">
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
                <span className="fact-cite">{cite(f.source)}</span>
              </div>
            ))}
          </dl>
        )}

        <div className="answer-body">
          {a.details.map((p, i) => <p key={i}><WithCites text={p} cite={cite} /></p>)}
        </div>

        {a.steps.length > 0 && (
          <ol className="answer-steps">
            {a.steps.map((s, i) => <li key={i}><WithCites text={s} cite={cite} /></li>)}
          </ol>
        )}

        {a.caution && <div className="callout warn"><AlertTriangle size={16} /><div><WithCites text={a.caution} cite={cite} /></div></div>}
      </section>

      {a.guide_topic && (
        <Link to={`/fix/new?q=${encodeURIComponent(a.guide_topic)}`} className="card guide-offer">
          <div className="fact-icon"><Hammer size={18} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="small dim">Want to do it yourself?</div>
            <div style={{ fontWeight: 600 }}>Step-by-step guide: {a.guide_topic}</div>
          </div>
          <ChevronRight size={18} className="chev" />
        </Link>
      )}

      {manualPages.length > 0 && (
        <section className="section">
          <div className="group-title">From your manual</div>
          <div className="figures">
            {manualPages.slice(0, 4).map((p) => <ManualFigure key={p} manual={manualFor(p)} page={p} onZoom={(url, page) => setZoom({ url, page })} />)}
          </div>
          <div className="group">
            {manualPages.map((p) => (
              <button key={p} className="group-row plain" onClick={() => openManual(p)}>
                <BookOpen size={16} className="faint" />
                <span style={{ flex: 1, minWidth: 0 }} className="one-line">{bySrc.get(`m${p}`)?.title || 'Your manual'}</span>
                <span className="dim small">p. {p}</span>
                <ChevronRight size={16} className="chev" />
              </button>
            ))}
          </div>
        </section>
      )}

      {web.length > 0 && (
        <section className="section">
          <div className="group-title">From the web</div>
          <div className="group">
            {web.map((s) => (
              <a key={s.id} href={s.url} target="_blank" rel="noreferrer" className="group-row">
                {s.kind === 'video' ? <PlayCircle size={16} className="faint" /> : <Globe size={16} className="faint" />}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="one-line">{s.title}</span>
                  <span className="row-sub one-line">{hostOf(s.url)}</span>
                </span>
                <ExternalLink size={14} className="chev" />
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="section">
        <div className="group-title">Ask something else</div>
        {a.follow_ups.length > 0 && (
          <div className="chips">
            {a.follow_ups.map((f) => <button key={f} className="chip" onClick={() => askNext(f)}><Sparkles size={12} />{f}</button>)}
          </div>
        )}
        <QuestionBox value={next} onChange={setNext} onSubmit={() => askNext(next.trim())} placeholder={`Ask about your ${vehicle ? shortName(vehicle) : 'car'}`} />
      </section>

      <footer className="guide-foot">
        <p className="small faint">
          Answered {fmtDate(saved.createdAt)} by AI from your manual and online sources
          {saved.usage ? ` · ${saved.usage.searches} web search${saved.usage.searches === 1 ? '' : 'es'} · cost ${fmtCost(saved.usage.costUsd)}` : ''}. AI can make mistakes; check numbers against your manual.
        </p>
        <div><button className="btn ghost sm danger" onClick={() => setConfirm(true)}><Trash2 size={14} />Delete</button></div>
      </footer>

      {zoom && <Zoom url={zoom.url} page={zoom.page} onClose={() => setZoom(undefined)} onOpenManual={() => openManual(zoom.page)} />}
      {confirm && (
        <Modal
          title="Delete this answer?"
          onClose={() => setConfirm(false)}
          footer={<><button className="btn ghost" onClick={() => setConfirm(false)}>Cancel</button><button className="btn danger" onClick={remove}>Delete</button></>}
        >
          <p>It is removed from all your devices.</p>
        </Modal>
      )}
    </div>
  );
}
