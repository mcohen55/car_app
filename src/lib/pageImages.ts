// Pictures of manual pages for repair guides. A page is drawn from the PDF on the device that has it,
// then saved to the account's private storage so the phone (which only has the text) can show it too.
import { db, type Manual } from '../db';
import { openLargePdf } from './manual';
import { supabase } from './supabase';

export const BUCKET = 'manual-pages';

/** Where a page picture lives in storage. The first folder must be the owner's id (storage rules check it). */
export const pagePath = (userId: string, manualUid: string, page: number) => `${userId}/${manualUid}/${page}.jpg`;

const docs = new Map<number, ReturnType<typeof openLargePdf>>();
const urls = new Map<string, Promise<string | null>>();

/** Draw one PDF page as a JPEG about `width` pixels wide. */
export async function renderPage(manual: Manual, page: number, width = 1400, quality = 0.82): Promise<Blob> {
  if (!manual.file) throw new Error('This device does not have the PDF.');
  let task = docs.get(manual.id);
  if (!task) docs.set(manual.id, (task = openLargePdf(manual.file)));
  const doc = await (await task).promise;
  const p = await doc.getPage(page);
  const base = p.getViewport({ scale: 1 });
  const viewport = p.getViewport({ scale: Math.min(3, width / base.width) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await p.render({ canvasContext: ctx, viewport, canvas }).promise;
  p.cleanup();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the page'))), 'image/jpeg', quality));
}

async function userId() {
  return (await supabase.auth.getSession()).data.session?.user.id;
}

/**
 * A URL for a picture of a manual page, or null when no device has made one yet and this device has no PDF.
 * Pictures already in storage are used as they are; otherwise this device draws the page and uploads it.
 */
export function pageImageUrl(manual: Manual, page: number): Promise<string | null> {
  const key = `${manual.uid}:${page}`;
  let hit = urls.get(key);
  if (!hit) {
    hit = (async () => {
      const uid = await userId();
      if (uid && manual.uid) {
        const path = pagePath(uid, manual.uid, page);
        // The same PDF may have been added twice; its pictures can sit under either copy.
        for (const m of [manual.uid, ...(await twinUids(manual))]) {
          const { data } = await supabase.storage.from(BUCKET).createSignedUrl(pagePath(uid, m, page), 60 * 60 * 24);
          if (data?.signedUrl) return data.signedUrl;
        }
        if (manual.file) {
          const blob = await renderPage(manual, page);
          await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: true }).catch(() => undefined);
          return URL.createObjectURL(blob);
        }
        return null;
      }
      return manual.file ? URL.createObjectURL(await renderPage(manual, page)) : null;
    })().catch(() => null);
    urls.set(key, hit);
    void hit.then((u) => u === null && urls.delete(key)); // try again next time
  }
  return hit;
}

/** Other copies of the same manual (same name and page count) in this account. */
async function twinUids(manual: Manual): Promise<string[]> {
  const all = await db.manuals.toArray();
  return all.filter((m) => m.uid && m.uid !== manual.uid && m.name === manual.name && m.pageCount === manual.pageCount).map((m) => m.uid!);
}

// ---------- sending every page picture, so other devices can show them ----------

/** Smaller than guide pictures so a whole service manual fits the free storage plan (1 GB). */
const BULK_WIDTH = 1000;
const BULK_QUALITY = 0.6;
/** Stop before the account's storage gets close to the free plan's 1 GB. */
export const STORAGE_BUDGET = 850 * 1024 * 1024;

export interface SendProgress {
  manualId: number;
  done: number;
  total: number;
  running: boolean;
  error?: string;
}
let progress = new Map<number, SendProgress>();
const progressListeners = new Set<() => void>();
const emit = (p: SendProgress) => {
  progress = new Map(progress).set(p.manualId, p);
  progressListeners.forEach((l) => l());
};
export const sendProgress = {
  get: () => progress,
  subscribe: (l: () => void) => {
    progressListeners.add(l);
    return () => progressListeners.delete(l);
  },
};

/** Page numbers already in storage for a manual, and the bytes they use. */
async function stored(uid: string, manualUid: string): Promise<{ pages: Set<number>; bytes: number }> {
  const pages = new Set<number>();
  let bytes = 0;
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(BUCKET).list(`${uid}/${manualUid}`, { limit: 1000, offset });
    if (error) throw error;
    for (const f of data ?? []) {
      const n = parseInt(f.name, 10);
      if (n > 0) pages.add(n);
      bytes += Number((f.metadata as { size?: number } | null)?.size ?? 0);
    }
    if (!data || data.length < 1000) break;
  }
  return { pages, bytes };
}

/** Bytes used by every manual's pictures in this account. */
async function storedBytes(uid: string): Promise<number> {
  const { data } = await supabase.storage.from(BUCKET).list(uid, { limit: 1000 });
  let total = 0;
  for (const folder of data ?? []) total += (await stored(uid, folder.name)).bytes;
  return total;
}

/** How many pages of a manual already have a picture in the account. */
export async function countSent(manual: Manual): Promise<number> {
  const uid = await userId();
  if (!uid || !manual.uid) return 0;
  return (await stored(uid, manual.uid)).pages.size;
}

const stopRequested = new Set<number>();
export const stopSending = (manualId: number) => stopRequested.add(manualId);

/**
 * Draw every page of a manual and save the pictures to the account, skipping pages already there.
 * Runs on the device that has the PDF; safe to stop and start again.
 */
export async function sendAllPages(manual: Manual): Promise<void> {
  if (progress.get(manual.id)?.running) return;
  const total = manual.pageCount;
  const report = (done: number, extra: Partial<SendProgress> = {}) => emit({ manualId: manual.id, done, total, running: true, ...extra });
  stopRequested.delete(manual.id);
  try {
    const uid = await userId();
    if (!uid || !manual.uid) throw new Error('Sign in first.');
    if (!manual.file) throw new Error('This device does not have the PDF.');
    const { pages } = await stored(uid, manual.uid);
    let bytes = await storedBytes(uid);
    let done = pages.size;
    report(done);
    let upload: Promise<void> = Promise.resolve();
    for (let p = 1; p <= total; p++) {
      if (pages.has(p)) continue;
      if (stopRequested.has(manual.id)) break;
      if (bytes > STORAGE_BUDGET) throw new Error('Your free storage is nearly full, so the rest of the pictures were not sent.');
      const blob = await renderPage(manual, p, BULK_WIDTH, BULK_QUALITY);
      await upload; // one upload at a time, while the next page is drawn
      const page = p;
      upload = supabase.storage
        .from(BUCKET)
        .upload(pagePath(uid, manual.uid, page), blob, { contentType: 'image/jpeg', upsert: true })
        .then(({ error }) => {
          if (error) throw error;
          bytes += blob.size;
          report(++done);
        });
    }
    await upload;
    emit({ manualId: manual.id, done, total, running: false });
  } catch (e) {
    emit({ manualId: manual.id, done: progress.get(manual.id)?.done ?? 0, total, running: false, error: e instanceof Error ? e.message : String(e) });
  }
}

/**
 * On the device that has a manual's PDF, send any missing page pictures in the background, one manual at a time.
 * Started once the app opens, so the owner never has to press anything.
 */
let autoStarted = false;
export async function autoSendPictures(): Promise<void> {
  if (autoStarted) return;
  autoStarted = true;
  await new Promise((r) => setTimeout(r, 5000)); // let sign-in and sync settle first
  const manuals = (await db.manuals.toArray()).filter((m) => m.file && m.indexed && m.uid);
  manuals.sort((a, b) => b.pageCount - a.pageCount);
  for (const m of manuals) {
    if ((await countSent(m).catch(() => m.pageCount)) >= m.pageCount) continue;
    await sendAllPages(m);
    if (progress.get(m.id)?.error) break; // e.g. storage full; the Manual screen shows why
  }
}

/** Make pictures of a guide's manual pages now, while the PDF is here, so the phone has them later. */
export async function preparePageImages(manualId: number, pages: number[]) {
  const manual = await db.manuals.get(manualId);
  if (!manual?.file) return;
  for (const p of pages) await pageImageUrl(manual, p);
}

/** YouTube video id from a watch, short or embed link. */
export function youtubeId(url: string): string | undefined {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m)\./, '');
    if (host === 'youtu.be') return u.pathname.slice(1).split('/')[0] || undefined;
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') return u.searchParams.get('v') ?? undefined;
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{6,})/);
      return m?.[1];
    }
  } catch {
    /* not a URL */
  }
  return undefined;
}
