import React, { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { AlertCircle, RefreshCw, X } from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import {
  ApiError,
  listAdminParkingApi,
  SOCKET_URL,
  updateAdminLotStatusApi,
  type AdminManagedLotStatus,
  type AdminParkingLotDto,
  type AdminParkingZoneDto,
  type BackendLotStatus,
} from '../../services/api';
import { useParking } from '../../store/ParkingContext';

function lotStatusBadgeClass(status: BackendLotStatus): string {
  if (status === 'OPERATIONAL') return 'bg-success-container text-on-success-container';
  if (status === 'NEAR_FULL') return 'bg-warning-container text-on-warning-container';
  if (status === 'FULL') return 'bg-light-error-container text-light-on-error-container';
  if (status === 'MAINTENANCE') return 'bg-warning-container text-on-warning-container';
  return 'bg-disabled-slot-container text-on-disabled-slot-container';
}

export const ParkingAreaManagementPage: React.FC = () => {
  const { adminAuthSession } = useParking();

  const [zones, setZones] = useState<AdminParkingZoneDto[]>([]);
  const [lots, setLots] = useState<AdminParkingLotDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');
  const [busyLotId, setBusyLotId] = useState<string | null>(null);
  const [closeConfirmLot, setCloseConfirmLot] = useState<AdminParkingLotDto | null>(null);

  const loadParking = useCallback(async () => {
    if (!adminAuthSession?.token) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await listAdminParkingApi();
      setZones(data.zones);
      setLots(data.lots);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : 'Unable to fetch parking zones and lots from server.'
      );
    } finally {
      setLoading(false);
    }
  }, [adminAuthSession?.token]);

  useEffect(() => {
    void loadParking();
  }, [loadParking]);

  useEffect(() => {
    if (!adminAuthSession?.token) return;
    const socket = io(SOCKET_URL || undefined, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      auth: { token: adminAuthSession.token },
    });
    socket.on('lot:updated', () => {
      void loadParking();
    });
    return () => {
      socket.disconnect();
    };
  }, [adminAuthSession?.token, loadParking]);

  const applyLotStatus = async (lot: AdminParkingLotDto, nextStatus: AdminManagedLotStatus) => {
    setBusyLotId(lot.id);
    setErrorMsg('');
    try {
      const updated = await updateAdminLotStatusApi(lot.id, nextStatus);
      setLots((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setBannerMsg(`Updated ${updated.code} (${updated.name}) status to ${updated.status}.`);
      setCloseConfirmLot(null);
      void loadParking();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Failed to update parking lot status.'
      );
    } finally {
      setBusyLotId(null);
    }
  };

  return (
    <AdminLayout
      title="Parking Management"
      headerRight={
        <button
          type="button"
          onClick={() => void loadParking()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low font-body text-label-md text-light-on-surface"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      }
    >
      {bannerMsg && (
        <div className="rounded-lg bg-success-container text-on-success-container border border-success/40 px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
          <p className="font-body text-label-lg">{bannerMsg}</p>
          <button type="button" onClick={() => setBannerMsg('')} aria-label="Dismiss" className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg bg-light-error-container text-light-on-error-container border border-light-error/30 p-gutter-md flex items-center gap-gutter-sm"
        >
          <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <p className="font-body text-body-md">{errorMsg}</p>
        </div>
      )}

      {/* Parking Zones Summary */}
      <section aria-label="Parking zones" className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-title-lg text-light-primary">
          Parking Zones ({zones.length})
        </h2>
        {loading && zones.length === 0 ? (
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md font-body text-body-md text-light-on-surface-variant">
            Loading parking zones...
          </div>
        ) : zones.length === 0 ? (
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md font-body text-body-md text-light-on-surface-variant">
            No parking zones configured.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm">
            {zones.map((zone) => (
              <div
                key={zone.id}
                className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-headline text-title-md text-light-primary">
                    {zone.ghatName}
                  </span>
                  <span className="font-mono text-label-sm text-light-on-surface-variant">
                    {zone.lotCount} lots
                  </span>
                </div>
                <p className="font-body text-label-md text-light-on-surface-variant">
                  {zone.location}
                </p>
                <p className="font-mono text-label-md text-success mt-1">
                  {zone.availableSlots} / {zone.totalCapacity} available
                  <span className="text-light-on-surface-variant ml-2">
                    ({zone.occupiedCount} occ, {zone.reservedCount} res)
                  </span>
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Parking Lots Table */}
      <section aria-label="Parking lots" className="flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-title-lg text-light-primary">
          Parking Lots ({lots.length})
        </h2>
        <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
          {loading && lots.length === 0 ? (
            <div className="p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
              Loading parking lots...
            </div>
          ) : lots.length === 0 ? (
            <div className="p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
              No parking lots found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                      Lot &amp; Gate
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                      Zone / Ghat
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                      Total
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                      Occupied
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                      Reserved
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                      Available
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                      Status
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                      Status Control
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {lots.map((lot) => {
                    const isClosed = lot.status === 'CLOSED';
                    const isMaint = lot.status === 'MAINTENANCE';
                    const isOpen =
                      lot.status === 'OPERATIONAL' ||
                      lot.status === 'NEAR_FULL' ||
                      lot.status === 'FULL';

                    return (
                      <tr key={lot.id} className="hover:bg-light-surface-container-low/50">
                        <td className="px-gutter-md py-gutter-sm">
                          <p className="font-body text-title-md text-light-primary">
                            {lot.code} — {lot.name}
                          </p>
                          <p className="font-body text-label-sm text-light-on-surface-variant">
                            {lot.gateName}
                          </p>
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface">
                          {lot.associatedGhat}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                          {lot.totalCapacity}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums text-light-error">
                          {lot.occupiedCount}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums text-light-tertiary">
                          {lot.reservedCount}
                        </td>
                        <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums text-success font-semibold">
                          {lot.availableSlots}
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <span
                            className={`inline-flex px-gutter-sm py-0.5 rounded-full font-body text-label-sm ${lotStatusBadgeClass(
                              lot.status
                            )}`}
                          >
                            {lot.status}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <div className="flex flex-wrap items-center gap-gutter-xs">
                            {!isOpen && (
                              <button
                                type="button"
                                disabled={busyLotId === lot.id}
                                onClick={() => void applyLotStatus(lot, 'OPERATIONAL')}
                                className="px-gutter-sm py-1 rounded bg-success-container text-on-success-container font-body text-label-sm hover:opacity-90 disabled:opacity-50"
                              >
                                Reopen
                              </button>
                            )}
                            {!isMaint && (
                              <button
                                type="button"
                                disabled={busyLotId === lot.id}
                                onClick={() => void applyLotStatus(lot, 'MAINTENANCE')}
                                className="px-gutter-sm py-1 rounded bg-warning-container text-on-warning-container font-body text-label-sm hover:opacity-90 disabled:opacity-50"
                              >
                                Maintenance
                              </button>
                            )}
                            {!isClosed && (
                              <button
                                type="button"
                                disabled={busyLotId === lot.id}
                                onClick={() => setCloseConfirmLot(lot)}
                                className="px-gutter-sm py-1 rounded bg-light-error-container text-light-on-error-container font-body text-label-sm hover:opacity-90 disabled:opacity-50"
                              >
                                Close Lot
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Confirm Lot Closure Modal */}
      {closeConfirmLot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-close-lot-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/60 p-gutter-md"
        >
          <div className="max-w-sm w-full bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <h2 id="confirm-close-lot-title" className="font-headline text-title-lg text-light-error">
              Confirm Lot Closure
            </h2>
            <p className="font-body text-body-md text-light-on-surface">
              Closing <strong>{closeConfirmLot.code} — {closeConfirmLot.name}</strong> excludes it
              from all new driver parking allocations until reopened.
            </p>
            {closeConfirmLot.activeBookingsCount > 0 && (
              <p className="rounded bg-warning-container text-on-warning-container px-gutter-sm py-gutter-xs font-body text-label-md">
                Note: {closeConfirmLot.activeBookingsCount} existing active booking(s) remain preserved
                for gate exit/completion.
              </p>
            )}
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setCloseConfirmLot(null)}
                className="min-h-[42px] px-gutter-md rounded border border-light-outline-variant font-body text-label-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyLotId === closeConfirmLot.id}
                onClick={() => void applyLotStatus(closeConfirmLot, 'CLOSED')}
                className="min-h-[42px] px-gutter-md rounded bg-light-error text-light-on-error font-body text-label-md disabled:opacity-60"
              >
                Confirm Close Lot
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
};
