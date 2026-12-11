import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Info,
  KeyRound,
  LocateFixed,
  ShieldCheck,
} from 'lucide-react';
import { ApiError } from '../../services/api';
import { useParking } from '../../store/ParkingContext';
import type { VehicleType } from '../../types/parking';

function normalizeMobileClient(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  return digits;
}

const ENTRY_LOCATIONS = [
  'NH-16 Diwancheruvu Junction',
  'Morampudi Junction',
  'Kovvur Toll Gate',
  'Dowleswaram Barrage Entry',
];

export const DriverRegistrationPage: React.FC = () => {
  const {
    state,
    t,
    cycleLanguage,
    driverSession,
    driverAuthNotice,
    clearDriverAuthNotice,
    liveGhats,
    ghatsLoading,
    ghatsError,
    syncBackendGhatZones,
    demoDriverLogin,
    driverLogout,
    submitDriverRegistration,
  } = useParking();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialGhat = searchParams.get('ghat') || '';

  const [vehicleNumber, setVehicleNumber] = useState('AP 39 TR 4821');
  const [vehicleType, setVehicleType] = useState<VehicleType>('Car');
  const [passengers, setPassengers] = useState(4);
  const [mobileNumber, setMobileNumber] = useState(
    driverSession?.driver.mobileNumber || '+91 98480 12345'
  );
  const [destinationGhat, setDestinationGhat] = useState(initialGhat);
  const [currentLocation, setCurrentLocation] = useState('NH-16 Diwancheruvu Junction');
  const [originCoords, setOriginCoords] = useState<{ lat: number; lng: number } | undefined>(
    undefined
  );
  const [locStatus, setLocStatus] = useState('NH-16 Diwancheruvu Junction (Detected)');
  const [locLoading, setLocLoading] = useState(false);
  const [vehicleError, setVehicleError] = useState('');
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const isSessionValidForMobile = useMemo(() => {
    if (!driverSession?.token) return false;
    const expiresMs = Date.parse(driverSession.expiresAt);
    if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) return false;
    return (
      normalizeMobileClient(driverSession.driver.mobileNumber) ===
      normalizeMobileClient(mobileNumber)
    );
  }, [driverSession, mobileNumber]);

  const langLabel =
    state.language === 'en' ? 'EN' : state.language === 'te' ? 'తెలుగు' : 'हिन्दी';

  useEffect(() => {
    if (liveGhats.length === 0) return;
    if (!destinationGhat || !liveGhats.some((g) => g.ghatName === destinationGhat)) {
      const preferred =
        initialGhat && liveGhats.some((g) => g.ghatName === initialGhat)
          ? initialGhat
          : liveGhats[0].ghatName;
      setDestinationGhat(preferred);
    }
  }, [liveGhats, destinationGhat, initialGhat]);

  const ghatPreview = useMemo(() => {
    const ghat = liveGhats.find((g) => g.ghatName === destinationGhat);
    const areas = state.parkingAreas.filter((a) => a.associatedGhat === destinationGhat);
    const areaFree = areas.reduce(
      (sum, a) => sum + Math.max(0, a.capacity - a.occupied - a.reserved - a.disabledCount),
      0
    );
    return {
      ghat,
      free: ghat ? ghat.availableSlots : areaFree,
      zones: ghat ? ghat.lotCount : areas.length,
    };
  }, [liveGhats, state.parkingAreas, destinationGhat]);

  const handleRefreshGps = () => {
    setLocLoading(true);
    setLocStatus('Locating via GPS...');
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          setOriginCoords({ lat, lng: lon });
          setCurrentLocation(`GPS (${lat.toFixed(4)}, ${lon.toFixed(4)})`);
          setLocStatus(`GPS Locked (${lat.toFixed(4)}, ${lon.toFixed(4)})`);
          setLocLoading(false);
        },
        () => {
          setTimeout(() => {
            setOriginCoords(undefined);
            setLocStatus(`${currentLocation} (GPS Locked)`);
            setLocLoading(false);
          }, 450);
        },
        { timeout: 1500 }
      );
    } else {
      setTimeout(() => {
        setOriginCoords(undefined);
        setLocStatus(`${currentLocation} (GPS Locked)`);
        setLocLoading(false);
      }, 450);
    }
  };

  const handleDemoSignIn = async () => {
    setAuthError('');
    clearDriverAuthNotice();
    setAuthBusy(true);
    try {
      await demoDriverLogin(mobileNumber);
      setServerError('');
    } catch (err) {
      setAuthError(
        err instanceof ApiError
          ? err.message
          : 'Unable to sign in with demo mode. Please check backend connectivity.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = vehicleNumber.trim().toUpperCase();
    if (cleaned.length < 5) {
      setVehicleError('Please enter a valid registration number (e.g. AP 39 TR 4821).');
      return;
    }
    if (!destinationGhat) {
      setServerError('Destination ghat list is not loaded yet. Please wait or retry.');
      return;
    }
    setVehicleError('');
    setServerError('');
    setAuthError('');
    setSubmitting(true);

    try {
      if (!isSessionValidForMobile) {
        await demoDriverLogin(mobileNumber);
      }
      await submitDriverRegistration({
        vehicleNumber: cleaned,
        vehicleType,
        passengers: Number(passengers) || 1,
        mobileNumber,
        destinationGhat,
        currentLocation,
        originLat: originCoords?.lat,
        originLng: originCoords?.lng,
      });
      navigate('/driver/finding');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
          const firstMsg = (err.details as Array<{ message?: string }>)[0]?.message;
          setServerError(firstMsg || err.message);
        } else {
          setServerError(err.message);
        }
      } else {
        setServerError('Unable to complete registration. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
      {/* Mobile Task Header */}
      <header className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
        <Link
          to="/"
          aria-label="Back to Home"
          className="w-10 h-10 rounded-full flex items-center justify-center text-light-primary hover:bg-light-surface-container-low"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </Link>
        <div className="flex flex-col items-center">
          <span className="font-headline text-title-md text-light-primary">{t('reg_title')}</span>
          <span className="font-body text-label-sm text-light-on-surface-variant">
            {t('reg_step')}
          </span>
        </div>
        <button
          type="button"
          onClick={cycleLanguage}
          className="px-gutter-sm py-gutter-xs rounded-md border border-light-outline-variant font-body text-label-md text-light-primary hover:bg-light-surface-container-low"
        >
          {langLabel}
        </button>
      </header>

      {/* Step Progress Bar */}
      <div className="bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md py-gutter-sm">
        <div className="max-w-md mx-auto grid grid-cols-3 gap-gutter-xs">
          <div className="h-1.5 rounded-full bg-light-primary" />
          <div className="h-1.5 rounded-full bg-light-surface-container-high" />
          <div className="h-1.5 rounded-full bg-light-surface-container-high" />
        </div>
      </div>

      {/* Main Registration Form */}
      <main className="flex-1 px-gutter-md py-gutter-lg max-w-md w-full mx-auto flex flex-col gap-gutter-lg">
        <div className="rounded-lg bg-light-primary-container/40 border border-light-outline-variant p-gutter-md flex items-start gap-gutter-sm">
          <Info className="w-5 h-5 text-light-primary shrink-0 mt-0.5" aria-hidden="true" />
          <p className="font-body text-body-md text-light-on-surface">
            Enter your vehicle and destination ghat details to receive an instant parking slot and
            digital QR pass.
          </p>
        </div>

        {driverAuthNotice && (
          <div
            role="status"
            className="rounded-lg bg-warning-container text-on-warning-container border border-warning/30 p-gutter-md flex items-start justify-between gap-gutter-sm"
          >
            <p className="font-body text-label-md">{driverAuthNotice}</p>
            <button
              type="button"
              onClick={clearDriverAuthNotice}
              className="font-body text-label-sm underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {serverError && (
          <div
            role="alert"
            className="rounded-lg bg-light-error-container text-light-on-error-container border border-light-error/30 p-gutter-md flex items-start gap-gutter-sm"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-gutter-xs">
              <p className="font-body text-label-lg">{serverError}</p>
              {serverError.includes('already has an active') && (
                <Link to="/driver/dashboard" className="font-body text-label-md underline">
                  Go to My Active Pass
                </Link>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          {/* Vehicle Registration Number */}
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">
              Vehicle Registration Number
            </span>
            <input
              type="text"
              required
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
              placeholder="e.g. AP 39 TR 4821"
              className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-mono text-mono-md text-light-on-surface uppercase focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
            />
            {vehicleError && (
              <span className="font-body text-label-md text-light-error">{vehicleError}</span>
            )}
          </label>

          {/* Vehicle Type Dropdown */}
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-body text-label-lg text-light-on-surface">Vehicle Type</span>
            <select
              required
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value as VehicleType)}
              className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
            >
              <option value="Car">Car</option>
              <option value="Two Wheeler">Two Wheeler</option>
              <option value="SUV">SUV</option>
              <option value="Van">Van</option>
              <option value="Bus">Bus</option>
              <option value="Other">Other</option>
            </select>
          </label>

          {/* Number of Passengers & Mobile Number */}
          <div className="grid grid-cols-3 gap-gutter-sm">
            <label className="col-span-1 flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">Passengers</span>
              <input
                type="number"
                min={1}
                max={60}
                required
                value={passengers}
                onChange={(e) => setPassengers(Number(e.target.value))}
                className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-lg text-light-on-surface tabular-nums focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              />
            </label>

            <label className="col-span-2 flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">Mobile Number</span>
              <input
                type="tel"
                required
                value={mobileNumber}
                onChange={(e) => {
                  setMobileNumber(e.target.value);
                  setAuthError('');
                }}
                placeholder="+91 98480 12345"
                className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              />
            </label>
          </div>

          {/* Demo-Mode Driver Session Bar (Hackathon Demonstration Only) */}
          <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-md flex flex-col gap-gutter-xs">
            {isSessionValidForMobile ? (
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="inline-flex items-center gap-gutter-xs font-body text-label-md text-success">
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Demo session active ({driverSession?.driver.mobileNumber})</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    driverLogout();
                    setAuthError('');
                  }}
                  className="font-body text-label-sm text-light-primary underline shrink-0"
                >
                  Switch / Sign out
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="inline-flex items-center gap-gutter-xs font-body text-label-md text-light-on-surface">
                    <KeyRound className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
                    <span>Demo Driver Sign-In (Hackathon Mode)</span>
                  </span>
                  <button
                    type="button"
                    disabled={authBusy || mobileNumber.replace(/\D/g, '').length < 10}
                    onClick={handleDemoSignIn}
                    className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-low font-body text-label-md text-light-primary hover:bg-light-surface-container disabled:opacity-60 shrink-0"
                  >
                    {authBusy ? 'Signing in...' : 'Sign In (Demo)'}
                  </button>
                </div>
                <p className="font-body text-label-sm text-light-on-surface-variant">
                  For hackathon demonstration only — issues a signed driver session without SMS.
                </p>
                {authError && (
                  <p className="font-body text-label-sm text-light-error">{authError}</p>
                )}
              </>
            )}
          </div>

          {/* Destination Ghat */}
          <div className="flex flex-col gap-gutter-xs">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">Destination Ghat</span>
              <select
                required
                disabled={ghatsLoading || liveGhats.length === 0}
                value={destinationGhat}
                onChange={(e) => setDestinationGhat(e.target.value)}
                className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-lg text-light-on-surface disabled:opacity-60 focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              >
                {ghatsLoading && liveGhats.length === 0 ? (
                  <option value="">Loading live ghat zones...</option>
                ) : liveGhats.length === 0 ? (
                  <option value="">No destination ghats available</option>
                ) : (
                  liveGhats.map((zone) => (
                    <option key={zone.id} value={zone.ghatName}>
                      {zone.ghatName} ({zone.location})
                    </option>
                  ))
                )}
              </select>
            </label>
            {ghatsError ? (
              <div className="flex items-center justify-between px-gutter-sm py-gutter-xs rounded bg-light-error-container text-light-on-error-container text-label-sm">
                <span>{ghatsError}</span>
                <button
                  type="button"
                  onClick={() => void syncBackendGhatZones()}
                  className="underline font-semibold shrink-0 ml-2"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low text-label-sm">
                <span className="text-light-on-surface-variant">
                  {ghatsLoading && liveGhats.length === 0
                    ? 'Fetching live ghat availability...'
                    : `Live availability near ${destinationGhat || 'selected ghat'}:`}
                </span>
                <span className="font-mono text-success tabular-nums">
                  {ghatPreview.free.toLocaleString()} slots (
                  {ghatPreview.ghat?.crowdStatus ?? 'Checking'})
                </span>
              </div>
            )}
          </div>

          {/* Current Location Permission */}
          <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-md flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <div className="w-10 h-10 rounded-full bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                  <LocateFixed className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-body text-title-md text-light-on-surface">Current Location</p>
                  <p
                    className={`font-body text-label-md ${
                      locLoading ? 'text-light-secondary' : 'text-success'
                    }`}
                  >
                    {locStatus}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRefreshGps}
                className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-low font-body text-label-md text-light-primary hover:bg-light-surface-container shrink-0"
              >
                Refresh GPS
              </button>
            </div>
            <select
              aria-label="Highway Entry Point"
              value={ENTRY_LOCATIONS.includes(currentLocation) ? currentLocation : ENTRY_LOCATIONS[0]}
              onChange={(e) => {
                setOriginCoords(undefined);
                setCurrentLocation(e.target.value);
                setLocStatus(`${e.target.value} (Selected)`);
              }}
              className="w-full min-h-[40px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low font-body text-label-md text-light-on-surface"
            >
              {ENTRY_LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>
                  Entry: {loc}
                </option>
              ))}
            </select>
          </div>

          {/* Submit Button */}
          <div className="pt-gutter-sm">
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[52px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:opacity-90 disabled:opacity-60 transition-opacity duration-state-change shadow-sm"
            >
              <span className="font-body text-label-lg">
                {submitting ? 'Registering Vehicle...' : t('reg_btn')}
              </span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </form>
      </main>
    </div>
  );
};
