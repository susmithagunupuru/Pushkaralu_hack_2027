import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ParkingProvider } from './store/ParkingContext';
import { LandingPage } from './pages/LandingPage';
import { DriverRegistrationPage } from './pages/driver/DriverRegistrationPage';
import { FindingParkingPage } from './pages/driver/FindingParkingPage';
import { AllocationResultPage } from './pages/driver/AllocationResultPage';
import { InteractiveNavigationPage } from './pages/driver/InteractiveNavigationPage';
import { DigitalQrPassPage } from './pages/driver/DigitalQrPassPage';
import { DriverDashboardPage } from './pages/driver/DriverDashboardPage';
import { StaffLoginPage } from './pages/staff/StaffLoginPage';
import { StaffDashboardPage } from './pages/staff/StaffDashboardPage';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { ParkingAreaManagementPage } from './pages/admin/ParkingAreaManagementPage';
import { GhatManagementPage } from './pages/admin/GhatManagementPage';
import { ShuttleManagementPage } from './pages/admin/ShuttleManagementPage';
import { TrafficManagementPage } from './pages/admin/TrafficManagementPage';
import { ReportsAnalyticsPage } from './pages/admin/ReportsAnalyticsPage';

const ScrollToHash: React.FC = () => {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0 });
  }, [pathname, hash]);
  return null;
};

export const App: React.FC = () => {
  return (
    <ParkingProvider>
      <BrowserRouter>
        <ScrollToHash />
        <Routes>
          <Route path="/" element={<LandingPage />} />

          {/* Driver Portal (6 Screens) */}
          <Route path="/driver/register" element={<DriverRegistrationPage />} />
          <Route path="/driver/finding" element={<FindingParkingPage />} />
          <Route path="/driver/allocation" element={<AllocationResultPage />} />
          <Route path="/driver/navigation" element={<InteractiveNavigationPage />} />
          <Route path="/driver/qr-pass" element={<DigitalQrPassPage />} />
          <Route path="/driver/dashboard" element={<DriverDashboardPage />} />

          {/* Staff Portal (2 Screens) */}
          <Route path="/staff/login" element={<StaffLoginPage />} />
          <Route path="/staff/dashboard" element={<StaffDashboardPage />} />

          {/* Admin Portal (7 Screens) */}
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin/overview" element={<AdminOverviewPage />} />
          <Route path="/admin/parking-areas" element={<ParkingAreaManagementPage />} />
          <Route path="/admin/ghats" element={<GhatManagementPage />} />
          <Route path="/admin/shuttle" element={<ShuttleManagementPage />} />
          <Route path="/admin/traffic" element={<TrafficManagementPage />} />
          <Route path="/admin/reports" element={<ReportsAnalyticsPage />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ParkingProvider>
  );
};

export default App;
