import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Check, Download, FileText, Hammer, History, Info, MoreHorizontal, Pencil, Plus, ScanLine, Trash2, Upload, Wrench } from 'lucide-react';
import { historyToCsv, rowsFromCsv, type ImportRow } from '../lib/importer';
import { db, today, type ServiceRecord, type Vehicle } from '../db';
import { TEMPLATES, parseMinderCode, type ScheduleItem } from '../data/schedules';
import { useVehicles } from '../state/vehicle';
import { useDueList, useEstimates, useServices } from '../state/useDue';
import type { DueStatus } from '../lib/maintenance';
import { ConfirmModal, DuePill, Empty, Field, Modal, fmtDate, fmtMiles, useIsPhone } from '../components/ui';
import { EditRecordModal, isCsv, ScanModal } from '../components/ScanDocument';
import { money } from '../lib/scan';

const intervalText = (i: ScheduleItem) => {
  const parts = [];
  if (i.firstAtMiles || i.firstAtMonths)
    parts.push(`first at ${[i.firstAtMiles && `${fmtMiles(i.firstAtMiles)} mi`, i.firstAtMonths && `${i.firstAtMonths / 12} yr`].filter(Boolean).join(' / ')}, then`);
  const every = [i.intervalMiles && `${fmtMiles(i.intervalMiles)} mi`, i.intervalMonths && (i.intervalMonths % 12 === 0 ? `${i.intervalMonths / 12} yr` : `${i.intervalMonths} mo`)].filter(Boolean).join(' or ');
  if (every) parts.push(`every ${every}`);
  return parts.join(' ');
};

function LogServiceModal({ vehicle, preselect, onClose }: { vehicle: Vehicle; preselect?: string[]; onClose: () => void }) {
  const isMinder = vehicle.schedule.some((i) => i.minderCode);
  const [f, setF] = useState({ date: today(), odometer: String(vehicle.odometer), cost: '', shop: '', notes: '', minder: '' });
  const [picked, setPicked] = useState<Set<string>>(new Set(preselect));

  const applyMinder = (code: string) => {
    setF({ ...f, minder: code.toUpperCase() });
    const subs = parseMinderCode(code);
    setPicked(new Set(vehicle.schedule.filter((i) => i.minderCode && subs.includes(i.minderCode)).map((i) => i.id)));
  };
  const toggle = (id: string) => {
    const n = new Set(picked);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setPicked(n);
  };
  const save = async () => {
    const odometer = Number(f.odometer);
    await db.services.add({
      vehicleId: vehicle.id,
      date: f.date,
      odometer,
      itemIds: [...picked],
      minderCode: f.minder || undefined,
      cost: f.cost ? Number(f.cost) : undefined,
      shop: f.shop || undefined,
      notes: f.notes || undefined,
    } as ServiceRecord);
    if (odometer > vehicle.odometer) await db.vehicles.update(vehicle.id, { odometer, odometerUpdatedAt: new Date().toISOString() });
    onClose();
  };

  return (
    <Modal
      title="Log service"
      onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!picked.size || !f.odometer} onClick={save}><Check size={16} />Save {picked.size ? `(${picked.size})` : ''}</button></>}
    >
      <div className="grid grid-2">
        <Field label="Date"><input className="input" type="date" value={f.date} max={today()} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Odometer at service"><input className="input" inputMode="numeric" value={f.odometer} onChange={(e) => setF({ ...f, odometer: e.target.value.replace(/[^\d]/g, '') })} /></Field>
      </div>
      {isMinder && (
        <Field label="Maintenance Minder code (optional)" hint="Type what the dash shows, like B12. The matching items get ticked.">
          <input className="input mono" value={f.minder} onChange={(e) => applyMinder(e.target.value)} placeholder="B12" maxLength={8} />
        </Field>
      )}
      <div className="stack">
        <span className="small dim">What was done</span>
        {vehicle.schedule.map((i) => (
          <label key={i.id} className="check">
            <input type="checkbox" checked={picked.has(i.id)} onChange={() => toggle(i.id)} />
            <span style={{ flex: 1 }}>{i.name}</span>
            {i.minderCode && <span className="kbd">{i.minderCode}</span>}
          </label>
        ))}
      </div>
      <div className="grid grid-2">
        <Field label="Cost (optional)"><input className="input" inputMode="decimal" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} placeholder="$" /></Field>
        <Field label="Shop (optional)"><input className="input" value={f.shop} onChange={(e) => setF({ ...f, shop: e.target.value })} placeholder="DIY" /></Field>
      </div>
      <Field label="Notes (optional)"><textarea className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Oil brand, part numbers…" /></Field>
    </Modal>
  );
}

function EditItemModal({ vehicle, item, onClose }: { vehicle: Vehicle; item?: ScheduleItem; onClose: () => void }) {
  const [f, setF] = useState({
    name: item?.name ?? '',
    miles: item?.intervalMiles ? String(item.intervalMiles) : '',
    months: item?.intervalMonths ? String(item.intervalMonths) : '',
    notes: item?.notes ?? '',
  });
  const save = async () => {
    const next: ScheduleItem = {
      ...(item ?? { id: `custom-${Date.now()}`, category: 'Inspection' as const }),
      name: f.name.trim(),
      intervalMiles: f.miles ? Number(f.miles) : undefined,
      intervalMonths: f.months ? Number(f.months) : undefined,
      notes: f.notes.trim() || undefined,
    };
    const schedule = item ? vehicle.schedule.map((i) => (i.id === item.id ? next : i)) : [...vehicle.schedule, next];
    await db.vehicles.update(vehicle.id, { schedule });
    onClose();
  };
  const [confirmRemove, setConfirmRemove] = useState(false);
  const remove = async () => {
    if (!item) return;
    if (!confirmRemove) return setConfirmRemove(true);
    await db.vehicles.update(vehicle.id, { schedule: vehicle.schedule.filter((i) => i.id !== item.id) });
    onClose();
  };
  return (
    <Modal
      title={item ? 'Edit item' : 'Add maintenance item'}
      onClose={onClose}
      footer={
        <>
          {item && <button className="btn danger" onClick={remove}><Trash2 size={16} />{confirmRemove ? 'Tap again to remove' : 'Remove'}</button>}
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!f.name || (!f.miles && !f.months)} onClick={save}>Save</button>
        </>
      }
    >
      <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Wiper blades" /></Field>
      <div className="grid grid-2">
        <Field label="Every … miles"><input className="input" inputMode="numeric" value={f.miles} onChange={(e) => setF({ ...f, miles: e.target.value.replace(/[^\d]/g, '') })} /></Field>
        <Field label="Or every … months"><input className="input" inputMode="numeric" value={f.months} onChange={(e) => setF({ ...f, months: e.target.value.replace(/[^\d]/g, '') })} /></Field>
      </div>
      <Field label="Notes"><textarea className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
    </Modal>
  );
}


function DueRow({ d, onDone, onEdit }: { d: DueStatus; onDone: () => void; onEdit: () => void }) {
  const barClass = d.state === 'overdue' ? 'bad' : d.state === 'soon' ? 'warn' : '';
  return (
    <div className="list-item due-row" style={{ alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }} className="stack">
        <div className="row wrap" style={{ gap: 8 }}>
          <span style={{ fontWeight: 650 }}>{d.item.name}</span>
          {d.item.minderCode && <span className="kbd" title="Maintenance Minder code">{d.item.minderCode}</span>}
          <DuePill state={d.state} />
        </div>
        <div className="small dim">
          {intervalText(d.item)}
          {d.last && <> · last done {fmtDate(d.last.date)} at {fmtMiles(d.last.odometer)} mi</>}
        </div>
        {d.state !== 'unknown' && (
          <>
            <div className={`bar ${barClass}`}><i style={{ width: `${Math.round((d.progress ?? 0) * 100)}%` }} /></div>
            <div className="small">
              {[
                d.dueAtMiles !== undefined && (d.milesLeft! <= 0 ? `${fmtMiles(-d.milesLeft!)} mi overdue (was due at ${fmtMiles(d.dueAtMiles)})` : `Due at ${fmtMiles(d.dueAtMiles)} mi · ${fmtMiles(d.milesLeft!)} to go`),
                d.dueOn && (d.daysLeft! <= 0 ? `date passed ${fmtDate(d.dueOn)}` : `or by ${fmtDate(d.dueOn)}`),
              ].filter(Boolean).join(' · ')}
            </div>
          </>
        )}
        {d.item.notes && <div className="small faint">{d.item.notes}</div>}
      </div>
      <div className="row due-actions">
        {d.item.manualSearch?.length ? (
          <Link className="btn ghost sm" to={`/manual?q=${encodeURIComponent(d.item.manualSearch[0])}`} title="Find in manual"><BookOpen size={15} /></Link>
        ) : null}
        <Link className="btn ghost sm" to={`/fix/new?item=${d.item.id}`} title="How to do it yourself" aria-label={`How to do ${d.item.name} yourself`}><Hammer size={15} /></Link>
        <button className="btn ghost sm" onClick={onEdit} aria-label="Edit interval"><Pencil size={15} /></button>
        <button className="btn sm" onClick={onDone}><Check size={15} />Done</button>
      </div>
    </div>
  );
}

function ImportModal({ vehicle, existing, onClose, initialFile, onScan }: { vehicle: Vehicle; existing: ServiceRecord[]; onClose: () => void; initialFile?: File; onScan: (files: File[]) => void }) {
  const [rows, setRows] = useState<ImportRow[]>();
  const [fileName, setFileName] = useState('');
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !initialFile) return;
    started.current = true;
    void onFile(initialFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const isDup = (r: ImportRow) => existing.some((e) => e.date === r.date && e.odometer === r.odometer);
  const good = rows?.filter((r) => !r.problems.length && !isDup(r)) ?? [];

  async function onFile(f?: File) {
    if (!f) return;
    // A bill or estimate (PDF or photo) goes to the reader instead.
    if (!isCsv(f)) return onScan([f]);
    setFileName(f.name);
    setRows(rowsFromCsv(await f.text(), vehicle.schedule));
  }
  const save = async () => {
    await db.services.bulkAdd(good.map(({ problems: _p, ...r }) => ({ ...r, vehicleId: vehicle.id })) as never);
    const maxOdo = Math.max(...good.map((r) => r.odometer));
    if (maxOdo > vehicle.odometer) await db.vehicles.update(vehicle.id, { odometer: maxOdo, odometerUpdatedAt: new Date().toISOString() });
    onClose();
  };
  const name = (id: string) => vehicle.schedule.find((i) => i.id === id)?.name ?? id;

  return (
    <Modal
      title="Import service history from a spreadsheet"
      onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!good.length} onClick={save}><Upload size={16} />Import {good.length || ''} record{good.length === 1 ? '' : 's'}</button></>}
    >
      <p className="small dim">
        Have a mechanic’s bill or estimate as a PDF or photo? Choose it here and the app reads it for you. For a spreadsheet, choose a CSV file with columns for <b>date</b>, <b>mileage</b> and <b>work performed</b> (cost, shop and notes are optional). Separate several jobs in one visit with “;”. Work like “oil change” or “cabin filter” is matched to your schedule automatically; anything else is kept in the notes.
      </p>
      <label className="btn" style={{ cursor: 'pointer', alignSelf: 'flex-start' }}>
        <Upload size={16} />{fileName || 'Choose file'}
        <input type="file" accept=".csv,text/csv,application/pdf,.pdf,image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      {rows && (
        <div className="list">
          {rows.map((r, i) => {
            const dup = isDup(r);
            return (
              <div key={i} className="list-item" style={{ alignItems: 'flex-start', opacity: r.problems.length || dup ? 0.6 : 1 }}>
                <div style={{ width: 96 }} className="small dim">{r.date ? fmtDate(r.date) : '—'}<br />{r.odometer ? `${fmtMiles(r.odometer)} mi` : '—'}</div>
                <div style={{ flex: 1 }} className="small">
                  <div style={{ fontWeight: 600 }}>{r.itemIds.map(name).join(', ') || 'Repair / other work'}</div>
                  {r.notes && <div className="dim">{r.notes}</div>}
                  {r.problems.length > 0 && <div style={{ color: 'var(--bad)' }}>Skipped: {r.problems.join(', ')}</div>}
                  {dup && !r.problems.length && <div className="dim">Already in your history</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

/** A service or estimate, with its line items when it came from a scan. */
function RecordRow({ r, vehicle, estimate, onEdit, onDone, onDelete }: { r: ServiceRecord; vehicle: Vehicle; estimate?: boolean; onEdit: () => void; onDone?: () => void; onDelete: () => void }) {
  const names = r.itemIds.map((id) => vehicle.schedule.find((i) => i.id === id)?.name ?? id).join(', ');
  const title = names || r.summary || 'Repair / other work';
  const lines = r.lineItems ?? [];
  const fixable = lines.filter((l) => l.category === 'labor' || l.category === 'part' || l.category === 'other');
  return (
    <div className="list-item" style={{ alignItems: 'flex-start' }}>
      <div style={{ width: 96 }} className="small dim">{fmtDate(r.date)}{r.odometer ? <><br />{fmtMiles(r.odometer)} mi</> : null}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>
          {r.minderCode && <span className="kbd" style={{ marginRight: 6 }}>{r.minderCode}</span>}
          {title}
        </div>
        {names && r.summary && <div className="small dim">{r.summary}</div>}
        <div className="small dim">{[r.shop, r.cost != null && money(r.cost), r.notes].filter(Boolean).join(' · ')}</div>
        {lines.length > 0 && (
          <details className="lines-view">
            <summary className="small"><FileText size={13} />{lines.length} line item{lines.length === 1 ? '' : 's'}{r.documentNumber ? ` · #${r.documentNumber}` : ''}</summary>
            <table className="small">
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td>
                      {l.description}
                      {l.partNumber && <span className="faint mono"> {l.partNumber}</span>}
                      {estimate && fixable.includes(l) && (
                        <> · <Link to={`/fix/new?q=${encodeURIComponent(l.description)}`}>Fix it myself?</Link></>
                      )}
                    </td>
                    <td className="faint">{l.category}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </div>
      <div className="row due-actions">
        <button className="btn ghost sm" aria-label="Edit" onClick={onEdit}><Pencil size={15} /></button>
        <button className="btn ghost sm" aria-label="Delete" onClick={onDelete}><Trash2 size={15} /></button>
        {onDone && <button className="btn sm" onClick={onDone} title="The work was done: move it to service history"><Check size={15} />Mark done</button>}
      </div>
    </div>
  );
}

function exportHistory(vehicle: Vehicle, records: ServiceRecord[]) {
  const blob = new Blob([historyToCsv(records, vehicle.schedule)], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${vehicle.year}-${vehicle.make}-${vehicle.model}-service-history.csv`.replace(/\s+/g, '-');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function MaintenancePage() {
  const { active, vehicles } = useVehicles();
  const due = useDueList(active);
  const services = useServices(active?.id);
  const estimates = useEstimates(active?.id);
  const [scanning, setScanning] = useState<false | { files?: File[] }>(false);
  const [editing, setEditing] = useState<{ record: ServiceRecord; markDone?: boolean } | null>(null);
  const [log, setLog] = useState<{ preselect?: string[] } | null>(null);
  const [edit, setEdit] = useState<{ item?: ScheduleItem } | null>(null);
  const [importing, setImporting] = useState<false | { file?: File }>(false);
  const [more, setMore] = useState(false);
  const [deleting, setDeleting] = useState<ServiceRecord | null>(null);
  const phone = useIsPhone();

  if (!active)
    return (
      <div className="card"><Empty icon={<Wrench size={22} />} title="Add a vehicle first"><Link to="/" className="btn primary">Go to Garage</Link></Empty></div>
    );

  const template = TEMPLATES.find((t) => t.id === active.templateId);
  const unknown = due?.filter((d) => d.state === 'unknown').length ?? 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Maintenance</h1>
          <p className="dim">At {fmtMiles(active.odometer)} miles · {template?.label ?? 'Custom schedule'}</p>
        </div>
        <div className="row wrap">
          {phone ? (
            <>
              <button className="btn" onClick={() => setScanning({})} aria-label="Import a bill, estimate or spreadsheet"><Upload size={16} />Import</button>
              <button className="btn" onClick={() => setMore(true)} aria-label="More actions"><MoreHorizontal size={16} />More</button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => setScanning({})}><ScanLine size={16} />Import bill or estimate</button>
              <button className="btn" onClick={() => setEdit({})}><Plus size={16} />Add item</button>
            </>
          )}
          <button className="btn primary" onClick={() => setLog({})}><Wrench size={16} />Log service</button>
        </div>
      </div>

      {template?.intro && (
        <div className="banner"><Info size={18} color="var(--info)" /><div className="small">{template.intro}</div></div>
      )}
      {unknown > 0 && (
        <div className="banner warn">
          <History size={18} color="var(--warn)" />
          <div className="small">
            <b>{unknown} items have no history.</b> Use <b>Done</b> to enter when each was last done (an estimate from receipts is fine) so the app can tell you what’s next.
          </div>
        </div>
      )}

      <div className="card">
        <div className="list">
          {due?.map((d) => (
            <DueRow key={d.item.id} d={d} onDone={() => setLog({ preselect: [d.item.id] })} onEdit={() => setEdit({ item: d.item })} />
          ))}
        </div>
      </div>
      {template && <p className="small faint">Intervals from: {template.source}. Check them against your owner’s manual and tap the pencil to change any of them.</p>}

      {!!estimates?.length && (
        <div className="card">
          <div className="card-head">
            <h2>Estimates</h2>
            <span className="small faint">Quotes for work not done yet</span>
          </div>
          <div className="list">
            {estimates.map((e) => (
              <RecordRow key={e.id} r={e} vehicle={active} estimate onEdit={() => setEditing({ record: e })} onDone={() => setEditing({ record: e, markDone: true })} onDelete={() => setDeleting(e)} />
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <h2>Service history</h2>
          <div className="row">
            <button className="btn ghost sm" onClick={() => setScanning({})} title="A bill or estimate (PDF or photo), or a CSV spreadsheet"><Upload size={15} />Import</button>
            {!!services?.length && <button className="btn ghost sm" onClick={() => exportHistory(active, services)}><Download size={15} />Export CSV</button>}
          </div>
        </div>
        {services?.length ? (
          <div className="list">
            {services.map((s) => (
              <RecordRow key={s.id} r={s} vehicle={active} onEdit={() => setEditing({ record: s })} onDelete={() => setDeleting(s)} />
            ))}
          </div>
        ) : (
          <p className="small dim">Nothing logged yet. Tap <b>Import</b> to add past visits from a bill, estimate (PDF or photo) or spreadsheet.</p>
        )}
      </div>

      {log && <LogServiceModal vehicle={active} preselect={log.preselect} onClose={() => setLog(null)} />}
      {scanning && vehicles && (
        <ScanModal vehicle={active} vehicles={vehicles} initialFiles={scanning.files} onClose={() => setScanning(false)} onCsv={(file) => { setScanning(false); setImporting({ file }); }} />
      )}
      {editing && vehicles && <EditRecordModal record={editing.record} markDone={editing.markDone} vehicles={vehicles} onClose={() => setEditing(null)} />}
      {importing && (
        <ImportModal vehicle={active} existing={services ?? []} initialFile={importing.file} onClose={() => setImporting(false)} onScan={(files) => { setImporting(false); setScanning({ files }); }} />
      )}
      {more && (
        <Modal title="More" onClose={() => setMore(false)}>
          <button className="btn lg" onClick={() => { setMore(false); setScanning({}); }}><ScanLine size={18} />Import bill or estimate</button>
          <button className="btn lg" onClick={() => { setMore(false); setEdit({}); }}><Plus size={18} />Add maintenance item</button>
        </Modal>
      )}
      {deleting && (
        <ConfirmModal
          title={deleting.status === 'estimate' ? 'Delete this estimate?' : 'Delete this service record?'}
          body={`${fmtDate(deleting.date)}${deleting.odometer ? ` at ${fmtMiles(deleting.odometer)} mi` : ''}. This can’t be undone.`}
          confirmLabel="Delete"
          onConfirm={() => db.services.delete(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
      {edit && <EditItemModal vehicle={active} item={edit.item} onClose={() => setEdit(null)} />}
    </>
  );
}
