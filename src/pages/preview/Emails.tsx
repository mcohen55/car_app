import { useState } from 'react';
import { EMAILS, LOGO } from './emailTemplates';

type Key = keyof typeof EMAILS;

export function Emails() {
  const [k, setK] = useState<Key>('confirm');
  const e = EMAILS[k];
  return (
    <div className="pv-page wide">
      <h1>Emails</h1>
      <div className="seg-toggle" role="tablist">
        {(Object.keys(EMAILS) as Key[]).map((x) => (
          <button key={x} role="tab" aria-selected={k === x} className={k === x ? 'on' : ''} onClick={() => setK(x)}>{EMAILS[x].name}</button>
        ))}
      </div>
      <div className="mail">
        <div className="mail-head"><span className="dim small">Subject</span><b>{e.subject}</b></div>
        <iframe title={e.name} srcDoc={e.html('#').replace(LOGO, `${window.location.origin}/icon-192.png`)} className="mail-frame" />
      </div>
    </div>
  );
}
