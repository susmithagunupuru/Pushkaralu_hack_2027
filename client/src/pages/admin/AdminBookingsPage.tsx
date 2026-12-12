import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw, Search } from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import {
  ApiError,
  listAdminBookingsApi,
  type AdminBookingMonitoringItemDto,
} from '../../services/api';
import { useParking } from '../../store/ParkingContext';

type BookingFilterStatus = '' | 'RESERVED' | 'OCCUPIED' | 'COMPLETED' | 'CANCELLED';

function statusBadgeClass(
  status: AdminBookingMonitoringItemDto['status']
): string {
  if (status === 'RESERVED') return 'bg-warning-container text-on-warning-container';
  if (status === 'OCCUPIED') return 'bg-light-error-container text-light-on-error-container';
  if (status === 'COMPLETED') return 'bg-success-container text-on-success-container';
  return 'bg-disabled-slot-container text-on-disabled-slot-container';
}

export const AdminBookingsPage: React.FC = () => {
  const { adminAuthSession } = useParking();

  const [items, setItems] = useState<AdminBookingMonitoringItemDto[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<BookingFilterStatus>('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchBookings = useCallback(async () => {
    if (!adminAuthSession?.token) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await listAdminBookingsApi({
        search: appliedSearch || undefined,
        status: statusFilter || undefined,
        page,
        limit: 20,
      });
      setItems(res.items);
      setTotalPages(res.pagination.totalPages);
      setTotalCount(res.pagination.total);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Unable to load bookings from server.'
      );
    } finally {
      setLoading(false);
    }
  }, [adminAuthSession?.token, appliedSearch, statusFilter, page]);

  useEffect(() => {
    void fetchBookings();
  }, [fetchBookings]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  return (
    <AdminLayout
      title="Booking Monitoring"
      headerRight={
        <button
          type="button"
          onClick={() => void fetchBookings()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low font-body text-label-md text-light-on-surface"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      }
    >
      {/* Search & Status Filter Bar */}
      <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
        <form onSubmit={handleSearchSubmit} className="flex flex-1 min-w-[240px] items-center gap-gutter-xs">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-light-on-surface-variant absolute left-gutter-sm top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by booking ref (GSP-2026-...) or vehicle number"
              className="w-full min-h-[42px] pl-9 pr-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low font-mono text-label-md"
            />
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-gutter-md rounded bg-light-primary text-light-on-primary font-body text-label-md"
          >
            Search
          </button>
          {appliedSearch && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setAppliedSearch('');
                setPage(1);
              }}
              className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant font-body text-label-md"
            >
              Clear
            </button>
          )}
        </form>

        <div className="flex items-center gap-gutter-xs">
          <label className="flex items-center gap-gutter-xs">
            <span className="font-body text-label-md text-light-on-surface-variant">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as BookingFilterStatus);
                setPage(1);
              }}
              className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-body text-label-md"
            >
              <option value="">All Statuses</option>
              <option value="RESERVED">RESERVED</option>
              <option value="OCCUPIED">OCCUPIED</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </label>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg bg-light-error-container text-light-on-error-container border border-light-error/30 p-gutter-md flex items-center gap-gutter-sm"
        >
          <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <p className="font-body text-body-md">{errorMsg}</p>
        </div>
      )}

      {/* Read-Only Bookings Table */}
      <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
            Loading bookings...
          </div>
        ) : items.length === 0 ? (
          <div className="p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
            No bookings matched your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Booking Ref
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Vehicle
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Destination Ghat
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Assigned Lot &amp; Slot
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Status
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Created
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {items.map((b) => (
                  <tr key={b.id} className="hover:bg-light-surface-container-low/50">
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-light-primary">
                      {b.bookingRef}
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <p className="font-mono text-mono-md text-light-on-surface">
                        {b.vehicleNumber}
                      </p>
                      <p className="font-body text-label-sm text-light-on-surface-variant">
                        {b.vehicleType} • {b.passengers} pax
                      </p>
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface">
                      {b.destinationGhat}
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <p className="font-body text-body-md text-light-on-surface">
                        {b.parkingLot.code} — {b.parkingLot.name}
                      </p>
                      <p className="font-mono text-label-sm text-light-secondary">
                        Slot {b.parkingSlot.code}
                      </p>
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <span
                        className={`inline-flex px-gutter-sm py-0.5 rounded-full font-body text-label-sm ${statusBadgeClass(
                          b.status
                        )}`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-label-sm text-light-on-surface-variant">
                      {new Date(b.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Pagination Footer */}
      <div className="flex items-center justify-between text-label-md text-light-on-surface-variant">
        <span>
          Total: {totalCount} booking(s) • Page {page} of {totalPages}
        </span>
        <div className="flex items-center gap-gutter-xs">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-gutter-sm py-1 rounded border border-light-outline-variant disabled:opacity-50"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
            className="px-gutter-sm py-1 rounded border border-light-outline-variant disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
    </AdminLayout>
  );
};
