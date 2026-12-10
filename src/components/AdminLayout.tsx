import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Bus,
  Car,
  Grid3x3,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  ParkingSquare,
  Radio,
  RotateCcw,
  Search,
  Settings,
  TrafficCone,
  Users,
  Waves,
  X,
} from 'lucide-react';
import { useParking } from '../store/ParkingContext';
import type { Language } from '../types/parking';

interface AdminLayoutProps {
  title?: string;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  searchPlaceholder?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search vehicle, ghat, or zone...',
  headerRight,
  children,
}) => {
  const {
    state,
    setLanguage,
    markAllAlertsRead,
    updateSettings,
    resetDemoData,
    adminLogout,
  } = useParking();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [localSearch, setLocalSearch] = useState('');

  const query = searchQuery !== undefined ? searchQuery : localSearch;
  const handleSearch = (val: string) => {
    if (onSearchChange) onSearchChange(val);
    else setLocalSearch(val);
  };

  const quickSearchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || onSearchChange) return [];
    const matches: { label: string; sub: string; to: string }[] = [];
    state.parkingAreas.forEach((a) => {
      if (a.name.toLowerCase().includes(q) || a.associatedGhat.toLowerCase().includes(q)) {
        matches.push({ label: a.name, sub: `${a.associatedGhat} • Zone`, to: '/admin/parking-areas' });
      }
    });
    state.bookings.forEach((b) => {
      if (b.vehicleNumber.toLowerCase().includes(q) || b.id.toLowerCase().includes(q)) {
        matches.push({
          label: `${b.vehicleNumber} (${b.id})`,
          sub: `${b.parkingAreaName} • ${b.status}`,
          to: '/admin/overview#live-vehicles',
        });
      }
    });
    state.ghats.forEach((g) => {
      if (g.name.toLowerCase().includes(q)) {
        matches.push({ label: g.name, sub: `${g.crowdStatus} • Ghat`, to: '/admin/ghats' });
      }
    });
    return matches.slice(0, 6);
  }, [query, onSearchChange, state.parkingAreas, state.bookings, state.ghats]);

  const unreadCount = state.alerts.filter((a) => !a.read).length;

  const navItems = [
    { label: 'Overview', to: '/admin/overview', icon: LayoutDashboard, match: '/admin/overview' },
    { label: 'Parking Areas', to: '/admin/parking-areas', icon: ParkingSquare, match: '/admin/parking-areas' },
    { label: 'Parking Slots', to: '/admin/parking-areas#slot-grid-section', icon: Grid3x3, match: 'slots' },
    { label: 'Vehicle Management', to: '/admin/overview#live-vehicles', icon: Car, match: 'vehicles' },
    { label: 'Ghat Management', to: '/admin/ghats', icon: MapPin, match: '/admin/ghats' },
    { label: 'Traffic Management', to: '/admin/traffic', icon: TrafficCone, match: '/admin/traffic' },
    { label: 'Shuttle Management', to: '/admin/shuttle', icon: Bus, match: '/admin/shuttle' },
    { label: 'Staff Management', to: '/staff/dashboard', icon: Users, match: '/staff/dashboard' },
    { label: 'Reports & Analytics', to: '/admin/reports', icon: BarChart3, match: '/admin/reports' },
  ];

  const isActive = (item: (typeof navItems)[number]) => {
    if (item.match === 'slots') {
      return location.pathname === '/admin/parking-areas' && location.hash === '#slot-grid-section';
    }
    if (item.match === 'vehicles') {
      return location.pathname === '/admin/overview' && location.hash === '#live-vehicles';
    }
    if (item.match === '/admin/parking-areas') {
      return location.pathname === '/admin/parking-areas' && location.hash !== '#slot-grid-section';
    }
    if (item.match === '/admin/overview') {
      return location.pathname === '/admin/overview' && location.hash !== '#live-vehicles';
    }
    return location.pathname === item.match;
  };

  const sidebarContent = (
    <>
      <div className="flex flex-col">
        <div className="p-gutter-lg border-b border-light-primary-container/20 flex items-center justify-between gap-gutter-sm">
          <Link to="/" className="flex items-center gap-gutter-sm">
            <div className="w-9 h-9 rounded-md bg-light-secondary text-light-on-secondary flex items-center justify-center shrink-0">
              <Waves className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block font-headline text-title-md leading-tight">GODAVARI</span>
              <span className="block font-body text-label-sm text-light-primary-container">
                Smart Parking Admin
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1 rounded text-light-primary-container hover:text-light-on-primary"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav aria-label="Admin navigation" className="p-gutter-sm flex flex-col gap-gutter-xs">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <Link
                key={item.label}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={`flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded font-body text-label-lg transition-colors duration-state-change ${
                  active
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'text-light-primary-container hover:bg-light-primary-container/15'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              setSettingsOpen(true);
            }}
            className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-light-primary-container hover:bg-light-primary-container/15 font-body text-label-lg text-left"
          >
            <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </nav>
      </div>

      <div className="p-gutter-md border-t border-light-primary-container/20 flex flex-col gap-gutter-sm">
        <button
          type="button"
          onClick={() => {
            adminLogout();
            navigate('/');
          }}
          className="flex items-center gap-gutter-sm text-light-primary-container hover:text-light-on-primary font-body text-label-md"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Exit Command Center</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex">
      {/* Persistent Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-light-primary text-light-on-primary min-h-screen flex-col justify-between border-r border-light-outline-variant sticky top-0 h-screen overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-light-inverse-surface/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-light-primary text-light-on-primary min-h-screen flex flex-col justify-between z-10 overflow-y-auto">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-lg py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden w-10 h-10 rounded border border-light-outline-variant flex items-center justify-center text-light-primary"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative w-64 sm:w-72">
              <Search
                className="w-4 h-4 text-light-on-surface-variant absolute left-gutter-sm top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full min-h-[40px] pl-9 pr-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              />
              {quickSearchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-lg z-40 overflow-hidden">
                  {quickSearchResults.map((res, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setLocalSearch('');
                        navigate(res.to);
                      }}
                      className="w-full text-left px-gutter-md py-gutter-sm hover:bg-light-surface-container-low border-b last:border-b-0 border-light-outline-variant"
                    >
                      <p className="font-body text-label-lg text-light-primary">{res.label}</p>
                      <p className="font-body text-label-sm text-light-on-surface-variant">
                        {res.sub}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-gutter-md">
            {headerRight}

            <select
              aria-label="Language"
              value={state.language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="min-h-10 px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-label-md"
            >
              <option value="en">English</option>
              <option value="te">తెలుగు</option>
              <option value="hi">हिन्दी</option>
            </select>

            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative w-10 h-10 rounded-full border border-light-outline-variant flex items-center justify-center text-light-primary hover:bg-light-surface-container-low"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-saffron" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-light-surface-container-lowest rounded-xl border border-light-outline-variant shadow-xl z-50 overflow-hidden">
                  <div className="px-gutter-md py-gutter-sm border-b border-light-outline-variant flex items-center justify-between">
                    <span className="font-headline text-title-md text-light-primary">
                      Command Alerts ({unreadCount})
                    </span>
                    <button
                      type="button"
                      onClick={markAllAlertsRead}
                      className="font-body text-label-sm text-light-secondary hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-light-outline-variant">
                    {state.alerts.map((al) => (
                      <div
                        key={al.id}
                        className={`p-gutter-md ${al.read ? 'opacity-70' : 'bg-light-surface-container-low/50'}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-body text-label-md text-light-primary">
                            {al.title}
                          </span>
                          <span className="font-mono text-label-sm text-light-on-surface-variant">
                            {al.timestamp}
                          </span>
                        </div>
                        <p className="font-body text-body-md text-light-on-surface-variant mt-0.5">
                          {al.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-gutter-sm pl-gutter-sm border-l border-light-outline-variant">
              <div className="w-9 h-9 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-body text-label-md">
                SR
              </div>
              <div className="hidden sm:block">
                <p className="font-body text-label-lg text-light-on-surface leading-tight">
                  {state.adminSession.adminName}
                </p>
                <p className="font-body text-label-sm text-light-on-surface-variant">
                  {state.adminSession.role}
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-gutter-lg flex flex-col gap-gutter-lg">{children}</main>
      </div>

      {/* Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-light-inverse-surface/60 flex items-center justify-center p-gutter-md">
          <div className="bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-lg max-w-md w-full shadow-xl flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <h2 className="font-headline text-title-lg text-light-primary">
                Command Center Settings
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-light-surface-container-low"
                aria-label="Close settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="flex items-center justify-between gap-gutter-md py-gutter-xs cursor-pointer">
              <div>
                <p className="font-body text-title-md text-light-on-surface">
                  Live Telemetry Pulse
                </p>
                <p className="font-body text-label-sm text-light-on-surface-variant">
                  Simulate real-time gate arrivals &amp; exits every 3.5s
                </p>
              </div>
              <input
                type="checkbox"
                checked={state.settings.liveTelemetryPulse}
                onChange={(e) => updateSettings({ liveTelemetryPulse: e.target.checked })}
                className="rounded border-light-outline-variant text-light-primary h-5 w-5"
              />
            </label>

            <label className="flex items-center justify-between gap-gutter-md py-gutter-xs cursor-pointer">
              <div>
                <p className="font-body text-title-md text-light-on-surface">
                  Auto-Reroute on Road Closure
                </p>
                <p className="font-body text-label-sm text-light-on-surface-variant">
                  Automatically redirect driver navigation around closed corridors
                </p>
              </div>
              <input
                type="checkbox"
                checked={state.settings.autoRerouteOnClosure}
                onChange={(e) => updateSettings({ autoRerouteOnClosure: e.target.checked })}
                className="rounded border-light-outline-variant text-light-primary h-5 w-5"
              />
            </label>

            <div className="rounded-lg bg-light-surface-container-low p-gutter-md flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <Radio className="w-4 h-4 text-light-secondary" />
                <span className="font-body text-label-md text-light-on-surface">
                  Cross-tab live sync active
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetDemoData();
                  setSettingsOpen(false);
                }}
                className="inline-flex items-center gap-1 px-gutter-sm py-gutter-xs rounded border border-light-error/40 text-light-error font-body text-label-md hover:bg-light-error-container/40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Data</span>
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
