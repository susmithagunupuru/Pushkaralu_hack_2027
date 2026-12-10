import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Info, LocateFixed } from 'lucide-react';
import { useParking } from '../../store/ParkingContext';
import type { VehicleType } from '../../types/parking';

const ENTRY_LOCATIONS = [
  'NH-16 Diwancheruvu Junction',
  'Morampudi Junction',
  'Kovvur Toll Gate',
  'Dowleswaram Barrage Entry',
];

export const DriverRegistrationPage: React.FC = () => {
  const { state, t, cycleLanguage, registerVehicleAndAllocate } = useParking();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialGhat = searchParams.get('ghat') || 'Pushkar Ghat';

  const [vehicleNumber, setVehicleNumber] = useState('AP 39 TR 4821');
  const [vehicleType, setVehicleType] = useState<VehicleType>('Car');
  const [passengers, setPassengers] = useState(4);
  const [mobileNumber, setMobileNumber] = useState('+91 98480 12345');
  const [destinationGhat, setDestinationGhat] = useState(
    state.ghats.some((g) => g.name === initialGhat) ? initialGhat : 'Pushkar Ghat'
  );
  const [currentLocation, setCurrentLocation] = useState('NH-16 Diwancheruvu Junction');
  const [locStatus, setLocStatus] = useState('NH-16 Diwancheruvu Junction (Detected)');
  const [locLoading, setLocLoading] = useState(false);
  const [vehicleError, setVehicleError] = useState('');

  const langLabel =
    state.language === 'en' ? 'EN' : state.language === 'te' ? 'తెలుగు' : 'हिन्दी';

  const ghatPreview = useMemo(() => {
    const ghat = state.ghats.find((g) => g.name === destinationGhat);
    const areas = state.parkingAreas.filter((a) => a.associatedGhat === destinationGhat);
    const free = areas.reduce(
      (sum, a) => sum + Math.max(0, a.capacity - a.occupied - a.reserved - a.disabledCount),
      0
    );
    return { ghat, free, zones: areas.length };
  }, [state.ghats, state.parkingAreas, destinationGhat]);

  const handleRefreshGps = () => {
    setLocLoading(true);
    setLocStatus('Locating via GPS...');
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude.toFixed(4);
          const lon = pos.coords.longitude.toFixed(4);
          setCurrentLocation(`GPS (${lat}, ${lon})`);
          setLocStatus(`GPS Locked (${lat}, ${lon})`);
          setLocLoading(false);
        },
        () => {
          setTimeout(() => {
            setLocStatus(`${currentLocation} (GPS Locked)`);
            setLocLoading(false);
          }, 450);
        },
        { timeout: 1500 }
      );
    } else {
      setTimeout(() => {
        setLocStatus(`${currentLocation} (GPS Locked)`);
        setLocLoading(false);
      }, 450);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = vehicleNumber.trim().toUpperCase();
    if (cleaned.length < 5) {
      setVehicleError('Please enter a valid registration number (e.g. AP 39 TR 4821).');
      return;
    }
    setVehicleError('');
    registerVehicleAndAllocate({
      vehicleNumber: cleaned,
      vehicleType,
      passengers: Number(passengers) || 1,
      mobileNumber,
      destinationGhat,
      currentLocation,
    });
    navigate('/driver/finding');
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
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="+91 98480 12345"
                className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              />
            </label>
          </div>

          {/* Destination Ghat */}
          <div className="flex flex-col gap-gutter-xs">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-lg text-light-on-surface">Destination Ghat</span>
              <select
                required
                value={destinationGhat}
                onChange={(e) => setDestinationGhat(e.target.value)}
                className="w-full min-h-[48px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-body-lg text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              >
                <option value="Pushkar Ghat">Pushkar Ghat (Rajahmundry)</option>
                <option value="Kotilingala Ghat">Kotilingala Ghat</option>
                <option value="Saraswati Ghat">Saraswati Ghat</option>
                <option value="Gowthami Ghat">Gowthami Ghat (Kovvur)</option>
                <option value="Markandeya Ghat">Markandeya Ghat</option>
              </select>
            </label>
            <div className="flex items-center justify-between px-gutter-sm py-gutter-xs rounded bg-light-surface-container-low text-label-sm">
              <span className="text-light-on-surface-variant">
                Live availability near {destinationGhat}:
              </span>
              <span className="font-mono text-success tabular-nums">
                {ghatPreview.free.toLocaleString()} slots ({ghatPreview.ghat?.crowdStatus ?? 'Smooth'})
              </span>
            </div>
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
              className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[52px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:opacity-90 transition-opacity duration-state-change shadow-sm"
            >
              <span className="font-body text-label-lg">{t('reg_btn')}</span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </form>
      </main>
    </div>
  );
};
