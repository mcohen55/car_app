import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, FileText, ImagePlus, Loader2, Plus, ScanLine, Trash2, X } from 'lucide-react';
import { db, today, type LineItem, type ServiceRecord, type Vehicle } from '../db';
import { draftFrom, MAX_PAGES, money, preparePages, readDocument, splitTotals, UPLOAD_LIMIT, uploadSize, type Draft, type ScanPage } from '../lib/scan';
import { Field, Modal } from './ui';

const CATEGORIES: { id: LineItem['category']; label: string }[] = [
  { id: 'part', label: 'Part' },
  { id: 'labor', label: 'Labor' },
  { id: 'fluid', label: 'Fluid' },
  { id: 'fee', label: 'Fee' },
  { id: 'tax', label: 'Tax' },
  { id: 'discount', label: 'Discount' },
  { id: 'other', label: 'Other' },
];

const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(/[^\d.-]/g, '')));

/** Save a reviewed draft. Bills become service history; estimates are kept as quotes. */
export async function saveDraft(d: Draft, existingId?: number) {
  const odometer = Number(d.odometer) || 0;
  const record: Omit<ServiceRecord, 'id'> = {
    vehicleId: d.vehicleId,
    date: d.date,
    odometer,
    itemIds: d.itemIds,
    cost: num(d.total),
    shop: d.shop.trim() || undefined,
    notes: d.notes.trim() || undefined,
    summary: d.summary.trim() || undefined,
    lineItems: d.lineItems.filter((l) => l.description.trim()),
    documentNumber: d.documentNumber.trim() || undefined,
    source: 'scan',
    ...(d.kind === 'estimate' ? { status: 'estimate' as const } : {}),
  };
  await db.transaction('rw', db.services, db.vehicles, async () => {
    if (existingId) {
      // Turning an estimate into done work: drop the status field.
      const cur = await db.services.get(existingId);
      if (cur) await db.services.put({ ...cur, ...record, status: record.status, id: existingId } as ServiceRecord);
    } else await db.services.add(record as ServiceRecord);
    if (d.kind === 'bill' && d.saveRecommendations && d.recommendations.length)
      await db.services.add({
        vehicleId: d.vehicleId,
        date: d.date,
        odometer: 0,
        itemIds: [],
        status: 'estimate',
        shop: d.shop.trim() || undefined,
        summary: `Recommended by ${d.shop.trim() || 'the shop'}`,
        lineItems: d.recommendations,
        cost: d.recommendations.some((r) => r.amount != null) ? d.recommendations.reduce((s, r) => s + (r.amount ?? 0), 0) : undefined,
        source: 'scan',
      } as Omit<ServiceRecord, 'id'> as ServiceRecord);
    if (d.kind === 'bill') {
      const v = await db.vehicles.get(d.vehicleId);
      if (v && odometer > v.odometer) await db.vehicles.update(v.id, { odometer, odometerUpdatedAt: new Date().toISOString() });
    }
  });
}

/** The editable review of what was read, before anything is saved. */
export function DraftForm({ draft, setDraft, vehicles, lockKind }: { draft: Draft; setDraft: (d: Draft) => void; vehicles: Vehicle[]; lockKind?: boolean }) {
  const vehicle = vehicles.find((v) => v.id === draft.vehicleId) ?? vehicles[0];
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft({ ...draft, [k]: v });
  const setLine = (i: number, patch: Partial<LineItem>) => set('lineItems', draft.lineItems.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const toggle = (id: string) => set('itemIds', draft.itemIds.includes(id) ? draft.itemIds.filter((x) => x !== id) : [...draft.itemIds, id]);
  const split = splitTotals(draft.lineItems);
  const isBill = draft.kind === 'bill';

  return (
    <>
      {!lockKind && (
        <div className="seg" role="radiogroup" aria-label="Document type">
          <button role="radio" aria-checked={isBill} className={isBill ? 'on' : ''} onClick={() => set('kind', 'bill')}>
            <b>Bill</b><span>Work was done. Add it to service history.</span>
          </button>
          <button role="radio" aria-checked={!isBill} className={!isBill ? 'on' : ''} onClick={() => set('kind', 'estimate')}>
            <b>Estimate</b><span>A quote. Save it to compare or decide later.</span>
          </button>
        </div>
      )}

      {vehicles.length > 1 && (
        <Field label="Car">
          <select className="input" value={draft.vehicleId} onChange={(e) => set('vehicleId', Number(e.target.value))}>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.nickname || `${v.year} ${v.make} ${v.model}`}</option>)}
          </select>
        </Field>
      )}

      <div className="grid grid-2">
        <Field label={isBill ? 'Date of service' : 'Estimate date'}>
          <input className="input" type="date" value={draft.date} max={isBill ? today() : undefined} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label={isBill ? 'Odometer' : 'Odometer (optional)'} hint={isBill && !draft.odometer ? 'Not found on the paper. Please type it in.' : undefined}>
          <input className="input" inputMode="numeric" value={draft.odometer} onChange={(e) => set('odometer', e.target.value.replace(/[^\d]/g, ''))} placeholder="Miles" />
        </Field>
        <Field label="Shop"><input className="input" value={draft.shop} onChange={(e) => set('shop', e.target.value)} /></Field>
        <Field label="Total"><input className="input" inputMode="decimal" value={draft.total} onChange={(e) => set('total', e.target.value)} placeholder="$" /></Field>
      </div>
      <Field label="Summary"><input className="input" value={draft.summary} onChange={(e) => set('summary', e.target.value)} /></Field>

      <div className="stack">
        <span className="small dim">{isBill ? 'Maintenance this covers' : 'Maintenance this would cover'} <span className="faint">(updates what’s due next)</span></span>
        <div className="chips">
          {vehicle.schedule.map((i) => (
            <button key={i.id} type="button" className={`chip ${draft.itemIds.includes(i.id) ? 'on' : ''}`} aria-pressed={draft.itemIds.includes(i.id)} onClick={() => toggle(i.id)}>
              {draft.itemIds.includes(i.id) && <Check size={13} />}{i.name}
            </button>
          ))}
        </div>
      </div>

      <div className="stack">
        <div className="row">
          <span className="small dim" style={{ flex: 1 }}>Line items</span>
          {draft.lineItems.length > 0 && (
            <span className="small faint">{[split.parts && `Parts ${money(split.parts)}`, split.labor && `Labor ${money(split.labor)}`, split.other && `Other ${money(split.other)}`].filter(Boolean).join(' · ')}</span>
          )}
        </div>
        <div className="lines">
          {draft.lineItems.map((l, i) => (
            <div key={i} className="line">
              <input className="input desc" value={l.description} aria-label="Description" onChange={(e) => setLine(i, { description: e.target.value })} />
              <select className="input cat" value={l.category} aria-label="Type" onChange={(e) => setLine(i, { category: e.target.value as LineItem['category'] })}>
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <input className="input amt mono" inputMode="decimal" aria-label="Amount" value={l.amount ?? ''} placeholder="$" onChange={(e) => setLine(i, { amount: num(e.target.value) })} />
              <button className="btn ghost sm" aria-label="Remove line" onClick={() => set('lineItems', draft.lineItems.filter((_, j) => j !== i))}><X size={15} /></button>
              {l.partNumber && <span className="small faint pn">Part # <span className="mono">{l.partNumber}</span>{l.quantity && l.quantity !== 1 ? ` × ${l.quantity}` : ''}</span>}
            </div>
          ))}
        </div>
        <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => set('lineItems', [...draft.lineItems, { description: '', category: 'part' }])}><Plus size={15} />Add line</button>
      </div>

      {isBill && draft.recommendations.length > 0 && (
        <label className="check">
          <input type="checkbox" checked={draft.saveRecommendations} onChange={(e) => set('saveRecommendations', e.target.checked)} />
          <span style={{ flex: 1 }}>
            <b>Also save what the shop recommended</b> as an estimate
            <span className="small dim" style={{ display: 'block' }}>{draft.recommendations.map((r) => r.description + (r.amount != null ? ` ${money(r.amount)}` : '')).join(' · ')}</span>
          </span>
        </label>
      )}

      <Field label="Notes"><textarea className="input" value={draft.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Warranty, measurements, technician comments…" /></Field>
    </>
  );
}

type Step = { at: 'pick' } | { at: 'reading' } | { at: 'review'; draft: Draft; cost?: number; vehicleOnDoc?: string | null } | { at: 'failed'; message: string };

/** Take or choose pictures/PDFs of a bill or estimate, let the AI read it, review, save. */
export const isCsv = (f: File) => /\.csv$/i.test(f.name) || f.type === 'text/csv';

/**
 * Take or choose pictures/PDFs of a bill or estimate, let the AI read it, review, save.
 * A CSV picked here is handed to onCsv (the spreadsheet importer) instead.
 */
export function ScanModal({ vehicle, vehicles, onClose, initialFiles, onCsv }: { vehicle: Vehicle; vehicles: Vehicle[]; onClose: () => void; initialFiles?: File[]; onCsv?: (f: File) => void }) {
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState<Step>({ at: 'pick' });
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);

  useEffect(() => () => pages.forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl)), [pages]);

  const add = async (list: FileList | File[] | null) => {
    if (!list?.length) return;
    const csv = [...list].find(isCsv);
    if (csv && onCsv) return onCsv(csv);
    setError('');
    setBusy(true);
    try {
      const more = await preparePages([...list].filter((f) => !isCsv(f)), pages);
      const next = [...pages, ...more];
      if (next.length > MAX_PAGES) setError(`Up to ${MAX_PAGES} pages at a time. Only the first ${MAX_PAGES} were kept.`);
      setPages(next.slice(0, MAX_PAGES));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const started = useRef(false);
  useEffect(() => {
    if (started.current || !initialFiles?.length) return;
    started.current = true;
    void add(initialFiles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tooBig = uploadSize(pages) > UPLOAD_LIMIT;
  const read = async () => {
    setStep({ at: 'reading' });
    try {
      const { result, cost } = await readDocument(pages, vehicle);
      if (!result.readable) {
        setStep({ at: 'failed', message: result.problem || 'This doesn’t look like a readable repair bill or estimate. Try a sharper, flatter photo in good light.' });
        return;
      }
      setStep({ at: 'review', draft: draftFrom(result, vehicle, today()), cost, vehicleOnDoc: result.vehicleOnDocument });
    } catch (e) {
      setStep({ at: 'failed', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const [saving, setSaving] = useState(false);
  if (step.at === 'review') {
    const d = step.draft;
    const canSave = d.date && (d.kind === 'estimate' || Number(d.odometer) > 0);
    const save = async () => {
      setSaving(true);
      await saveDraft(d);
      onClose();
    };
    return (
      <Modal
        title="Check what was read"
        onClose={onClose}
        footer={
          <>
            <span className="small faint spacer">{step.cost != null ? `This scan cost about ${money(step.cost)}` : ''}</span>
            <button className="btn ghost" onClick={() => setStep({ at: 'pick' })}>Back</button>
            <button className="btn primary" disabled={!canSave || saving} onClick={save}>
              <Check size={16} />{d.kind === 'bill' ? 'Save to history' : 'Save estimate'}
            </button>
          </>
        }
      >
        <div className="banner small">
          <ScanLine size={18} color="var(--info)" />
          <div>Everything below was read from your {d.kind === 'bill' ? 'bill' : 'estimate'}. Check the numbers, fix anything that’s off, then save.{step.vehicleOnDoc ? <> The paper says: <b>{step.vehicleOnDoc}</b>.</> : null}</div>
        </div>
        <DraftForm draft={d} setDraft={(draft) => setStep({ ...step, draft })} vehicles={vehicles} />
      </Modal>
    );
  }

  return (
    <Modal
      title="Import a bill or estimate"
      onClose={onClose}
      footer={
        step.at === 'failed' ? (
          <><button className="btn ghost" onClick={onClose}>Close</button><button className="btn primary" onClick={() => setStep({ at: 'pick' })}>Try again</button></>
        ) : (
          <><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!pages.length || busy || tooBig || step.at === 'reading'} onClick={read}><ScanLine size={16} />Read {pages.length > 1 ? `${pages.length} pages` : 'it'}</button></>
        )
      }
    >
      {step.at === 'reading' ? (
        <div className="empty" aria-live="polite">
          <div className="icon-wrap"><Loader2 size={22} className="spin" /></div>
          <h3>Reading your document…</h3>
          <p className="small dim">This usually takes 10 to 30 seconds.</p>
        </div>
      ) : step.at === 'failed' ? (
        <div className="banner warn" role="alert"><AlertTriangle size={18} color="var(--warn)" /><div className="small">{step.message}</div></div>
      ) : (
        <>
          <p className="small dim">
            Photograph a mechanic’s bill, repair order or estimate (one photo per page, flat and in good light), or choose a PDF or picture you already have{onCsv ? ' (or a CSV spreadsheet of past services)' : ''}. The app reads the date, mileage, shop, parts, labor and prices, and you check them before anything is saved.
          </p>
          <div className="row wrap">
            <button className="btn lg" onClick={() => camera.current?.click()} disabled={busy || pages.length >= MAX_PAGES}><Camera size={18} />{pages.length ? 'Add a page' : 'Take a photo'}</button>
            <button className="btn lg" onClick={() => files.current?.click()} disabled={busy || pages.length >= MAX_PAGES}><ImagePlus size={18} />Choose file</button>
            <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
            <input ref={files} type="file" accept={onCsv ? "image/*,application/pdf,.pdf,.csv,text/csv" : "image/*,application/pdf,.pdf"} multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
          </div>
          {busy && <p className="small dim row"><Loader2 size={15} className="spin" />Preparing…</p>}
          {error && <p className="small" style={{ color: 'var(--bad)' }}>{error}</p>}
          {tooBig && <p className="small" style={{ color: 'var(--bad)' }}>That’s too much to send at once. Remove a page or two.</p>}
          {pages.length > 0 && (
            <div className="thumbs">
              {pages.map((p, i) => (
                <div key={i} className="thumb">
                  {p.previewUrl ? <img src={p.previewUrl} alt={`Page ${i + 1}`} /> : <div className="pdf"><FileText size={26} /><span className="small">{p.name}</span></div>}
                  <button className="btn sm" aria-label={`Remove page ${i + 1}`} onClick={() => setPages(pages.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
                  <span className="n">{i + 1}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

/** Turn a saved estimate into done work, or edit a scanned record. */
export function EditRecordModal({ record, vehicles, markDone, onClose }: { record: ServiceRecord; vehicles: Vehicle[]; markDone?: boolean; onClose: () => void }) {
  const vehicle = vehicles.find((v) => v.id === record.vehicleId)!;
  const [draft, setDraft] = useState<Draft>({
    kind: markDone || record.status !== 'estimate' ? 'bill' : 'estimate',
    vehicleId: record.vehicleId,
    date: markDone ? today() : record.date,
    odometer: markDone ? String(vehicle.odometer) : record.odometer ? String(record.odometer) : '',
    shop: record.shop ?? '',
    documentNumber: record.documentNumber ?? '',
    summary: record.summary ?? '',
    total: record.cost != null ? record.cost.toFixed(2) : '',
    itemIds: record.itemIds,
    lineItems: record.lineItems ?? [],
    notes: record.notes ?? '',
    recommendations: [],
    saveRecommendations: false,
  });
  const canSave = draft.date && (draft.kind === 'estimate' || Number(draft.odometer) > 0);
  return (
    <Modal
      title={markDone ? 'Mark estimate as done' : draft.kind === 'bill' ? 'Edit service' : 'Edit estimate'}
      onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!canSave} onClick={async () => { await saveDraft(draft, record.id); onClose(); }}><Check size={16} />Save</button></>}
    >
      {markDone && <p className="small dim">Change anything that turned out different from the estimate (date, mileage, final price), then save it to your service history.</p>}
      <DraftForm draft={draft} setDraft={setDraft} vehicles={vehicles} lockKind />
    </Modal>
  );
}
