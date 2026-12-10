import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ScanLine } from 'lucide-react';
import { useParking } from '../../store/ParkingContext';

export const StaffLoginPage: React.FC = () => {
  const { state, staffLogin } = useParking();
  const navigate = useNavigate();

  const [staffId, setStaffId] = useState(state.staffSession.staffId);
  const [password, setPassword] = useState('••••••••••');
  const [zoneId, setZoneId] = useState(state.staffSession.assignedZoneId);

  const selectedArea = state.parkingAreas.find((a) => a.id === zoneId) ?? state.parkingAreas[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    staffLogin(staffId, zoneId);
    navigate('/staff/dashboard');
  };

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col justify-center p-gutter-md">
      <main className="max-w-md w-full mx-auto bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
        <div className="flex flex-col items-center text-center gap-gutter-sm">
          <div className="w-14 h-14 rounded-lg bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center">
            <ScanLine className="w-7 h-7" aria-hidden="true" />
          </div>
          <h1 className="font-headline text-headline-md text-light-primary">Parking Staff Login</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Sign in to manage gate entry, QR verification, and slot occupancy.
          </p>
        </div>

        {/* Assigned Parking Area Indicator */}
        <div className="rounded-md bg-light-primary-container/50 border border-light-outline-variant px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
          <span className="font-body text-label-md text-light-on-primary-container shrink-0">
            Assigned Zone
          </span>
          <select
            aria-label="Assigned Zone"
            value={zoneId}
            onChange={(e) => setZoneId(e.target.value)}
            className="bg-transparent border-0 font-body text-label-lg text-light-primary text-right focus:ring-0 py-0 pr-6"
          >
            {state.parkingAreas.slice(0, 6).map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">Staff ID</span>
            <input
              type="text"
              required
              value={staffId}
              onChange={(e) => setStaffId(e.target.value)}
              placeholder="Enter Staff ID"
              className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
            />
          </label>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
            />
          </label>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[52px] px-gutter-lg py-gutter-sm rounded bg-light-secondary text-light-on-secondary hover:opacity-90 transition-opacity duration-state-change shadow-sm mt-gutter-xs"
          >
            <span className="font-body text-label-lg">
              Sign In to {selectedArea.gateName}
            </span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>

        <div className="text-center pt-gutter-sm border-t border-light-outline-variant">
          <Link
            to="/"
            className="font-body text-label-md text-light-on-surface-variant hover:text-light-primary"
          >
            Return to Main Portal
          </Link>
        </div>
      </main>
    </div>
  );
};
