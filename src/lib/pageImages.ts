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
export async function renderPage(manual: Manual, page: number, width = 1400): Promise<Blob> {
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
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the page'))), 'image/jpeg', 0.82));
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
        const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24);
        if (data?.signedUrl) return data.signedUrl;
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
