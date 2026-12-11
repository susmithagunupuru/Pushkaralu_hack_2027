import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Car,
  LayoutDashboard,
  MapPin,
  PhoneCall,
  QrCode,
  Radio,
  ScanLine,
  Shield,
  ShieldCheck,
  Waves,
} from 'lucide-react';
import { useParking } from '../store/ParkingContext';

export const LandingPage: React.FC = () => {
  const {
    state,
    kpis,
    liveGhats,
    ghatsLoading,
    ghatsError,
    syncBackendGhatZones,
    activeDriverBooking,
    t,
    setLanguage,
  } = useParking();
  const navigate = useNavigate();

  const featuredGhats = liveGhats.slice(0, 3).map((zone) => {
    const areas = state.parkingAreas.filter((a) => a.associatedGhat === zone.ghatName);
    const totalCap = zone.totalCapacity;
    const totalFree = zone.availableSlots;
    const minFreq =
      zone.minShuttleFreqMin ??
      (areas.length ? Math.min(...areas.map((a) => a.shuttleFreqMin)) : 4);
    const minDist =
      zone.minDistanceKm ??
      (areas.length ? Math.min(...areas.map((a) => a.distanceKm)) : 1.0);
    const occPct = totalCap ? Math.round(((totalCap - totalFree) / totalCap) * 100) : 0;
    return {
      ghatName: zone.ghatName,
      displayTitle: zone.ghatName === 'Gowthami Ghat' ? 'Kovvur Gowthami Ghat' : zone.ghatName,
      zonesLabel: zone.associatedParkingNames || zone.location,
      totalFree,
      totalCap,
      minFreq,
      minDist,
      occPct,
      status: zone.crowdStatus,
    };
  });

  const activeBooking = activeDriverBooking;

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-lg py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-md">
          <Link
            to="/"
            className="flex items-center gap-gutter-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary rounded"
          >
            <div className="w-10 h-10 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <Waves className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="font-headline text-title-md text-light-primary leading-tight">
                GODAVARI SMART PARKING
              </span>
              <span className="font-body text-label-sm text-light-secondary">
                Govt. of Andhra Pradesh • Pushkaralu
              </span>
            </div>
          </Link>

          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-gutter-lg">
            <a
              href="#home"
              className="font-body text-label-lg text-light-primary border-b-2 border-saffron py-gutter-xs"
            >
              {t('nav_home')}
            </a>
            <a
              href="#about"
              className="font-body text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change"
            >
              {t('nav_about')}
            </a>
            <a
              href="#parking-info"
              className="font-body text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change"
            >
              {t('nav_info')}
            </a>
            <a
              href="#help"
              className="font-body text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change"
            >
              {t('nav_help')}
            </a>
          </nav>

          <div className="flex items-center gap-gutter-sm">
            {activeBooking && (
              <Link
                to="/driver/dashboard"
                className="hidden sm:inline-flex items-center gap-1.5 px-gutter-sm py-gutter-xs rounded-md bg-light-secondary-container text-light-on-secondary-container font-mono text-label-md hover:opacity-90"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{activeBooking.id}</span>
              </Link>
            )}
            <div
              role="group"
              aria-label="Language selector"
              className="inline-flex items-center rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-xs gap-gutter-xs"
            >
              {(
                [
                  { code: 'en', label: 'English' },
                  { code: 'te', label: 'తెలుగు' },
                  { code: 'hi', label: 'हिन्दी' },
                ] as const
              ).map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => setLanguage(item.code)}
                  className={`px-gutter-sm py-gutter-xs rounded-sm font-body text-label-md transition-colors duration-state-change ${
                    state.language === item.code
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main id="home" className="flex-1 flex flex-col">
        {/* Hero Section */}
        <section className="relative overflow-hidden bg-light-primary text-light-on-primary">
          <img
            src="/hero-godavari.jpg"
            alt="Godavari river ghats at sunrise"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
          <div className="relative z-10 max-w-7xl mx-auto px-gutter-lg py-section flex flex-col items-start gap-gutter-lg">
            <div className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-full bg-saffron-container text-on-saffron-container">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span className="font-body text-label-md">{t('hero_badge')}</span>
            </div>

            <h1 className="font-headline text-display-lg-mobile md:text-display-lg text-light-on-primary max-w-3xl text-balance">
              {t('hero_title')}
            </h1>

            <p className="font-body text-body-lg text-light-primary-container max-w-2xl text-pretty">
              {t('hero_subtitle')}
            </p>

            <div className="flex flex-wrap items-center gap-gutter-md pt-gutter-xs">
              <a
                href="#role-selection"
                className="inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-saffron text-on-saffron hover:opacity-90 transition-opacity duration-state-change shadow-sm"
              >
                <span className="font-body text-label-lg">{t('hero_cta')}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>

              <a
                href="#parking-info"
                className="inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-light-primary-container/15 text-light-on-primary border border-light-primary-container/30 hover:bg-light-primary-container/25 transition-colors duration-state-change"
              >
                <MapPin className="w-4 h-4" aria-hidden="true" />
                <span className="font-body text-label-lg">{t('hero_secondary')}</span>
              </a>
            </div>

            {/* Live Quick Telemetry Strip */}
            <div className="w-full grid grid-cols-2 md:grid-cols-4 gap-gutter-md pt-gutter-lg border-t border-light-primary-container/20 mt-gutter-sm">
              <div className="flex flex-col">
                <span className="font-headline text-headline-md text-light-on-primary tabular-nums">
                  {state.parkingAreas.length} Zones
                </span>
                <span className="font-body text-label-md text-light-primary-container">
                  Designated Parking Areas
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-headline text-headline-md text-light-on-primary tabular-nums">
                  {kpis.totalCapacity.toLocaleString()}
                </span>
                <span className="font-body text-label-md text-light-primary-container">
                  Total Vehicle Capacity ({kpis.totalAvailable.toLocaleString()} Free)
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-headline text-headline-md text-light-on-primary tabular-nums">
                  {kpis.totalActiveShuttles}+
                </span>
                <span className="font-body text-label-md text-light-primary-container">
                  Active Shuttle Buses
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-headline text-headline-md text-light-on-primary tabular-nums">
                  24/7
                </span>
                <span className="font-body text-label-md text-light-primary-container">
                  Traffic &amp; Crowd Monitoring
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Role Selection Section */}
        <section id="role-selection" className="max-w-7xl w-full mx-auto px-gutter-lg py-section">
          <div className="mb-gutter-xl">
            <h2 className="font-headline text-headline-lg text-light-primary mb-gutter-xs">
              {t('roles_heading')}
            </h2>
            <p className="font-body text-body-lg text-light-on-surface-variant max-w-prose">
              {t('roles_subheading')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
            {/* DRIVER CARD */}
            <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-lg h-full">
              <div className="flex flex-col gap-gutter-md">
                <div className="w-14 h-14 rounded-lg bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
                  <Car className="w-7 h-7" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-md text-light-secondary uppercase tracking-wider">
                    Pilgrims &amp; Visitors
                  </span>
                  <h3 className="font-headline text-headline-md text-light-on-surface">
                    {t('role_driver_title')}
                  </h3>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t('role_driver_desc')}
                  </p>
                </div>
              </div>
              <footer className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-xs">
                <Link
                  to="/driver/register"
                  className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:opacity-90 transition-opacity duration-state-change shadow-sm"
                >
                  <span className="font-body text-label-lg">{t('role_driver_btn')}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                {activeBooking && (
                  <Link
                    to="/driver/dashboard"
                    className="text-center font-body text-label-md text-light-secondary hover:underline pt-1"
                  >
                    Open My Pass ({activeBooking.id})
                  </Link>
                )}
              </footer>
            </article>

            {/* STAFF CARD */}
            <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-lg h-full">
              <div className="flex flex-col gap-gutter-md">
                <div className="w-14 h-14 rounded-lg bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center">
                  <QrCode className="w-7 h-7" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-md text-light-secondary uppercase tracking-wider">
                    Ground Operations
                  </span>
                  <h3 className="font-headline text-headline-md text-light-on-surface">
                    {t('role_staff_title')}
                  </h3>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t('role_staff_desc')}
                  </p>
                </div>
              </div>
              <footer className="pt-gutter-md border-t border-light-outline-variant">
                <Link
                  to={state.staffSession.authenticated ? '/staff/dashboard' : '/staff/login'}
                  className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-light-secondary text-light-on-secondary hover:opacity-90 transition-opacity duration-state-change shadow-sm"
                >
                  <span className="font-body text-label-lg">
                    {state.staffSession.authenticated ? 'Open Staff Gate Operations' : t('role_staff_btn')}
                  </span>
                  <ScanLine className="w-4 h-4" aria-hidden="true" />
                </Link>
              </footer>
            </article>

            {/* ADMIN CARD */}
            <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-lg h-full">
              <div className="flex flex-col gap-gutter-md">
                <div className="w-14 h-14 rounded-lg bg-saffron-container text-on-saffron-container flex items-center justify-center">
                  <ShieldCheck className="w-7 h-7" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-md text-light-secondary uppercase tracking-wider">
                    Command &amp; Control
                  </span>
                  <h3 className="font-headline text-headline-md text-light-on-surface">
                    {t('role_admin_title')}
                  </h3>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t('role_admin_desc')}
                  </p>
                </div>
              </div>
              <footer className="pt-gutter-md border-t border-light-outline-variant">
                <Link
                  to={state.adminSession.authenticated ? '/admin/overview' : '/admin/login'}
                  className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
                >
                  <span className="font-body text-label-lg">
                    {state.adminSession.authenticated ? 'Open Command Center' : t('role_admin_btn')}
                  </span>
                  <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
                </Link>
              </footer>
            </article>
          </div>
        </section>

        {/* Parking Information & Live Ghat Availability */}
        <section
          id="parking-info"
          className="bg-light-surface-container-lowest border-y border-light-outline-variant py-section"
        >
          <div className="max-w-7xl mx-auto px-gutter-lg">
            <div className="flex flex-wrap items-end justify-between gap-gutter-md mb-gutter-xl">
              <div>
                <h2 className="font-headline text-headline-md text-light-primary mb-gutter-xs">
                  Live Ghat Parking Information
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant max-w-prose">
                  Real-time parking availability and shuttle frequency across major Rajahmundry and Kovvur bathing ghats. Click a ghat to reserve a slot directly.
                </p>
              </div>
              <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-success-container text-on-success-container font-body text-label-md">
                <Radio className="w-4 h-4" aria-hidden="true" />
                <span>Live Telemetry Active</span>
              </span>
            </div>

            {ghatsLoading && featuredGhats.length === 0 ? (
              <div className="rounded-lg border border-light-outline-variant p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">
                Loading live ghat parking availability from server...
              </div>
            ) : ghatsError && featuredGhats.length === 0 ? (
              <div
                role="alert"
                className="rounded-lg border border-light-error/30 bg-light-error-container text-light-on-error-container p-gutter-lg flex items-center justify-between gap-gutter-md"
              >
                <span className="font-body text-body-md">{ghatsError}</span>
                <button
                  type="button"
                  onClick={() => void syncBackendGhatZones()}
                  className="px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-body text-label-md shrink-0"
                >
                  Retry
                </button>
              </div>
            ) : featuredGhats.length === 0 ? (
              <div className="rounded-lg border border-light-outline-variant p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">
                No ghat parking zones are currently configured.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
                {featuredGhats.map((g) => {
                  const isHigh = g.occPct >= 80 || g.status === 'Congested';
                  return (
                    <button
                      key={g.ghatName}
                      type="button"
                      onClick={() =>
                        navigate(`/driver/register?ghat=${encodeURIComponent(g.ghatName)}`)
                      }
                      className="text-left rounded-lg border border-light-outline-variant p-gutter-lg bg-light-background hover:border-light-primary transition-colors duration-state-change flex flex-col gap-gutter-sm"
                    >
                      <div className="flex items-center justify-between w-full">
                        <h3 className="font-body text-title-md text-light-on-surface">
                          {g.displayTitle}
                        </h3>
                        <span
                          className={`px-gutter-sm py-gutter-xs rounded-full font-body text-label-md ${
                            isHigh
                              ? 'bg-warning-container text-on-warning-container'
                              : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {isHigh ? 'Filling Fast' : 'Available'}
                        </span>
                      </div>
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        Assigned Zone:{' '}
                        <strong className="text-light-on-surface">{g.zonesLabel}</strong> ({g.minDist} km
                        walk / shuttle)
                      </p>
                      <div className="flex items-center justify-between pt-gutter-sm border-t border-light-outline-variant font-mono text-mono-md tabular-nums w-full">
                        <span className={isHigh ? 'text-light-tertiary' : 'text-success'}>
                          {g.totalFree.toLocaleString()} Free
                        </span>
                        <span className="text-light-on-surface-variant">
                          Shuttle: Every {g.minFreq} min
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* About & Help Band */}
        <section
          id="about"
          className="max-w-7xl w-full mx-auto px-gutter-lg py-section grid grid-cols-1 md:grid-cols-2 gap-gutter-xl"
        >
          <div className="flex flex-col gap-gutter-sm">
            <h2 className="font-headline text-headline-md text-light-primary">
              About Godavari Smart Parking
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-prose">
              Designed for the Godavari Pushkaralu pilgrimage, this unified traffic and parking
              command platform prevents highway bottlenecks by pre-allocating vehicle zones based
              on vehicle size, destination ghat, and real-time road conditions.
            </p>
          </div>
          <div
            id="help"
            className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-sm"
          >
            <h3 className="font-body text-title-lg text-light-primary flex items-center gap-gutter-sm">
              <PhoneCall className="w-5 h-5 text-light-secondary" aria-hidden="true" />
              <span>24/7 Pilgrim Traffic &amp; Parking Helpline</span>
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Need assistance with your Digital QR Pass or road diversions? Call the Pushkaralu
              Control Room.
            </p>
            <div className="flex flex-wrap items-center gap-gutter-lg pt-gutter-xs font-mono text-mono-lg text-light-primary">
              <span>Toll-Free: 1800-425-7874</span>
              <span className="text-light-secondary">Traffic Control: 1073</span>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-light-primary text-light-on-primary py-gutter-lg border-t border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <Shield className="w-4 h-4 text-saffron" aria-hidden="true" />
            <span className="font-body text-body-md">
              Godavari Pushkaralu Smart Parking &amp; Crowd Management Authority
            </span>
          </div>
          <span className="font-body text-label-md text-light-primary-container">
            Emergency: 112 • Traffic: 1073 • English | తెలుగు | हिन्दी
          </span>
        </div>
      </footer>
    </div>
  );
};
