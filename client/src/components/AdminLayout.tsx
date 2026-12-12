import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  ParkingSquare,
  ShieldCheck,
  Users,
  Waves,
  X,
} from 'lucide-react';
import { useParking } from '../store/ParkingContext';

interface AdminLayoutProps {
  title?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  title = 'Admin Operations',
  headerRight,
  children,
}) => {
  const { adminAuthSession, adminAuthChecking, adminSessionLogout } = useParking();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  if (!adminAuthSession && !adminAuthChecking) {
    return <Navigate to="/admin/login" replace />;
  }

  if (adminAuthChecking || !adminAuthSession) {
    return (
      <div className="bg-light-background text-light-on-background font-body min-h-screen flex items-center justify-center p-gutter-md">
        <p className="font-body text-body-md text-light-on-surface-variant">
          Verifying administrator session...
        </p>
      </div>
    );
  }

  const navItems = [
    { label: 'Dashboard', to: '/admin/overview', icon: LayoutDashboard },
    { label: 'Staff Management', to: '/admin/staff', icon: Users },
    { label: 'Parking Management', to: '/admin/parking-areas', icon: ParkingSquare },
    { label: 'Bookings', to: '/admin/bookings', icon: ClipboardList },
  ];

  const handleSignOut = () => {
    adminSessionLogout();
    navigate('/admin/login', { replace: true });
  };

  const sidebarContent = (
    <>
      <div className="flex flex-col">
        <div className="p-gutter-lg border-b border-light-primary-container/20 flex items-center justify-between gap-gutter-sm">
          <Link to="/admin/overview" className="flex items-center gap-gutter-sm">
            <div className="w-9 h-9 rounded-md bg-light-secondary text-light-on-secondary flex items-center justify-center shrink-0">
              <Waves className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block font-headline text-title-md leading-tight">FLOWGATE</span>
              <span className="block font-body text-label-sm text-light-primary-container">
                Admin Operations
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
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={`flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded font-body text-label-lg ${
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
        </nav>
      </div>

      <div className="p-gutter-md border-t border-light-primary-container/20 flex flex-col gap-gutter-sm">
        <div className="text-label-sm text-light-primary-container/90">
          <p className="font-semibold text-light-on-primary truncate">
            {adminAuthSession.admin.name}
          </p>
          <p className="font-mono text-label-sm opacity-80">
            {adminAuthSession.admin.staffCode} • ADMIN
          </p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded bg-light-primary-container/20 text-light-on-primary hover:bg-light-primary-container/30 font-body text-label-md"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex">
      {/* Desktop Sidebar */}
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

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-lg py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden w-10 h-10 rounded border border-light-outline-variant flex items-center justify-center text-light-primary"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-headline text-title-lg text-light-primary">{title}</h1>
          </div>

          <div className="flex items-center gap-gutter-sm">
            {headerRight}
            <span className="inline-flex items-center gap-1.5 px-gutter-sm py-1 rounded-full bg-success-container text-on-success-container font-body text-label-sm">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Authenticated</span>
            </span>
          </div>
        </header>

        <main className="flex-1 p-gutter-lg max-w-6xl w-full mx-auto flex flex-col gap-gutter-lg">
          {children}
        </main>
      </div>
    </div>
  );
};
