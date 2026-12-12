import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, KeyRound, Plus, RefreshCw, UserCheck, UserX, X } from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import {
  ApiError,
  createAdminStaffApi,
  listAdminParkingApi,
  listAdminStaffApi,
  resetAdminStaffPasswordApi,
  updateAdminStaffApi,
  type AdminParkingLotDto,
  type AdminStaffDto,
} from '../../services/api';
import { useParking } from '../../store/ParkingContext';

export const AdminStaffManagementPage: React.FC = () => {
  const { adminAuthSession } = useParking();

  const [staffList, setStaffList] = useState<AdminStaffDto[]>([]);
  const [lots, setLots] = useState<AdminParkingLotDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [bannerMsg, setBannerMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create Staff Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newLotId, setNewLotId] = useState('');
  const [newGateName, setNewGateName] = useState('');
  const [modalError, setModalError] = useState('');

  // Edit Assignment Modal
  const [editingStaff, setEditingStaff] = useState<AdminStaffDto | null>(null);
  const [editName, setEditName] = useState('');
  const [editLotId, setEditLotId] = useState('');
  const [editGateName, setEditGateName] = useState('');

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<AdminStaffDto | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');

  // Deactivate Confirmation Modal
  const [deactivateTarget, setDeactivateTarget] = useState<AdminStaffDto | null>(null);

  const loadData = useCallback(async () => {
    if (!adminAuthSession?.token) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const [staffRows, parkingData] = await Promise.all([
        listAdminStaffApi(),
        listAdminParkingApi(),
      ]);
      setStaffList(staffRows);
      setLots(parkingData.lots);
      if (!newLotId && parkingData.lots.length > 0) {
        setNewLotId(parkingData.lots[0].id);
        setNewGateName(parkingData.lots[0].gateName);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Unable to fetch staff list from server.'
      );
    } finally {
      setLoading(false);
    }
  }, [adminAuthSession?.token, newLotId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLotId) {
      setModalError('Please select a parking lot.');
      return;
    }
    setModalError('');
    setBusyId('create');
    try {
      const created = await createAdminStaffApi({
        name: newName.trim(),
        username: newUsername.trim(),
        email: newEmail.trim() || undefined,
        mobileNumber: newMobile.trim(),
        password: newPassword,
        assignedLotId: newLotId,
        assignedGateName: newGateName.trim() || undefined,
      });
      setStaffList((prev) => [...prev, created]);
      setBannerMsg(`Created gate operator ${created.name} (${created.username}).`);
      setCreateOpen(false);
      setNewName('');
      setNewUsername('');
      setNewEmail('');
      setNewMobile('');
      setNewPassword('');
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Failed to create staff account.');
    } finally {
      setBusyId(null);
    }
  };

  const openEditModal = (s: AdminStaffDto) => {
    setEditingStaff(s);
    setEditName(s.name);
    setEditLotId(s.assignedLotId ?? lots[0]?.id ?? '');
    setEditGateName(s.assignedGateName ?? '');
    setModalError('');
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    setModalError('');
    setBusyId(editingStaff.id);
    try {
      const updated = await updateAdminStaffApi(editingStaff.id, {
        name: editName.trim(),
        assignedLotId: editLotId || null,
        assignedGateName: editGateName.trim() || null,
      });
      setStaffList((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setBannerMsg(
        `Updated assignment for ${updated.name}: ${updated.assignedLotCode ?? 'Unassigned'} (${updated.assignedGateName ?? 'No gate'}).`
      );
      setEditingStaff(null);
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Failed to update staff assignment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (target: AdminStaffDto, nextActive: boolean) => {
    setBusyId(target.id);
    setErrorMsg('');
    try {
      const updated = await updateAdminStaffApi(target.id, { isActive: nextActive });
      setStaffList((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setBannerMsg(
        `${updated.name} (${updated.username}) is now ${updated.isActive ? 'ACTIVE' : 'DEACTIVATED'}.`
      );
      setDeactivateTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to update staff status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setModalError('');
    setBusyId(resetTarget.id);
    try {
      await resetAdminStaffPasswordApi(resetTarget.id, resetPasswordVal);
      setBannerMsg(`Password reset completed for ${resetTarget.name} (${resetTarget.username}).`);
      setResetTarget(null);
      setResetPasswordVal('');
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'Failed to reset password.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminLayout
      title="Staff Management"
      headerRight={
        <div className="flex items-center gap-gutter-xs">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low font-body text-label-md text-light-on-surface"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setModalError('');
              if (!newLotId && lots.length > 0) {
                setNewLotId(lots[0].id);
                setNewGateName(lots[0].gateName);
              }
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-gutter-md rounded bg-light-primary text-light-on-primary font-body text-label-md"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Staff</span>
          </button>
        </div>
      }
    >
      {bannerMsg && (
        <div className="rounded-lg bg-success-container text-on-success-container border border-success/40 px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
          <p className="font-body text-label-lg">{bannerMsg}</p>
          <button
            type="button"
            onClick={() => setBannerMsg('')}
            aria-label="Dismiss message"
            className="p-1"
          >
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

      <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant overflow-hidden">
        {loading && staffList.length === 0 ? (
          <div className="p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
            Loading gate operator accounts...
          </div>
        ) : staffList.length === 0 ? (
          <div className="p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant">
            No gate operator accounts found. Create one using &ldquo;Add Staff&rdquo;.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Operator
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Username / Mobile
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Assigned Lot &amp; Gate
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Status
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {staffList.map((staff) => (
                  <tr key={staff.id} className="hover:bg-light-surface-container-low/50">
                    <td className="px-gutter-md py-gutter-sm">
                      <p className="font-body text-title-md text-light-primary">{staff.name}</p>
                      <p className="font-mono text-label-sm text-light-on-surface-variant">
                        {staff.staffCode}
                      </p>
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <p className="font-mono text-label-md text-light-on-surface">
                        {staff.username}
                      </p>
                      <p className="font-mono text-label-sm text-light-on-surface-variant">
                        {staff.mobileNumber}
                      </p>
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      {staff.assignedLotCode ? (
                        <>
                          <p className="font-body text-body-md text-light-on-surface">
                            {staff.assignedLotName} ({staff.assignedLotCode})
                          </p>
                          <p className="font-body text-label-sm text-light-on-surface-variant">
                            {staff.assignedGateName}
                          </p>
                        </>
                      ) : (
                        <span className="font-body text-label-md text-light-error">
                          Unassigned
                        </span>
                      )}
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <span
                        className={`inline-flex px-gutter-sm py-0.5 rounded-full font-body text-label-sm ${
                          staff.isActive
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-error-container text-light-on-error-container'
                        }`}
                      >
                        {staff.isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <button
                          type="button"
                          disabled={busyId === staff.id}
                          onClick={() => openEditModal(staff)}
                          className="px-gutter-sm py-1 rounded border border-light-outline-variant font-body text-label-sm text-light-primary hover:bg-light-surface-container-low"
                        >
                          Assign Gate/Lot
                        </button>
                        <button
                          type="button"
                          disabled={busyId === staff.id}
                          onClick={() => {
                            setResetTarget(staff);
                            setResetPasswordVal('');
                            setModalError('');
                          }}
                          className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded border border-light-outline-variant font-body text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
                        >
                          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reset Password</span>
                        </button>
                        {staff.isActive ? (
                          <button
                            type="button"
                            disabled={busyId === staff.id}
                            onClick={() => setDeactivateTarget(staff)}
                            className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded bg-light-error-container text-light-on-error-container font-body text-label-sm hover:opacity-90"
                          >
                            <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Deactivate</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === staff.id}
                            onClick={() => void handleToggleActive(staff, true)}
                            className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded bg-success-container text-on-success-container font-body text-label-sm hover:opacity-90"
                          >
                            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Activate</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create Staff Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-staff-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/60 p-gutter-md"
        >
          <div className="max-w-md w-full bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h2 id="create-staff-title" className="font-headline text-title-lg text-light-primary">
                Add Gate Operator
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="p-1 text-light-on-surface-variant"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <p className="rounded bg-light-error-container text-light-on-error-container px-gutter-sm py-gutter-xs font-body text-label-md">
                {modalError}
              </p>
            )}

            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md">Full Name</span>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. A. Prasad"
                  className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-body text-label-md">Username</span>
                  <input
                    type="text"
                    required
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="e.g. gate_p1_b"
                    className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-body text-label-md">Mobile Number</span>
                  <input
                    type="text"
                    required
                    value={newMobile}
                    onChange={(e) => setNewMobile(e.target.value)}
                    placeholder="+919848000123"
                    className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest font-mono"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md">Email (optional)</span>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="operator@flowgate.gov.in"
                  className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md">Password (min 8 chars)</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md">Assigned Parking Lot</span>
                <select
                  required
                  value={newLotId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setNewLotId(id);
                    const matched = lots.find((l) => l.id === id);
                    if (matched) setNewGateName(matched.gateName);
                  }}
                  className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest"
                >
                  {lots.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md">Assigned Gate Name</span>
                <input
                  type="text"
                  required
                  value={newGateName}
                  onChange={(e) => setNewGateName(e.target.value)}
                  className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest"
                />
              </label>

              <div className="flex justify-end gap-gutter-sm pt-gutter-sm">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-h-[42px] px-gutter-md rounded border border-light-outline-variant font-body text-label-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === 'create'}
                  className="min-h-[42px] px-gutter-md rounded bg-light-primary text-light-on-primary font-body text-label-md disabled:opacity-60"
                >
                  {busyId === 'create' ? 'Creating...' : 'Create Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Staff Assignment Modal */}
      {editingStaff && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-staff-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/60 p-gutter-md"
        >
          <div className="max-w-md w-full bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h2 id="edit-staff-title" className="font-headline text-title-lg text-light-primary">
                Update Assignment ({editingStaff.username})
              </h2>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                aria-label="Close modal"
                className="p-1 text-light-on-surface-variant"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <p className="rounded bg-light-error-container text-light-on-error-container px-gutter-sm py-gutter-xs font-body text-label-md">
                {modalError}
              </p>
            )}

            <form onSubmit={handleEditSubmit} className="flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md">Operator Name</span>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md">Assigned Parking Lot</span>
                <select
                  value={editLotId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setEditLotId(id);
                    const matched = lots.find((l) => l.id === id);
                    setEditGateName(matched ? matched.gateName : '');
                  }}
                  className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest"
                >
                  <option value="">-- Unassigned --</option>
                  {lots.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code} — {l.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md">Assigned Gate Name</span>
                <input
                  type="text"
                  value={editGateName}
                  onChange={(e) => setEditGateName(e.target.value)}
                  disabled={!editLotId}
                  className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest disabled:opacity-50"
                />
              </label>

              <div className="flex justify-end gap-gutter-sm pt-gutter-sm">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="min-h-[42px] px-gutter-md rounded border border-light-outline-variant font-body text-label-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === editingStaff.id}
                  className="min-h-[42px] px-gutter-md rounded bg-light-primary text-light-on-primary font-body text-label-md disabled:opacity-60"
                >
                  {busyId === editingStaff.id ? 'Saving...' : 'Save Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-pass-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/60 p-gutter-md"
        >
          <div className="max-w-sm w-full bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <h2 id="reset-pass-title" className="font-headline text-title-lg text-light-primary">
              Reset Password ({resetTarget.username})
            </h2>
            {modalError && (
              <p className="rounded bg-light-error-container text-light-on-error-container px-gutter-sm py-gutter-xs font-body text-label-md">
                {modalError}
              </p>
            )}
            <form onSubmit={handleResetPasswordSubmit} className="flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md">New Password (min 8 chars)</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={resetPasswordVal}
                  onChange={(e) => setResetPasswordVal(e.target.value)}
                  className="min-h-[42px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest"
                />
              </label>
              <div className="flex justify-end gap-gutter-sm pt-gutter-sm">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="min-h-[42px] px-gutter-md rounded border border-light-outline-variant font-body text-label-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === resetTarget.id}
                  className="min-h-[42px] px-gutter-md rounded bg-light-primary text-light-on-primary font-body text-label-md disabled:opacity-60"
                >
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Staff Deactivation Modal */}
      {deactivateTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-deactivate-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-inverse-surface/60 p-gutter-md"
        >
          <div className="max-w-sm w-full bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <h2
              id="confirm-deactivate-title"
              className="font-headline text-title-lg text-light-error"
            >
              Confirm Staff Deactivation
            </h2>
            <p className="font-body text-body-md text-light-on-surface">
              Deactivating <strong>{deactivateTarget.name}</strong> ({deactivateTarget.username})
              immediately revokes their ability to sign in or verify QR passes at{' '}
              <strong>{deactivateTarget.assignedGateName ?? 'their gate'}</strong>.
            </p>
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setDeactivateTarget(null)}
                className="min-h-[42px] px-gutter-md rounded border border-light-outline-variant font-body text-label-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deactivateTarget.id}
                onClick={() => void handleToggleActive(deactivateTarget, false)}
                className="min-h-[42px] px-gutter-md rounded bg-light-error text-light-on-error font-body text-label-md disabled:opacity-60"
              >
                Confirm Deactivate
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
};
