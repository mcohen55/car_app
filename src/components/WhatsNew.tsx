import { Fragment, type ReactNode } from 'react';
import { FlaskConical } from 'lucide-react';
import { Modal } from './ui';
import { APP_CHANNEL, APP_VERSION, CHANNEL_LABEL, releasesFor, versionLabel } from '../lib/release';

/** Turns **bold** into <strong>; everything else is plain text. */
function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
  );
}

export function WhatsNewModal({ onClose }: { onClose: () => void }) {
  const releases = releasesFor(APP_CHANNEL);
  return (
    <Modal title="What's new" onClose={onClose}>
      <div className="stack whats-new">
        <div className="small faint">You're on {versionLabel().replace(/^Version/, 'version')}.</div>
        {releases.map((r) => (
          <section key={r.title}>
            <h3>
              {r.version ? `Version ${r.title}` : r.title}
              {r.version === APP_VERSION && <span className="pill sm">This version</span>}
            </h3>
            {!r.version && <div className="small faint">On the test site now. Not in the real app yet.</div>}
            {r.notes.map((n) => (
              <p key={n} className="small dim">{inline(n)}</p>
            ))}
            <ul>
              {r.items.map((it) => (
                <li key={it}>{inline(it)}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}

/** A strip across the top on every copy except the real app, so the two are never confused. */
export function TestSiteBanner() {
  if (APP_CHANNEL === 'production') return null;
  return (
    <div className="test-strip" role="note">
      <FlaskConical size={15} />
      <span>
        <strong>{CHANNEL_LABEL[APP_CHANNEL]}</strong>
        <span className="hide-phone"> · changes are tried here before they reach the real app. Your data here is your real data.</span>
      </span>
    </div>
  );
}
