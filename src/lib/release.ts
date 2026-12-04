import changelogText from '../../CHANGELOG.md?raw';

export const APP_VERSION = __APP_VERSION__;
export const APP_CHANNEL = __APP_CHANNEL__;
export const APP_COMMIT = __APP_COMMIT__;

/** Shown next to the version: the real app shows nothing extra. */
export const CHANNEL_LABEL: Record<typeof APP_CHANNEL, string> = {
  production: '',
  test: 'Test site',
  preview: 'Preview',
  dev: 'Dev',
};

/** "1.0.0", plus "· Test site" (and the build) when this isn't the real app. */
export function versionLabel() {
  const extra = CHANNEL_LABEL[APP_CHANNEL];
  if (!extra) return `Version ${APP_VERSION}`;
  return `Version ${APP_VERSION} · ${extra}${APP_COMMIT ? ` (${APP_COMMIT})` : ''}`;
}

/** Short form for the sidebar: "v1.0.0" or "v1.0.0 · Test site". */
export function shortVersionLabel() {
  const extra = CHANNEL_LABEL[APP_CHANNEL];
  return extra ? `v${APP_VERSION} · ${extra}` : `v${APP_VERSION}`;
}

export type Release = {
  /** "1.0.0", or null for the "Coming next" section. */
  version: string | null;
  title: string;
  /** Plain-text intro lines under the heading. */
  notes: string[];
  items: string[];
};

/** Reads CHANGELOG.md: each "## " heading starts a release, "- " lines are its items. */
export function parseChangelog(md: string): Release[] {
  const out: Release[] = [];
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('## ')) {
      const title = line.slice(3).trim();
      const m = /^(\d+\.\d+\.\d+)\b/.exec(title);
      out.push({ version: m ? m[1] : null, title, notes: [], items: [] });
    } else if (out.length && line.startsWith('- ')) {
      out[out.length - 1].items.push(line.slice(2).trim());
    } else if (out.length && line && !line.startsWith('_')) {
      out[out.length - 1].notes.push(line);
    }
  }
  return out;
}

/** Releases to show. "Coming next" only appears on the test site, previews and dev builds, and only if it has items. */
export function releasesFor(channel: typeof APP_CHANNEL, md = changelogText): Release[] {
  return parseChangelog(md).filter((r) => r.version !== null || (channel !== 'production' && r.items.length > 0));
}
