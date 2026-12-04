import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { BookOpen, Car, Cloud, CloudOff, Gauge as GaugeIcon, Hammer, LogOut, RefreshCw, ScanLine, Wrench } from 'lucide-react';
import { AuthProvider, useAuth, useSyncStatus } from './state/auth';
import { syncNow } from './lib/sync';
import { supabase } from './lib/supabase';
import { Modal, fmtDate, useIsPhone } from './components/ui';
import SignInPage, { NewPasswordPage } from './pages/SignIn';
import { ObdProvider, useObd } from './state/obd';
import { VehicleProvider, useVehicles, vehicleTitle } from './state/vehicle';
import GaragePage from './pages/Garage';
import { Brand } from './components/Brand';
import { TestSiteBanner, WhatsNewModal } from './components/WhatsNew';
import { shortVersionLabel, versionLabel } from './lib/release';
import DashboardPage from './pages/Dashboard';
import MaintenancePage from './pages/Maintenance';
import DiagnosticsPage from './pages/Diagnostics';
import ManualPage from './pages/Manual';
import { GuideStart, GuideView, GuidesHome } from './pages/Guides';

const NAV = [
  { to: '/', label: 'Garage', icon: Car, end: true },
  { to: '/dashboard', label: 'Live', icon: GaugeIcon },
  { to: '/maintenance', label: 'Maintenance', short: 'Service', icon: Wrench },
  { to: '/diagnostics', label: 'Diagnostics', short: 'Codes', icon: ScanLine },
  { to: '/fix', label: 'Fix it', icon: Hammer },
  { to: '/manual', label: 'Manual', icon: BookOpen },
];

function ConnectionPill() {
  const { status, isDemo, deviceName } = useObd();
  if (status === 'connected')
    return (
      <span className={`pill ${isDemo ? 'info' : 'ok'}`}>
        <span className="dot" />
        {isDemo ? 'Demo data' : deviceName || 'Connected'}
      </span>
    );
  if (status === 'connecting')
    return (
      <span className="pill warn">
        <span className="dot" />
        Connecting…
      </span>
    );
  return (
    <span className="pill">
      <span className="dot" />
      Not connected
    </span>
  );
}

function VehicleSwitcher() {
  const { vehicles, active, setActiveId } = useVehicles();
  const phone = useIsPhone();
  if (!vehicles?.length || !active) return <span className="dim">No vehicle yet</span>;
  if (vehicles.length === 1) return <h3>{active.nickname || vehicleTitle(active)}</h3>;
  return (
    <div className="vehicle-switch">
      <select
        className="input"
        aria-label="Active vehicle"
        value={active.id}
        onChange={(e) => setActiveId(Number(e.target.value))}
      >
        {vehicles.map((v) => (
          <option key={v.id} value={v.id}>
            {phone ? v.nickname || `${v.year} ${v.model}` : v.nickname ? `${v.nickname} · ${vehicleTitle(v)}` : vehicleTitle(v)}
          </option>
        ))}
      </select>
    </div>
  );
}

function syncLabel(s: ReturnType<typeof useSyncStatus>) {
  if (s.phase === 'syncing') return 'Syncing…';
  if (s.phase === 'offline') return 'Offline · changes saved here';
  if (s.phase === 'error') return 'Sync problem · will retry';
  if (s.lastSynced) return 'Synced';
  return 'Connecting…';
}

/** One or two words, for the phone header where space is short. */
function shortSyncLabel(s: ReturnType<typeof useSyncStatus>) {
  if (s.phase === 'syncing') return 'Syncing';
  if (s.phase === 'offline') return 'Offline';
  if (s.phase === 'error') return 'Sync issue';
  return s.lastSynced ? 'Synced' : 'Connecting';
}

function SidebarSync() {
  const s = useSyncStatus();
  const [whatsNew, setWhatsNew] = useState(false);
  const bad = s.phase === 'error' || s.phase === 'offline';
  return (
    <div className="sidebar-foot small">
      <div className={bad ? 'warn-text' : 'faint'}>{syncLabel(s)}</div>
      <button className="linkish faint version-link" onClick={() => setWhatsNew(true)} title="See what's new">{shortVersionLabel()}</button>
      {whatsNew && <WhatsNewModal onClose={() => setWhatsNew(false)} />}
    </div>
  );
}

function AccountButton() {
  const { session, signOut } = useAuth();
  const s = useSyncStatus();
  const [open, setOpen] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);
  const [whatsNew, setWhatsNew] = useState(false);
  const bad = s.phase === 'error' || s.phase === 'offline';
  const Icon = bad ? CloudOff : s.phase === 'syncing' ? RefreshCw : Cloud;
  return (
    <>
      <button className={`btn ghost sm ${bad ? 'warn-text' : ''}`} onClick={() => setOpen(true)} aria-label={`Account: ${syncLabel(s)}`} title={syncLabel(s)}>
        <Icon size={17} className={s.phase === 'syncing' ? 'spin' : undefined} />
        <span className="hide-phone">{syncLabel(s)}</span>
        <span className="show-phone">{shortSyncLabel(s)}</span>
      </button>
      {open && (
        <Modal
          title="Account"
          onClose={() => {
            setOpen(false);
            setConfirmOut(false);
          }}
          footer={
            confirmOut ? (
              <>
                <button className="btn ghost" onClick={() => setConfirmOut(false)}>Cancel</button>
                <button className="btn danger" onClick={() => void signOut()}>Sign out</button>
              </>
            ) : (
              <>
                <button className="btn ghost" onClick={() => setConfirmOut(true)}><LogOut size={16} />Sign out</button>
                <button className="btn primary" onClick={() => void syncNow()} disabled={s.phase === 'syncing'}><RefreshCw size={16} />Sync now</button>
              </>
            )
          }
        >
          <div className="stack">
            <div>
              <div className="stat-label">Signed in as</div>
              <div className="email">{session?.user.email}</div>
            </div>
            <div>
              <div className="stat-label">Sync</div>
              <div>{syncLabel(s)}{s.lastSynced && s.phase !== 'syncing' ? ` · last ${fmtDate(s.lastSynced)} ${new Date(s.lastSynced).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}</div>
              {s.pending > 0 && <div className="small faint">{s.pending} change{s.pending === 1 ? '' : 's'} waiting to upload</div>}
              {s.phase === 'error' && s.error && <div className="small faint">{s.error}</div>}
            </div>
            <div>
              <div className="stat-label">App version</div>
              <div className="version-row">
                <span>{versionLabel()}</span>
                <button className="btn ghost sm" onClick={() => setWhatsNew(true)}>What's new</button>
              </div>
            </div>
            <p className="small dim">
              Everything you add here is saved to your account and shows up on any device where you sign in. Manual PDFs stay on the device you added them on; their searchable text syncs.
            </p>
            {confirmOut && (
              <div className="banner warn small">Signing out removes your data from this device. It stays in your account and comes back when you sign in again.</div>
            )}
          </div>
        </Modal>
      )}
      {whatsNew && <WhatsNewModal onClose={() => setWhatsNew(false)} />}
    </>
  );
}

function Shell() {
  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand to="/" />
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="nav-link">
            <Icon size={18} />
            {label}
          </NavLink>
        ))}
        <SidebarSync />
      </aside>
      <div className="main">
        <header className="topbar">
          <VehicleSwitcher />
          <div className="row" style={{ gap: 6 }}>
            <ConnectionPill />
            <AccountButton />
          </div>
        </header>
        <main className="content">
          <Routes>
            <Route path="/" element={<GaragePage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/maintenance" element={<MaintenancePage />} />
            <Route path="/diagnostics" element={<DiagnosticsPage />} />
            <Route path="/manual" element={<ManualPage />} />
            <Route path="/fix" element={<GuidesHome />} />
            <Route path="/fix/new" element={<GuideStart />} />
            <Route path="/fix/:id" element={<GuideView />} />
          </Routes>
        </main>
      </div>
      <nav className="tabbar" aria-label="Main">
        {NAV.map(({ to, label, short, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} aria-label={label}>
            <Icon size={21} />
            {short ?? label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function Gate() {
  const { session } = useAuth();
  const [recovering, setRecovering] = useState(false);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((e) => e === 'PASSWORD_RECOVERY' && setRecovering(true));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return null;
  if (recovering) return <NewPasswordPage onDone={() => setRecovering(false)} />;
  if (!session) return <SignInPage />;
  return (
    <VehicleProvider>
      <ObdProvider>
        <Shell />
      </ObdProvider>
    </VehicleProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <TestSiteBanner />
        <Gate />
      </AuthProvider>
    </BrowserRouter>
  );
}
