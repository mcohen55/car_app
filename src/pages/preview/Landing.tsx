import { useEffect, useState } from 'react';
import { ArrowRight, Bluetooth, BookOpen, Check, Laptop, Lock, Smartphone, Wrench } from 'lucide-react';
import { Brand } from '../../components/Brand';
import { DTC_LIBRARY, SEVERITY_TEXT } from '../../data/dtcCodes';
import { SAMPLE_PRICES } from './Preview';

/** A dial that sweeps like a cluster at key-on, then settles on its reading. */
function Dial({ value, max, label, unit, tone, fmt }: { value: number; max: number; label: string; unit: string; tone: 'steel' | 'gold'; fmt: (n: number) => string }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setV(value);
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 1400);
      // Sweep to the top of the scale and back down, like a real cluster at key-on.
      const sweep = k < 0.45 ? (k / 0.45) * max : max - (1 - Math.pow(1 - (k - 0.45) / 0.55, 3)) * (max - value);
      setV(sweep);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, max]);
  const C = 2 * Math.PI * 150;
  const arc = C * 0.75;
  return (
    <div className="lp-dial" role="img" aria-label={`${label}: ${fmt(value)} ${unit}`}>
      <svg viewBox="0 0 360 360" aria-hidden="true">
        <circle cx="180" cy="180" r="150" fill="none" stroke="#26354b" strokeWidth="14" strokeDasharray={`${arc} ${C}`} transform="rotate(135 180 180)" strokeLinecap="round" />
        <circle cx="180" cy="180" r="150" fill="none" stroke={tone === 'gold' ? 'var(--gold)' : 'var(--steel)'} strokeWidth="14" strokeDasharray={`${(v / max) * arc} ${C}`} transform="rotate(135 180 180)" strokeLinecap="round" />
      </svg>
      <div className="lp-dial-read">
        <span className="lp-dial-n num">{fmt(v)}</span>
        <span className="lp-dial-u">{unit}</span>
        <span className="lp-dial-l">{label}</span>
      </div>
    </div>
  );
}

/** The page's working action: type a code, get it explained right here. */
function CodeLookup() {
  const [q, setQ] = useState('');
  const [code, setCode] = useState<string>();
  const c = q.trim().toUpperCase().replace(/\s/g, '');
  const info = code ? DTC_LIBRARY[code] : undefined;
  return (
    <div className="lp-lookup">
      <form onSubmit={(e) => { e.preventDefault(); setCode(c); }} className="lp-look">
        <input value={q} onChange={(e) => { setQ(e.target.value); setCode(undefined); }} placeholder="Type a code, like P0420" aria-label="Trouble code" maxLength={8} autoCapitalize="characters" />
        <button className="btn primary">Explain it</button>
      </form>
      {code && (
        <div className="lp-answer" role="status">
          {info ? (
            <>
              <span className="lp-code mono">{code}</span>
              <b>{info.title}</b>
              <span className="lp-sev">{SEVERITY_TEXT[info.severity]}</span>
              {info.causes.length > 0 && <span className="lp-causes">Usually: {info.causes.slice(0, 2).join(', ').toLowerCase()}.</span>}
              <a href="#start" className="lp-more">Get a step-by-step fix for your car <ArrowRight size={15} /></a>
            </>
          ) : (
            <span>We don’t have {code || 'that'} in the free list. Most maker-specific codes (like P1xxx) are explained once you add your car and its manual.</span>
          )}
        </div>
      )}
    </div>
  );
}

const STEPS = [
  { icon: Bluetooth, t: 'Plug in a $20 adapter', d: 'It goes in the port under the steering wheel. Every car sold in the US since 1996 has one.' },
  { icon: Smartphone, t: 'Open WrenchRookie', d: 'On iPhone in the free Bluefy browser, or in Chrome or Edge on a computer. Add your car by its VIN.' },
  { icon: Wrench, t: 'Know what to do', d: 'Live readings, what’s due next, and warning lights turned into plain English with a fix rated for a beginner.' },
];

export function Landing() {
  return (
    <div className="lp">
      <nav className="lp-nav">
        <Brand size={36} />
        <a href="#how">How it works</a>
        <a href="#need">What you need</a>
        <a href="#plans">Plans</a>
        <a href="/" className="lp-signin">Sign in</a>
      </nav>

      <section className="lp-cluster">
        <Dial value={1840} max={7000} label="Engine speed" unit="RPM" tone="steel" fmt={(n) => Math.round(n).toLocaleString()} />
        <div className="lp-center">
          <h1>Your car, explained in <em>plain English.</em></h1>
          <p>Plug a small Bluetooth adapter into your car. See what the engine is doing, what that warning light means, and how to fix it yourself.</p>
          <CodeLookup />
          <a id="start" href="/preview/signin" className="lp-alt">or start free with your car</a>
        </div>
        <Dial value={196} max={260} label="Coolant · normal" unit="°F" tone="gold" fmt={(n) => `${Math.round(n)}°`} />
        <div className="lp-lights" aria-hidden="true"><span><i />No trouble codes</span><span><i />Battery 14.2 V</span><span><i className="soon" />Oil change in 1,210 mi</span></div>
      </section>

      <section id="how" className="lp-how">
        <h2>From plug-in to an answer in about five minutes</h2>
        <ol>
          {STEPS.map(({ icon: Icon, t, d }) => (
            <li key={t}><Icon size={22} /><b>{t}</b><span>{d}</span></li>
          ))}
        </ol>
      </section>

      <section id="need" className="lp-need">
        <h2>What you need</h2>
        <div className="lp-need-grid">
          <div><Bluetooth size={20} /><b>A Bluetooth LE adapter</b><span>“BLE” or “Bluetooth 4.0” on the box. Tested with the Veepeak OBDCheck BLE+. Classic Bluetooth and Wi-Fi adapters can’t talk to a browser.</span></div>
          <div><Smartphone size={20} /><b>iPhone</b><span>Use the free Bluefy browser for live data. Everything else works in Safari too.</span></div>
          <div><Laptop size={20} /><b>Computer or Android</b><span>Chrome or Edge on Windows, Mac, Chromebook or Android.</span></div>
          <div><BookOpen size={20} /><b>Optional: your manual</b><span>Add your car’s service or owner’s manual as a PDF and search every page.</span></div>
        </div>
      </section>

      <section id="plans" className="lp-plans">
        <h2>Start free. Upgrade when you want more.</h2>
        <div className="lp-plan-row">
          <div><b>Free</b><span className="num">$0</span><p>Core gauges, trouble codes, maintenance, service history, one try of each AI feature.</p></div>
          <div><b>Plus</b><span className="num">$19.99<small>/yr</small></span><p>Every sensor, transmission temp, all warnings, full drive history, manual pictures.</p></div>
          <div className="pro"><b>Pro</b><span className="num">$7.99<small>/mo</small></span><p>Plus 5 repair guides, 50 questions and 10 bill checks a month, for the whole household.</p></div>
        </div>
        <p className="lp-fine">{SAMPLE_PRICES}</p>
      </section>

      <section className="lp-promise">
        <Lock size={22} />
        <div>
          <h2>Your car’s data stays yours</h2>
          <p>No ads, no selling data, no tracking you across other apps. Your drive routes are private, even inside your household, unless you share them. Download or delete everything anytime.</p>
        </div>
      </section>

      <section className="lp-close">
        <h2>Meet your car properly.</h2>
        <a href="/preview/signin" className="btn primary lg">Start free with your car</a>
        <span className="lp-checks"><span><Check size={15} />No card needed</span><span><Check size={15} />Works without an adapter too</span></span>
      </section>

      <footer className="lp-foot">
        <Brand size={24} />
        <span>Not affiliated with any car maker. Always follow your car’s manual and use a professional for safety-critical repairs.</span>
        <span><a>Privacy</a> · <a>Terms</a></span>
      </footer>
    </div>
  );
}
