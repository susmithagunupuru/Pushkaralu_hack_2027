import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  AlertCircle,
  Car,
  CheckCircle2,
  ClipboardList,
  Lock,
  ParkingSquare,
  RefreshCw,
  Users,
} from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import {
  ApiError,
  getAdminDashboardApi,
  SOCKET_URL,
  type AdminDashboardSummaryDto,
} from '../../services/api';
import { useParking } from '../../store/ParkingContext';

export const AdminOverviewPage: React.FC = () => {
  const { adminAuthSession } = useParking();
  const [summary, setSummary] = useState<AdminDashboardSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchSummary = useCallback(async () => {
    if (!adminAuthSession?.token) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await getAdminDashboardApi();
      setSummary(data);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : 'Unable to load dashboard summary from backend.'
      );
    } finally {
      setLoading(false);
    }
  }, [adminAuthSession?.token]);

  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    if (!adminAuthSession?.token) return;
    const socket = io(SOCKET_URL || undefined, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      auth: { token: adminAuthSession.token },
    });

    socket.on('lot:updated', () => {
      void fetchSummary();
    });

    return () => {
      socket.disconnect();
    };
  }, [adminAuthSession?.token, fetchSummary]);

  return (
    <AdminLayout
      title="Admin Dashboard"
      headerRight={
        <button
          type="button"
          onClick={() => void fetchSummary()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low font-body text-label-md text-light-on-surface hover:bg-light-surface-container disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      }
    >
      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg bg-light-error-container text-light-on-error-container border border-light-error/30 p-gutter-md flex items-center justify-between gap-gutter-sm"
        >
          <div className="flex items-center gap-gutter-sm">
            <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <p className="font-body text-body-md">{errorMsg}</p>
          </div>
          <button
            type="button"
            onClick={() => void fetchSummary()}
            className="px-gutter-sm py-1 rounded border border-current font-body text-label-md shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !summary ? (
        <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-xl text-center">
          <p className="font-body text-body-md text-light-on-surface-variant">
            Loading live PostgreSQL metrics...
          </p>
        </div>
      ) : summary ? (
        <>
          <section
            aria-label="Live operational metrics"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md"
          >
            <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md flex items-start justify-between">
              <div>
                <span className="font-body text-label-md text-light-on-surface-variant">
                  Total Parking Lots
                </span>
                <p className="font-headline text-headline-lg text-light-primary tabular-nums mt-gutter-xs">
                  {summary.totalParkingLots}
                </p>
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Total capacity: {summary.totalCapacity.toLocaleString()} slots
                </span>
              </div>
              <div className="w-10 h-10 rounded-md bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
                <ParkingSquare className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md flex items-start justify-between">
              <div>
                <span className="font-body text-label-md text-light-on-surface-variant">
                  Available Parking Slots
                </span>
                <p className="font-headline text-headline-lg text-success tabular-nums mt-gutter-xs">
                  {summary.availableSlots.toLocaleString()}
                </p>
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Reserved: {summary.reservedSlots.toLocaleString()}
                </span>
              </div>
              <div className="w-10 h-10 rounded-md bg-success-container text-on-success-container flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md flex items-start justify-between">
              <div>
                <span className="font-body text-label-md text-light-on-surface-variant">
                  Occupied Parking Slots
                </span>
                <p className="font-headline text-headline-lg text-light-error tabular-nums mt-gutter-xs">
                  {summary.occupiedSlots.toLocaleString()}
                </p>
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Parked in lots now
                </span>
              </div>
              <div className="w-10 h-10 rounded-md bg-light-error-container text-light-on-error-container flex items-center justify-center">
                <Car className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md flex items-start justify-between">
              <div>
                <span className="font-body text-label-md text-light-on-surface-variant">
                  Total Active Bookings
                </span>
                <p className="font-headline text-headline-lg text-light-primary tabular-nums mt-gutter-xs">
                  {summary.activeBookings.toLocaleString()}
                </p>
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  {summary.reservedBookings} reserved • {summary.occupiedBookings} occupied
                </span>
              </div>
              <div className="w-10 h-10 rounded-md bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center">
                <ClipboardList className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md flex items-start justify-between">
              <div>
                <span className="font-body text-label-md text-light-on-surface-variant">
                  Operational Parking Lots
                </span>
                <p className="font-headline text-headline-lg text-success tabular-nums mt-gutter-xs">
                  {summary.operationalLots}
                </p>
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Full: {summary.fullLots} • Active operators: {summary.activeStaffCount}
                </span>
              </div>
              <div className="w-10 h-10 rounded-md bg-success-container text-on-success-container flex items-center justify-center">
                <Users className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md flex items-start justify-between">
              <div>
                <span className="font-body text-label-md text-light-on-surface-variant">
                  Closed &amp; Maintenance Lots
                </span>
                <p className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-gutter-xs">
                  {summary.closedLots}
                  <span className="font-body text-body-md text-light-on-surface-variant ml-2">
                    closed ({summary.maintenanceLots} maintenance)
                  </span>
                </p>
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Excluded from driver allocations
                </span>
              </div>
              <div className="w-10 h-10 rounded-md bg-warning-container text-on-warning-container flex items-center justify-center">
                <Lock className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <Link
              to="/admin/staff"
              className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md hover:border-light-primary flex flex-col gap-1"
            >
              <span className="font-headline text-title-md text-light-primary">
                Manage Staff
              </span>
              <span className="font-body text-body-md text-light-on-surface-variant">
                Create operators, assign gates, reset passwords, or deactivate access.
              </span>
            </Link>
            <Link
              to="/admin/parking-areas"
              className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md hover:border-light-primary flex flex-col gap-1"
            >
              <span className="font-headline text-title-md text-light-primary">
                Manage Parking Lots
              </span>
              <span className="font-body text-body-md text-light-on-surface-variant">
                Inspect zone capacity and open, close, or place lots in maintenance.
              </span>
            </Link>
            <Link
              to="/admin/bookings"
              className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md hover:border-light-primary flex flex-col gap-1"
            >
              <span className="font-headline text-title-md text-light-primary">
                Monitor Bookings
              </span>
              <span className="font-body text-body-md text-light-on-surface-variant">
                Search recent bookings by reference or vehicle plate and inspect slot status.
              </span>
            </Link>
          </section>

          <p className="font-mono text-label-sm text-light-on-surface-variant">
            Last synced from PostgreSQL: {new Date(summary.fetchedAt).toLocaleString()}
          </p>
        </>
      ) : null}
    </AdminLayout>
  );
};
