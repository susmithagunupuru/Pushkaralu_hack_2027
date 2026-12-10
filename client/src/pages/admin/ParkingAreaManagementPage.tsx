import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { AdminLayout } from '../../components/AdminLayout';
import { useParking } from '../../store/ParkingContext';
import type { ParkingArea, SlotStatus, VehicleType } from '../../types/parking';

const ALL_VEHICLE_TYPES: VehicleType[] = ['Car', 'Two Wheeler', 'SUV', 'Van', 'Bus', 'Other'];

export const ParkingAreaManagementPage: React.FC = () => {
  const { state, upsertParkingArea, toggleSlotStatus } = useParking();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState(state.parkingAreas[0]?.id ?? 'P1');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [formName, setFormName] = useState('');
  const [formCapacity, setFormCapacity] = useState(800);
  const [formGhat, setFormGhat] = useState('Pushkar Ghat');
  const [formStaff, setFormStaff] = useState(12);
  const [formShift, setFormShift] = useState('Shift A');
  const [formStatus, setFormStatus] = useState<ParkingArea['status']>('Operational');
  const [formVehicleTypes, setFormVehicleTypes] = useState<VehicleType[]>(['Car', 'SUV']);

  const q = searchQuery.trim().toLowerCase();
  const filteredAreas = state.parkingAreas.filter(
    (a) =>
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.associatedGhat.toLowerCase().includes(q) ||
      a.id.toLowerCase().includes(q)
  );

  const selectedZone =
    state.parkingAreas.find((a) => a.id === selectedZoneId) ?? state.parkingAreas[0];

  const openAddModal = () => {
    setEditingId(undefined);
    setFormName('');
    setFormCapacity(600);
    setFormGhat('Pushkar Ghat');
    setFormStaff(10);
    setFormShift('Shift A');
    setFormStatus('Operational');
    setFormVehicleTypes(['Car', 'SUV', 'Two Wheeler']);
    setModalOpen(true);
  };

  const openEditModal = (area: ParkingArea) => {
    setEditingId(area.id);
    setFormName(area.name);
    setFormCapacity(area.capacity);
    setFormGhat(area.associatedGhat);
    setFormStaff(area.staffCount);
    setFormShift(area.shift);
    setFormStatus(area.status);
    setFormVehicleTypes(area.vehicleTypes);
    setModalOpen(true);
  };

  const toggleVehicleType = (vt: VehicleType) => {
    setFormVehicleTypes((prev) =>
      prev.includes(vt) ? prev.filter((item) => item !== vt) : [...prev, vt]
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    upsertParkingArea({
      id: editingId,
      name: formName.trim(),
      associatedGhat: formGhat,
      capacity: Number(formCapacity) || 500,
      vehicleTypes: formVehicleTypes,
      staffCount: Number(formStaff) || 10,
      shift: formShift,
      status: formStatus,
    });
    setModalOpen(false);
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
    <AdminLayout
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Filter parking areas..."
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-md text-light-primary">
            Parking Area Management
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Configure capacity, vehicle restrictions, associated ghats, and staff assignments.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg shadow-sm hover:opacity-90"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add Parking Area</span>
        </button>
      </div>

      {/* Parking Areas Table */}
      <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Parking Area
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Associated Ghat
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Vehicle Types
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Capacity
                </th>
                <th className="px-gutter-md py-gutter-sm font-body text-label-md text-light-on-surface-variant">
                  Assigned Staff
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
              {filteredAreas.map((area) => {
                const free = Math.max(
                  0,
                  area.capacity - area.occupied - area.reserved - area.disabledCount
                );
                return (
                  <tr
                    key={area.id}
                    className={`hover:bg-light-surface-container-low/50 ${
                      selectedZoneId === area.id ? 'bg-light-primary-container/20' : ''
                    }`}
                  >
                    <td className="px-gutter-md py-gutter-sm">
                      <button
                        type="button"
                        onClick={() => setSelectedZoneId(area.id)}
                        className="font-body text-title-md text-light-primary hover:underline text-left"
                      >
                        {area.name}
                      </button>
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md">
                      {area.associatedGhat}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-label-md">
                      {area.vehicleTypes.join(', ')}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums">
                      {area.capacity.toLocaleString()} ({free.toLocaleString()} free)
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-md">
                      {area.staffCount} Staff ({area.shift})
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <span
                        className={`px-gutter-sm py-gutter-xs rounded-full font-body text-label-sm ${
                          area.status === 'Operational'
                            ? 'bg-success-container text-on-success-container'
                            : area.status === 'Near Full'
                              ? 'bg-warning-container text-on-warning-container'
                              : area.status === 'Full'
                                ? 'bg-light-error-container text-light-on-error-container'
                                : 'bg-disabled-slot-container text-on-disabled-slot-container'
                        }`}
                      >
                        {area.status}
                      </span>
                    </td>
                    <td className="px-gutter-md py-gutter-sm flex items-center gap-gutter-sm">
                      <button
                        type="button"
                        onClick={() => openEditModal(area)}
                        className="font-body text-label-md text-light-secondary hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedZoneId(area.id)}
                        className="font-body text-label-md text-light-primary hover:underline"
                      >
                        Slots
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Detailed Parking Area Visual Slot Grid */}
      <section
        id="slot-grid-section"
        className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-light-primary">
                Zone Detail: {selectedZone.name} — Slot Matrix
              </h2>
              <select
                aria-label="Select Zone for Matrix"
                value={selectedZone.id}
                onChange={(e) => setSelectedZoneId(e.target.value)}
                className="min-h-[36px] px-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low font-body text-label-md"
              >
                {state.parkingAreas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant mt-1">
              Click any slot to toggle maintenance/disabled status or free an occupied/reserved
              bay.
            </p>
          </div>
          <div className="flex items-center gap-gutter-md font-body text-label-sm">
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

        <div className="grid grid-cols-5 sm:grid-cols-10 gap-gutter-sm">
          {selectedZone.slots.map((slot) => (
            <button
              key={slot.id}
              type="button"
              onClick={() => toggleSlotStatus(selectedZone.id, slot.id)}
              title={`${slot.id} (${slot.vehicleType}) — ${slot.status}`}
              className={`p-gutter-sm rounded border text-center font-mono text-mono-md transition-transform hover:scale-105 ${slotCardClass(
                slot.status
              )}`}
            >
              {slot.code}
            </button>
          ))}
        </div>
      </section>

      {/* Add / Edit Parking Area Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-light-inverse-surface/60 flex items-center justify-center p-gutter-md">
          <div className="bg-light-surface-container-lowest rounded-xl border border-light-outline-variant p-gutter-lg max-w-lg w-full shadow-xl flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <h3 className="font-headline text-title-lg text-light-primary">
                {editingId ? 'Edit Parking Area' : 'Add New Parking Area'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-light-surface-container-low"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSave} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-md">Parking Area Name</span>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Godavari Bund Sector C"
                  className="min-h-[44px] px-gutter-md rounded border border-light-outline-variant"
                />
              </label>

              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-md">Total Capacity</span>
                  <input
                    type="number"
                    min={50}
                    max={5000}
                    required
                    value={formCapacity}
                    onChange={(e) => setFormCapacity(Number(e.target.value))}
                    className="min-h-[44px] px-gutter-md rounded border border-light-outline-variant"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-md">Associated Ghat</span>
                  <select
                    value={formGhat}
                    onChange={(e) => setFormGhat(e.target.value)}
                    className="min-h-[44px] px-gutter-md rounded border border-light-outline-variant"
                  >
                    {state.ghats.map((g) => (
                      <option key={g.id} value={g.name}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-gutter-sm">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-md">Assigned Staff</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={formStaff}
                    onChange={(e) => setFormStaff(Number(e.target.value))}
                    className="min-h-[44px] px-gutter-md rounded border border-light-outline-variant"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-md">Shift</span>
                  <select
                    value={formShift}
                    onChange={(e) => setFormShift(e.target.value)}
                    className="min-h-[44px] px-gutter-md rounded border border-light-outline-variant"
                  >
                    <option value="Shift A">Shift A</option>
                    <option value="Shift B">Shift B</option>
                    <option value="Shift C">Shift C</option>
                  </select>
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-md">Status</span>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as ParkingArea['status'])}
                    className="min-h-[44px] px-gutter-md rounded border border-light-outline-variant"
                  >
                    <option value="Operational">Operational</option>
                    <option value="Near Full">Near Full</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-body text-label-md">Allowed Vehicle Types</span>
                <div className="flex flex-wrap gap-gutter-xs">
                  {ALL_VEHICLE_TYPES.map((vt) => {
                    const active = formVehicleTypes.includes(vt);
                    return (
                      <button
                        key={vt}
                        type="button"
                        onClick={() => toggleVehicleType(vt)}
                        className={`px-gutter-sm py-gutter-xs rounded border font-body text-label-sm ${
                          active
                            ? 'bg-light-primary text-light-on-primary border-light-primary'
                            : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant'
                        }`}
                      >
                        {vt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-gutter-sm pt-gutter-sm">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-gutter-lg rounded border border-light-outline-variant font-body text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-gutter-lg rounded bg-light-primary text-light-on-primary font-body text-label-lg"
                >
                  Save Zone
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
};
