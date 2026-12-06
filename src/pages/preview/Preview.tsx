/**
 * Designs for the multi-user screens that aren't built yet (households, plans, sign in with Apple/Google, privacy, emails).
 * They use sample data and do nothing when tapped. Open them at /preview while signed in; nothing in the app links here.
 */
import { useState, type ReactNode } from 'react';
import './preview.css';
import { Link, Route, Routes, useParams } from 'react-router-dom';
import { AlertTriangle, Check, ChevronRight, Crown, History, Image as ImageIcon, Plus, Thermometer, Download, Lock, LogOut, Mail, MapPin, Shield, Sparkles, Trash2, UserPlus, Users, X } from 'lucide-react';
import { Brand } from '../../components/Brand';
import { CarArt } from '../../components/CarArt';
import { Section } from '../Account';
import { AuthPanel } from '../../components/AuthPanel';
import { Landing } from './Landing';
import { Emails } from './Emails';

export const SAMPLE_PRICES = 'Sample prices, not final.';
const EXPLORER = { make: 'Ford', model: 'Explorer', paint: 'Blue Jeans Metallic', picture: '/cars/explorer-2017-blue.webp' };
const CRV = { make: 'Honda', model: 'CR-V', paint: 'Royal Blue Pearl', picture: '/cars/cr-v-2011-blue.webp' };

const SCREENS: [string, string, string][] = [
  ['landing', 'Landing page', 'What visitors see before signing up'],
  ['signin', 'Sign in and sign up', 'Apple, Google or email'],
  ['confirm', 'Confirm your email', 'After signing up with email'],
  ['household', 'Household', 'Members, roles, invite'],
  ['invite', 'Accept an invite', 'Joining from a link'],
  ['plans', 'Plans', 'Free, Plus and Pro'],
  ['upgrade/guides', 'Upgrade sheet: guides used up', 'On the Fix screen'],
  ['upgrade/sensors', 'Upgrade sheet: locked sensor', 'On the Drive screen'],
  ['upgrade/pictures', 'Upgrade sheet: manual pictures', 'On the Manual screen'],
  ['drive-free', 'Drive on the Free plan', 'Locked gauges'],
  ['account', 'Account with plan and usage', 'What’s left this month'],
  ['privacy', 'Privacy and your data', 'Download, routes, delete'],
  ['shared-car', 'A shared car', 'Who logged what; private routes'],
  ['emails', 'Emails', 'Confirm, invite, reset, receipt'],
];

function Index() {
  return (
    <div className="pv-page">
      <h1>Designs in progress</h1>
      <p className="dim">Screens for households and plans. Sample data; buttons don’t do anything yet.</p>
      <div className="group">
        {SCREENS.map(([to, t, sub]) => (
          <Link key={to} to={`/preview/${to}`} className="group-row">
            <span style={{ flex: 1 }}><span style={{ display: 'block' }}>{t}</span><span className="row-sub">{sub}</span></span>
            <ChevronRight size={16} className="chev" />
          </Link>
        ))}
      </div>
    </div>
  );
}

function Avatar({ name, tone = 'navy', size = 40 }: { name: string; tone?: 'navy' | 'steel' | 'gold'; size?: number }) {
  return <span className={`pv-avatar ${tone}`} style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">{name.charAt(0)}</span>;
}

// ---------- Sign in / sign up ----------

function AppleLogo() {
  return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.4 12.6c0-2.5 2-3.7 2.1-3.8-1.2-1.7-3-1.9-3.6-2-1.5-.2-3 .9-3.8.9-.8 0-2-.9-3.3-.9-1.7 0-3.3 1-4.2 2.5-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.3.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.8-1.1-2.8-4.1zM13.9 5.1c.7-.9 1.2-2 1-3.2-1 .1-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.2.1 2.4-.6 3.1-1.5z" /></svg>;
}
function GoogleLogo() {
  return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z" /><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9h-4v3.1C3.4 21.4 7.4 24 12 24z" /><path fill="#FBBC05" d="M5.4 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.6.4-2.4V6.5h-4C.5 8.2 0 10 0 12s.5 3.8 1.4 5.5l4-3.1z" /><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.4 0 3.4 2.6 1.4 6.5l4 3.1C6.3 6.9 8.9 4.8 12 4.8z" /></svg>;
}

function SignInPreview() {
  const [mode, setMode] = useState<'in' | 'up'>('up');
  return (
    <AuthPanel>
      <div className="auth-form">
        <h1>{mode === 'up' ? 'Create your account' : 'Welcome back'}</h1>
        <div className="seg-toggle" role="tablist">
          <button role="tab" aria-selected={mode === 'up'} className={mode === 'up' ? 'on' : ''} onClick={() => setMode('up')}>Sign up</button>
          <button role="tab" aria-selected={mode === 'in'} className={mode === 'in' ? 'on' : ''} onClick={() => setMode('in')}>Sign in</button>
        </div>
        <button className="btn lg social apple"><AppleLogo />Continue with Apple</button>
        <button className="btn lg social google"><GoogleLogo />Continue with Google</button>
        <div className="or"><span>or with email</span></div>
        <label className="field"><span>Email</span><input className="input" type="email" placeholder="you@example.com" /></label>
        <label className="field"><span>Password</span><input className="input" type="password" placeholder={mode === 'up' ? 'At least 8 characters' : ''} /></label>
        <button className="btn primary lg">{mode === 'up' ? 'Create account' : 'Sign in'}</button>
        {mode === 'in' ? <button className="btn ghost sm" style={{ alignSelf: 'center' }}>Forgot password?</button> : <p className="small faint" style={{ textAlign: 'center' }}>By signing up you agree to the <a>Terms</a> and <a>Privacy Policy</a>.</p>}
      </div>
    </AuthPanel>
  );
}

function ConfirmPreview() {
  return (
    <AuthPanel>
      <div className="auth-form" style={{ textAlign: 'center', alignItems: 'center' }}>
        <span className="pv-icon-big"><Mail size={30} /></span>
        <h1>Check your email</h1>
        <p className="dim">We sent a link to <b style={{ color: 'var(--text)' }}>sam@example.com</b>. Tap it to confirm your account, then come back here.</p>
        <p className="small faint">You can add your car and use maintenance now. Repair guides unlock once your email is confirmed.</p>
        <button className="btn primary lg" style={{ width: '100%' }}>Continue to setup</button>
        <button className="btn ghost sm">Send the link again</button>
      </div>
    </AuthPanel>
  );
}

// ---------- Household ----------

const MEMBERS = [
  { name: 'Michael', email: 'michael@example.com', role: 'Owner', you: true, tone: 'navy' as const },
  { name: 'Sarah', email: 'sarah@example.com', role: 'Member', tone: 'steel' as const },
];

function HouseholdPreview() {
  const [remove, setRemove] = useState<string>();
  return (
    <div className="pv-page">
      <div>
        <h1>Household</h1>
        <p className="dim">Everyone here sees and logs service for the same cars.</p>
      </div>
      <div className="hh-cars">
        <div><CarArt vehicle={EXPLORER} /><span>Explorer</span></div>
        <div><CarArt vehicle={CRV} /><span>CR-V</span></div>
      </div>
      <Section title="People" foot="Up to 5 people. Members can do everything except add or remove cars and people, and manage the plan.">
        {MEMBERS.map((m) => (
          <div key={m.name} className="group-row">
            <Avatar name={m.name} tone={m.tone} />
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block' }}>{m.name}{m.you && <span className="dim"> (you)</span>}</span><span className="row-sub one-line">{m.email}</span></span>
            <span className={`role ${m.role === 'Owner' ? 'owner' : ''}`}>{m.role}</span>
            {!m.you && <button className="btn ghost sm" aria-label={`Remove ${m.name}`} onClick={() => setRemove(m.name)}><X size={16} /></button>}
          </div>
        ))}
        <div className="group-row">
          <span className="pv-avatar pending" aria-hidden="true"><Mail size={16} /></span>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block' }}>jake@example.com</span><span className="row-sub">Invited 2 days ago · link expires in 5 days</span></span>
          <button className="btn ghost sm">Resend</button>
        </div>
        <button className="group-row" style={{ color: 'var(--link)' }}><UserPlus size={18} />Invite someone</button>
      </Section>
      <Section title="Plan">
        <Link to="/preview/plans" className="group-row"><Crown size={18} className="row-icon" /><span style={{ flex: 1 }}>Pro <span className="dim">· covers everyone here</span></span><span className="dim small">Renews Jan 6</span><ChevronRight size={16} className="chev" /></Link>
      </Section>
      <Section>
        <button className="group-row danger-row"><LogOut size={18} className="row-icon" />Leave household</button>
      </Section>
      {remove && (
        <div className="pv-sheet-wrap" onClick={() => setRemove(undefined)}>
          <div className="pv-sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Remove {remove}?</h2>
            <p className="dim">{remove} keeps their own account but loses access to the Explorer and CR-V. Service they logged stays on the cars. Their private drive routes go with them.</p>
            <button className="btn danger-fill lg">Remove {remove}</button>
            <button className="btn ghost" onClick={() => setRemove(undefined)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

function InvitePreview() {
  return (
    <div className="invite">
      <Brand size={36} />
      <div className="invite-card">
        <Avatar name="Michael" size={56} />
        <h1>Michael invited you to the Cohen household</h1>
        <div className="hh-cars small-cars">
          <div><CarArt vehicle={EXPLORER} /><span>2017 Explorer</span></div>
          <div><CarArt vehicle={CRV} /><span>2011 CR-V</span></div>
        </div>
        <p className="dim">You’ll see both cars’ maintenance, trouble codes, manuals and service history, and can log service from your phone. Your drive routes stay private unless you share them.</p>
        <button className="btn primary lg" style={{ width: '100%' }}>Join household</button>
        <p className="small faint">Signed in as sarah@example.com · <a>Not you?</a></p>
      </div>
    </div>
  );
}

// ---------- Plans and upgrades ----------

const PLANS = [
  { id: 'free', name: 'Free', month: 0, year: 0, line: 'Everything to keep a car healthy', items: ['Live dashboard with the core gauges', 'Trouble codes, freeze frame, readiness', 'Maintenance and service history', '1 manual, 2 cars', 'One free try of each AI feature'] },
  { id: 'plus', name: 'Plus', month: 0, year: 19.99, line: 'Every sensor, every drive', items: ['All 60+ sensors and the gauge picker', 'Transmission temp and misfire check', 'All driving warnings', 'Full drive and MPG history', 'Manual page pictures, unlimited cars'] },
  { id: 'pro', name: 'Pro', month: 7.99, year: 59.99, line: 'Plus, and help from AI every month', items: ['Everything in Plus', '5 step-by-step repair guides a month', '50 questions about your car', '10 mechanic bills checked for fair prices', 'Shared by everyone in your household'] },
];

function PlansPreview() {
  const [yearly, setYearly] = useState(true);
  return (
    <div className="pv-page wide">
      <div className="plans-head">
        <h1>Plans</h1>
        <div className="seg-toggle" role="tablist" aria-label="Billing">
          <button className={!yearly ? 'on' : ''} onClick={() => setYearly(false)}>Monthly</button>
          <button className={yearly ? 'on' : ''} onClick={() => setYearly(true)}>Yearly</button>
        </div>
      </div>
      <div className="plans">
        {PLANS.map((p) => {
          const price = p.id === 'free' ? '$0' : p.id === 'plus' ? '$19.99' : yearly ? '$59.99' : '$7.99';
          const per = p.id === 'free' ? 'forever' : p.id === 'plus' ? 'a year' : yearly ? 'a year' : 'a month';
          return (
            <section key={p.id} className={`plan ${p.id}`}>
              <div className="plan-top">
                <h2>{p.name}{p.id === 'pro' && <span className="badge-gold">Best for DIY</span>}</h2>
                <p className="dim small">{p.line}</p>
                <div className="plan-price"><b className="num">{price}</b><span className="dim">{per}</span></div>
                {p.id === 'pro' && yearly && <div className="plan-save">Save $35.89 vs monthly</div>}
              </div>
              <ul>{p.items.map((i) => <li key={i}><Check size={16} />{i}</li>)}</ul>
              {p.id === 'free' ? <button className="btn lg" disabled>Your plan</button> : <button className={`btn lg ${p.id === 'pro' ? 'primary' : ''}`}>Choose {p.name}</button>}
            </section>
          );
        })}
      </div>
      <p className="small faint" style={{ textAlign: 'center' }}>{SAMPLE_PRICES} Cancel anytime: your cars, history and guides stay, only the paid features lock.</p>
    </div>
  );
}

const UPGRADES: Record<string, { plan: 'Plus' | 'Pro'; title: string; why: string; gets: [ReactNode, string][]; price: string }> = {
  guides: { plan: 'Pro', title: 'Get a step-by-step guide for every fix', why: 'You’ve used your free repair guide. Pro covers everyone in your household.', gets: [['5', 'repair guides a month, from your own manual'], ['50', 'questions about your car'], ['10', 'mechanic bills checked for fair prices'], [<Plus size={18} />, 'Everything in Plus: all sensors, warnings, full drive history']], price: 'pro' },
  sensors: { plan: 'Plus', title: 'See transmission temperature, and 54 more sensors', why: 'Free shows the core gauges. Plus reads everything your car reports.', gets: [['60+', 'sensors, any of them as a gauge'], [<Thermometer size={18} />, 'Transmission temperature and misfire check'], [<AlertTriangle size={18} />, 'Warnings for every limit you set'], [<History size={18} />, 'Full drive and MPG history']], price: 'plus' },
  pictures: { plan: 'Plus', title: 'See the manual’s diagrams, not just its words', why: 'Free searches your manual’s text. Plus shows each page as a picture, with the diagrams and torque tables.', gets: [[<ImageIcon size={18} />, 'Page pictures in search and in guides'], ['60+', 'sensors and the gauge picker'], [<History size={18} />, 'Unlimited cars and full drive history']], price: 'plus' },
};

function UpgradeSheet({ kind }: { kind: string }) {
  const u = UPGRADES[kind] ?? UPGRADES.guides;
  const [yearly, setYearly] = useState(true);
  return (
    <div className="pv-sheet-wrap">
      <div className="pv-sheet upgrade" role="dialog" aria-label={u.title}>
        <span className="grab" />
        <h2>{u.title}</h2>
        <p className="dim">{u.why}</p>
        <ul className="gets">{u.gets.map(([n, t]) => <li key={t}><i>{n}</i>{t}</li>)}</ul>
        {u.price === 'pro' ? (
          <div className="price-pick">
            <button className={!yearly ? 'on' : ''} onClick={() => setYearly(false)}><span className="dim small">Monthly</span><b>$7.99</b></button>
            <button className={yearly ? 'on' : ''} onClick={() => setYearly(true)}><span className="dim small">Yearly</span><b>$59.99</b><span className="save">Save 37%</span></button>
          </div>
        ) : (
          <div className="price-pick one"><button className="on"><span className="dim small">Yearly</span><b>$19.99</b><span className="save">About $1.67 a month</span></button></div>
        )}
        <button className="btn primary lg">Get {u.plan}</button>
        <p className="small faint" style={{ textAlign: 'center' }}>{SAMPLE_PRICES} Cancel anytime; your data stays.</p>
      </div>
    </div>
  );
}

function UpgradePreview() {
  const { kind = 'guides' } = useParams();
  return (
    <div className="pv-page">
      {kind === 'guides' && <FixBehind />}
      {kind === 'sensors' && <DriveFree />}
      {kind === 'pictures' && <ManualBehind />}
      <UpgradeSheet kind={kind} />
    </div>
  );
}

function UsageMeter({ used, of, label }: { used: number; of: number; label: string }) {
  const left = of - used;
  return (
    <div className="meter-row">
      <span style={{ flex: 1 }}>{label}</span>
      <span className="meter" aria-hidden="true">{Array.from({ length: Math.min(of, 10) }, (_, i) => <i key={i} className={i < Math.round((used / of) * Math.min(of, 10)) ? 'used' : ''} />)}</span>
      <span className="meter-n num"><b>{left}</b> of {of} left</span>
    </div>
  );
}

function FixBehind() {
  return (
    <>
      <h1>Fix</h1>
      <div className="usage-strip"><Sparkles size={16} /><span><b>0 of 1</b> free repair guide left</span><Link to="/preview/plans">See plans</Link></div>
      <div className="search-field"><span>Problem, code or part</span></div>
      <div className="group"><div className="group-row">P0420 · Catalyst efficiency below threshold</div><div className="group-row">Front brake pads</div></div>
    </>
  );
}

function ManualBehind() {
  return (
    <>
      <h1>Manual</h1>
      <div className="group"><div className="group-row"><span style={{ flex: 1 }}><span style={{ display: 'block' }}>Brake pad replacement</span><span className="row-sub">…remove the two caliper bolts (13 mm) and lift the caliper…</span></span><span className="dim small">p. 412</span></div></div>
      <div className="locked-page"><Lock size={18} /><span>Page picture</span></div>
    </>
  );
}

function DriveFree() {
  return (
    <div className="drive-mode pv-drive">
      <h1>Drive</h1>
      <div className="grid grid-2" style={{ marginTop: 14 }}>
        {[['Speed', '42', 'mph'], ['Engine', '1,840', 'rpm'], ['Coolant', '196', '°F'], ['Battery', '14.2', 'V']].map(([k, v, u]) => (
          <div key={k} className="card stack" style={{ gap: 4 }}><span className="stat-label">{k}</span><span className="stat-value">{v}<small>{u}</small></span></div>
        ))}
        <div className="card locked-tile"><span className="stat-label">Transmission</span><span className="row" style={{ gap: 8 }}><Lock size={16} /><span className="plan-chip plus">Plus</span></span></div>
        <div className="card locked-tile"><span className="stat-label">Fuel trim, bank 1</span><span className="row" style={{ gap: 8 }}><Lock size={16} /><span className="plan-chip plus">Plus</span></span></div>
      </div>
    </div>
  );
}

function AccountFullPreview() {
  return (
    <div className="pv-page">
      <div className="account-head">
        <span className="account-avatar" aria-hidden="true">M</span>
        <div><h1>Account</h1><div className="dim">michael@example.com</div></div>
      </div>
      <Section title="Plan">
        <Link to="/preview/plans" className="group-row"><Crown size={18} className="row-icon" /><span style={{ flex: 1 }}><span style={{ display: 'block' }}>Pro, yearly</span><span className="row-sub">Renews January 6, 2027</span></span><ChevronRight size={16} className="chev" /></Link>
        <div className="group-row usage">
          <div className="usage-title">This month <span className="dim small">· resets Jan 1</span></div>
          <UsageMeter used={2} of={5} label="Repair guides" />
          <UsageMeter used={14} of={50} label="Questions" />
          <UsageMeter used={1} of={10} label="Bill scans" />
        </div>
      </Section>
      <Section title="Household">
        <Link to="/preview/household" className="group-row"><Users size={18} className="row-icon" /><span style={{ flex: 1 }}>Cohen household</span><span className="pv-stack"><Avatar name="Michael" size={26} /><Avatar name="Sarah" tone="steel" size={26} /></span><ChevronRight size={16} className="chev" /></Link>
      </Section>
      <Section title="Settings">
        <div className="group-row"><Mail size={18} className="row-icon" /><span style={{ flex: 1 }}>Email</span><span className="dim small">michael@example.com</span><ChevronRight size={16} className="chev" /></div>
        <div className="group-row"><Shield size={18} className="row-icon" /><span style={{ flex: 1 }}>Password</span><ChevronRight size={16} className="chev" /></div>
        <Link to="/preview/privacy" className="group-row"><Lock size={18} className="row-icon" /><span style={{ flex: 1 }}>Privacy and your data</span><ChevronRight size={16} className="chev" /></Link>
      </Section>
      <Section><button className="group-row danger-row"><LogOut size={18} className="row-icon" />Sign out</button></Section>
    </div>
  );
}

function PrivacyPreview() {
  const [share, setShare] = useState(false);
  const [del, setDel] = useState(false);
  return (
    <div className="pv-page">
      <h1>Privacy and your data</h1>
      <div className="promise">
        <Shield size={22} />
        <p><b>Your data is yours.</b> WrenchRookie doesn’t sell or share it, shows no ads and doesn’t track you across other apps. Questions and bills you send to the AI are used only to answer you.</p>
      </div>
      <Section title="Drive routes" foot="Routes show where you went, so only you see yours. Miles, MPG and warnings are always shared with the household, since they’re about the car.">
        <label className="group-row">
          <MapPin size={18} className="row-icon" />
          <span style={{ flex: 1 }}>Share my routes with the household</span>
          <input type="checkbox" className="switch" checked={share} onChange={(e) => setShare(e.target.checked)} />
        </label>
      </Section>
      <Section title="Take your data">
        <div className="group-row"><Download size={18} className="row-icon" /><span style={{ flex: 1 }}><span style={{ display: 'block' }}>Download my data</span><span className="row-sub">A zip: spreadsheets of every record, plus your uploaded manuals and bills</span></span></div>
      </Section>
      <Section foot="Deletes your account and everything only you can see within 30 days, backups included. Cars stay with the household.">
        <button className="group-row danger-row" onClick={() => setDel(true)}><Trash2 size={18} className="row-icon" />Delete my account</button>
      </Section>
      {del && (
        <div className="pv-sheet-wrap" onClick={() => setDel(false)}>
          <div className="pv-sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Delete your account?</h2>
            <p className="dim">This can’t be undone. Your sign-in, private routes and AI history are erased within 30 days. You own the Cohen household, so first make Sarah the owner, or the household and its cars are deleted too.</p>
            <label className="field"><span>Type DELETE to confirm</span><input className="input" /></label>
            <button className="btn danger-fill lg" disabled>Delete my account</button>
            <button className="btn ghost" onClick={() => setDel(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SharedCarPreview() {
  return (
    <div className="pv-page">
      <h1>Explorer</h1>
      <Section title="Service history">
        {[['Nov 30', 'Engine oil & filter', 'Sarah', '$89.00'], ['Oct 2', 'Rotate tires', 'Michael', ''], ['Sep 12', 'Wiper blades', 'Michael', '$34.50']].map(([d, t, who, c]) => (
          <div key={t} className="group-row">
            <span className="dim small num" style={{ width: 52 }}>{d}</span>
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block' }}>{t}</span><span className="row-sub">Logged by {who}</span></span>
            <span className="num">{c}</span>
          </div>
        ))}
      </Section>
      <Section title="Drives" foot="Routes are private to the driver unless they share them.">
        {[['Today', '12.4 mi · 22.1 mpg', 'Sarah', true], ['Yesterday', '31.0 mi · 24.6 mpg', 'You', false], ['Dec 3', '8.2 mi · 19.8 mpg', 'Sarah', true]].map(([d, t, who, priv]) => (
          <div key={String(d)} className="group-row">
            <Avatar name={String(who) === 'You' ? 'Michael' : String(who)} tone={String(who) === 'You' ? 'navy' : 'steel'} size={30} />
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block' }}>{d} · {who}</span><span className="row-sub num">{t}</span></span>
            {priv ? <span className="route-tag"><Lock size={13} />Route private</span> : <span className="route-tag mine"><MapPin size={13} />Route</span>}
          </div>
        ))}
      </Section>
    </div>
  );
}

export default function PreviewRoutes() {
  return (
    <div className="pv">
      <Routes>
        <Route index element={<Index />} />
        <Route path="landing" element={<Landing />} />
        <Route path="signin" element={<SignInPreview />} />
        <Route path="confirm" element={<ConfirmPreview />} />
        <Route path="household" element={<HouseholdPreview />} />
        <Route path="invite" element={<InvitePreview />} />
        <Route path="plans" element={<PlansPreview />} />
        <Route path="upgrade/:kind" element={<UpgradePreview />} />
        <Route path="drive-free" element={<div className="pv-page"><DriveFree /></div>} />
        <Route path="account" element={<AccountFullPreview />} />
        <Route path="privacy" element={<PrivacyPreview />} />
        <Route path="shared-car" element={<SharedCarPreview />} />
        <Route path="emails" element={<Emails />} />
      </Routes>
      <Link to="/preview" className="pv-flag">Design preview · sample data</Link>
    </div>
  );
}
