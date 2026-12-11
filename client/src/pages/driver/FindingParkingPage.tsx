import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, AlertTriangle, ArrowLeft, ArrowRight, Check, Radar, Route } from 'lucide-react';
import { ApiError } from '../../services/api';
import { useParking } from '../../store/ParkingContext';

const STEPS = [
  'Finding suitable parking area',
  'Checking vehicle compatibility',
  'Checking available capacity',
  'Evaluating traffic conditions',
  'Finding the best route',
];

export const FindingParkingPage: React.FC = () => {
  const { activeDriverBooking, pendingAllocation, executePendingAllocation } = useParking();
  const navigate = useNavigate();
  const booking = activeDriverBooking;

  const [completedCount, setCompletedCount] = useState(1);
  const [allocError, setAllocError] = useState('');
  const [allocDone, setAllocDone] = useState(!pendingAllocation);
  const startedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pendingAllocation) {
      const timers = [
        window.setTimeout(() => setCompletedCount(3), 350),
        window.setTimeout(() => setCompletedCount(5), 700),
      ];
      setAllocDone(true);
      return () => timers.forEach(clearTimeout);
    }

    if (startedKeyRef.current === pendingAllocation.idempotencyKey) {
      return;
    }
    startedKeyRef.current = pendingAllocation.idempotencyKey;

    const timers = [
      window.setTimeout(() => setCompletedCount((c) => Math.max(c, 2)), 300),
      window.setTimeout(() => setCompletedCount((c) => Math.max(c, 3)), 650),
      window.setTimeout(() => setCompletedCount((c) => Math.max(c, 4)), 1000),
    ];

    executePendingAllocation()
      .then(() => {
        setCompletedCount(5);
        setAllocDone(true);
        setAllocError('');
      })
      .catch((err) => {
        const msg =
          err instanceof ApiError
            ? err.message
            : (err as Error)?.message || 'Failed to allocate parking slot.';
        setAllocError(msg);
        setAllocDone(false);
      });

    return () => timers.forEach(clearTimeout);
  }, [pendingAllocation, executePendingAllocation]);

  const pct = Math.min(100, Math.round((completedCount / STEPS.length) * 100));
  const displayVehicle =
    pendingAllocation?.input.vehicleNumber ?? booking?.vehicleNumber ?? 'AP 39 TR 4821';
  const displayType =
    pendingAllocation?.input.vehicleType ?? booking?.vehicleType ?? 'Car';
  const displayPax =
    pendingAllocation?.input.passengers ?? booking?.passengers ?? 4;
  const displayGhat =
    pendingAllocation?.input.destinationGhat ?? booking?.destinationGhat ?? 'Pushkar Ghat';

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
          {displayVehicle}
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
              className={`w-12 h-12 text-light-primary ${
                !allocDone && !allocError ? 'animate-pulse' : ''
              }`}
              aria-hidden="true"
            />
          </div>
          <h1 className="font-headline text-headline-md text-light-primary">
            {allocError
              ? 'Allocation Could Not Complete'
              : allocDone && completedCount >= 5
                ? 'Best Parking Slot Found!'
                : 'Finding Your Best Parking Slot'}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Matching{' '}
            <strong className="text-light-on-surface">
              {displayType} ({displayPax} Passengers)
            </strong>{' '}
            near <strong className="text-light-on-surface">{displayGhat}</strong>.
          </p>
          {/* Progress Bar */}
          <div className="w-full bg-light-surface-container-high h-2 rounded-full overflow-hidden mt-gutter-xs">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                allocError ? 'bg-light-error' : 'bg-light-secondary'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {allocError ? (
          <section
            role="alert"
            className="bg-light-error-container text-light-on-error-container rounded-lg border border-light-error/30 p-gutter-lg flex flex-col gap-gutter-md"
          >
            <div className="flex items-start gap-gutter-sm">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="font-headline text-title-md">Slot Allocation Failed</h2>
                <p className="font-body text-body-md mt-1">{allocError}</p>
              </div>
            </div>
            <Link
              to="/driver/register"
              className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:opacity-90"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span className="font-body text-label-lg">Modify Registration / Ghat</span>
            </Link>
          </section>
        ) : (
          <>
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
                disabled={!allocDone}
                onClick={() => navigate('/driver/allocation')}
                className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[52px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:opacity-90 disabled:opacity-60 transition-opacity duration-state-change shadow-sm"
              >
                <span className="font-body text-label-lg">
                  {allocDone ? 'View Allocated Slot' : 'Finalizing Slot Reservation...'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
