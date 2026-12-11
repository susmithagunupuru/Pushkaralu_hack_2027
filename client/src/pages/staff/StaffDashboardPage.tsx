import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  LogOut,
  QrCode,
  ShieldCheck,
  Video,
  VideoOff,
  XCircle,
} from 'lucide-react';
import {
  ApiError,
  verifyQrPassApi,
  type VerifyQrPassResponse,
} from '../../services/api';
import { useParking } from '../../store/ParkingContext';

type ScanMode = 'ENTRY' | 'EXIT';

type ScanOutcome =
  | {
      status: 'ENTRY_VERIFIED' | 'EXIT_VERIFIED';
      data: VerifyQrPassResponse;
    }
  | {
      status: 'REJECTED';
      code: string;
      message: string;
      attemptedMode: ScanMode;
    };

function createScanIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `gate-${crypto.randomUUID()}`;
  }
  return `gate-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const StaffDashboardPage: React.FC = () => {
  const {
    staffAuthSession,
    staffAuthChecking,
    staffSessionLogout,
  } = useParking();
  const navigate = useNavigate();

  const [scanMode, setScanMode] = useState<ScanMode>('ENTRY');
  const [manualToken, setManualToken] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [networkOnline, setNetworkOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inFlightRef = useRef(false);
  const lastAutoScannedRef = useRef<{ token: string; mode: ScanMode; at: number } | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    const onOnline = () => setNetworkOnline(true);
    const onOffline = () => setNetworkOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      stopCamera();
    };
  }, [stopCamera]);

  const submitQrVerification = useCallback(
    async (rawToken: string, mode: ScanMode, source: 'camera' | 'manual') => {
      const trimmedToken = rawToken.trim();
      if (!trimmedToken || inFlightRef.current || !staffAuthSession) {
        return;
      }

      if (trimmedToken.length < 10) {
        setOutcome({
          status: 'REJECTED',
          code: 'QR_INVALID',
          message: 'QR token is too short or malformed. Scan a valid FlowGate QR pass.',
          attemptedMode: mode,
        });
        return;
      }

      inFlightRef.current = true;
      setVerifying(true);
      if (source === 'camera') {
        lastAutoScannedRef.current = {
          token: trimmedToken,
          mode,
          at: Date.now(),
        };
      }

      try {
        const result = await verifyQrPassApi({
          token: trimmedToken,
          mode,
          gateName: staffAuthSession.staff.assignedGateName,
          expectedLotCode: staffAuthSession.staff.assignedLotCode,
          idempotencyKey: createScanIdempotencyKey(),
        });

        setOutcome({
          status: result.action,
          data: result,
        });
        if (source === 'manual') {
          setManualToken('');
        }
      } catch (err) {
        if (err instanceof ApiError) {
          setOutcome({
            status: 'REJECTED',
            code: err.code,
            message: err.message,
            attemptedMode: mode,
          });
        } else {
          setOutcome({
            status: 'REJECTED',
            code: 'VERIFICATION_FAILED',
            message: 'Unable to verify QR pass. Check connection and try again.',
            attemptedMode: mode,
          });
        }
      } finally {
        inFlightRef.current = false;
        setVerifying(false);
      }
    },
    [staffAuthSession]
  );

  // Camera frame QR decoder loop (jsQR)
  useEffect(() => {
    if (!cameraActive) return;

    const timer = window.setInterval(() => {
      if (inFlightRef.current) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return;
      }

      let canvas = canvasRef.current;
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvasRef.current = canvas;
      }
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert',
      });

      if (!decoded?.data) return;

      const token = decoded.data.trim();
      const recent = lastAutoScannedRef.current;
      if (
        recent &&
        recent.token === token &&
        recent.mode === scanMode &&
        Date.now() - recent.at < 4000
      ) {
        return;
      }

      void submitQrVerification(token, scanMode, 'camera');
    }, 200);

    return () => window.clearInterval(timer);
  }, [cameraActive, scanMode, submitQrVerification]);

  const handleToggleCamera = async () => {
    if (cameraActive) {
      stopCamera();
      return;
    }
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API unavailable in this browser. Use manual QR token input below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraActive(true);
    } catch {
      setCameraError('Camera permission denied or no camera detected. Use manual QR token input.');
      stopCamera();
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQrVerification(manualToken, scanMode, 'manual');
  };

  const handleLogout = () => {
    stopCamera();
    staffSessionLogout();
    navigate('/staff/login', { replace: true });
  };

  if (!staffAuthSession && !staffAuthChecking) {
    return <Navigate to="/staff/login" replace />;
  }

  if (staffAuthChecking || !staffAuthSession) {
    return (
      <div className="bg-light-background text-light-on-background font-body min-h-screen flex items-center justify-center p-gutter-md">
        <p className="font-body text-body-md text-light-on-surface-variant">
          Verifying gate operator session...
        </p>
      </div>
    );
  }

  const { staff } = staffAuthSession;

  return (
    <div className="bg-light-background text-light-on-background font-body min-h-screen flex flex-col">
      {/* Compact Header: Staff Name, Assigned Gate/Lot, Connection Status, Sign Out */}
      <header className="sticky top-0 z-30 bg-light-primary text-light-on-primary px-gutter-md py-gutter-sm border-b border-light-primary-container/20">
        <div className="max-w-2xl mx-auto flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <div className="w-10 h-10 rounded-md bg-light-secondary text-light-on-secondary flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-headline text-title-md text-light-on-primary truncate">
                {staff.name} <span className="font-mono text-label-sm opacity-80">({staff.staffCode})</span>
              </p>
              <p className="font-body text-label-md text-light-primary-container truncate">
                {staff.assignedLotName} ({staff.assignedLotCode}) • {staff.assignedGateName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-gutter-xs">
            <span
              className={`inline-flex items-center gap-1.5 px-gutter-sm py-1 rounded-full font-body text-label-sm ${
                networkOnline
                  ? 'bg-success text-on-success'
                  : 'bg-light-error text-light-on-error'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{networkOnline ? 'Authenticated • Online' : 'Offline'}</span>
            </span>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-gutter-sm rounded bg-light-primary-container/20 font-body text-label-md text-light-on-primary hover:bg-light-primary-container/30"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-gutter-md py-gutter-md flex flex-col gap-gutter-md">
        {/* Entry / Exit Scan Mode Toggle */}
        <section
          aria-label="Gate scan mode"
          className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-sm grid grid-cols-2 gap-gutter-sm"
        >
          <button
            type="button"
            disabled={verifying}
            onClick={() => {
              setScanMode('ENTRY');
              setOutcome(null);
            }}
            className={`min-h-[48px] rounded-md font-body text-label-lg border ${
              scanMode === 'ENTRY'
                ? 'bg-light-primary text-light-on-primary border-light-primary'
                : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant'
            }`}
          >
            Vehicle Entry
          </button>
          <button
            type="button"
            disabled={verifying}
            onClick={() => {
              setScanMode('EXIT');
              setOutcome(null);
            }}
            className={`min-h-[48px] rounded-md font-body text-label-lg border ${
              scanMode === 'EXIT'
                ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant'
            }`}
          >
            Vehicle Exit
          </button>
        </section>

        {/* QR Verification Outcome Banner */}
        {outcome && (
          <section
            role="status"
            aria-live="polite"
            className={`rounded-lg border p-gutter-md flex flex-col gap-gutter-sm ${
              outcome.status === 'REJECTED'
                ? 'bg-light-error-container text-light-on-error-container border-light-error'
                : 'bg-success-container text-on-success-container border-success'
            }`}
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                {outcome.status === 'REJECTED' ? (
                  <XCircle className="w-6 h-6 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-6 h-6 shrink-0" aria-hidden="true" />
                )}
                <h2 className="font-headline text-title-lg">
                  {outcome.status === 'ENTRY_VERIFIED'
                    ? 'ENTRY VERIFIED'
                    : outcome.status === 'EXIT_VERIFIED'
                      ? 'EXIT VERIFIED'
                      : 'REJECTED'}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => {
                  setOutcome(null);
                  lastAutoScannedRef.current = null;
                }}
                className="px-gutter-sm py-1 rounded border border-current font-body text-label-sm"
              >
                Clear
              </button>
            </div>

            {outcome.status === 'REJECTED' ? (
              <div className="flex flex-col gap-1">
                <p className="font-mono text-label-md font-semibold">
                  {outcome.code} ({outcome.attemptedMode})
                </p>
                <p className="font-body text-body-md">{outcome.message}</p>
              </div>
            ) : (
              <dl className="grid grid-cols-2 gap-gutter-sm pt-gutter-xs border-t border-current/20">
                <div>
                  <dt className="font-body text-label-sm opacity-80">Booking Reference</dt>
                  <dd className="font-mono text-mono-md font-semibold">
                    {outcome.data.bookingRef}
                  </dd>
                </div>
                <div>
                  <dt className="font-body text-label-sm opacity-80">Vehicle Number</dt>
                  <dd className="font-mono text-mono-md font-semibold">
                    {outcome.data.vehicleNumber}
                  </dd>
                </div>
                <div>
                  <dt className="font-body text-label-sm opacity-80">Assigned Lot</dt>
                  <dd className="font-body text-body-md font-semibold">
                    {outcome.data.lotName} ({outcome.data.lotCode})
                  </dd>
                </div>
                <div>
                  <dt className="font-body text-label-sm opacity-80">
                    {outcome.status === 'EXIT_VERIFIED' ? 'Released Slot' : 'Assigned Slot'}
                  </dt>
                  <dd className="font-mono text-mono-md font-semibold">
                    {outcome.data.slotCode}
                  </dd>
                </div>
              </dl>
            )}
          </section>
        )}

        {/* QR Scanner Card */}
        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h1 className="font-headline text-title-lg text-light-primary flex items-center gap-gutter-xs">
              <Camera className="w-5 h-5 text-light-secondary" aria-hidden="true" />
              <span>QR Pass Scanner ({scanMode})</span>
            </h1>

            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleToggleCamera()}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-gutter-md rounded border font-body text-label-md ${
                cameraActive
                  ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                  : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant'
              }`}
            >
              {cameraActive ? (
                <>
                  <VideoOff className="w-4 h-4" aria-hidden="true" />
                  <span>Stop Camera</span>
                </>
              ) : (
                <>
                  <Video className="w-4 h-4" aria-hidden="true" />
                  <span>Start Camera</span>
                </>
              )}
            </button>
          </div>

          {cameraError && (
            <div className="rounded bg-warning-container text-on-warning-container px-gutter-sm py-gutter-xs flex items-center gap-gutter-xs">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <p className="font-body text-label-md">{cameraError}</p>
            </div>
          )}

          {/* Camera Viewport */}
          <div className="relative rounded-lg bg-light-inverse-surface min-h-[220px] flex items-center justify-center overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-64 object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />
            {!cameraActive && (
              <p className="font-body text-body-md text-light-inverse-on-surface/80 px-gutter-md text-center">
                Tap &ldquo;Start Camera&rdquo; to scan a driver&apos;s QR pass, or paste the QR
                token below.
              </p>
            )}
            {verifying && (
              <div className="absolute inset-0 bg-light-primary/70 flex items-center justify-center">
                <span className="font-body text-title-md text-light-on-primary">
                  Verifying {scanMode} pass...
                </span>
              </div>
            )}
          </div>

          {/* Manual QR Token Fallback */}
          <form onSubmit={handleManualSubmit} className="flex flex-col gap-gutter-sm">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-body text-label-md text-light-on-surface">
                Manual QR Token Fallback
              </span>
              <textarea
                rows={3}
                value={manualToken}
                disabled={verifying}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="Paste signed QR token here..."
                className="w-full p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-mono text-label-md text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              />
            </label>

            <button
              type="submit"
              disabled={verifying || !manualToken.trim()}
              className="w-full min-h-[48px] px-gutter-md rounded bg-light-primary text-light-on-primary font-body text-label-lg hover:opacity-90 disabled:opacity-50"
            >
              {verifying
                ? `Verifying ${scanMode}...`
                : scanMode === 'ENTRY'
                  ? 'Verify Vehicle Entry'
                  : 'Verify Vehicle Exit'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
};
