import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { AlertTriangle, Car, ChevronLeft, Gauge as GaugeIcon, LogOut, RefreshCw, Wrench } from 'lucide-react';
import { AuthProvider, useAuth, useSyncStatus } from './state/auth';
import { syncNow } from './lib/sync';
import { supabase } from './lib/supabase';
import { Modal, fmtDate } from './components/ui';
import { autoSendPictures } from './lib/pageImages';
import SignInPage, { NewPasswordPage } from './pages/SignIn';
import { ObdProvider, useObd } from './state/obd';
import { VehicleProvider, useVehicles } from './state/vehicle';
import GaragePage from './pages/Garage';
import HomePage from './pages/Home';
import { Brand } from './components/Brand';
import { TestSiteBanner, WhatsNewModal } from './components/WhatsNew';
import { shortVersionLabel, versionLabel } from './lib/release';
import DashboardPage from './pages/Dashboard';
import MaintenancePage from './pages/Maintenance';
import DiagnosticsPage from './pages/Diagnostics';
import ManualPage from './pages/Manual';
import { GuideStart, GuideView, GuidesHome } from './pages/Guides';
import { DriveView, DrivesPage } from './pages/Drives';

/** Three tabs. Each owns the pages under it, so the right tab stays lit. */
const NAV = [
  { to: '/', label: 'Garage', icon: Car, owns: ['/', '/car', '/maintenance'] },
  { to: '/dashboard', label: 'Drive', icon: GaugeIcon, owns: ['/dashboard'] },
  { to: '/fix', label: 'Fix', icon: Wrench, owns: ['/fix', '/diagnostics', '/manual'] },
];

function useTab() {
  const { pathname } = useLocation();
  return NAV.find((n) => n.owns.some((o) => (o === '/' ? pathname === '/' : pathname === o || pathname.startsWith(o + '/'))))?.to;
}

function TabLinks({ className }: { className?: string }) {
  const tab = useTab();
  return (
    <>
      {NAV.map(({ to, label, icon: Icon }) => (
        <Link key={to} to={to} className={`${className ?? ''} ${tab === to ? 'active' : ''}`} aria-current={tab === to ? 'page' : undefined}>
          <Icon size={className ? 18 : 22} />
          {label}
        </Link>
      ))}
    </>
  );
}

/** Adapter status, shown only on the Drive tab and only as a dot and a word. */
function DriveStatus() {
  const { status, isDemo, deviceName } = useObd();
  const { pathname } = useLocation();
  if (pathname !== '/dashboard') return null;
  const [cls, text] =
    status === 'connected' ? [isDemo ? 'info' : 'ok', isDemo ? 'Demo' : deviceName || 'Connected'] : status === 'connecting' ? ['soon', 'Connecting'] : ['', 'Not connected'];
  return (
    <span className="drive-status">
      <i className={`status-dot ${cls}`} />
      {text}
    </span>
  );
}

/** Red warnings while driving (hot engine, charging trouble), on whatever page is open. */
function DriveAlerts() {
  const { alerts } = useObd();
  if (!alerts.length) return null;
  return (
    <div className="drive-alerts" role="alert" aria-live="assertive">
      {alerts.map((a) => (
        <div key={a.id} className="banner bad drive-alert">
          <AlertTriangle size={20} color="var(--bad)" />
          <div><b>{a.title}</b><div className="small">{a.detail}</div></div>
        </div>
      ))}
    </div>
  );
}

/** Left side of the top bar: the car you're looking at; tap to go back to the garage and pick another. */
function CarLink() {
  const { active } = useVehicles();
  const { pathname } = useLocation();
  if (pathname === '/' || !active) return <span />;
  return (
    <Link to="/" className="car-link">
      <ChevronLeft size={20} />
      {active.nickname || `${active.year} ${active.model}`}
    </Link>
  );
}

function syncLabel(s: ReturnType<typeof useSyncStatus>) {
  if (s.phase === 'syncing') return 'Syncing…';
  if (s.phase === 'offline') return 'Offline · changes saved here';
  if (s.phase === 'error') return 'Sync problem · will retry';
  if (s.lastSynced) return 'Synced';
  return 'Connecting…';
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
  const initial = (session?.user.email ?? '?').charAt(0).toUpperCase();
  return (
    <>
      <button className="avatar-btn" onClick={() => setOpen(true)} aria-label={`Account: ${syncLabel(s)}`} title={syncLabel(s)}>
        {initial}
        {(bad || s.phase === 'syncing') && <i className={`avatar-badge ${bad ? 'bad' : 'busy'}`} />}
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
  useEffect(() => {
    void autoSendPictures();
  }, []);
  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand to="/" />
        <TabLinks className="nav-link" />
        <SidebarSync />
      </aside>
      <div className="main">
        <header className="topbar">
          <CarLink />
          <div className="row" style={{ gap: 8 }}>
            <DriveStatus />
            <AccountButton />
          </div>
        </header>
        <main className="content">
          <DriveAlerts />
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/car" element={<GaragePage />} />
            <Route path="/car/drives" element={<DrivesPage />} />
            <Route path="/car/drives/:id" element={<DriveView />} />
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
        <TabLinks />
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
