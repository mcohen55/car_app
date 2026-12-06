import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ChevronDown, ClipboardPaste, FileUp } from 'lucide-react';
import { db, type Vehicle } from '../db';
import { ImportError, fmtDuration, parseCarScanner, type CarScannerImport, type ParsedScan, type ParsedTrip } from '../lib/carscanner';
import { explainCode } from '../lib/obd/dtc';
import { Field, Modal } from './ui';

/** ISO → value for <input type="datetime-local"> in the phone's own time zone. */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

async function saveTrip(vehicleId: number, t: ParsedTrip, startedAt: string, fileName: string): Promise<number> {
  const start = new Date(startedAt);
  const row = {
    vehicleId,
    startedAt: start.toISOString(),
    endedAt: new Date(start.getTime() + t.durationSec * 1000).toISOString(),
    miles: t.miles,
    avgMpg: t.avgMpg,
    maxRpm: t.maxRpm,
    source: 'carscanner' as const,
    fileName: fileName || undefined,
    durationSec: t.durationSec,
    avgMph: t.avgMph,
    maxMph: t.maxMph,
    idleSec: t.idleSec,
    maxCoolantF: t.maxCoolantF,
    recording: t.recording,
  };
  // Importing the same drive twice replaces it rather than adding a copy.
  const same = await db.trips.where('vehicleId').equals(vehicleId).filter((x) => Math.abs(new Date(x.startedAt).getTime() - start.getTime()) < 60_000).first();
  if (same) {
    await db.trips.update(same.id, row);
    return same.id;
  }
  return (await db.trips.add(row as never)) as number;
}

async function saveScan(vehicleId: number, s: ParsedScan, date: string): Promise<number> {
  const iso = new Date(date).toISOString();
  const stored = [...new Set(s.codes.filter((c) => !c.pending).map((c) => c.code))];
  const pending = [...new Set(s.codes.filter((c) => c.pending).map((c) => c.code))].filter((c) => !stored.includes(c));
  const row = { vehicleId, date: iso, stored, pending, source: 'carscanner' as const, details: s.codes, modules: s.modules };
  const same = await db.scans.where('vehicleId').equals(vehicleId).filter((x) => x.source === 'carscanner' && x.date === iso).first();
  if (same) {
    await db.scans.update(same.id, row);
    return same.id;
  }
  return (await db.scans.add(row as never)) as number;
}

export function CarScannerHelp({ open = false }: { open?: boolean }) {
  return (
    <details className="help-steps" open={open}>
      <summary><ChevronDown size={16} />How to share from Car Scanner</summary>
      <div className="stack" style={{ gap: 12 }}>
        <div>
          <div className="stat-label">A recorded drive</div>
          <ol>
            <li>In Car Scanner, tap <b>Data recording</b> on the main screen.</li>
            <li>Swipe left on the drive you want, tap <b>More</b>, then <b>Share</b>.</li>
            <li>Pick <b>CSV</b> (any of the CSV choices works).</li>
            <li>Tap <b>Save to Files</b>, then come back here and tap <b>Choose file</b>.</li>
          </ol>
          <p className="small dim">Car Scanner only records the sensors showing on its screen while it records. To get more, open its <b>All sensors</b> (or Live data) list with the sensors you want before you drive.</p>
        </div>
        <div>
          <div className="stat-label">Trouble codes</div>
          <ol>
            <li>In Car Scanner, open <b>Trouble codes</b> (DTC) and run the scan.</li>
            <li>Tap the <b>Share</b> button at the top to share the report.</li>
            <li>Tap <b>Copy</b>, then come back here and tap <b>Paste</b>. Or save it to Files and use <b>Choose file</b>.</li>
          </ol>
        </div>
      </div>
    </details>
  );
}

/** Bring a drive recording or a trouble code report from the Car Scanner app into this car. */
export function CarScannerImportModal({ vehicle, onClose }: { vehicle: Vehicle; onClose: () => void }) {
  const nav = useNavigate();
  const [parsed, setParsed] = useState<CarScannerImport>();
  const [fileName, setFileName] = useState('');
  const [when, setWhen] = useState('');
  const [err, setErr] = useState<string>();
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);

  const read = (text: string, name: string, fileDate?: number) => {
    setErr(undefined);
    try {
      const p = parseCarScanner(text, name);
      const guess = p.kind === 'trip' ? p.startedAt ?? (fileDate ? new Date(fileDate - p.durationSec * 1000).toISOString() : new Date().toISOString()) : p.date ?? new Date().toISOString();
      setParsed(p);
      setFileName(name);
      setWhen(toLocalInput(guess));
      setPasting(false);
    } catch (e) {
      setErr(e instanceof ImportError ? e.message : "WrenchRookie couldn't read that file.");
    }
  };

  const onFile = async (file: File) => {
    if (file.size > 60 * 1024 * 1024) return setErr('That file is too big (over 60 MB). Share a shorter recording.');
    if (/\.brc$/i.test(file.name)) return setErr('That is a BRC file, which only Car Scanner can open. Share the recording again and pick CSV.');
    read(await file.text(), file.name, file.lastModified);
  };

  const pasteFromClipboard = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t.trim()) return read(t, '');
    } catch {
      // Some browsers don't allow reading the clipboard; fall back to a box to paste into.
    }
    setPasting(true);
  };

  const save = async () => {
    if (!parsed || !when) return;
    setBusy(true);
    try {
      if (parsed.kind === 'trip') {
        const id = await saveTrip(vehicle.id, parsed, when, fileName);
        onClose();
        nav(`/car/drives/${id}`);
      } else {
        const id = await saveScan(vehicle.id, parsed, when);
        onClose();
        nav(`/diagnostics?scan=${id}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const carName = vehicle.nickname || `${vehicle.year} ${vehicle.model}`;
  const footer = parsed ? (
    <>
      <button className="btn ghost" onClick={() => setParsed(undefined)}>Back</button>
      <button className="btn primary" disabled={busy || !when} onClick={save}>{parsed.kind === 'trip' ? 'Save drive' : parsed.codes.length ? 'Save codes' : 'Save scan'}</button>
    </>
  ) : pasting ? (
    <>
      <button className="btn ghost" onClick={() => setPasting(false)}>Back</button>
      <button className="btn primary" disabled={!pasted.trim()} onClick={() => read(pasted, '')}>Read it</button>
    </>
  ) : undefined;

  return (
    <Modal title="Import from Car Scanner" onClose={onClose} footer={footer}>
      {err && <div className="banner bad"><AlertTriangle size={18} color="var(--bad)" /><div className="small">{err}</div></div>}

      {!parsed && !pasting && (
        <>
          <p className="dim">Bring in a drive Car Scanner recorded, or its trouble code report, for <b>{carName}</b>.</p>
          <div className="import-choices">
            <label className="import-choice">
              <FileUp size={22} />
              <span><b>Choose file</b><small className="dim">A drive (.csv) or a code report</small></span>
              <input type="file" accept=".csv,.txt,text/csv,text/plain,text/comma-separated-values" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onFile(f); }} />
            </label>
            <button className="import-choice" onClick={() => void pasteFromClipboard()}>
              <ClipboardPaste size={22} />
              <span><b>Paste</b><small className="dim">A code report you copied</small></span>
            </button>
          </div>
          <CarScannerHelp />
        </>
      )}

      {pasting && !parsed && (
        <Field label="Paste the trouble code report">
          <textarea className="input mono small" autoFocus rows={8} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={'Car Scanner ELM OBD2\nDTC report\n…'} />
        </Field>
      )}

      {parsed?.kind === 'trip' && <TripPreview t={parsed} />}
      {parsed?.kind === 'codes' && <ScanPreview s={parsed} />}
      {parsed && (
        <Field label={parsed.kind === 'trip' ? 'Drive started' : 'Scanned on'} hint={parsed.kind === 'trip' && !parsed.startedAt ? "The file didn't say when, so check this." : undefined}>
          <input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </Field>
      )}
    </Modal>
  );
}

function TripPreview({ t }: { t: ParsedTrip }) {
  const names = t.recording.series.map((s) => s.label);
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="tiles">
        <div className="tile"><span className="stat-label">Miles</span><span className="tile-value">{t.miles.toFixed(1)}</span></div>
        <div className="tile"><span className="stat-label">Time</span><span className="tile-value">{fmtDuration(t.durationSec)}</span></div>
        <div className="tile"><span className="stat-label">Sensors</span><span className="tile-value">{names.length}</span></div>
      </div>
      <div className="small dim">
        {names.slice(0, 8).join(' · ')}
        {names.length > 8 && ` and ${names.length - 8} more`}
      </div>
    </div>
  );
}

function ScanPreview({ s }: { s: ParsedScan }) {
  if (!s.codes.length)
    return <div className="banner"><div className="small">No trouble codes in this report{s.modules.length ? ` (${s.modules.length} module${s.modules.length === 1 ? '' : 's'} checked)` : ''}. Saving it keeps a record that the car was clean.</div></div>;
  return (
    <div className="group">
      {s.codes.map((c, i) => (
        <div key={`${c.code}-${i}`} className="group-row" style={{ alignItems: 'flex-start' }}>
          <span className="code-chip" style={{ fontSize: 13 }}>{c.code}</span>
          <span className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <span>{c.description || explainCode(c.code).title}</span>
            <span className="small dim">{[c.pending ? 'Pending' : 'Stored', c.module].filter(Boolean).join(' · ')}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
