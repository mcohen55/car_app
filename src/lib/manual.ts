import { db, type ManualPage } from '../db';

/** Extract the text of every page of a PDF and store it for search. */
export async function indexManual(manualId: number, file: Blob, onProgress?: (done: number, total: number) => void) {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  // Read the file in slices instead of loading it all into memory, so very large
  // manuals (factory service manuals can be close to 1 GB) don't crash the tab.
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
  const task = pdfjs.getDocument({ range, rangeChunkSize: 1 << 20, disableAutoFetch: true, disableStream: true });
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
  score: number;
  snippet: string;
  matched: string[];
}

const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'and', 'for', 'on', 'in', 'how', 'do', 'i', 'my', 'is', 'what', 'with']);

export function tokenize(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[^a-z0-9.\-]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/** Rank pages by term hits, with a bonus for the exact phrase and for pages that look like spec tables. */
export function rankPages(pages: { page: number; text: string }[], query: string, limit = 20): SearchHit[] {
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
    if (wantsSpec && /n·m|nm\b|ft·lbf|ft-lb|lbf·ft|kgf/i.test(p.text)) score += 2;
    hits.push({ page: p.page, score, matched, snippet: makeSnippet(p.text, matched) });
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
