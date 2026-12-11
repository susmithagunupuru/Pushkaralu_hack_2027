import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Navigation, QrCode, ShieldCheck } from 'lucide-react';
import { useParking } from '../../store/ParkingContext';

export const AllocationResultPage: React.FC = () => {
  const {
    state,
    activeDriverBooking,
    driverBookingsLoading,
    driverSession,
    refreshActiveBooking,
  } = useParking();
  const booking = activeDriverBooking;
  const area = state.parkingAreas.find((a) => a.id === booking?.parkingAreaId);
  const freeSlots = area
    ? Math.max(0, area.capacity - area.occupied - area.reserved - area.disabledCount)
    : 0;

  useEffect(() => {
    if (booking?.isBackendBacked && driverSession?.token) {
      void refreshActiveBooking(booking.id);
    }
  }, [booking?.id, booking?.isBackendBacked, driverSession?.token, refreshActiveBooking]);

  if (!booking) {
    return (
      <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
        <header className="bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md py-gutter-sm flex items-center justify-between">
          <Link
            to="/driver/dashboard"
            aria-label="Back"
            className="w-10 h-10 rounded-full flex items-center justify-center text-light-primary hover:bg-light-surface-container-low"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </Link>
          <span className="font-headline text-title-md text-light-primary">
            Allocation Confirmed
          </span>
          <Link to="/driver/dashboard" className="font-body text-label-md text-light-secondary">
            Dashboard
          </Link>
        </header>
        <main className="flex-1 px-gutter-md py-gutter-xl max-w-md w-full mx-auto flex flex-col items-center justify-center text-center gap-gutter-md">
          <p className="font-body text-body-md text-light-on-surface-variant">
            {driverBookingsLoading
              ? 'Recovering your allocated parking slot...'
              : 'No active parking allocation found for your account.'}
          </p>
          <Link
            to={driverSession ? '/driver/register' : '/driver/dashboard'}
            className="inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
          >
            {driverSession ? 'Book Parking Slot' : 'Sign In / Recover Pass'}
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
      {/* Header */}
      <header className="bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md py-gutter-sm flex items-center justify-between">
        <Link
          to="/driver/register"
          aria-label="Back"
          className="w-10 h-10 rounded-full flex items-center justify-center text-light-primary hover:bg-light-surface-container-low"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </Link>
        <span className="font-headline text-title-md text-light-primary">
          Allocation Confirmed
        </span>
        <Link to="/driver/dashboard" className="font-body text-label-md text-light-secondary">
          Dashboard
        </Link>
      </header>

      {/* Step Progress Bar */}
      <div className="bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md py-gutter-sm">
        <div className="max-w-md mx-auto grid grid-cols-3 gap-gutter-xs">
          <div className="h-1.5 rounded-full bg-light-primary" />
          <div className="h-1.5 rounded-full bg-light-primary" />
          <div className="h-1.5 rounded-full bg-light-primary" />
        </div>
      </div>

      <main className="flex-1 px-gutter-md py-gutter-lg max-w-md w-full mx-auto flex flex-col gap-gutter-lg">
        {/* Prominent Success Banner */}
        <section className="rounded-lg bg-success-container text-on-success-container border border-success/30 p-gutter-lg flex flex-col items-center text-center gap-gutter-sm">
          <div className="w-14 h-14 rounded-full bg-success text-on-success flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
          </div>
          <h1 className="font-headline text-headline-sm">Your Parking Slot Has Been Allocated!</h1>
          <p className="font-body text-body-md">
            Booking ID: <span className="font-mono font-semibold">{booking.id}</span>
          </p>
        </section>

        {/* Slot & Area Details Card */}
        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div className="flex items-start justify-between gap-gutter-sm pb-gutter-md border-b border-light-outline-variant">
            <div>
              <span className="font-body text-label-md text-light-on-surface-variant uppercase tracking-wider">
                {booking.parkingZoneName ?? 'Assigned Parking Area'}
              </span>
              <h2 className="font-headline text-headline-sm text-light-primary mt-gutter-xs">
                {booking.parkingAreaName}
              </h2>
            </div>
            <div className="px-gutter-md py-gutter-sm rounded-md bg-light-primary text-light-on-primary text-center shrink-0">
              <span className="block font-body text-label-sm">SLOT</span>
              <span className="font-mono text-mono-lg">{booking.slotId}</span>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <dt className="font-body text-label-md text-light-on-surface-variant">
                Destination Ghat
              </dt>
              <dd className="font-body text-title-md text-light-on-surface">
                {booking.destinationGhat}
              </dd>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <dt className="font-body text-label-md text-light-on-surface-variant">
                Route / Ghat Distance
              </dt>
              <dd className="font-body text-title-md text-light-on-surface tabular-nums">
                {typeof booking.routeDistanceKm === 'number'
                  ? `${booking.routeDistanceKm} km drive`
                  : `${booking.distanceToGhatKm} km (Shuttle)`}
              </dd>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <dt className="font-body text-label-md text-light-on-surface-variant">
                Est. Travel Time
              </dt>
              <dd className="font-body text-title-md text-light-secondary tabular-nums">
                {booking.routeAvailable && typeof booking.estTravelMin === 'number'
                  ? `${booking.estTravelMin} mins`
                  : 'ETA unavailable'}
              </dd>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <dt className="font-body text-label-md text-light-on-surface-variant">
                Vehicle Compatibility
              </dt>
              <dd className="font-body text-title-md text-success flex items-center gap-gutter-xs">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{booking.vehicleType} Verified</span>
              </dd>
            </div>
          </dl>

          <div className="rounded-md bg-light-surface-container-low p-gutter-sm flex items-center justify-between">
            <span className="font-body text-label-md text-light-on-surface-variant">
              Zone Availability
            </span>
            <span className="font-body text-label-md text-success tabular-nums">
              {freeSlots.toLocaleString()} / {(area?.capacity ?? 800).toLocaleString()} Slots Open
            </span>
          </div>
        </section>

        {/* Primary Actions */}
        <div className="flex flex-col gap-gutter-sm">
          <Link
            to="/driver/qr-pass"
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[52px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:opacity-90 transition-opacity duration-state-change shadow-sm"
          >
            <QrCode className="w-5 h-5" aria-hidden="true" />
            <span className="font-body text-label-lg">View Digital QR Parking Pass</span>
          </Link>

          <Link
            to="/driver/navigation"
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
          >
            <Navigation className="w-4 h-4" aria-hidden="true" />
            <span className="font-body text-label-lg">Open Route Navigation</span>
          </Link>
        </div>
      </main>
    </div>
  );
};
