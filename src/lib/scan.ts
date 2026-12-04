// Turns photos or PDFs of a mechanic's bill or estimate into pages small enough to upload,
// sends them to the server for the AI to read, and shapes the answer into a draft to review.
import type { LineItem, Vehicle } from '../db';
import { supabase } from './supabase';

export interface ScanPage {
  mediaType: 'image/jpeg' | 'application/pdf';
  /** base64, no data: prefix */
  data: string;
  /** For thumbnails. */
  previewUrl?: string;
  name: string;
}

export interface ScanResult {
  readable: boolean;
  problem: string | null;
  docType: 'bill' | 'estimate' | 'unclear';
  shop: string | null;
  date: string | null;
  odometer: number | null;
  documentNumber: string | null;
  vehicleOnDocument: string | null;
  summary: string;
  lineItems: { description: string; category: LineItem['category']; partNumber: string | null; quantity: number | null; amount: number | null }[];
  partsTotal: number | null;
  laborTotal: number | null;
  taxTotal: number | null;
  total: number | null;
  scheduleItemIds: string[];
  recommendations: { description: string; estimatedCost: number | null; urgency: 'now' | 'soon' | 'later' | 'unknown' }[];
  notes: string | null;
}

// Vercel accepts request bodies up to 4.5 MB; base64 adds a third. Keep well under.
const BODY_BUDGET = 3_600_000;
const PDF_DIRECT_MAX = 2_400_000;
export const MAX_PAGES = 8;

const toBase64 = async (blob: Blob) => {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
};

const canvasToJpeg = (canvas: HTMLCanvasElement | OffscreenCanvas, quality: number): Promise<Blob> =>
  'convertToBlob' in canvas
    ? canvas.convertToBlob({ type: 'image/jpeg', quality })
    : new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not compress the photo'))), 'image/jpeg', quality));

/** Draw a bitmap at most maxSide pixels on its long side, as JPEG. Receipts stay legible at ~2000 px. */
async function encode(source: ImageBitmap | HTMLCanvasElement, maxSide: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const w = Math.round(source.width * scale);
  const h = Math.round(source.height * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  return canvasToJpeg(c, quality);
}

/** Shrink until it fits its share of the upload budget. */
async function fit(source: ImageBitmap | HTMLCanvasElement, budget: number): Promise<Blob> {
  const tries: [number, number][] = [[2000, 0.85], [1800, 0.78], [1600, 0.72], [1400, 0.66], [1200, 0.6]];
  let blob: Blob | undefined;
  for (const [side, q] of tries) {
    blob = await encode(source, side, q);
    if (blob.size * 1.34 <= budget) break;
  }
  return blob!;
}

async function imagePage(file: File, budget: number): Promise<ScanPage> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(
      /heic|heif/i.test(file.type + file.name)
        ? `${file.name} is an iPhone HEIC photo this browser can't open. Take the photo from the app on your iPhone, or save it as JPG first.`
        : `${file.name} couldn't be opened as a picture.`,
    );
  }
  const blob = await fit(bmp, budget);
  bmp.close();
  return { mediaType: 'image/jpeg', data: await toBase64(blob), previewUrl: URL.createObjectURL(blob), name: file.name };
}

/** Small PDFs go as they are (the AI reads text and layout); big or scanned ones become page pictures. */
async function pdfPages(file: File, budgetEach: (n: number) => number): Promise<ScanPage[]> {
  if (file.size <= PDF_DIRECT_MAX) return [{ mediaType: 'application/pdf', data: await toBase64(file), name: file.name }];
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const n = Math.min(doc.numPages, MAX_PAGES);
  const out: ScanPage[] = [];
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 2000 / Math.max(base.width, base.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
    const blob = await fit(canvas, budgetEach(n));
    out.push({ mediaType: 'image/jpeg', data: await toBase64(blob), previewUrl: URL.createObjectURL(blob), name: `${file.name} p${i}` });
  }
  await task.destroy();
  return out;
}

/** Prepare picked files (photos and/or PDFs), keeping the whole upload under the size limit. */
export async function preparePages(files: File[], already: ScanPage[]): Promise<ScanPage[]> {
  const used = already.reduce((s, p) => s + p.data.length, 0);
  const slots = Math.max(1, Math.min(MAX_PAGES, already.length + files.length));
  const each = () => Math.max(250_000, (BODY_BUDGET - used) / Math.max(1, slots - already.length));
  const out: ScanPage[] = [];
  for (const f of files) {
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) out.push(...(await pdfPages(f, (n) => (BODY_BUDGET - used) / n)));
    else out.push(await imagePage(f, each()));
  }
  return out;
}

export const uploadSize = (pages: ScanPage[]) => pages.reduce((s, p) => s + p.data.length, 0);
export const UPLOAD_LIMIT = 4_200_000;

export async function readDocument(pages: ScanPage[], vehicle: Vehicle): Promise<{ result: ScanResult; cost?: number }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Please sign in to scan documents.');
  let res: Response;
  try {
    res = await fetch('/api/scan-document', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        pages: pages.map(({ mediaType, data }) => ({ mediaType, data })),
        vehicle: { year: vehicle.year, make: vehicle.make, model: vehicle.model, trim: vehicle.trim, engine: vehicle.engine, odometer: vehicle.odometer, vin: vehicle.vin },
        schedule: vehicle.schedule.map((i) => ({ id: i.id, name: i.name })),
      }),
    });
  } catch {
    throw new Error("Couldn't reach the app's server. Check your internet connection and try again.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? (res.status === 413 ? 'The photos are too large. Try fewer pages.' : `Scanning failed (${res.status}).`));
  return body;
}

/** What the review screen edits, then saves. */
export interface Draft {
  kind: 'bill' | 'estimate';
  vehicleId: number;
  date: string;
  odometer: string;
  shop: string;
  documentNumber: string;
  summary: string;
  total: string;
  itemIds: string[];
  lineItems: LineItem[];
  notes: string;
  recommendations: LineItem[];
  saveRecommendations: boolean;
}

const fmtUrgency = { now: 'needed now', soon: 'soon', later: 'later', unknown: '' } as const;

export function draftFrom(r: ScanResult, vehicle: Vehicle, todayIso: string): Draft {
  const lines = r.lineItems.map((l) => ({
    description: l.description,
    category: l.category,
    partNumber: l.partNumber ?? undefined,
    quantity: l.quantity ?? undefined,
    amount: l.amount ?? undefined,
  }));
  const sumLines = lines.reduce((s, l) => s + (l.amount ?? 0), 0);
  const total = r.total ?? (lines.length && sumLines ? Math.round(sumLines * 100) / 100 : null);
  const known = new Set(vehicle.schedule.map((i) => i.id));
  return {
    kind: r.docType === 'estimate' ? 'estimate' : 'bill',
    vehicleId: vehicle.id,
    date: r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : todayIso,
    odometer: r.odometer ? String(r.odometer) : '',
    shop: r.shop ?? '',
    documentNumber: r.documentNumber ?? '',
    summary: r.summary,
    total: total != null ? total.toFixed(2) : '',
    itemIds: r.scheduleItemIds.filter((id) => known.has(id)),
    lineItems: lines,
    notes: r.notes ?? '',
    recommendations: r.recommendations.map((x) => ({
      description: [x.description, fmtUrgency[x.urgency] && `(${fmtUrgency[x.urgency]})`].filter(Boolean).join(' '),
      category: 'other' as const,
      amount: x.estimatedCost ?? undefined,
    })),
    saveRecommendations: r.recommendations.length > 0,
  };
}

export const money = (n?: number) =>
  n == null ? '' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

/** Parts / labor / tax split for display, from the line items. */
export function splitTotals(lines: LineItem[]) {
  const t = { parts: 0, labor: 0, other: 0 };
  for (const l of lines) {
    const a = l.amount ?? 0;
    if (l.category === 'part' || l.category === 'fluid') t.parts += a;
    else if (l.category === 'labor') t.labor += a;
    else t.other += a;
  }
  return t;
}
