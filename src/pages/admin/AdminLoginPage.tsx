import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, ShieldCheck } from 'lucide-react';
import { useParking } from '../../store/ParkingContext';

export const AdminLoginPage: React.FC = () => {
  const { state, adminLogin } = useParking();
  const navigate = useNavigate();

  const [adminId, setAdminId] = useState(state.adminSession.adminId);
  const [password, setPassword] = useState('••••••••••••');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    adminLogin(adminId);
    navigate('/admin/overview');
  };

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col justify-center p-gutter-lg">
      <main className="max-w-md w-full mx-auto bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
        <div className="flex flex-col items-center text-center gap-gutter-sm">
          <div className="w-14 h-14 rounded-lg bg-light-primary text-light-on-primary flex items-center justify-center">
            <ShieldCheck className="w-7 h-7" aria-hidden="true" />
          </div>
          <span className="px-gutter-sm py-gutter-xs rounded-full bg-saffron-container text-on-saffron-container font-body text-label-sm">
            Command Center Access
          </span>
          <h1 className="font-headline text-headline-md text-light-primary">
            Administrator Login
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Authorized government &amp; traffic command personnel only.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">Admin ID</span>
            <input
              type="text"
              required
              value={adminId}
              onChange={(e) => setAdminId(e.target.value)}
              placeholder="Enter Admin ID"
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
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[52px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:opacity-90 transition-opacity duration-state-change shadow-sm mt-gutter-xs"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span className="font-body text-label-lg">Secure Login</span>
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
