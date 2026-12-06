import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, ExternalLink, FileUp, ImageUp, Info, Search, Trash2 } from 'lucide-react';
import { countSent, pageImageUrl, sendAllPages, sendProgress, stopSending } from '../lib/pageImages';
import { db, type Manual, type Vehicle } from '../db';
import { indexManual, manualForVehicle, searchManual, tokenize, type SearchHit } from '../lib/manual';
import { useVehicles, vehicleTitle } from '../state/vehicle';
import { Empty, Modal } from '../components/ui';

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return <>{text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>;
}

function Uploader({ vehicle }: { vehicle: Vehicle }) {
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [error, setError] = useState<string>();
  const onFile = async (file?: File) => {
    if (!file) return;
    setError(undefined);
    setProgress({ done: 0, total: 0 });
    try {
      const id = (await db.manuals.add({ vehicleId: vehicle.id, name: file.name, file, pageCount: 0, addedAt: new Date().toISOString(), indexed: false } as never)) as number;
      await db.vehicles.update(vehicle.id, { manualId: id, manualUid: undefined });
      await indexManual(id, file, (done, total) => setProgress({ done, total }));
    } catch (e) {
      setError(`Could not read that PDF: ${(e as Error).message}`);
    } finally {
      setProgress(undefined);
    }
  };
  return (
    <div className="card">
      <Empty icon={<FileUp size={22} />} title={`Add the ${vehicleTitle(vehicle)} manual`}>
        {progress ? (
          <div className="stack" style={{ width: 'min(360px, 100%)' }}>
            <div className="bar"><i style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : '4%' }} /></div>
            <span className="small dim">{progress.total ? `Reading page ${progress.done} of ${progress.total}…` : 'Opening PDF…'}</span>
          </div>
        ) : (
          <label className="btn primary lg" style={{ cursor: 'pointer' }}>
            <FileUp size={18} />Choose PDF
            <input type="file" accept="application/pdf" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        )}
        {error && <p className="small" style={{ color: 'var(--bad)' }}>{error}</p>}
      </Empty>
    </div>
  );
}

function Viewer({ manual, page, onClose }: { manual: Manual; page: number; onClose: () => void }) {
  return manual.file ? <PdfViewer manual={manual} file={manual.file} page={page} onClose={onClose} /> : <TextViewer manual={manual} page={page} onClose={onClose} />;
}

function PdfViewer({ manual, file, page, onClose }: { manual: Manual; file: Blob; page: number; onClose: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <Modal wide title={`${manual.name} · PDF page ${page}`} onClose={onClose}>
      <div className="row" style={{ padding: '8px 14px', borderBottom: '1px solid var(--line)' }}>
        <span className="small dim">If the page doesn’t appear, open it in a new tab.</span>
        <span className="spacer" />
        <a className="btn sm" href={`${url}#page=${page}`} target="_blank" rel="noreferrer"><ExternalLink size={14} />New tab</a>
      </div>
      <iframe title="Service manual" src={`${url}#page=${page}`} style={{ flex: 1, width: '100%', border: 0, minHeight: 0 }} />
    </Modal>
  );
}

/** On a device that doesn't have the PDF, show the page's picture (when the PDF's device has sent it) and its text, which syncs. */
function TextViewer({ manual, page, onClose }: { manual: Manual; page: number; onClose: () => void }) {
  const [p, setP] = useState(page);
  const text = useLiveQuery(() => db.manualPages.where('[manualId+page]').equals([manual.id, p]).first().then((r) => r?.text ?? ''), [manual.id, p]);
  const [img, setImg] = useState<{ page: number; url: string | null }>();
  const [showText, setShowText] = useState(false);
  useEffect(() => {
    let live = true;
    void pageImageUrl(manual, p).then((url) => live && setImg({ page: p, url }));
    return () => {
      live = false;
    };
  }, [manual, p]);
  const picture = img?.page === p ? img.url : undefined;
  return (
    <Modal
      wide
      title={`${manual.name} · page ${p}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" disabled={p <= 1} onClick={() => setP(p - 1)}>Previous page</button>
          <button className="btn" disabled={!!manual.pageCount && p >= manual.pageCount} onClick={() => setP(p + 1)}>Next page</button>
        </>
      }
    >
      <div style={{ overflow: 'auto', flex: 1 }}>
        {picture && (
          <a href={picture} target="_blank" rel="noreferrer" title="Open full size">
            <img src={picture} alt={`Page ${p}`} style={{ display: 'block', width: '100%', height: 'auto', background: '#fff' }} />
          </a>
        )}
        {picture && (
          <div style={{ padding: '10px 18px' }}>
            <button className="btn sm" onClick={() => setShowText(!showText)}>{showText ? 'Hide text' : 'Show text'}</button>
          </div>
        )}
        {(!picture || showText) && (
          <pre className="manual-text">{text || (text === '' ? 'No text on this page (it may be a diagram).' : 'Loading…')}</pre>
        )}
      </div>
    </Modal>
  );
}

/** On the device that has the PDF: send a picture of every page to the account, so phones show the diagrams too. */
function PageSender({ manual }: { manual: Manual }) {
  const all = useSyncExternalStore(sendProgress.subscribe, sendProgress.get);
  const live = all.get(manual.id);
  const [sent, setSent] = useState<number>();
  useEffect(() => {
    void countSent(manual).then(setSent).catch(() => undefined);
  }, [manual]);
  const done = live?.done ?? sent;
  if (done === undefined) return null;
  const total = manual.pageCount;
  if (!live && done >= total) return null;
  if (live && !live.running && !live.error && done >= total)
    return <div className="banner small"><ImageUp size={18} color="var(--ok)" /><div>All {total} page pictures are in your account. They now show on your other devices.</div></div>;
  return (
    <div className="card">
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <ImageUp size={20} color="var(--info)" />
        <div style={{ flex: 1, minWidth: 200 }}>
          <b>Pictures for your phone</b>
          <div className="small dim">
            {live?.running
              ? `Sending page ${done} of ${total} in the background. It carries on whenever the app is open on this computer.`
              : `${done} of ${total} pages sent. The rest send by themselves whenever the app is open here.`}
          </div>
          {(live?.running || done > 0) && <div className="bar" style={{ marginTop: 8 }}><i style={{ width: `${(done / total) * 100}%` }} /></div>}
          {live?.error && <div className="small" style={{ color: 'var(--bad)', marginTop: 6 }}>{live.error}</div>}
        </div>
        {live?.running ? (
          <button className="btn" onClick={() => stopSending(manual.id)}>Stop</button>
        ) : (
          <button className="btn primary" onClick={() => void sendAllPages(manual)}>{done > 0 ? 'Send the rest' : 'Send pictures'}</button>
        )}
      </div>
    </div>
  );
}

export default function ManualPage() {
  const { active } = useVehicles();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const code = params.get('code');
  const [hits, setHits] = useState<SearchHit[]>();
  const [open, setOpen] = useState<number>();
  const manual = useLiveQuery(() => manualForVehicle(active), [active?.id, active?.manualId]);

  const run = async (query: string) => {
    if (!manual?.indexed || !query.trim()) return setHits(undefined);
    let results = await searchManual(manual.id, query);
    if (code) {
      // Service manuals usually have a section titled with the code itself; rank those first.
      const byCode = await searchManual(manual.id, code, 8);
      const seen = new Set(byCode.map((h) => h.page));
      results = [...byCode.map((h) => ({ ...h, score: h.score + 100 })), ...results.filter((h) => !seen.has(h.page))];
    }
    setHits(results);
  };

  // ?page=N (from a repair guide's citation) opens that page straight away.
  const pageParam = Number(params.get('page')) || undefined;
  useEffect(() => {
    if (manual && pageParam) setOpen(pageParam);
  }, [manual?.id, pageParam]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void run(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manual?.id, manual?.indexed]);

  if (!active)
    return <div className="card"><Empty icon={<BookOpen size={22} />} title="Add your car to start"><Link to="/welcome" className="btn primary">Add your car</Link></Empty></div>;

  const remove = async () => {
    if (!manual || !window.confirm('Remove this manual from the app?')) return;
    await db.manualPages.where('manualId').equals(manual.id).delete();
    await db.manuals.delete(manual.id);
    await db.vehicles.update(active.id, { manualId: undefined, manualUid: undefined });
  };

  const terms = tokenize(q + (code ? ' ' + code : ''));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Manual</h1>
          {manual && <p className="dim">{manual.pageCount} pages</p>}
        </div>
        {manual && <button className="btn ghost" onClick={remove}><Trash2 size={16} />Remove</button>}
      </div>

      {!manual || !manual.indexed ? (
        <Uploader vehicle={active} />
      ) : (
        <>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              setParams(q ? { q } : {});
              void run(q);
            }}
          >
            <div style={{ position: 'relative', flex: 1 }}>
              <Search size={16} className="faint" style={{ position: 'absolute', left: 12, top: 12 }} />
              <input className="input" style={{ paddingLeft: 36 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the manual" autoFocus />
            </div>
            <button className="btn primary" type="submit">Search</button>
          </form>
          {manual.textPages !== undefined && manual.textPages < manual.pageCount * 0.2 && (
            <div className="banner warn">
              <Info size={18} color="var(--warn)" />
              <div className="small">
                Only {manual.textPages} of {manual.pageCount} pages have text the app can read. This PDF is probably scanned images, so search will miss most of it. A text-based copy of the manual will work much better.
              </div>
            </div>
          )}
          {manual.file && <PageSender manual={manual} />}
          {code && <div className="banner"><Info size={18} color="var(--info)" /><div className="small">Showing manual pages for trouble code <b className="mono">{code}</b>.</div></div>}
          {hits && (hits.length ? (
            <div className="card">
              <div className="list">
                {hits.map((h) => (
                  <button key={h.page} className="list-item" style={{ background: 'none', border: 0, borderTop: '1px solid var(--line)', textAlign: 'left', cursor: 'pointer', width: '100%' }} onClick={() => setOpen(h.page)}>
                    <span className="code-chip" style={{ fontSize: 12, minWidth: 64, textAlign: 'center' }} title={`PDF page ${h.page}`}>{h.label ?? `p. ${h.page}`}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      {h.title && <span style={{ display: 'block', fontWeight: 600, marginBottom: 2 }}>{h.title}</span>}
                      <span className="small dim"><Highlight text={h.snippet} terms={terms} /></span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="dim">No pages matched. Try fewer or different words.</p>
          ))}
        </>
      )}
      {manual && open && <Viewer manual={manual} page={open} onClose={() => setOpen(undefined)} />}
    </>
  );
}
