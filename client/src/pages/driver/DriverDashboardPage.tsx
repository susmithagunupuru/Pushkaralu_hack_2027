import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  KeyRound,
  LogOut,
  Megaphone,
  Navigation,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Waves,
  XCircle,
} from 'lucide-react';
import { ApiError } from '../../services/api';
import { useParking } from '../../store/ParkingContext';

export const DriverDashboardPage: React.FC = () => {
  const {
    state,
    driverSession,
    driverAuthNotice,
    clearDriverAuthNotice,
    demoDriverLogin,
    driverLogout,
    activeDriverBooking,
    driverBookings,
    driverBookingHistory,
    historyPagination,
    driverBookingsLoading,
    driverBookingsError,
    recoverDriverBookings,
    selectDriverBooking,
    cancelBooking,
    refreshActiveBooking,
  } = useParking();
  const booking = activeDriverBooking;
  const area = state.parkingAreas.find((a) => a.id === booking?.parkingAreaId);

  const [countdownSec, setCountdownSec] = useState((area?.shuttleFreqMin ?? 4) * 60 - 18);
  const [cancelError, setCancelError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const [loginMobile, setLoginMobile] = useState(
    driverSession?.driver.mobileNumber || '+91 98480 12345'
  );
  const [loginErr, setLoginErr] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  useEffect(() => {
    if (booking?.isBackendBacked && driverSession?.token) {
      void refreshActiveBooking(booking.id);
    }
  }, [booking?.id, booking?.isBackendBacked, driverSession?.token, refreshActiveBooking]);

  useEffect(() => {
    setCountdownSec((area?.shuttleFreqMin ?? 4) * 60 - 18);
  }, [area?.shuttleFreqMin, booking?.id]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdownSec((s) => (s > 1 ? s - 1 : (area?.shuttleFreqMin ?? 4) * 60));
    }, 1000);
    return () => window.clearInterval(id);
  }, [area?.shuttleFreqMin]);

  const mins = Math.floor(countdownSec / 60);
  const secs = String(countdownSec % 60).padStart(2, '0');

  const statusPillClass =
    booking?.status === 'OCCUPIED'
      ? 'bg-light-error-container text-light-on-error-container'
      : booking?.status === 'COMPLETED'
        ? 'bg-success-container text-on-success-container'
        : booking?.status === 'CANCELLED'
          ? 'bg-disabled-slot-container text-on-disabled-slot-container'
          : 'bg-warning-container text-on-warning-container';

  const latestClosure = state.corridors.find((c) => c.level === 'closed' || c.level === 'heavy');

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-light-primary text-light-on-primary px-gutter-md py-gutter-md flex items-center justify-between">
        <div className="flex items-center gap-gutter-sm">
          <div className="w-9 h-9 rounded-md bg-light-secondary text-light-on-secondary flex items-center justify-center">
            <Waves className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-headline text-title-md leading-tight">My Pushkaralu Pass</h1>
            <p className="font-mono text-label-sm text-light-primary-container">
              {booking
                ? `${booking.vehicleNumber} • ${booking.vehicleType}`
                : driverSession
                  ? driverSession.driver.mobileNumber
                  : 'Sign in required'}
            </p>
          </div>
        </div>
        <Link
          to="/"
          className="px-gutter-sm py-gutter-xs rounded bg-light-primary-container/20 font-body text-label-md text-light-on-primary hover:bg-light-primary-container/30"
        >
          Home
        </Link>
      </header>

      <main className="flex-1 px-gutter-md py-gutter-lg max-w-md w-full mx-auto flex flex-col gap-gutter-md">
        {/* Driver Auth Session / Demo Sign-In Banner */}
        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-sm flex flex-col gap-gutter-xs">
          {driverSession ? (
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="inline-flex items-center gap-1.5 font-body text-label-md text-success">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Demo session: {driverSession.driver.mobileNumber}</span>
              </span>
              <button
                type="button"
                onClick={driverLogout}
                className="inline-flex items-center gap-1 font-body text-label-sm text-light-primary hover:underline"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="inline-flex items-center gap-1.5 font-body text-label-md text-light-primary">
                  <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Demo Driver Sign-In (Hackathon Mode)</span>
                </span>
              </div>
              {driverAuthNotice && (
                <p className="font-body text-label-sm text-on-warning-container bg-warning-container rounded px-gutter-xs py-1">
                  {driverAuthNotice}
                </p>
              )}
              <div className="flex items-center gap-gutter-xs">
                <input
                  type="tel"
                  value={loginMobile}
                  onChange={(e) => setLoginMobile(e.target.value)}
                  placeholder="+91 98480 12345"
                  className="flex-1 min-h-[38px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low font-body text-label-md text-light-on-surface"
                />
                <button
                  type="button"
                  disabled={loginBusy || loginMobile.replace(/\D/g, '').length < 10}
                  onClick={async () => {
                    setLoginErr('');
                    clearDriverAuthNotice();
                    setLoginBusy(true);
                    try {
                      await demoDriverLogin(loginMobile);
                    } catch (err) {
                      setLoginErr(
                        err instanceof ApiError ? err.message : 'Unable to sign in.'
                      );
                    } finally {
                      setLoginBusy(false);
                    }
                  }}
                  className="min-h-[38px] px-gutter-sm rounded bg-light-secondary text-light-on-secondary font-body text-label-sm shrink-0 disabled:opacity-60"
                >
                  {loginBusy ? 'Signing in...' : 'Demo Sign In'}
                </button>
              </div>
              <p className="font-body text-label-sm text-light-on-surface-variant">
                For hackathon demonstration only — recovers your passes without SMS.
              </p>
              {loginErr && <p className="font-body text-label-sm text-light-error">{loginErr}</p>}
            </div>
          )}
        </section>

        {/* Booking Switcher if driver has multiple recovered passes */}
        {driverBookings.length > 1 && booking && (
          <div className="flex items-center gap-gutter-xs overflow-x-auto pb-1">
            {driverBookings.slice(0, 5).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => void selectDriverBooking(b.id)}
                className={`px-gutter-sm py-gutter-xs rounded-full font-mono text-label-sm shrink-0 border transition-colors ${
                  b.id === booking.id
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant'
                }`}
              >
                {b.vehicleNumber} ({b.status})
              </button>
            ))}
          </div>
        )}

        {/* Loading, Error, Unauthenticated, or Empty State */}
        {driverBookingsLoading && !booking ? (
          <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg text-center flex flex-col items-center gap-gutter-sm">
            <RefreshCw className="w-6 h-6 text-light-primary animate-spin" aria-hidden="true" />
            <p className="font-body text-body-md text-light-on-surface-variant">
              Recovering your parking pass and booking history from server...
            </p>
          </section>
        ) : driverBookingsError ? (
          <section
            role="alert"
            className="bg-light-error-container text-light-on-error-container rounded-lg border border-light-error/30 p-gutter-md flex items-center justify-between gap-gutter-sm"
          >
            <span className="font-body text-body-md">{driverBookingsError}</span>
            <button
              type="button"
              onClick={() => void recoverDriverBookings(1, 10)}
              className="px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-body text-label-md shrink-0"
            >
              Retry
            </button>
          </section>
        ) : !driverSession ? (
          <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg text-center flex flex-col items-center gap-gutter-sm">
            <h2 className="font-headline text-title-lg text-light-primary">
              Sign in to View Your Parking Pass
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Sign in with Demo Mode above to recover your existing booking and QR pass, or register
              a new vehicle.
            </p>
            <Link
              to="/driver/register"
              className="inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
            >
              Register &amp; Allocate Slot
            </Link>
          </section>
        ) : !booking ? (
          <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg text-center flex flex-col items-center gap-gutter-sm">
            <h2 className="font-headline text-title-lg text-light-primary">
              No Parking Bookings Found
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              You have no active or past parking passes under{' '}
              <strong>{driverSession.driver.mobileNumber}</strong>.
            </p>
            <Link
              to="/driver/register"
              className="inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
            >
              Book a Parking Slot
            </Link>
          </section>
        ) : (
          <>
            {/* Active Booking Status Card */}
            <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <span className={`px-gutter-sm py-gutter-xs rounded-full font-body text-label-md ${statusPillClass}`}>
                  {booking.status}
                </span>
                <span className="font-mono text-mono-md text-light-on-surface-variant">{booking.id}</span>
              </div>

              <div className="flex items-center justify-between gap-gutter-md">
                <div>
                  <h2 className="font-headline text-headline-sm text-light-primary">
                    {booking.parkingAreaName}
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Slot <strong className="font-mono text-light-secondary">{booking.slotId}</strong> •{' '}
                    {booking.distanceToGhatKm} km to {booking.destinationGhat}
                  </p>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <span className="block font-headline text-title-lg text-light-primary">
                    {typeof booking.routeDistanceKm === 'number'
                      ? `${booking.routeDistanceKm} km`
                      : `${booking.distanceToGhatKm} km`}
                  </span>
                  <span className="font-body text-label-sm text-light-on-surface-variant">
                    {booking.routeAvailable && typeof booking.estTravelMin === 'number'
                      ? `Est. ${booking.estTravelMin} min`
                      : 'ETA unavailable'}
                  </span>
                </div>
              </div>

              {/* Live Shuttle Countdown */}
              <div className="rounded-md bg-light-secondary-container/40 px-gutter-sm py-gutter-xs flex items-center justify-between">
                <span className="font-body text-label-md text-light-on-secondary-container flex items-center gap-1.5">
                  <Bus className="w-4 h-4 text-light-secondary" />
                  <span>Next Free Shuttle ({booking.shuttleBay})</span>
                </span>
                <span className="font-mono text-mono-md text-light-secondary tabular-nums">
                  {mins}:{secs}
                </span>
              </div>

              {/* Quick Action Grid */}
              <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
                <Link
                  to="/driver/qr-pass"
                  className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-sm rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:opacity-90"
                >
                  <QrCode className="w-4 h-4" aria-hidden="true" />
                  <span>QR Pass</span>
                </Link>
                <Link
                  to="/driver/navigation"
                  className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-sm rounded bg-light-secondary text-light-on-secondary font-body text-label-lg hover:opacity-90"
                >
                  <Navigation className="w-4 h-4" aria-hidden="true" />
                  <span>Navigate</span>
                </Link>
              </div>

              {booking.status === 'RESERVED' && (
                <div className="flex flex-col items-center gap-1 pt-1">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={async () => {
                      setCancelError('');
                      setCancelling(true);
                      try {
                        await cancelBooking(booking.id);
                      } catch (err) {
                        setCancelError(
                          err instanceof Error ? err.message : 'Unable to cancel reservation.'
                        );
                      } finally {
                        setCancelling(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 text-light-error font-body text-label-md hover:underline disabled:opacity-60"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>{cancelling ? 'Cancelling...' : 'Release / Cancel Reservation'}</span>
                  </button>
                  {cancelError && (
                    <span className="font-body text-label-sm text-light-error">{cancelError}</span>
                  )}
                </div>
              )}
            </section>

            {/* Important Announcements */}
            <section className="bg-saffron-container rounded-lg border border-saffron/30 p-gutter-md flex flex-col gap-gutter-xs">
              <h2 className="font-body text-title-md text-on-saffron-container flex items-center gap-gutter-xs">
                <Megaphone className="w-4 h-4" aria-hidden="true" />
                <span>Important Announcements</span>
              </h2>
              <p className="font-body text-body-md text-on-saffron-container">
                Free electric shuttles run every {area?.shuttleFreqMin ?? 4} minutes from{' '}
                {booking.shuttleBay} directly to {booking.destinationGhat} Main Entrance.
              </p>
              {latestClosure && (
                <p className="font-body text-label-md text-on-saffron-container border-t border-saffron/20 pt-gutter-xs mt-gutter-xs">
                  Traffic Alert: {latestClosure.name} is currently{' '}
                  <strong>{latestClosure.level.toUpperCase()}</strong>. Navigation is synced.
                </p>
              )}
            </section>

            {/* Parking Instructions */}
            <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex flex-col gap-gutter-sm">
              <h2 className="font-body text-title-md text-light-primary">Parking Instructions</h2>
              <ul className="flex flex-col gap-gutter-sm font-body text-body-md text-light-on-surface-variant">
                <li className="flex items-start gap-gutter-sm">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-1" aria-hidden="true" />
                  <span>Keep your Digital QR Pass ready at {booking.gateName}.</span>
                </li>
                <li className="flex items-start gap-gutter-sm">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-1" aria-hidden="true" />
                  <span>Park strictly within marked bay {booking.slotId} for smooth shuttle access.</span>
                </li>
                <li className="flex items-start gap-gutter-sm">
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-1" aria-hidden="true" />
                  <span>Scan QR again at exit gate when departing.</span>
                </li>
              </ul>
            </section>
          </>
        )}

        {/* Paginated Driver Booking History from PostgreSQL */}
        {driverSession && driverBookingHistory.length > 0 && (
          <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-body text-title-md text-light-primary flex items-center gap-gutter-xs">
                <Clock className="w-4 h-4" aria-hidden="true" />
                <span>Booking History ({historyPagination?.total ?? driverBookingHistory.length})</span>
              </h2>
              <button
                type="button"
                disabled={driverBookingsLoading}
                onClick={() =>
                  void recoverDriverBookings(
                    historyPagination?.page ?? 1,
                    historyPagination?.limit ?? 10
                  )
                }
                className="inline-flex items-center gap-1 font-body text-label-sm text-light-primary hover:underline disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${driverBookingsLoading ? 'animate-spin' : ''}`}
                />
                <span>Refresh</span>
              </button>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              {driverBookingHistory.map((item) => {
                const isSelected = booking?.id === item.bookingRef;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void selectDriverBooking(item.id)}
                    className={`w-full text-left rounded-md border p-gutter-sm transition-colors flex items-center justify-between gap-gutter-sm ${
                      isSelected
                        ? 'border-light-primary bg-light-primary-container/20'
                        : 'border-light-outline-variant bg-light-background hover:border-light-primary/60'
                    }`}
                  >
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-mono text-label-md text-light-primary truncate">
                        {item.bookingRef} • {item.vehicleNumber}
                      </span>
                      <span className="font-body text-label-sm text-light-on-surface-variant truncate">
                        {item.parkingLotName} • Slot {item.slotCode}
                      </span>
                      <span className="font-body text-label-sm text-light-on-surface-variant">
                        {new Date(item.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="font-mono text-label-sm text-light-on-surface">
                        {item.status}
                      </span>
                      {item.qrStatus && (
                        <span className="font-mono text-label-sm text-light-secondary">
                          QR: {item.qrStatus}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {historyPagination && historyPagination.totalPages > 1 && (
              <div className="flex items-center justify-between pt-gutter-xs border-t border-light-outline-variant">
                <button
                  type="button"
                  disabled={!historyPagination.hasPreviousPage || driverBookingsLoading}
                  onClick={() =>
                    void recoverDriverBookings(
                      historyPagination.page - 1,
                      historyPagination.limit
                    )
                  }
                  className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded border border-light-outline-variant font-body text-label-sm disabled:opacity-50"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Page {historyPagination.page} of {historyPagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={!historyPagination.hasNextPage || driverBookingsLoading}
                  onClick={() =>
                    void recoverDriverBookings(
                      historyPagination.page + 1,
                      historyPagination.limit
                    )
                  }
                  className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded border border-light-outline-variant font-body text-label-sm disabled:opacity-50"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>
        )}

        <Link
          to="/driver/register"
          className="text-center font-body text-label-md text-light-primary underline py-gutter-sm"
        >
          Register Another Vehicle
        </Link>
      </main>
    </div>
  );
};
