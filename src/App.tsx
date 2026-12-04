import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { BookOpen, Car, Gauge as GaugeIcon, ScanLine, Wrench } from 'lucide-react';
import { ObdProvider, useObd } from './state/obd';
import { VehicleProvider, useVehicles, vehicleTitle } from './state/vehicle';
import GaragePage from './pages/Garage';
import DashboardPage from './pages/Dashboard';
import MaintenancePage from './pages/Maintenance';
import DiagnosticsPage from './pages/Diagnostics';
import ManualPage from './pages/Manual';

const NAV = [
  { to: '/', label: 'Garage', icon: Car, end: true },
  { to: '/dashboard', label: 'Live', icon: GaugeIcon },
  { to: '/maintenance', label: 'Maintenance', icon: Wrench },
  { to: '/diagnostics', label: 'Diagnostics', icon: ScanLine },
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
            {v.nickname ? `${v.nickname} · ${vehicleTitle(v)}` : vehicleTitle(v)}
          </option>
        ))}
      </select>
    </div>
  );
}

function Shell() {
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Wrench size={17} strokeWidth={2.6} />
          </div>
          Garage
        </div>
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="nav-link">
            <Icon size={18} />
            {label}
          </NavLink>
        ))}
        <div className="sidebar-foot faint small">Your data stays on this device.</div>
      </aside>
      <div className="main">
        <header className="topbar">
          <VehicleSwitcher />
          <ConnectionPill />
        </header>
        <main className="content">
          <Routes>
            <Route path="/" element={<GaragePage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/maintenance" element={<MaintenancePage />} />
            <Route path="/diagnostics" element={<DiagnosticsPage />} />
            <Route path="/manual" element={<ManualPage />} />
          </Routes>
        </main>
      </div>
      <nav className="tabbar" aria-label="Main">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}>
            <Icon size={21} />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <VehicleProvider>
        <ObdProvider>
          <Shell />
        </ObdProvider>
      </VehicleProvider>
    </BrowserRouter>
  );
}
