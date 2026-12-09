import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Facility, Medicine, RedistributionProposal } from '../types/supply';

interface TransferModalProps {
  isOpen: boolean;
  facilities: Facility[];
  medicines: Medicine[];
  initialProposal: RedistributionProposal | null;
  onClose: () => void;
  onSubmit: (params: {
    proposalId?: string;
    fromFacilityId: string;
    toFacilityId: string;
    medicineId: string;
    quantity: number;
    donorBatchId?: string;
    estimatedSavingsUsd: number;
    notes: string;
  }) => void;
}

export const TransferModal: React.FC<TransferModalProps> = ({
  isOpen,
  facilities,
  medicines,
  initialProposal,
  onClose,
  onSubmit,
}) => {
  const [medicineId, setMedicineId] = useState(medicines[0]?.id ?? '');
  const [fromFacilityId, setFromFacilityId] = useState(facilities[1]?.id ?? facilities[0]?.id ?? '');
  const [toFacilityId, setToFacilityId] = useState(facilities[0]?.id ?? '');
  const [quantity, setQuantity] = useState('25');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const quantityInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    const timer = window.setTimeout(() => quantityInputRef.current?.focus(), 0);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(timer);
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (initialProposal) {
      setMedicineId(initialProposal.medicineId);
      setFromFacilityId(initialProposal.fromFacilityId);
      setToFacilityId(initialProposal.toFacilityId);
      setQuantity(String(initialProposal.recommendedQty));
      setNotes(
        `Authorized from proposal (${initialProposal.priority}) · Saves ${initialProposal.unitsSavedFromExpiry} units from expiry`
      );
      setError(null);
    } else if (isOpen) {
      setMedicineId(medicines[0]?.id ?? '');
      setFromFacilityId(facilities[1]?.id ?? facilities[0]?.id ?? '');
      setToFacilityId(facilities[0]?.id ?? '');
      setQuantity('20');
      setNotes('Manual inter-facility stock balancing transfer');
      setError(null);
    }
  }, [initialProposal, isOpen, medicines, facilities]);

  if (!isOpen) return null;

  const selectedMedicine = medicines.find((m) => m.id === medicineId);
  const recipientFacility = facilities.find((f) => f.id === toFacilityId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedQty = Math.round(Number(quantity));
    if (!medicineId || !fromFacilityId || !toFacilityId) {
      setError('Select medicine, source facility, and receiving facility.');
      return;
    }
    if (fromFacilityId === toFacilityId) {
      setError('Source and receiving facilities must be different.');
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setError('Enter a transfer quantity greater than zero.');
      return;
    }
    if (selectedMedicine?.coldChainRequired && recipientFacility && !recipientFacility.coldChainCertified) {
      setError(
        `${recipientFacility.name} is not certified for 2–8°C cold-chain storage required by ${selectedMedicine.name}.`
      );
      return;
    }

    onSubmit({
      proposalId: initialProposal?.id,
      fromFacilityId,
      toFacilityId,
      medicineId,
      quantity: parsedQty,
      donorBatchId: initialProposal?.donorBatchId,
      estimatedSavingsUsd: initialProposal?.estimatedSavingsUsd ?? 0,
      notes: notes.trim() || 'Authorized inter-facility transfer',
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transfer-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="bg-white border border-slate-200 rounded-lg w-full max-w-lg overflow-hidden shadow-lg"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 id="transfer-modal-title" className="text-base font-semibold text-slate-900">
            {initialProposal ? 'Review & Customize Transfer Proposal' : 'New Transfer Proposal'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close transfer modal"
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div
              id="transfer-modal-error"
              role="alert"
              className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="modal-medicine" className="block text-xs font-medium text-slate-700 mb-1">
              Essential Medicine
            </label>
            <select
              id="modal-medicine"
              value={medicineId}
              onChange={(e) => setMedicineId(e.target.value)}
              disabled={Boolean(initialProposal)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 disabled:opacity-70"
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.unit}) {m.coldChainRequired ? '· 2–8°C Cold Chain' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="modal-from" className="block text-xs font-medium text-slate-700 mb-1">
                Donor Facility (Source)
              </label>
              <select
                id="modal-from"
                value={fromFacilityId}
                onChange={(e) => setFromFacilityId(e.target.value)}
                disabled={Boolean(initialProposal)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 disabled:opacity-70"
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="modal-to" className="block text-xs font-medium text-slate-700 mb-1">
                Recipient Facility (Destination)
              </label>
              <select
                id="modal-to"
                value={toFacilityId}
                onChange={(e) => setToFacilityId(e.target.value)}
                disabled={Boolean(initialProposal)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 disabled:opacity-70"
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} {f.coldChainCertified ? '' : '(No Cold-Chain)'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="modal-qty" className="block text-xs font-medium text-slate-700 mb-1">
              Transfer Quantity ({selectedMedicine?.unit ?? 'units'})
            </label>
            <input
              ref={quantityInputRef}
              id="modal-qty"
              type="number"
              min={1}
              aria-describedby={error ? 'transfer-modal-error' : undefined}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="modal-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Authorization Notes
            </label>
            <input
              id="modal-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 cursor-pointer"
            >
              Authorize & Dispatch
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
