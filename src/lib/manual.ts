import { db, type Manual, type ManualPage, type Vehicle } from '../db';

/** The manual to show for a car: the one it points at, or else the fullest manual saved for it.
 *  The fallback keeps manuals visible on a device where the car's link didn't come through. */
export async function manualForVehicle(vehicle?: Pick<Vehicle, 'id' | 'manualId'>): Promise<Manual | undefined> {
  if (!vehicle) return undefined;
  const linked = vehicle.manualId ? await db.manuals.get(vehicle.manualId) : undefined;
  if (linked) return linked;
  const own = (await db.manuals.where('vehicleId').equals(vehicle.id).toArray()).filter((m) => m.indexed);
  own.sort((a, b) => b.pageCount - a.pageCount || Number(!!b.file) - Number(!!a.file) || (b.addedAt ?? '').localeCompare(a.addedAt ?? ''));
  return own[0];
}

/** Open a PDF of any size by reading it in slices instead of loading it all into memory, so very large
 *  manuals (factory service manuals can be close to 1 GB) don't crash the tab. */
export async function openLargePdf(file: Blob) {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  class BlobRange extends pdfjs.PDFDataRangeTransport {
    requestDataRange(begin: number, end: number) {
      void file
        .slice(begin, end)
        .arrayBuffer()
        .then((buf) => this.onDataRange(begin, new Uint8Array(buf)));
    }
  }
  const head = new Uint8Array(await file.slice(0, Math.min(file.size, 65536)).arrayBuffer());
  const range = new BlobRange(file.size, head);
  return pdfjs.getDocument({ range, rangeChunkSize: 1 << 20, disableAutoFetch: true, disableStream: true });
}

/** Extract the text of every page of a PDF and store it for search. */
export async function indexManual(manualId: number, file: Blob, onProgress?: (done: number, total: number) => void) {
  const task = await openLargePdf(file);
  const doc = await task.promise;
  await db.manuals.update(manualId, { pageCount: doc.numPages });
  await db.manualPages.where('manualId').equals(manualId).delete();

  let batch: ManualPage[] = [];
  let textPages = 0;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : ''))
      .join('')
      .replace(/[ \t]+/g, ' ')
      .trim();
    if (text.length > 40) textPages++;
    batch.push({ manualId, page: i, text });
    if (batch.length >= 25 || i === doc.numPages) {
      await db.manualPages.bulkAdd(batch);
      batch = [];
      onProgress?.(i, doc.numPages);
    }
    page.cleanup();
  }
  await db.manuals.update(manualId, { indexed: true, textPages });
  await task.destroy();
}

export interface SearchHit {
  page: number;
  /** The page number printed in the manual itself, like "19-14". */
  label?: string;
  title?: string;
  score: number;
  snippet: string;
  matched: string[];
}

const STOP = new Set([
  'the', 'a', 'an', 'of', 'to', 'and', 'for', 'on', 'in', 'how', 'do', 'i', 'my', 'is', 'what', 'with',
  // question words, so a typed question searches on what it's about
  'does', 'much', 'many', 'can', 'should', 'where', 'when', 'why', 'which', 'it', 'me', 'are', 'there', 'this', 'that', 'need', 'use', 'take', 'car',
]);

export function tokenize(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[^a-z0-9.\-]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/** Rank pages by term hits, with a bonus for the exact phrase and for pages that look like spec tables. */
/** Service manuals print section-style page numbers ("19-14") in the footer or header. */
export function pageLabel(text: string): string | undefined {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const l of [...lines.slice(-3).reverse(), ...lines.slice(0, 2)]) {
    const m = l.match(/^(\d{1,2}-\d{1,3})$/);
    if (m) return m[1];
  }
  return undefined;
}

/** First non-trivial lines of a page, which on service manual pages are the section and procedure titles. */
export function pageTitle(text: string): string {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 3 && /[a-z]{3}/i.test(l))
    .slice(0, 2)
    .join(' · ')
    .slice(0, 120);
}

export function rankPages(pages: { page: number; text: string }[], query: string, limit = 20): SearchHit[] {
  // "page 19-34" or just "19-34" jumps to the page with that printed number.
  const ref = query.trim().match(/^(?:page\s+)?(\d{1,2}-\d{1,3})$/i);
  if (ref) {
    const hit = pages.find((p) => pageLabel(p.text) === ref[1]);
    if (hit) return [{ page: hit.page, label: ref[1], title: pageTitle(hit.text), score: 100, matched: [], snippet: hit.text.slice(0, 220).replace(/\s+/g, ' ') }];
  }
  const terms = tokenize(query);
  if (!terms.length) return [];
  const phrase = query.trim().toLowerCase();
  const wantsSpec = /torque|spec|capacity|clearance|gap|n·m|ft.?lb/i.test(query);
  const hits: SearchHit[] = [];

  for (const p of pages) {
    const lower = p.text.toLowerCase();
    let score = 0;
    const matched: string[] = [];
    for (const t of terms) {
      let n = 0;
      let idx = lower.indexOf(t);
      while (idx !== -1 && n < 20) {
        n++;
        idx = lower.indexOf(t, idx + t.length);
      }
      if (n) {
        matched.push(t);
        score += 1 + Math.log2(1 + n);
      }
    }
    if (!matched.length) continue;
    score *= matched.length / terms.length; // reward pages that match every term
    if (terms.length > 1 && lower.includes(phrase)) score += 6;
    if (wantsSpec && /n·m|nm\b|n-m|ft·lbf|ft-lb|lbf·ft|kgf/i.test(p.text)) score += 2;
    // Terms in the page heading mean the page is about this, not just mentioning it.
    const title = pageTitle(p.text);
    const head = title.toLowerCase();
    score += 2.5 * terms.filter((t) => head.includes(t)).length;
    // Contents and index pages are lists of dotted leaders; push them down.
    if ((p.text.match(/\.{5,}/g) ?? []).length >= 5) score *= 0.5;
    hits.push({ page: p.page, label: pageLabel(p.text), title, score, matched, snippet: makeSnippet(p.text, matched) });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

function makeSnippet(text: string, terms: string[], radius = 110): string {
  const lower = text.toLowerCase();
  const first = terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, first - radius);
  const end = Math.min(text.length, first + radius * 2);
  return (start > 0 ? '…' : '') + text.slice(start, end).replace(/\s+/g, ' ').trim() + (end < text.length ? '…' : '');
}

export async function searchManual(manualId: number, query: string, limit = 20): Promise<SearchHit[]> {
  const pages = await db.manualPages.where('manualId').equals(manualId).toArray();
  return rankPages(pages, query, limit);
}
