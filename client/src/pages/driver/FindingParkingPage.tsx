import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, ArrowLeft, ArrowRight, Check, Radar, Route } from 'lucide-react';
import { useParking } from '../../store/ParkingContext';

const STEPS = [
  'Finding suitable parking area',
  'Checking vehicle compatibility',
  'Checking available capacity',
  'Evaluating traffic conditions',
  'Finding the best route',
];

export const FindingParkingPage: React.FC = () => {
  const { state } = useParking();
  const navigate = useNavigate();
  const booking =
    state.bookings.find((b) => b.id === state.activeBookingId) ?? state.bookings[0];

  const [completedCount, setCompletedCount] = useState(2);

  useEffect(() => {
    const timers = [
      window.setTimeout(() => setCompletedCount(3), 450),
      window.setTimeout(() => setCompletedCount(4), 950),
      window.setTimeout(() => setCompletedCount(5), 1450),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);

  const pct = Math.min(100, Math.round((completedCount / STEPS.length) * 100));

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
        <span className="font-headline text-title-md text-light-primary">Allocating Parking</span>
        <span className="font-mono text-mono-md text-light-secondary">
          {booking?.vehicleNumber ?? 'AP 39 TR 4821'}
        </span>
      </header>

      {/* Step Progress Bar */}
      <div className="bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md py-gutter-sm">
        <div className="max-w-md mx-auto grid grid-cols-3 gap-gutter-xs">
          <div className="h-1.5 rounded-full bg-light-primary" />
          <div className="h-1.5 rounded-full bg-light-primary" />
          <div className="h-1.5 rounded-full bg-light-surface-container-high" />
        </div>
      </div>

      <main className="flex-1 px-gutter-md py-gutter-xl max-w-md w-full mx-auto flex flex-col justify-between gap-gutter-xl">
        <div className="flex flex-col items-center text-center gap-gutter-md pt-gutter-md">
          <div className="relative w-28 h-28 flex items-center justify-center rounded-full bg-light-surface-container-lowest border-4 border-light-secondary shadow-sm">
            <Radar
              className={`w-12 h-12 text-light-primary ${completedCount < 5 ? 'animate-pulse' : ''}`}
              aria-hidden="true"
            />
          </div>
          <h1 className="font-headline text-headline-md text-light-primary">
            {completedCount >= 5 ? 'Best Parking Slot Found!' : 'Finding Your Best Parking Slot'}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Matching{' '}
            <strong className="text-light-on-surface">
              {booking?.vehicleType} ({booking?.passengers} Passengers)
            </strong>{' '}
            near <strong className="text-light-on-surface">{booking?.destinationGhat}</strong>.
          </p>
          {/* Progress Bar */}
          <div className="w-full bg-light-surface-container-high h-2 rounded-full overflow-hidden mt-gutter-xs">
            <div
              className="bg-light-secondary h-full rounded-full transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Step-by-Step Checklist */}
        <section
          aria-label="Allocation steps"
          className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          {STEPS.map((label, idx) => {
            const done = idx < completedCount;
            const active = idx === completedCount;
            return (
              <div key={label} className="flex items-center gap-gutter-md">
                {done ? (
                  <div className="w-8 h-8 rounded-full bg-success-container text-on-success-container flex items-center justify-center shrink-0">
                    <Check className="w-4 h-4" aria-hidden="true" />
                  </div>
                ) : active ? (
                  <div className="w-8 h-8 rounded-full bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                    <Activity className="w-4 h-4 animate-pulse" aria-hidden="true" />
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-full bg-light-surface-container-high text-light-on-surface-variant flex items-center justify-center shrink-0">
                    <Route className="w-4 h-4" aria-hidden="true" />
                  </div>
                )}
                <span
                  className={`font-body ${
                    done
                      ? 'text-title-md text-light-on-surface'
                      : active
                        ? 'text-title-md text-light-primary'
                        : 'text-body-lg text-light-on-surface-variant'
                  }`}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </section>

        <div className="flex flex-col gap-gutter-sm">
          <button
            type="button"
            onClick={() => navigate('/driver/allocation')}
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[52px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:opacity-90 transition-opacity duration-state-change shadow-sm"
          >
            <span className="font-body text-label-lg">View Allocated Slot</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </main>
    </div>
  );
};
