import React, { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Camera, Flashlight, QrCode, Video, VideoOff } from 'lucide-react';
import { useParking } from '../../store/ParkingContext';
import type { BookingStatus, SlotStatus } from '../../types/parking';

export const StaffDashboardPage: React.FC = () => {
  const {
    state,
    toggleStaffOnline,
    setStaffZone,
    staffLogout,
    confirmGateEntry,
    confirmGateExit,
    toggleSlotStatus,
  } = useParking();
  const navigate = useNavigate();

  const zone =
    state.parkingAreas.find((a) => a.id === state.staffSession.assignedZoneId) ??
    state.parkingAreas[0];

  const [flashOn, setFlashOn] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [selectedBookingId, setSelectedBookingId] = useState<string>(
    state.activeBookingId || state.bookings[0]?.id || 'GSP-2026-8492'
  );
  const [lookupError, setLookupError] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'Car' | 'Two Wheeler'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | SlotStatus>('all');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const scannedBooking = useMemo(
    () =>
      state.bookings.find((b) => b.id === selectedBookingId) ??
      state.bookings[0],
    [state.bookings, selectedBookingId]
  );

  const availableSlots = Math.max(
    0,
    zone.capacity - zone.occupied - zone.reserved - zone.disabledCount
  );

  const toggleCamera = async () => {
    if (cameraActive) {
      const stream = videoRef.current?.srcObject as MediaStream | null;
      stream?.getTracks().forEach((tr) => tr.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
      setCameraActive(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraActive(true);
    } catch {
      setFeedbackMsg('Camera permission unavailable — using simulated QR scanner & manual lookup.');
    }
  };

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const q = manualQuery.trim().toUpperCase();
    if (!q) return;
    const match = state.bookings.find(
      (b) => b.id.toUpperCase() === q || b.vehicleNumber.toUpperCase().includes(q)
    );
    if (match) {
      setSelectedBookingId(match.id);
      setLookupError('');
      setFeedbackMsg('');
    } else {
      setLookupError(`No pass found matching "${q}". Try GSP-2026-8492 or a registered plate.`);
    }
  };

  const handleSimulateState = (status: BookingStatus) => {
    const match = state.bookings.find((b) => b.status === status);
    if (match) {
      setSelectedBookingId(match.id);
      setLookupError('');
      setFeedbackMsg('');
    } else {
      setFeedbackMsg(`No active booking currently in ${status} state.`);
    }
  };

  const handleConfirmAction = () => {
    if (!scannedBooking) return;
    setConfirmModalOpen(false);
    if (scannedBooking.status === 'RESERVED') {
      confirmGateEntry(scannedBooking.id);
      setFeedbackMsg(`Vehicle ${scannedBooking.vehicleNumber} checked into ${scannedBooking.slotId}.`);
    } else if (scannedBooking.status === 'OCCUPIED') {
      confirmGateExit(scannedBooking.id);
      setFeedbackMsg(`Exit recorded for ${scannedBooking.vehicleNumber}. Slot ${scannedBooking.slotId} freed.`);
    }
  };

  const filteredSlots = zone.slots.filter((slot) => {
    const matchT =
      filterType === 'all' ||
      (filterType === 'Car'
        ? slot.vehicleType === 'Car' || slot.vehicleType === 'SUV'
        : slot.vehicleType === filterType);
    const matchS = filterStatus === 'all' || slot.status === filterStatus;
    return matchT && matchS;
  });

  const statusPillClass = (st: BookingStatus) => {
    if (st === 'RESERVED') return 'bg-warning-container text-on-warning-container';
    if (st === 'OCCUPIED') return 'bg-light-error-container text-light-on-error-container';
    if (st === 'COMPLETED') return 'bg-success-container text-on-success-container';
    return 'bg-disabled-slot-container text-on-disabled-slot-container';
  };

  const slotCardClass = (st: SlotStatus) => {
    if (st === 'available')
      return 'border-success/40 bg-success-container text-on-success-container';
    if (st === 'occupied')
      return 'border-light-error/40 bg-light-error-container text-light-on-error-container';
    if (st === 'reserved')
      return 'border-warning/40 bg-warning-container text-on-warning-container';
    return 'border-disabled-slot/40 bg-disabled-slot-container text-on-disabled-slot-container';
  };

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
      {/* Top Operational Bar */}
      <header className="sticky top-0 z-30 bg-light-primary text-light-on-primary px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-md">
          <div className="w-10 h-10 rounded-md bg-light-secondary text-light-on-secondary flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-gutter-sm">
              <select
                aria-label="Active Parking Zone"
                value={zone.id}
                onChange={(e) => setStaffZone(e.target.value)}
                className="bg-light-primary text-light-on-primary border border-light-primary-container/30 rounded px-2 py-0.5 font-headline text-title-md focus:ring-1 focus:ring-saffron"
              >
                {state.parkingAreas.slice(0, 6).map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name} — {area.gateName}
                  </option>
                ))}
              </select>
            </div>
            <p className="font-body text-label-md text-light-primary-container mt-0.5">
              Staff: {state.staffSession.staffName} ({state.staffSession.staffId}) • Shift:{' '}
              {state.staffSession.shift}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={toggleStaffOnline}
            className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full font-body text-label-md ${
              state.staffSession.online
                ? 'bg-success text-on-success'
                : 'bg-disabled-slot text-light-on-primary'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-light-surface-bright" />
            <span>{state.staffSession.online ? 'Online' : 'Offline'}</span>
          </button>

          {state.adminSession.authenticated && (
            <Link
              to="/admin/overview"
              className="px-gutter-md py-gutter-xs rounded bg-saffron text-on-saffron font-body text-label-md"
            >
              Admin
            </Link>
          )}

          <button
            type="button"
            onClick={() => {
              staffLogout();
              navigate('/staff/login');
            }}
            className="px-gutter-md py-gutter-xs rounded bg-light-primary-container/20 font-body text-label-md text-light-on-primary hover:bg-light-primary-container/30"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg py-gutter-lg flex flex-col gap-gutter-lg">
        {/* 6 Statistics Cards */}
        <section
          aria-label="Zone statistics"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-sm"
        >
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm">
            <span className="font-body text-label-sm text-light-on-surface-variant">Total Slots</span>
            <p className="font-headline text-headline-md text-light-primary tabular-nums mt-gutter-xs">
              {zone.capacity}
            </p>
          </div>
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm">
            <span className="font-body text-label-sm text-light-on-surface-variant">Available</span>
            <p className="font-headline text-headline-md text-success tabular-nums mt-gutter-xs">
              {availableSlots}
            </p>
          </div>
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm">
            <span className="font-body text-label-sm text-light-on-surface-variant">Occupied</span>
            <p className="font-headline text-headline-md text-light-error tabular-nums mt-gutter-xs">
              {zone.occupied}
            </p>
          </div>
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm">
            <span className="font-body text-label-sm text-light-on-surface-variant">Reserved</span>
            <p className="font-headline text-headline-md text-light-tertiary tabular-nums mt-gutter-xs">
              {zone.reserved}
            </p>
          </div>
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm">
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Entered Today
            </span>
            <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-gutter-xs">
              {zone.enteredToday.toLocaleString()}
            </p>
          </div>
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md shadow-sm">
            <span className="font-body text-label-sm text-light-on-surface-variant">
              Exited Today
            </span>
            <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-gutter-xs">
              {zone.exitedToday.toLocaleString()}
            </p>
          </div>
        </section>

        {/* Main Operational Grid: A. QR Scanner + B. Scan Result */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-start">
          {/* A. QR SCANNER */}
          <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-title-lg text-light-primary flex items-center gap-gutter-sm">
                <Camera className="w-5 h-5 text-light-secondary" aria-hidden="true" />
                <span>QR Pass Scanner</span>
              </h2>
              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label="Toggle live camera"
                  className={`w-10 h-10 rounded-full border border-light-outline-variant flex items-center justify-center ${
                    cameraActive
                      ? 'bg-light-secondary-container text-light-on-secondary-container'
                      : 'text-light-on-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  {cameraActive ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setFlashOn((f) => !f)}
                  aria-label="Toggle flashlight"
                  className={`w-10 h-10 rounded-full border border-light-outline-variant flex items-center justify-center ${
                    flashOn
                      ? 'bg-saffron-container text-on-saffron-container'
                      : 'text-light-on-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  <Flashlight className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Camera Preview Frame */}
            <div
              className={`relative rounded-lg min-h-[240px] flex flex-col items-center justify-center p-gutter-lg overflow-hidden ${
                flashOn ? 'bg-light-primary' : 'bg-light-inverse-surface'
              }`}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`absolute inset-0 w-full h-full object-cover ${
                  cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              />
              <div className="w-44 h-44 border-2 border-light-secondary rounded-lg relative flex items-center justify-center z-10">
                <div className="w-full h-0.5 bg-saffron animate-scan-line" />
                <span className="absolute -bottom-7 font-body text-label-md text-light-inverse-on-surface whitespace-nowrap">
                  Align QR pass inside frame
                </span>
              </div>
            </div>

            <p className="font-body text-body-md text-light-on-surface-variant">
              Hold the driver&apos;s Digital QR Pass 15–20 cm from the camera, select an incoming
              pass, or enter the Booking ID manually below.
            </p>

            {/* Manual Booking ID / Plate Lookup */}
            <form onSubmit={handleManualLookup} className="flex items-center gap-gutter-sm">
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Booking ID or Plate (e.g. GSP-2026-8492)"
                className="flex-1 min-h-[44px] px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-lowest font-mono text-mono-md text-light-on-surface"
              />
              <button
                type="submit"
                className="min-h-[44px] px-gutter-md rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:opacity-90"
              >
                Verify
              </button>
            </form>

            {lookupError && (
              <p className="font-body text-label-md text-light-error">{lookupError}</p>
            )}

            {/* Quick Live Pass Picker & State Simulator */}
            <div className="flex flex-col gap-gutter-xs pt-gutter-xs border-t border-light-outline-variant">
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <span className="font-body text-label-sm text-light-on-surface-variant mr-gutter-xs">
                  Simulate Scan:
                </span>
                <button
                  type="button"
                  onClick={() => handleSimulateState('RESERVED')}
                  className="px-gutter-sm py-gutter-xs rounded bg-warning-container text-on-warning-container font-body text-label-sm"
                >
                  RESERVED
                </button>
                <button
                  type="button"
                  onClick={() => handleSimulateState('OCCUPIED')}
                  className="px-gutter-sm py-gutter-xs rounded bg-light-error-container text-light-on-error-container font-body text-label-sm"
                >
                  OCCUPIED
                </button>
                <button
                  type="button"
                  onClick={() => handleSimulateState('COMPLETED')}
                  className="px-gutter-sm py-gutter-xs rounded bg-success-container text-on-success-container font-body text-label-sm"
                >
                  COMPLETED
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-xs mt-1">
                <span className="font-body text-label-sm text-light-on-surface-variant">
                  Live Queue:
                </span>
                {state.bookings.slice(0, 4).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setSelectedBookingId(b.id);
                      setFeedbackMsg('');
                      setLookupError('');
                    }}
                    className={`px-2 py-0.5 rounded font-mono text-label-sm border ${
                      scannedBooking?.id === b.id
                        ? 'bg-light-primary text-light-on-primary border-light-primary'
                        : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant'
                    }`}
                  >
                    {b.vehicleNumber}
                  </button>
                ))}
              </div>
            </div>
          </article>

          {/* B. SCAN RESULT */}
          <article className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between pb-gutter-sm border-b border-light-outline-variant">
              <h2 className="font-headline text-title-lg text-light-primary">Scan Result</h2>
              <span
                className={`px-gutter-sm py-gutter-xs rounded-full font-body text-label-md ${statusPillClass(
                  scannedBooking.status
                )}`}
              >
                {scannedBooking.status}
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-gutter-md">
              <div>
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Vehicle Number
                </dt>
                <dd className="font-mono text-mono-lg text-light-primary">
                  {scannedBooking.vehicleNumber}
                </dd>
              </div>
              <div>
                <dt className="font-body text-label-sm text-light-on-surface-variant">Booking ID</dt>
                <dd className="font-mono text-mono-md text-light-on-surface">
                  {scannedBooking.id}
                </dd>
              </div>
              <div>
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Vehicle Type
                </dt>
                <dd className="font-body text-title-md text-light-on-surface">
                  {scannedBooking.vehicleType}
                </dd>
              </div>
              <div>
                <dt className="font-body text-label-sm text-light-on-surface-variant">Passengers</dt>
                <dd className="font-body text-title-md text-light-on-surface tabular-nums">
                  {scannedBooking.passengers} Passengers
                </dd>
              </div>
              <div>
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Assigned Slot
                </dt>
                <dd className="font-mono text-mono-lg text-light-secondary">
                  {scannedBooking.slotId}
                </dd>
              </div>
              <div>
                <dt className="font-body text-label-sm text-light-on-surface-variant">
                  Destination Ghat
                </dt>
                <dd className="font-body text-title-md text-light-on-surface">
                  {scannedBooking.destinationGhat}
                </dd>
              </div>
            </dl>

            <div className="pt-gutter-md border-t border-light-outline-variant">
              {scannedBooking.status === 'RESERVED' && (
                <button
                  type="button"
                  disabled={!state.staffSession.online}
                  onClick={() => setConfirmModalOpen(true)}
                  className="w-full min-h-[52px] px-gutter-lg rounded bg-light-secondary text-light-on-secondary font-body text-label-lg hover:opacity-90 disabled:opacity-50 shadow-sm"
                >
                  CONFIRM VEHICLE ENTRY
                </button>
              )}
              {scannedBooking.status === 'OCCUPIED' && (
                <button
                  type="button"
                  disabled={!state.staffSession.online}
                  onClick={() => setConfirmModalOpen(true)}
                  className="w-full min-h-[52px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:opacity-90 disabled:opacity-50 shadow-sm"
                >
                  CONFIRM VEHICLE EXIT
                </button>
              )}
              {(scannedBooking.status === 'COMPLETED' || scannedBooking.status === 'CANCELLED') && (
                <div className="w-full py-gutter-md rounded bg-success-container text-on-success-container font-body text-title-md text-center">
                  Parking Session {scannedBooking.status === 'COMPLETED' ? 'Completed' : 'Cancelled'}
                </div>
              )}
            </div>

            {feedbackMsg && (
              <div className="rounded-md bg-success-container text-on-success-container px-gutter-md py-gutter-sm font-body text-label-md text-center">
                {feedbackMsg}
              </div>
            )}
          </article>
        </section>

        {/* C. PARKING SLOT OVERVIEW */}
        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <h2 className="font-headline text-title-lg text-light-primary">
                Parking Slot Overview — {zone.name} (Click slot to toggle status)
              </h2>
              <div className="flex flex-wrap items-center gap-gutter-md mt-gutter-xs font-body text-label-sm text-light-on-surface-variant">
                <span className="inline-flex items-center gap-gutter-xs">
                  <span className="w-3 h-3 rounded-sm bg-success" /> Available
                </span>
                <span className="inline-flex items-center gap-gutter-xs">
                  <span className="w-3 h-3 rounded-sm bg-light-error" /> Occupied
                </span>
                <span className="inline-flex items-center gap-gutter-xs">
                  <span className="w-3 h-3 rounded-sm bg-warning" /> Reserved
                </span>
                <span className="inline-flex items-center gap-gutter-xs">
                  <span className="w-3 h-3 rounded-sm bg-disabled-slot" /> Disabled
                </span>
              </div>
            </div>
            <div className="flex items-center gap-gutter-sm">
              <select
                aria-label="Filter vehicle type"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as typeof filterType)}
                className="min-h-[40px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-label-md"
              >
                <option value="all">All Vehicles</option>
                <option value="Car">Car / SUV</option>
                <option value="Two Wheeler">Two Wheeler</option>
              </select>
              <select
                aria-label="Filter slot status"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
                className="min-h-[40px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-label-md"
              >
                <option value="all">All Statuses</option>
                <option value="available">Available</option>
                <option value="occupied">Occupied</option>
                <option value="reserved">Reserved</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-10 gap-gutter-sm">
            {filteredSlots.map((slot) => (
              <button
                key={slot.id}
                type="button"
                title={`${slot.id} (${slot.vehicleType}) — ${slot.status}`}
                onClick={() => {
                  if (slot.bookingId) {
                    setSelectedBookingId(slot.bookingId);
                    setFeedbackMsg(`Loaded booking ${slot.bookingId} from slot ${slot.code}.`);
                  } else {
                    toggleSlotStatus(zone.id, slot.id);
                  }
                }}
                className={`p-gutter-sm rounded border text-center font-mono text-mono-md transition-transform hover:scale-105 ${slotCardClass(
                  slot.status
                )}`}
              >
                {slot.code}
              </button>
            ))}
          </div>
        </section>

        {/* D. RECENT TRANSACTIONS */}
        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-sm overflow-hidden">
          <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
            <h2 className="font-headline text-title-lg text-light-primary">
              Recent Gate Transactions
            </h2>
            <span className="font-body text-label-md text-light-secondary">
              {state.bookings.length} Total Logs
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Vehicle Number
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Entry Time
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Exit Time
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Slot
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {state.bookings.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => setSelectedBookingId(b.id)}
                    className="cursor-pointer hover:bg-light-surface-container-low/60"
                  >
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md">
                      {b.vehicleNumber}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md tabular-nums">
                      {b.entryTime ?? '—'}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md tabular-nums text-light-on-surface-variant">
                      {b.exitTime ?? '—'}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md">{b.slotId}</td>
                    <td className="px-gutter-md py-gutter-sm">
                      <span
                        className={`px-gutter-sm py-gutter-xs rounded-full font-body text-label-sm ${statusPillClass(
                          b.status
                        )}`}
                      >
                        {b.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Confirmation Dialog Modal */}
      {confirmModalOpen && scannedBooking && (
        <div className="fixed inset-0 z-50 bg-light-inverse-surface/60 flex items-center justify-center p-gutter-md">
          <div className="bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-lg max-w-sm w-full shadow-xl flex flex-col gap-gutter-md">
            <h3 className="font-headline text-title-lg text-light-primary">Confirm Gate Action</h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {scannedBooking.status === 'RESERVED' ? (
                <>
                  Confirm entry for vehicle{' '}
                  <strong className="font-mono text-light-on-surface">
                    {scannedBooking.vehicleNumber}
                  </strong>{' '}
                  into slot{' '}
                  <strong className="font-mono text-light-secondary">{scannedBooking.slotId}</strong>?
                </>
              ) : (
                <>
                  Confirm exit for vehicle{' '}
                  <strong className="font-mono text-light-on-surface">
                    {scannedBooking.vehicleNumber}
                  </strong>{' '}
                  and free slot{' '}
                  <strong className="font-mono text-light-secondary">{scannedBooking.slotId}</strong>?
                </>
              )}
            </p>
            <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-sm">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="min-h-[44px] rounded border border-light-outline-variant font-body text-label-lg text-light-on-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                className="min-h-[44px] rounded bg-light-primary text-light-on-primary font-body text-label-lg"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
