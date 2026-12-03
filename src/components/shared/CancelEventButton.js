'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';

const MAX_REASON = 300;
const rupiah = (n) => `Rp${new Intl.NumberFormat('id-ID').format(n)}`;

// Tombol + dialog konfirmasi pembatalan acara. Dipakai EO (daftar acara) dan admin (modal kurasi).
// onCancelled(summary) dipanggil setelah berhasil; tanpa itu halaman dimuat ulang (router.refresh).
export default function CancelEventButton({ eventId, eventTitle, onCancelled, className = '' }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    if (busy) return;
    setOpen(false);
    setError('');
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) {
        setOpen(false);
        setError('');
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy]);

  const canSubmit = reason.trim().length >= 3 && understood && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/organizer/events/${eventId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.message || 'Gagal membatalkan acara.');

      setOpen(false);
      setReason('');
      setUnderstood(false);
      if (onCancelled) onCancelled(json.data.summary);
      else router.refresh();
    } catch (err) {
      setError(err.message || 'Gagal membatalkan acara.');
    } finally {
      setBusy(false);
    }
  };

  const dialog = (
    <div
      onClick={(e) => {
        e.stopPropagation();
        close();
      }}
      className="fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-event-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-rose-100 p-6 space-y-4 text-left"
      >
        <div className="space-y-1">
          <h3 id="cancel-event-title" className="text-lg font-extrabold text-rose-600">
            Batalkan acara?
          </h3>
          <p className="text-xs font-semibold text-gray-600 break-words">{eventTitle}</p>
        </div>

        <ul className="text-xs text-gray-600 space-y-1.5 list-disc pl-4 bg-rose-50 border border-rose-100 rounded-xl py-3 pr-3">
          <li>Penjualan tiket ditutup dan semua tiket yang belum dipakai dibatalkan.</li>
          <li>Pesanan yang belum dibayar ikut dibatalkan.</li>
          <li>Pesanan yang sudah lunas masuk daftar refund; admin akan menghubungi pembeli.</li>
          <li>Semua pembeli menerima notifikasi beserta alasan pembatalan.</li>
          <li className="font-bold text-rose-600">Tindakan ini tidak bisa dibatalkan.</li>
        </ul>

        <div className="space-y-1.5">
          <label htmlFor="cancel-reason" className="block text-xs font-bold text-gray-700">
            Alasan pembatalan (dibaca pembeli)
          </label>
          <textarea
            id="cancel-reason"
            rows={3}
            maxLength={MAX_REASON}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Contoh: Artis utama berhalangan hadir karena sakit."
            className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-300"
          />
          <p className="text-[11px] text-gray-400 text-right">
            {reason.length}/{MAX_REASON}
          </p>
        </div>

        <label className="flex items-start gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={understood}
            onChange={(e) => setUnderstood(e.target.checked)}
            className="mt-0.5 accent-rose-600"
          />
          <span>Saya mengerti bahwa pembatalan ini permanen dan akan memengaruhi semua pembeli.</span>
        </label>

        {error && (
          <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="bg-gray-100 hover:bg-gray-200 disabled:opacity-60 text-gray-700 text-xs font-bold px-5 py-2.5 rounded-lg transition cursor-pointer"
          >
            Kembali
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            className="bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold px-5 py-2.5 rounded-lg transition cursor-pointer"
          >
            {busy ? 'Membatalkan...' : 'Ya, batalkan acara'}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={
          className ||
          'bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-extrabold px-3 py-1.5 rounded-lg transition cursor-pointer'
        }
      >
        Batalkan Acara
      </button>
      {open && typeof document !== 'undefined' && createPortal(dialog, document.body)}
    </>
  );
}

// Ringkasan hasil pembatalan untuk pesan sukses di halaman pemanggil.
export function describeCancelSummary(summary) {
  if (!summary) return 'Acara dibatalkan.';
  const parts = [`"${summary.title}" dibatalkan`];
  if (summary.refunds > 0) parts.push(`${summary.refunds} pesanan perlu refund (${rupiah(summary.refundTotal)})`);
  if (summary.cancelledPendingOrders > 0) parts.push(`${summary.cancelledPendingOrders} pesanan belum bayar dibatalkan`);
  return `${parts.join('. ')}.`;
}
