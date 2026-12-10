import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bus, CheckCircle2, Megaphone, Navigation, QrCode, Waves, XCircle } from 'lucide-react';
import { useParking } from '../../store/ParkingContext';

export const DriverDashboardPage: React.FC = () => {
  const { state, setActiveBookingId, cancelBooking } = useParking();
  const booking =
    state.bookings.find((b) => b.id === state.activeBookingId) ?? state.bookings[0];
  const area = state.parkingAreas.find((a) => a.id === booking?.parkingAreaId);

  const [countdownSec, setCountdownSec] = useState((area?.shuttleFreqMin ?? 4) * 60 - 18);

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
    booking.status === 'OCCUPIED'
      ? 'bg-light-error-container text-light-on-error-container'
      : booking.status === 'COMPLETED'
        ? 'bg-success-container text-on-success-container'
        : booking.status === 'CANCELLED'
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
              {booking.vehicleNumber} • {booking.vehicleType}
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
        {/* Booking Switcher if user has multiple passes */}
        {state.bookings.length > 1 && (
          <div className="flex items-center gap-gutter-xs overflow-x-auto pb-1">
            {state.bookings.slice(0, 4).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setActiveBookingId(b.id)}
                className={`px-gutter-sm py-gutter-xs rounded-full font-mono text-label-sm shrink-0 border transition-colors ${
                  b.id === booking.id
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant'
                }`}
              >
                {b.vehicleNumber}
              </button>
            ))}
          </div>
        )}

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
              <span className="block font-headline text-title-lg text-light-primary">6.4 km</span>
              <span className="font-body text-label-sm text-light-on-surface-variant">
                Est. {booking.estTravelMin} min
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
            <button
              type="button"
              onClick={() => cancelBooking(booking.id)}
              className="inline-flex items-center justify-center gap-1.5 text-light-error font-body text-label-md hover:underline pt-1"
            >
              <XCircle className="w-4 h-4" />
              <span>Release / Cancel Reservation</span>
            </button>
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
