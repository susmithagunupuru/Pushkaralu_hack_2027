import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, Lock, ShieldCheck } from 'lucide-react';
import { ApiError } from '../../services/api';
import { useParking } from '../../store/ParkingContext';

export const AdminLoginPage: React.FC = () => {
  const {
    adminAuthSession,
    adminAuthChecking,
    adminAuthNotice,
    clearAdminAuthNotice,
    adminSessionLogin,
  } = useParking();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (adminAuthSession && !adminAuthChecking) {
    return <Navigate to="/admin/overview" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedId = identifier.trim();
    if (!trimmedId || !password) {
      setErrorMsg('Please enter your admin username or email and password.');
      return;
    }

    setErrorMsg('');
    clearAdminAuthNotice();
    setSubmitting(true);

    try {
      await adminSessionLogin(trimmedId, password);
      navigate('/admin/overview', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Unable to sign in. Please verify the backend server is running.');
      }
    } finally {
      setSubmitting(false);
    }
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
            Sign in with authorized administrator credentials to manage gates, staff, and parking lots.
          </p>
        </div>

        {(adminAuthNotice || errorMsg) && (
          <div
            role="alert"
            className="rounded-md bg-light-error-container text-light-on-error-container border border-light-error/30 px-gutter-md py-gutter-sm flex items-start gap-gutter-sm"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="font-body text-label-md">{errorMsg || adminAuthNotice}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">
              Username or Email
            </span>
            <input
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="e.g. admin_flowgate or admin@flowgate.gov.in"
              className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
            />
          </label>

          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">Password</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[52px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:opacity-90 disabled:opacity-60 shadow-sm mt-gutter-xs"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span className="font-body text-label-lg">
              {submitting ? 'Signing In...' : 'Sign In'}
            </span>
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
