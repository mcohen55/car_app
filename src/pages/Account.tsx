import { useState, type ReactNode } from 'react';
import { ChevronRight, Download, LogOut, RefreshCw, Sparkles } from 'lucide-react';
import { useAuth, useSyncStatus } from '../state/auth';
import { syncNow } from '../lib/sync';
import { db } from '../db';
import { fmtDate } from '../components/ui';
import { WhatsNewModal } from '../components/WhatsNew';
import { versionLabel } from '../lib/release';

export function syncLabel(s: ReturnType<typeof useSyncStatus>) {
  if (s.phase === 'syncing') return 'Syncing…';
  if (s.phase === 'offline') return 'Offline · changes saved here';
  if (s.phase === 'error') return 'Sync problem · will retry';
  if (s.lastSynced) return 'Synced';
  return 'Connecting…';
}

/** Everything this account holds on this device, as one file (manual page pictures left out: they're the original PDF's pages). */
async function downloadData() {
  const out: Record<string, unknown> = { exportedAt: new Date().toISOString(), app: 'WrenchRookie' };
  for (const t of ['vehicles', 'services', 'fuel', 'trips', 'scans', 'guides', 'diagnoses', 'manuals'] as const) {
    out[t] = (await db.table(t).toArray()).map((r: Record<string, unknown>) => {
      const { dirty: _d, ...rest } = r;
      return rest;
    });
  }
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `wrenchrookie-data-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Section({ title, children, foot }: { title?: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <section className="section">
      {title && <div className="group-title">{title}</div>}
      <div className="group">{children}</div>
      {foot && <p className="small faint" style={{ padding: '0 16px' }}>{foot}</p>}
    </section>
  );
}

export default function AccountPage() {
  const { session, signOut } = useAuth();
  const s = useSyncStatus();
  const [whatsNew, setWhatsNew] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);
  const email = session?.user.email ?? '';
  const bad = s.phase === 'error' || s.phase === 'offline';
  return (
    <div className="account-page">
      <div className="account-head">
        <span className="account-avatar" aria-hidden="true">{email.charAt(0).toUpperCase()}</span>
        <div style={{ minWidth: 0 }}>
          <h1>Account</h1>
          <div className="dim one-line">{email}</div>
        </div>
      </div>

      <Section title="Sync" foot="Your cars, history and guides sync to every device you sign in on.">
        <div className="group-row">
          <i className={`status-dot ${bad ? 'overdue' : s.phase === 'syncing' ? 'info' : 'ok'}`} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block' }}>{syncLabel(s)}</span>
            {s.lastSynced && s.phase !== 'syncing' && <span className="row-sub">Last {fmtDate(s.lastSynced)} {new Date(s.lastSynced).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}{s.pending > 0 ? ` · ${s.pending} change${s.pending === 1 ? '' : 's'} waiting` : ''}</span>}
            {s.phase === 'error' && s.error && <span className="row-sub">{s.error}</span>}
          </span>
          <button className="btn sm" onClick={() => void syncNow()} disabled={s.phase === 'syncing'}><RefreshCw size={14} />Sync now</button>
        </div>
      </Section>

      <Section title="Your data" foot="WrenchRookie doesn’t sell or share your data, and shows no ads.">
        <button className="group-row" onClick={() => void downloadData()}>
          <Download size={18} className="row-icon" />
          <span style={{ flex: 1 }}><span style={{ display: 'block' }}>Download my data</span><span className="row-sub">Cars, service, drives, codes, guides and symptom checks as one file</span></span>
        </button>
      </Section>

      <Section title="App">
        <button className="group-row" onClick={() => setWhatsNew(true)}>
          <Sparkles size={18} className="row-icon" />
          <span style={{ flex: 1 }}>What’s new</span>
          <span className="dim small">{versionLabel().replace(/^Version /, '')}</span>
          <ChevronRight size={16} className="chev" />
        </button>
      </Section>

      <Section foot={confirmOut ? 'Signing out removes your data from this device. It stays in your account and comes back when you sign in again.' : undefined}>
        {confirmOut ? (
          <div className="group-row">
            <span style={{ flex: 1 }}>Sign out of this device?</span>
            <button className="btn ghost sm" onClick={() => setConfirmOut(false)}>Cancel</button>
            <button className="btn danger-fill sm" onClick={() => void signOut()}>Sign out</button>
          </div>
        ) : (
          <button className="group-row danger-row" onClick={() => setConfirmOut(true)}><LogOut size={18} className="row-icon" />Sign out</button>
        )}
      </Section>
      {whatsNew && <WhatsNewModal onClose={() => setWhatsNew(false)} />}
    </div>
  );
}
