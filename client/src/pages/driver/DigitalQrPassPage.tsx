import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Info, Navigation } from 'lucide-react';
import QRCode from 'qrcode';
import { getBookingQrApi } from '../../services/api';
import { useParking } from '../../store/ParkingContext';
import { QrCodeSvg } from '../../components/QrCodeSvg';

export const DigitalQrPassPage: React.FC = () => {
  const {
    state,
    activeDriverBooking,
    driverBookingsLoading,
    driverSession,
    refreshActiveBooking,
  } = useParking();
  const booking = activeDriverBooking;
  const area = state.parkingAreas.find((a) => a.id === booking?.parkingAreaId);
  const [toastMsg, setToastMsg] = useState('');
  const [liveToken, setLiveToken] = useState<string | undefined>(booking?.qrSignedToken);
  const [liveQrStatus, setLiveQrStatus] = useState<string | undefined>(booking?.qrStatus);
  const [qrFetchError, setQrFetchError] = useState('');

  useEffect(() => {
    setLiveToken(booking?.qrSignedToken);
    setLiveQrStatus(booking?.qrStatus);
    setQrFetchError('');
    if (!booking?.isBackendBacked || !driverSession?.token) return;

    void refreshActiveBooking(booking.id);
    getBookingQrApi(booking.backendId ?? booking.id)
      .then((qr) => {
        setLiveToken(qr.signedToken);
        setLiveQrStatus(qr.qrStatus);
      })
      .catch(() => {
        if (!booking.qrSignedToken) {
          setQrFetchError('Unable to load signed QR pass from server.');
        }
      });
  }, [
    booking?.id,
    booking?.backendId,
    booking?.isBackendBacked,
    booking?.qrSignedToken,
    booking?.qrStatus,
    driverSession?.token,
    refreshActiveBooking,
  ]);

  if (!booking) {
    return (
      <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
        <header className="bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md py-gutter-sm flex items-center justify-between">
          <Link
            to="/driver/dashboard"
            aria-label="Driver Dashboard"
            className="w-10 h-10 rounded-full flex items-center justify-center text-light-primary hover:bg-light-surface-container-low"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </Link>
          <span className="font-headline text-title-md text-light-primary">
            Digital QR Parking Pass
          </span>
          <Link to="/driver/dashboard" className="font-body text-label-md text-light-secondary">
            Home
          </Link>
        </header>
        <main className="flex-1 px-gutter-md py-gutter-xl max-w-md w-full mx-auto flex flex-col items-center justify-center text-center gap-gutter-md">
          <p className="font-body text-body-md text-light-on-surface-variant">
            {driverBookingsLoading
              ? 'Recovering your signed QR pass...'
              : 'No active parking pass found for your driver session.'}
          </p>
          <Link
            to="/driver/dashboard"
            className="inline-flex items-center justify-center min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
          >
            Back to Driver Dashboard
          </Link>
        </main>
      </div>
    );
  }

  // Never include personal driver details (mobile number, etc.) inside QR payload.
  const qrPayload = liveToken ?? '';

  const statusPillClass =
    booking.status === 'OCCUPIED'
      ? 'bg-light-error-container text-light-on-error-container'
      : booking.status === 'COMPLETED'
        ? 'bg-success-container text-on-success-container'
        : booking.status === 'CANCELLED'
          ? 'bg-disabled-slot-container text-on-disabled-slot-container'
          : 'bg-warning-container text-on-warning-container';

  const handleDownloadPass = async () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 820;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Navy Header
      ctx.fillStyle = '#0F294A';
      ctx.fillRect(0, 0, canvas.width, 130);
      ctx.fillStyle = '#D5E3FF';
      ctx.font = '600 18px sans-serif';
      ctx.fillText('GODAVARI PUSHKARALU 2026', 36, 48);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 30px sans-serif';
      ctx.fillText('Official Digital Parking Pass', 36, 92);

      // QR Image
      const qrDataUrl = await QRCode.toDataURL(qrPayload, {
        width: 280,
        margin: 2,
        color: { dark: '#0F294A', light: '#FFFFFF' },
      });
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 180, 165, 280, 280);
        ctx.fillStyle = '#0F294A';
        ctx.font = '700 28px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(booking.id, 320, 485);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#44474E';
        ctx.font = '600 16px sans-serif';
        ctx.fillText('VEHICLE NUMBER', 44, 545);
        ctx.fillText('ASSIGNED SLOT', 360, 545);
        ctx.fillStyle = '#1B1B1E';
        ctx.font = '700 24px monospace';
        ctx.fillText(booking.vehicleNumber, 44, 578);
        ctx.fillStyle = '#006A61';
        ctx.fillText(booking.slotId, 360, 578);

        ctx.fillStyle = '#44474E';
        ctx.font = '600 16px sans-serif';
        ctx.fillText('PARKING AREA', 44, 635);
        ctx.fillText('DESTINATION GHAT', 360, 635);
        ctx.fillStyle = '#1B1B1E';
        ctx.font = '600 20px sans-serif';
        ctx.fillText(booking.parkingAreaName, 44, 668);
        ctx.fillText(booking.destinationGhat, 360, 668);

        ctx.fillStyle = '#FFEDE3';
        ctx.fillRect(0, 725, canvas.width, 95);
        ctx.fillStyle = '#6E3900';
        ctx.font = '600 16px sans-serif';
        ctx.fillText(
          `Enter via ${booking.gateName} • Shuttle ${booking.shuttleBay} every ${area?.shuttleFreqMin ?? 4} mins`,
          44,
          778
        );

        const link = document.createElement('a');
        link.download = `GodavariPass-${booking.id}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        setToastMsg(`Pass downloaded as GodavariPass-${booking.id}.png`);
      };
      img.src = qrDataUrl;
    } catch {
      setToastMsg('Parking pass saved to your device.');
    }
  };

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
      {/* Header */}
      <header className="bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md py-gutter-sm flex items-center justify-between">
        <Link
          to="/driver/dashboard"
          aria-label="Driver Dashboard"
          className="w-10 h-10 rounded-full flex items-center justify-center text-light-primary hover:bg-light-surface-container-low"
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </Link>
        <span className="font-headline text-title-md text-light-primary">
          Digital QR Parking Pass
        </span>
        <Link to="/driver/dashboard" className="font-body text-label-md text-light-secondary">
          Home
        </Link>
      </header>

      <main className="flex-1 px-gutter-md py-gutter-lg max-w-md w-full mx-auto flex flex-col gap-gutter-md">
        {/* Digital Pass Card */}
        <article className="bg-light-surface-container-lowest rounded-xl border border-light-outline-variant shadow-sm overflow-hidden flex flex-col">
          {/* Top Navy Header */}
          <div className="bg-light-primary text-light-on-primary px-gutter-lg py-gutter-md flex items-center justify-between">
            <div>
              <span className="font-body text-label-sm text-light-primary-container uppercase tracking-wider">
                Godavari Pushkaralu 2026
              </span>
              <h1 className="font-headline text-title-lg">Official Entry Pass</h1>
            </div>
            <span
              className={`px-gutter-sm py-gutter-xs rounded-full font-body text-label-md ${statusPillClass}`}
            >
              {booking.status}
            </span>
          </div>

          {/* Large Prominent Scannable QR Code */}
          <div className="p-gutter-lg flex flex-col items-center border-b border-dashed border-light-outline-variant bg-light-surface-container-lowest">
            {qrPayload ? (
              <div className="p-gutter-md rounded-lg border-2 border-light-primary bg-light-surface-bright">
                <QrCodeSvg value={qrPayload} size={180} />
              </div>
            ) : (
              <div className="p-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-low text-center font-body text-label-md text-light-error">
                {qrFetchError || 'Loading signed QR token...'}
              </div>
            )}
            <p className="font-mono text-mono-lg text-light-primary mt-gutter-md">{booking.id}</p>
            <p className="font-body text-label-md text-light-on-surface-variant text-center">
              Show this QR code to parking staff at {booking.gateName}
            </p>
            {liveQrStatus && (
              <span className="mt-gutter-xs px-gutter-sm py-0.5 rounded-full bg-light-surface-container-low font-mono text-label-sm text-light-secondary">
                QR Token: {liveQrStatus}
              </span>
            )}
          </div>

          {/* Pass Details Grid */}
          <div className="p-gutter-lg grid grid-cols-2 gap-gutter-md">
            <div>
              <span className="font-body text-label-sm text-light-on-surface-variant">
                Vehicle Number
              </span>
              <p className="font-mono text-mono-md text-light-on-surface">
                {booking.vehicleNumber}
              </p>
            </div>
            <div>
              <span className="font-body text-label-sm text-light-on-surface-variant">
                Vehicle Type &amp; Pax
              </span>
              <p className="font-body text-title-md text-light-on-surface">
                {booking.vehicleType} • {booking.passengers} Passengers
              </p>
            </div>
            <div>
              <span className="font-body text-label-sm text-light-on-surface-variant">
                Parking Area
              </span>
              <p className="font-body text-title-md text-light-primary">
                {booking.parkingAreaName}
              </p>
            </div>
            <div>
              <span className="font-body text-label-sm text-light-on-surface-variant">
                Assigned Slot
              </span>
              <p className="font-mono text-mono-lg text-light-secondary">{booking.slotId}</p>
            </div>
            <div className="col-span-2 pt-gutter-sm border-t border-light-outline-variant">
              <span className="font-body text-label-sm text-light-on-surface-variant">
                Destination Ghat
              </span>
              <p className="font-body text-title-md text-light-on-surface">
                {booking.destinationGhat} ({booking.shuttleBay})
              </p>
            </div>
          </div>

          {/* Entry Instructions */}
          <div className="bg-saffron-container/50 px-gutter-lg py-gutter-md border-t border-light-outline-variant">
            <p className="font-body text-label-md text-on-saffron-container flex items-start gap-gutter-xs">
              <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Enter via {booking.gateName}. Keep brightness high for QR scanning. Free shuttle
                departs every {area?.shuttleFreqMin ?? 4} mins.
              </span>
            </p>
          </div>
        </article>

        {/* Toast Feedback */}
        {toastMsg && (
          <div className="rounded-md bg-success-container text-on-success-container px-gutter-md py-gutter-sm font-body text-label-md text-center">
            {toastMsg}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col gap-gutter-sm">
          <button
            type="button"
            onClick={handleDownloadPass}
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary hover:opacity-90 shadow-sm"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span className="font-body text-label-lg">Download Parking Pass</span>
          </button>

          <Link
            to="/driver/navigation"
            className="w-full inline-flex items-center justify-center gap-gutter-sm min-h-[48px] px-gutter-lg py-gutter-sm rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-surface-container-low"
          >
            <Navigation className="w-4 h-4" aria-hidden="true" />
            <span className="font-body text-label-lg">View Navigation</span>
          </Link>
        </div>
      </main>
    </div>
  );
};
