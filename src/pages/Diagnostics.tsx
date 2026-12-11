import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Download, X, Hammer, CheckCircle2, CircleDashed, Eraser, Leaf, ScanLine, Search, Zap } from 'lucide-react';
import { useObd } from '../state/obd';
import { useVehicles } from '../state/vehicle';
import { isValidCode } from '../lib/obd/dtc';
import { CodeGroups, CodeRow } from '../components/CodeGroups';
import type { CodeScanResult } from '../state/obd';
import type { MonitorStatus } from '../lib/obd/pids';
import { db } from '../db';
import { Modal, fmtDate } from '../components/ui';
import { CarScannerImportModal } from '../components/CarScannerImport';
import { misfireVerdict, type CylinderMisfire } from '../lib/obd/mode06';


const VERDICT_ICON = { ok: <CheckCircle2 size={18} color="var(--ok)" />, warn: <AlertTriangle size={18} color="var(--warn)" />, bad: <AlertTriangle size={18} color="var(--bad)" /> };

/** Misfires per cylinder from the engine computer's own counters, with a plain-English read. */
function MisfireCard({ cyls }: { cyls: CylinderMisfire[] }) {
  const v = misfireVerdict(cyls);
  const max = Math.max(10, ...cyls.map((c) => Math.max(c.recent ?? 0, c.average ?? 0)));
  const nav = useNavigate();
  return (
    <div className="card">
      <div className="card-head"><h2><Zap size={18} style={{ verticalAlign: -3, marginRight: 6 }} />Misfire check</h2></div>
      <div className="row" style={{ alignItems: 'flex-start', gap: 10, marginBottom: 14 }}>
        <span style={{ marginTop: 2 }}>{VERDICT_ICON[v.level]}</span>
        <div><b>{v.title}</b><p className="small dim" style={{ margin: '2px 0 0' }}>{v.detail}</p></div>
      </div>
      <div className="misfire-bars" role="table" aria-label="Misfires per cylinder">
        {cyls.map((c) => (
          <div key={c.cylinder} className="misfire-row" role="row">
            <span className="small" role="cell">Cylinder {c.cylinder}</span>
            <span className="misfire-track" role="cell" aria-label={`${c.recent ?? 0} misfires this drive, ${c.average ?? 0} average`}>
              <i className={`misfire-fill ${v.level !== 'ok' && Math.max(c.recent ?? 0, c.average ?? 0) >= 10 ? v.level : ''}`} style={{ width: `${(Math.max(c.recent ?? 0, c.average ?? 0) / max) * 100}%` }} />
            </span>
            <span className="small num" role="cell" style={{ minWidth: 64, textAlign: 'right' }}>{c.recent ?? '—'}<span className="faint"> / {c.average ?? '—'}</span></span>
          </div>
        ))}
      </div>
      <p className="small faint" style={{ margin: '10px 0 0' }}>Numbers are misfires in the latest drive / average over the last 10 drives, counted by the engine computer.</p>
      {v.level !== 'ok' && (
        <button className="btn sm" style={{ marginTop: 12 }} onClick={() => nav(`/fix/new?q=${encodeURIComponent(`${v.title}. Misfire counts per cylinder (latest/10-drive average): ${cyls.map((c) => `cyl ${c.cylinder} ${c.recent ?? '?'}/${c.average ?? '?'}`).join(', ')}`)}`)}><Hammer size={15} />Fix it myself</button>
      )}
    </div>
  );
}

function Readiness({ m }: { m: MonitorStatus }) {
  const notReady = m.monitors.filter((x) => !x.ready);
  // Most US states allow one incomplete monitor for 2001+ vehicles.
  const pass = !m.milOn && notReady.length <= 1;
  const verdict = m.milOn ? 'Would fail: check engine light is on' : pass ? 'Likely to pass' : 'Not ready yet';
  return (
    <div className="card">
      <div className="card-head">
        <h2><Leaf size={18} style={{ verticalAlign: -3, marginRight: 6 }} />Emissions readiness</h2>
        <span className={`pill ${pass ? 'ok' : m.milOn ? 'bad' : 'warn'}`}><span className="dot" />{verdict}</span>
      </div>
      <p className="small dim" style={{ marginBottom: 12 }}>
        Check engine light {m.milOn ? <b style={{ color: 'var(--bad)' }}>ON</b> : 'off'} · {m.dtcCount} stored code{m.dtcCount === 1 ? '' : 's'}.
        {notReady.length > 0 && ' Monitors that are not ready usually finish after a few days of mixed driving, especially after codes were cleared or the battery was disconnected.'}
      </p>
      <div className="grid grid-3">
        {m.monitors.map((x) => (
          <div key={x.name} className="row small">
            {x.ready ? <CheckCircle2 size={16} color="var(--ok)" /> : <CircleDashed size={16} color="var(--warn)" />}
            {x.name}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DiagnosticsPage() {
  const { active } = useVehicles();
  const obd = useObd();
  const [lookup, setLookup] = useState('');
  const [result, setResult] = useState<CodeScanResult>();
  const [scanning, setScanning] = useState<string | false>(false);
  const [err, setErr] = useState<string>();
  const [confirmClear, setConfirmClear] = useState(false);
  const [importing, setImporting] = useState(false);
  const [params, setParams] = useSearchParams();
  const scanId = Number(params.get('scan')) || undefined;
  const saved = useLiveQuery(() => (scanId ? db.scans.get(scanId) : undefined), [scanId]);
  const history = useLiveQuery(() => (active ? db.scans.where('vehicleId').equals(active.id).reverse().sortBy('date') : []), [active?.id]);

  const connected = obd.status === 'connected';
  const scan = async () => {
    setScanning('Scanning…');
    setErr(undefined);
    try {
      setResult(await obd.readCodes((text) => setScanning(text)));
      setParams({}, { replace: true });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setScanning(false);
    }
  };
  const clear = async () => {
    setConfirmClear(false);
    await obd.clearCodes();
    await scan();
  };

  const lookupCode = lookup.trim().toUpperCase();
  const total = result ? result.stored.length + result.pending.length + result.permanent.length : 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Trouble codes</h1>
        </div>
        <div className="row wrap">
          {active && <button className="btn" onClick={() => setImporting(true)}><Download size={16} />Import from Car Scanner</button>}
          {connected ? (
            <>
              {result && total > 0 && <button className="btn" onClick={() => setConfirmClear(true)}><Eraser size={16} />Clear codes</button>}
              <button className="btn primary" onClick={scan} disabled={!!scanning}><ScanLine size={16} />{scanning ? 'Scanning…' : 'Scan for codes'}</button>
            </>
          ) : (
            <Link className="btn primary" to="/dashboard"><ScanLine size={16} />Connect to scan</Link>
          )}
        </div>
      </div>

      {err && <div className="banner bad"><AlertTriangle size={18} color="var(--bad)" /><div className="small">{err}</div></div>}

      {scanning && <div className="banner"><ScanLine size={18} color="var(--info)" /><div className="small">{scanning} This can take up to a minute. Keep the engine running or the ignition on.</div></div>}

      {result && <CodeGroups stored={result.stored} pending={result.pending.filter((c) => !result.stored.includes(c))} permanent={result.permanent} modules={result.modules} freeze={result.freeze} make={active?.make} />}
      {!!result?.misfires.length && <MisfireCard cyls={result.misfires} />}
      {result?.monitors && <Readiness m={result.monitors} />}

      {!result && saved && saved.vehicleId === active?.id && <SavedScan scan={saved} onClose={() => setParams({}, { replace: true })} />}

      <div className="card">
        <div className="card-head"><h2>Look up a code</h2></div>
        <div className="row">
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={16} className="faint" style={{ position: 'absolute', left: 12, top: 12 }} />
            <input className="input mono" style={{ paddingLeft: 36 }} value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="P0420" maxLength={5} />
          </div>
        </div>
        {lookupCode.length === 5 && (isValidCode(lookupCode) ? <div style={{ marginTop: 14 }}><CodeRow key={lookupCode} code={lookupCode} open /></div> : <p className="small dim" style={{ marginTop: 10 }}>Codes look like a letter (P, B, C or U) and four characters, e.g. P0301.</p>)}
      </div>

      {!!history?.length && (
        <div className="card">
          <div className="card-head"><h2>Scan history</h2></div>
          <div className="list">
            {history.slice(0, 10).map((s) => (
              <div key={s.id} className={`list-item ${s.id === scanId ? 'selected' : ''}`}>
                <button className="linkish small dim" style={{ width: 100, textAlign: 'left' }} onClick={() => { setResult(undefined); setParams({ scan: String(s.id) }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} title="Open this scan">{fmtDate(s.date)}{s.source === 'carscanner' && <span className="faint" style={{ display: 'block', fontSize: 11 }}>Car Scanner</span>}</button>
                <div className="row wrap" style={{ flex: 1, gap: 6 }}>
                  {s.cleared ? <span className="pill">Codes cleared</span> : historyCodes(s).length === 0 ? <span className="pill ok">No codes</span> : historyCodes(s).map((c) => <button key={c} className="code-chip" style={{ fontSize: 13, cursor: 'pointer' }} onClick={() => setLookup(c)}>{c}</button>)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {importing && active && <CarScannerImportModal vehicle={active} onClose={() => setImporting(false)} />}

      {confirmClear && (
        <Modal title="Clear trouble codes?" onClose={() => setConfirmClear(false)} footer={<><button className="btn ghost" onClick={() => setConfirmClear(false)}>Keep codes</button><button className="btn danger-fill" onClick={clear}><Eraser size={16} />Clear codes</button></>}>
          <div className="clear-warn">
            <AlertTriangle size={20} />
            <p><b>Clearing doesn’t fix anything.</b> If the problem is still there, the light comes back, often within a drive or two.</p>
          </div>
          <ul className="clear-list">
            <li>The check-engine light turns off and these codes are erased from the car: <span className="mono">{result ? [...new Set([...result.stored, ...result.pending])].join(', ') : ''}</span>. WrenchRookie keeps a copy in this car’s scan history.</li>
            <li>Freeze-frame data is erased.</li>
            <li>Emissions readiness resets: the car won’t pass an emissions or smog test until it has been driven for a few days.</li>
            <li>Permanent codes stay until the car proves the repair over a few drives, and codes in other modules (brakes, airbags, body) aren’t touched.</li>
          </ul>
        </Modal>
      )}
    </>
  );
}

/** A scan saved earlier (for example one imported from Car Scanner), shown like a fresh one. */
function SavedScan({ scan, onClose }: { scan: import('../db').DtcScan; onClose: () => void }) {
  const detailFor = (code: string) => scan.details?.find((d) => d.code === code);
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h2>Scan from {fmtDate(scan.date)}</h2>
          <p className="small dim">
            {scan.source === 'carscanner' ? 'Imported from Car Scanner' : 'Scanned in WrenchRookie'}
            {scan.modules?.length ? ` · ${scan.modules.length} module${scan.modules.length === 1 ? '' : 's'} checked` : ''}
          </p>
        </div>
        <button className="btn ghost sm" onClick={onClose} aria-label="Close scan"><X size={18} /></button>
      </div>
      {scan.cleared ? (
        <div className="card"><p className="small dim">Codes were cleared on this day.</p></div>
      ) : (
        <CodeGroups
          stored={scan.stored}
          pending={scan.pending.filter((c) => !scan.stored.includes(c))}
          permanent={scan.permanent}
          modules={scan.moduleScan}
          freeze={scan.freezeFrame}
          detailFor={detailFor}
        />
      )}
      {!!scan.misfires?.length && <MisfireCard cyls={scan.misfires} />}
    </div>
  );
}

/** Every code in a saved scan, for the history list, without repeats. */
const historyCodes = (s: import('../db').DtcScan) => [...new Set([...s.stored, ...s.pending, ...(s.permanent ?? []), ...(s.moduleScan?.codes.map((c) => c.code) ?? [])])];
