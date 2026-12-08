// Symptom checker: describe a noise, smell or feeling, answer a few questions, get the likely causes for this car.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle, ArrowLeft, Check, ClipboardCopy, ExternalLink, Info, Loader2, MessageSquareText, Package, RefreshCw,
  Search, ShieldCheck, ShieldAlert, Sparkles, Stethoscope, Store, Trash2, Wrench,
} from 'lucide-react';
import { db } from '../db';
import { useVehicles, vehicleTitle } from '../state/vehicle';
import { Empty, Modal, fmtDate } from '../components/ui';
import { fmtDollars, topicKey } from '../lib/guide';
import {
  LIKELIHOOD, NOT_SURE, SAFETY, SYMPTOM_EXAMPLES, answerLines, requestDiagnosis, requestQuestions,
  type Cause, type FollowUps, type Likelihood,
} from '../lib/diagnose';
import { RatingPill } from './Guides';
import './guides.css';
import './diagnose.css';

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

function LikelyBars({ level }: { level: Likelihood }) {
  const l = LIKELIHOOD[level];
  return (
    <span className={`likely tone-${l.tone || 'none'}`}>
      <span className="likely-bars" aria-hidden>{[1, 2, 3].map((i) => <i key={i} className={i <= l.fill ? 'on' : ''} />)}</span>
      {l.label}
    </span>
  );
}

// ---------- start: describe, answer, run ----------

type Stage = 'describe' | 'asking' | 'questions' | 'running';

export function SymptomStart() {
  const { vehicles, active } = useVehicles();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [symptom, setSymptom] = useState(params.get('q')?.slice(0, 600) ?? '');
  const [stage, setStage] = useState<Stage>('describe');
  const [followUps, setFollowUps] = useState<FollowUps>();
  const [askCost, setAskCost] = useState(0);
  const [picked, setPicked] = useState<Record<number, string[]>>({});
  const [extra, setExtra] = useState('');
  const [steps, setSteps] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  if (vehicles === undefined) return null;
  if (!active) return <Navigate to="/fix" replace />;
  const text = symptom.trim();

  const ask = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (text.length < 4) return;
    setError(undefined);
    setStage('asking');
    abort.current = new AbortController();
    try {
      const { questions, usage } = await requestQuestions(active, text, abort.current.signal);
      setFollowUps(questions);
      setAskCost(usage.costUsd);
      setPicked({});
      setStage('questions');
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
      setStage('describe');
    }
  };

  const toggle = (qi: number, option: string, multi: boolean) =>
    setPicked((p) => {
      const cur = p[qi] ?? [];
      if (option === NOT_SURE || !multi) return { ...p, [qi]: cur.includes(option) ? [] : [option] };
      const without = cur.filter((o) => o !== NOT_SURE);
      return { ...p, [qi]: without.includes(option) ? without.filter((o) => o !== option) : [...without, option] };
    });

  const run = async () => {
    if (!followUps) return;
    const answers = answerLines(followUps.questions, picked, extra);
    setError(undefined);
    setStage('running');
    setSteps(['Starting']);
    abort.current = new AbortController();
    try {
      const { diagnosis, usage } = await requestDiagnosis(active, text, answers, (t) => setSteps((s) => [...s, t]), abort.current.signal);
      const total = { ...usage, costUsd: Math.round((usage.costUsd + askCost) * 1000) / 1000 };
      const id = (await db.diagnoses.add({ vehicleId: active.id, symptom: text, answers, diagnosis, usage: total, createdAt: new Date().toISOString() } as never)) as number;
      nav(`/fix/symptom/${id}`, { replace: true });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
      setStage('questions');
    }
  };

  const answered = followUps ? followUps.questions.filter((_, i) => (picked[i] ?? []).length).length : 0;

  return (
    <div className="dx">
      <Link to="/fix" className="btn ghost sm back"><ArrowLeft size={15} />Fix</Link>
      <div className="card stack start-card" style={{ gap: 18 }}>
        <div>
          <div className="stat-label"><Stethoscope size={13} className="h-icon" style={{ marginRight: 5 }} />Symptom check</div>
          <h1 style={{ marginTop: 6 }}>{stage === 'describe' || stage === 'asking' ? 'What are you noticing?' : `“${text}”`}</h1>
          <p className="dim" style={{ marginTop: 6 }}>{vehicleTitle(active)}{active.engine ? ` · ${active.engine}` : ''} · {active.odometer.toLocaleString('en-US')} mi</p>
        </div>

        {(stage === 'describe' || stage === 'asking') && (
          <form className="stack" style={{ gap: 14 }} onSubmit={ask}>
            <label className="field">
              <span>A noise, smell, vibration, leak or feeling. Say where it comes from and when it happens.</span>
              <textarea
                className="input dx-text"
                value={symptom}
                onChange={(e) => setSymptom(e.target.value)}
                placeholder="e.g. I hear a rattle from the left A-pillar when I drive over bumps"
                maxLength={600}
                rows={3}
                disabled={stage === 'asking'}
                autoFocus
              />
            </label>
            {!text && (
              <div className="chip-row wrap">
                {SYMPTOM_EXAMPLES.map((ex) => <button type="button" key={ex} className="chip" onClick={() => setSymptom(ex)}>{ex}</button>)}
              </div>
            )}
            {error && <div className="banner bad"><AlertTriangle size={18} color="var(--bad)" /><div className="small">{error}</div></div>}
            <div className="row wrap">
              <button className="btn primary lg" disabled={text.length < 4 || stage === 'asking'}>
                {stage === 'asking' ? <><Loader2 size={17} className="spin" />Thinking of what to ask…</> : <>Next<span className="faint-ink">: a few quick questions</span></>}
              </button>
            </div>
            <p className="small faint">Takes about two minutes and costs about 25¢. The result is saved to your account, so opening it again is free.</p>
          </form>
        )}

        {stage === 'questions' && followUps && (
          <>
            <p className="dim" style={{ marginTop: -8 }}>{followUps.restated} A few questions help narrow it down. Tap what fits, or skip any you’re not sure about.</p>
            <ol className="dx-questions">
              {followUps.questions.map((q, qi) => (
                <li key={qi}>
                  <div className="dx-q">
                    <span className="dx-num">{(picked[qi] ?? []).length ? <Check size={14} /> : qi + 1}</span>
                    <div>
                      <div className="dx-q-text">{q.question}{q.multi && <span className="small faint"> · pick any</span>}</div>
                      <div className="small faint">{q.why}</div>
                    </div>
                  </div>
                  <div className="chip-row wrap dx-options">
                    {[...q.options, NOT_SURE].map((o) => (
                      <button key={o} type="button" className={`chip ${(picked[qi] ?? []).includes(o) ? 'on' : ''} ${o === NOT_SURE ? 'unsure' : ''}`} aria-pressed={(picked[qi] ?? []).includes(o)} onClick={() => toggle(qi, o, q.multi)}>
                        {(picked[qi] ?? []).includes(o) && <Check size={13} />}{o}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
            <label className="field">
              <span>Anything else? (optional)</span>
              <textarea className="input" rows={2} value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={300} placeholder="e.g. It started after the windshield was replaced" />
            </label>
            {error && <div className="banner bad"><AlertTriangle size={18} color="var(--bad)" /><div className="small">{error}</div></div>}
            <div className="row wrap">
              <button className="btn primary lg" onClick={run}><Sparkles size={17} />{error ? 'Try again' : 'Find likely causes'}</button>
              <button className="btn ghost lg" onClick={() => setStage('describe')}>Change description</button>
            </div>
            <p className="small faint">{answered} of {followUps.questions.length} answered. Checks known problems for your {active.model} online, then ranks the causes. Usually under 2 minutes.</p>
          </>
        )}

        {stage === 'running' && (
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
            <div><button className="btn ghost" onClick={() => { abort.current?.abort(); setStage('questions'); }}>Stop</button></div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- a saved symptom check ----------

function CauseCard({ cause, rank, guideId, sources }: { cause: Cause; rank: number; guideId?: number; sources: Map<string, { title: string; url: string }> }) {
  const srcs = cause.sources.map((id) => sources.get(id)).filter((s): s is { title: string; url: string } => !!s?.url);
  return (
    <li className={`card cause ${rank === 1 ? 'top' : ''}`}>
      <div className="cause-head">
        <span className="cause-rank">{rank}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3>{cause.name}</h3>
          <div className="row wrap" style={{ gap: 8, marginTop: 6 }}>
            <LikelyBars level={cause.likelihood} />
            <RatingPill rating={cause.rating} />
          </div>
        </div>
      </div>
      <p className="cause-why">{cause.why_it_fits}</p>
      {cause.known_issue && <div className="callout info"><Info size={15} /><span><b>Known on this model.</b> {cause.known_issue}</span></div>}
      {cause.how_to_check.length > 0 && (
        <div className="cause-check">
          <div className="stat-label"><Search size={12} className="h-icon" style={{ marginRight: 5 }} />Check it yourself</div>
          <ul className="tight">{cause.how_to_check.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}
      <div className="cause-fix">
        <div className="cause-fix-text"><Wrench size={15} className="faint" style={{ flex: 'none', marginTop: 2 }} /><span>{cause.fix}</span></div>
        <div className="cause-costs">
          <span><Package size={14} />DIY {cause.diy_cost_high === 0 ? 'free' : fmtDollars(cause.diy_cost_low, cause.diy_cost_high)}</span>
          <span><Store size={14} />Shop {fmtDollars(cause.shop_cost_low, cause.shop_cost_high)}</span>
        </div>
      </div>
      <div className="row wrap" style={{ gap: 8 }}>
        {guideId ? (
          <Link to={`/fix/${guideId}`} className={`btn ${rank === 1 ? 'primary' : ''}`}><Wrench size={15} />Open your guide</Link>
        ) : (
          <Link to={`/fix/new?q=${encodeURIComponent(cause.guide_topic)}`} className={`btn ${rank === 1 ? 'primary' : ''}`}>
            <Wrench size={15} />{cause.rating === 'pro' ? 'What the shop will do' : 'How to fix it'}
          </Link>
        )}
        {srcs.slice(0, 2).map((s) => (
          <a key={s.url} className="src-chip" href={s.url} target="_blank" rel="noreferrer" title={s.title}><ExternalLink size={12} />{hostOf(s.url)}</a>
        ))}
      </div>
    </li>
  );
}

export function DiagnosisView() {
  const { id } = useParams();
  const nav = useNavigate();
  const { vehicles } = useVehicles();
  const saved = useLiveQuery(async () => (await db.diagnoses.get(Number(id))) ?? null, [id]);
  const guides = useLiveQuery(() => (saved ? db.guides.where('vehicleId').equals(saved.vehicleId).toArray() : []), [saved?.vehicleId]);
  const [confirm, setConfirm] = useState<'delete' | 'redo'>();
  const [copied, setCopied] = useState(false);
  if (saved === undefined) return null;
  if (!saved)
    return <div className="card"><Empty icon={<Stethoscope size={22} />} title="Symptom check not found"><Link to="/fix" className="btn primary">Back to Fix</Link></Empty></div>;

  const vehicle = vehicles?.find((v) => v.id === saved.vehicleId);
  const d = saved.diagnosis;
  const sources = new Map(d.sources.map((s) => [s.id, s]));
  const guideFor = (c: Cause) => guides?.find((g) => g.topicKey === topicKey({ kind: 'problem', text: c.guide_topic }))?.id;
  const safety = SAFETY[d.safe_to_drive];
  const SafetyIcon = d.safe_to_drive === 'yes' ? ShieldCheck : d.safe_to_drive === 'no' ? AlertTriangle : ShieldAlert;
  const copy = async () => {
    await navigator.clipboard?.writeText(d.tell_your_mechanic).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const remove = async () => {
    await db.diagnoses.delete(saved.id);
    nav('/fix', { replace: true });
  };
  const redo = async () => {
    await db.diagnoses.delete(saved.id);
    nav(`/fix/symptom?q=${encodeURIComponent(saved.symptom)}`, { replace: true });
  };

  return (
    <div className="guide dx">
      <Link to="/fix" className="btn ghost sm back"><ArrowLeft size={15} />Fix</Link>
      <header className="stack" style={{ gap: 6 }}>
        <div className="small dim"><Stethoscope size={13} style={{ verticalAlign: -2, marginRight: 5 }} />Symptom check{vehicle ? ` · ${vehicleTitle(vehicle)}` : ''}</div>
        <h1>{d.title}</h1>
        <p className="small dim">You said: “{saved.symptom}”</p>
        <p className="lead">{d.summary}</p>
      </header>

      <div className={`banner ${safety.tone} dx-safety`}>
        <SafetyIcon size={20} color={`var(--${safety.tone})`} />
        <div><b>{safety.label}.</b> <span className="small">{d.safety_note}</span></div>
      </div>

      <section className="stack" style={{ gap: 12 }}>
        <h2>Likely causes, most likely first</h2>
        <ol className="causes">
          {d.causes.map((c, i) => <CauseCard key={i} cause={c} rank={i + 1} guideId={guideFor(c)} sources={sources} />)}
        </ol>
      </section>

      {d.tell_your_mechanic && (
        <section className="card">
          <div className="card-head">
            <h2><MessageSquareText size={17} className="h-icon" />Tell your mechanic</h2>
            <button className="btn ghost sm" onClick={copy}>{copied ? <><Check size={14} />Copied</> : <><ClipboardCopy size={14} />Copy</>}</button>
          </div>
          <p className="dx-quote">{d.tell_your_mechanic}</p>
        </section>
      )}

      <div className="grid grid-2">
        <section className="card">
          <div className="card-head"><h2>Your answers</h2></div>
          {saved.answers.length ? (
            <dl className="dx-answers">{saved.answers.map((a, i) => <div key={i}><dt>{a.question}</dt><dd>{a.answer}</dd></div>)}</dl>
          ) : <p className="small dim">You skipped the questions.</p>}
        </section>
        <section className="card">
          <div className="card-head"><h2>Sources</h2></div>
          {d.sources.length ? (
            <ul className="kit">
              {d.sources.map((s) => (
                <li key={s.id}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="link-btn"><ExternalLink size={14} />{s.title}</a>
                  <span className="small faint">{hostOf(s.url)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="small dim">Based on general repair knowledge.</p>}
          {d.caveats && <div className="banner small" style={{ marginTop: 14 }}><Info size={16} color="var(--info)" /><div>{d.caveats}</div></div>}
        </section>
      </div>

      <footer className="guide-foot">
        <p className="small faint">
          Checked {fmtDate(saved.createdAt)} by AI from your answers and online sources{saved.usage ? ` · cost $${saved.usage.costUsd.toFixed(2)}` : ''}.
          AI can be wrong, and nothing replaces someone looking at the car. If it involves brakes, steering or a warning light, have it checked.
        </p>
        <div className="row wrap">
          <button className="btn ghost sm" onClick={() => setConfirm('redo')}><RefreshCw size={14} />Start over</button>
          <button className="btn ghost sm danger" onClick={() => setConfirm('delete')}><Trash2 size={14} />Delete</button>
        </div>
      </footer>

      {confirm && (
        <Modal
          title={confirm === 'delete' ? 'Delete this symptom check?' : 'Start this check over?'}
          onClose={() => setConfirm(undefined)}
          footer={<><button className="btn ghost" onClick={() => setConfirm(undefined)}>Cancel</button><button className={`btn ${confirm === 'delete' ? 'danger' : 'primary'}`} onClick={confirm === 'delete' ? remove : redo}>{confirm === 'delete' ? 'Delete' : 'Start over'}</button></>}
        >
          <p>{confirm === 'delete' ? 'It is removed from all your devices.' : 'This deletes this result and asks the questions again, for about 25¢.'}</p>
        </Modal>
      )}
    </div>
  );
}

