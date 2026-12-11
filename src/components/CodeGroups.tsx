// A scan's trouble codes, grouped by kind, each one opening into a plain-English and a technical view.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, ChevronDown, Hammer } from 'lucide-react';
import { explainCode } from '../lib/obd/dtc';
import { SEVERITY_TEXT } from '../data/dtcCodes';
import { fmtValue, type ScanCode } from '../lib/carscanner';
import { freezeText, type FreezeFrame } from '../lib/obd/freeze';
import { failureTypeText, moduleCodeState, MODULE_STATE_TEXT, statusBits, type ModuleCode, type ModuleScan } from '../lib/obd/modules';
import { glossaryFor, plainSummary, WHAT_TO_DO } from '../lib/obd/plain';

const SEV_CLASS = { high: 'bad', medium: 'warn', low: 'info', unknown: '' } as const;
const SEV_LABEL = { high: 'Serious', medium: 'Moderate', low: 'Minor', unknown: 'Unknown' } as const;

export type CodeKind = 'stored' | 'pending' | 'permanent' | 'module';

const KIND_TEXT: Record<CodeKind, string> = {
  stored: 'Stored code',
  pending: 'Pending code',
  permanent: 'Permanent code',
  module: 'Module code',
};

/** The car's snapshot from the moment the code set. */
export function FreezeFrameView({ f }: { f: FreezeFrame }) {
  return (
    <div className="freeze">
      <div className="stat-label" style={{ marginBottom: 4 }}>When the code set</div>
      <p className="small dim" style={{ margin: '0 0 8px' }}>The engine computer saved these readings at that moment. They help tell a real fault from a one-off, such as a cold start or a hard climb.</p>
      <dl className="freeze-grid num">
        {f.values.map((v) => (
          <div key={v.label}><dt>{v.label}</dt><dd>{fmtValue(v.value, v.unit)}{v.unit && v.unit !== 'count' && <small> {v.unit}</small>}</dd></div>
        ))}
      </dl>
    </div>
  );
}

/** What each character of a code means. */
function codeParts(code: string, system: string, subsystem: string | undefined, generic: boolean) {
  return [
    { part: code[0], meaning: system },
    { part: code[1], meaning: generic ? 'Generic: means the same on every car' : 'Manufacturer specific: meaning set by the car’s maker' },
    { part: code[2], meaning: subsystem ?? 'Area within that system' },
    { part: code.slice(3), meaning: 'The exact fault' },
  ];
}

export interface CodeRowProps {
  code: string;
  kind?: CodeKind;
  /** Car Scanner's own wording for an imported code. */
  detail?: ScanCode;
  /** A code from one of the car's other computers. */
  mod?: ModuleCode;
  freeze?: FreezeFrame;
  /** Shown in another group too, e.g. a permanent code that is also stored. */
  alsoIn?: string;
  open?: boolean;
}

export function CodeRow({ code, kind, detail, mod, freeze, alsoIn, open: startOpen = false }: CodeRowProps) {
  const [open, setOpen] = useState(startOpen);
  const [tab, setTab] = useState<'plain' | 'tech'>('plain');
  const nav = useNavigate();
  const e = explainCode(code);
  const theirs = detail?.description;
  // Codes from other modules are often outside our list; name the module and what failed instead of a generic line.
  const title = theirs && !e.known ? theirs : !e.known && mod ? `${mod.module} fault: ${failureTypeText(mod.failureType).toLowerCase()}` : e.title;
  const q = e.searchTerms.length ? e.searchTerms[0] : !e.known && theirs ? theirs : e.code;
  const ctx = [mod && `Reported by the ${mod.module} module (${failureTypeText(mod.failureType)})`, freeze && freezeText(freeze)].filter(Boolean).join('. ');
  const desc = (!e.known && theirs ? `&desc=${encodeURIComponent(theirs)}` : '') + (ctx ? `&ctx=${encodeURIComponent(ctx)}` : '');
  const todo = WHAT_TO_DO[e.severity];
  const words = glossaryFor(title);
  const state = mod ? moduleCodeState(mod.status) : undefined;
  const id = `code-${kind ?? 'x'}-${code}-${mod?.address ?? ''}`;

  return (
    <div className={`code-row ${open ? 'open' : ''}`}>
      <button className="code-row-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className="code-chip">{e.code}{mod && mod.failureType !== '00' && <span className="faint">:{mod.failureType}</span>}</span>
        <span className="code-row-title">
          <b>{title}</b>
          <span className="small dim">
            {mod ? mod.module : e.system.split(' (')[0]}
            {state && ` · ${MODULE_STATE_TEXT[state]}`}
            {alsoIn && ` · also ${alsoIn}`}
          </span>
        </span>
        <span className={`pill ${SEV_CLASS[e.severity]} hide-phone`}><span className="dot" />{SEV_LABEL[e.severity]}</span>
        <ChevronDown size={18} className="code-row-chev" aria-hidden />
      </button>
      {open && (
        <div className="code-row-body" id={id}>
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'plain'} className={tab === 'plain' ? 'on' : ''} onClick={() => setTab('plain')}>In plain English</button>
            <button role="tab" aria-selected={tab === 'tech'} className={tab === 'tech' ? 'on' : ''} onClick={() => setTab('tech')}>Technical</button>
          </div>

          {tab === 'plain' ? (
            <div className="stack" style={{ gap: 14 }}>
              <p style={{ margin: 0 }}>{plainSummary(e.code, e.known ? e.title : title, e.known || !!theirs || !!mod, mod?.module)}</p>
              <div className={`worry ${SEV_CLASS[e.severity]}`}>
                <span className={`pill ${SEV_CLASS[e.severity]}`}><span className="dot" />{SEV_LABEL[e.severity]}</span>
                <div><b>{todo.worry}</b><p className="small" style={{ margin: '2px 0 0' }}>{todo.next}</p></div>
              </div>
              {(e.causes.length > 0 || e.symptoms.length > 0) && (
                <div className="grid grid-2">
                  {e.symptoms.length > 0 && (
                    <div><div className="stat-label" style={{ marginBottom: 6 }}>What you may notice</div><ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{e.symptoms.map((c) => <li key={c}>{c}</li>)}</ul></div>
                  )}
                  {e.causes.length > 0 && (
                    <div><div className="stat-label" style={{ marginBottom: 6 }}>Likely causes, most common first</div><ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{e.causes.map((c) => <li key={c}>{c}</li>)}</ul></div>
                  )}
                </div>
              )}
              {words.length > 0 && (
                <div>
                  <div className="stat-label" style={{ marginBottom: 6 }}>The words in this code</div>
                  <dl className="glossary small">
                    {words.map((w) => <div key={w.term}><dt>{w.term}</dt><dd>{w.meaning}</dd></div>)}
                  </dl>
                </div>
              )}
            </div>
          ) : (
            <div className="stack" style={{ gap: 14 }}>
              <div>
                <div className="stat-label" style={{ marginBottom: 4 }}>Official description</div>
                <p style={{ margin: 0 }}>{e.title}</p>
                {theirs && theirs !== e.title && <p className="small dim" style={{ margin: '4px 0 0' }}>Car Scanner: {theirs}</p>}
              </div>
              <dl className="tech-grid small">
                <div><dt>Kind</dt><dd>{KIND_TEXT[kind ?? 'stored']}{kind === 'pending' ? ' (OBD Mode 07)' : kind === 'permanent' ? ' (OBD Mode 0A)' : kind === 'stored' ? ' (OBD Mode 03)' : ''}</dd></div>
                <div><dt>Reported by</dt><dd>{mod ? `${mod.module} module, address ${mod.address}` : detail?.module ?? 'Engine computer (OBD-II)'}</dd></div>
                <div><dt>Standard</dt><dd>{e.generic ? 'SAE J2012 generic code' : 'Manufacturer-specific code'}</dd></div>
                {e.severity !== 'unknown' && <div><dt>Severity</dt><dd>{SEV_LABEL[e.severity]}: {SEVERITY_TEXT[e.severity]}</dd></div>}
                {mod && <div><dt>Failure type</dt><dd><span className="mono">:{mod.failureType}</span> {failureTypeText(mod.failureType)}</dd></div>}
                {mod && <div><dt>Status byte</dt><dd><span className="mono">0x{mod.status}</span> {statusBits(mod.status).join(', ') || 'no flags'}</dd></div>}
                {detail?.status && <div><dt>Status</dt><dd>{detail.status}</dd></div>}
              </dl>
              <div>
                <div className="stat-label" style={{ marginBottom: 6 }}>Reading the code</div>
                <div className="code-parts">
                  {codeParts(e.code, e.system, e.subsystem, e.generic).map((p) => (
                    <div key={p.part}><span className="mono">{p.part}</span><span className="small dim">{p.meaning}</span></div>
                  ))}
                </div>
              </div>
              {freeze && <FreezeFrameView f={freeze} />}
            </div>
          )}

          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn sm" onClick={() => nav(`/manual?q=${encodeURIComponent(q)}&code=${e.code}`)}><BookOpen size={15} />Find in manual</button>
            <button className="btn sm primary" onClick={() => nav(`/fix/new?code=${e.code}${desc}`)}><Hammer size={15} />Fix it myself</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Group({ title, blurb, count, children, empty }: { title: string; blurb: string; count: number | null; children?: React.ReactNode; empty: string }) {
  return (
    <section className="card code-group">
      <div className="card-head">
        <h2>{title}</h2>
        {count != null && <span className={`pill ${count ? 'warn' : 'ok'}`}>{count ? `${count} found` : 'None found'}</span>}
      </div>
      <p className="small dim" style={{ margin: '0 0 10px' }}>{blurb}</p>
      {count ? <div className="code-list">{children}</div> : <p className="small faint" style={{ margin: 0 }}>{empty}</p>}
    </section>
  );
}

export interface CodeGroupsProps {
  stored: string[];
  pending: string[];
  /** Undefined for scans from before the app read permanent codes. */
  permanent?: string[];
  /** Null = this car's other computers can't be checked yet; undefined = not part of this scan. */
  modules?: ModuleScan | null;
  freeze?: FreezeFrame | null;
  detailFor?: (code: string) => ScanCode | undefined;
  make?: string;
}

/** The freeze frame belongs to the code it names, or to the first stored code when the car doesn't say. */
const freezeFor = (f: FreezeFrame | null | undefined, code: string, stored: string[]) => (f && (f.code ? f.code === code : stored[0] === code) ? f : undefined);

export function CodeGroups({ stored, pending, permanent, modules, freeze, detailFor, make }: CodeGroupsProps) {
  const byModule = new Map<string, ModuleCode[]>();
  for (const c of modules?.codes ?? []) byModule.set(c.module, [...(byModule.get(c.module) ?? []), c]);
  const quiet = modules ? modules.checked.filter((m) => !byModule.has(m)) : [];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="code-summary">
        {[
          ['Stored', stored.length],
          ['Pending', pending.length],
          ['Permanent', permanent?.length],
          ['Other modules', modules ? modules.codes.length : undefined],
        ].map(([label, n]) => (
          <div key={label as string} className={n ? 'has' : ''}>
            <span className="stat-value num">{n ?? '—'}</span>
            <span className="small dim">{label}</span>
          </div>
        ))}
      </div>

      <Group title="Stored codes" count={stored.length} empty="None found. The engine computer has no confirmed problems." blurb="Confirmed problems. These are what turn on the check-engine light.">
        {stored.map((c) => <CodeRow key={c} code={c} kind="stored" detail={detailFor?.(c)} freeze={freezeFor(freeze, c, stored)} />)}
      </Group>

      <Group title="Pending codes" count={pending.length} empty="None found. Nothing is waiting to be confirmed." blurb="Seen once but not confirmed yet. If the same thing happens on another drive, it becomes a stored code.">
        {pending.map((c) => <CodeRow key={c} code={c} kind="pending" detail={detailFor?.(c)} alsoIn={stored.includes(c) ? 'stored' : undefined} />)}
      </Group>

      <Group
        title="Permanent codes"
        count={permanent ? permanent.length : null}
        empty={permanent ? 'None found.' : 'Not checked in this scan. Scan again to see permanent codes.'}
        blurb="Stay in the car until it proves the repair over a few drives. Clearing codes can’t remove them, and they’ll fail an emissions test."
      >
        {permanent?.map((c) => <CodeRow key={c} code={c} kind="permanent" alsoIn={stored.includes(c) ? 'stored' : undefined} />)}
      </Group>

      <Group
        title="Other modules"
        count={modules ? modules.codes.length : null}
        empty={
          modules
            ? `None found in ${modules.checked.length} module${modules.checked.length === 1 ? '' : 's'}.`
            : modules === null
              ? `WrenchRookie can’t check ${make ? `a ${make}’s` : 'this car’s'} other computers yet. Today this works on Ford and Lincoln.`
              : 'Not checked in this scan.'
        }
        blurb="The car’s other computers, like ABS brakes, airbags and body, keep their own codes. A basic engine scan never sees these."
      >
        {[...byModule.entries()].map(([name, codes]) => (
          <div key={name} className="module-block">
            <div className="stat-label">{name}</div>
            {codes.map((c) => <CodeRow key={c.code + c.failureType} code={c.code} kind="module" mod={c} />)}
          </div>
        ))}
      </Group>
      {modules && (quiet.length > 0 || modules.silent.length > 0) && (
        <p className="small faint" style={{ margin: '-6px 4px 0' }}>
          {quiet.length > 0 && <>No codes: {quiet.join(', ')}. </>}
          {modules.silent.length > 0 && <>Didn’t answer: {modules.silent.join(', ')} (your car may not have them, or they’re on a network this adapter can’t reach).</>}
        </p>
      )}
    </div>
  );
}
