import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, Suspense, useEffect, useState } from 'react';
import { AlertTriangle, Car, ChevronLeft, Gauge as GaugeIcon, Wrench } from 'lucide-react';
import { AuthProvider, useAuth, useSyncStatus } from './state/auth';
import { supabase } from './lib/supabase';
import { autoSendPictures } from './lib/pageImages';
import SignInPage, { NewPasswordPage } from './pages/SignIn';
import { ObdProvider, useObd } from './state/obd';
import { VehicleProvider, useVehicles } from './state/vehicle';
import GaragePage from './pages/Garage';
import HomePage from './pages/Home';
import AccountPage, { syncLabel } from './pages/Account';
import WelcomePage from './pages/Welcome';

// Designs for screens not built yet (households, plans). Loaded only when someone opens /preview.
const PreviewRoutes = lazy(() => import('./pages/preview/Preview'));
const FULL_BLEED = /^\/preview\/(landing|signin|confirm|invite)/;
import { Brand } from './components/Brand';
import { TestSiteBanner, WhatsNewModal } from './components/WhatsNew';
import { shortVersionLabel } from './lib/release';
import DashboardPage from './pages/Dashboard';
import MaintenancePage from './pages/Maintenance';
import DiagnosticsPage from './pages/Diagnostics';
import ManualPage from './pages/Manual';
import { GuideStart, GuideView, GuidesHome } from './pages/Guides';
import { DiagnosisView, SymptomStart } from './pages/Diagnose';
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
  const { session } = useAuth();
  const s = useSyncStatus();
  const bad = s.phase === 'error' || s.phase === 'offline';
  const initial = (session?.user.email ?? '?').charAt(0).toUpperCase();
  return (
    <Link to="/account" className="avatar-btn" aria-label={`Account: ${syncLabel(s)}`} title={syncLabel(s)}>
      {initial}
      {(bad || s.phase === 'syncing') && <i className={`avatar-badge ${bad ? 'bad' : 'busy'}`} />}
    </Link>
  );
}

function Shell() {
  const { pathname } = useLocation();
  useEffect(() => {
    void autoSendPictures();
  }, []);
  if (pathname === '/welcome') return <WelcomePage />;
  if (FULL_BLEED.test(pathname)) return <Suspense fallback={null}><Routes><Route path="/preview/*" element={<PreviewRoutes />} /></Routes></Suspense>;
  // The Drive screen is read in the car, often at night: it switches the whole shell to the logo's navy.
  return (
    <div className={`shell ${pathname === '/dashboard' ? 'drive-mode' : ''}`}>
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
            <Route path="/fix/symptom" element={<SymptomStart />} />
            <Route path="/fix/symptom/:id" element={<DiagnosisView />} />
            <Route path="/fix/:id" element={<GuideView />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/preview/*" element={<Suspense fallback={null}><PreviewRoutes /></Suspense>} />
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
