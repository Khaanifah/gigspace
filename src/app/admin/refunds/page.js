'use client';

import { useState, useEffect } from 'react';
import { useApiData } from '@/lib/useApiData';
import { EmptyState, ErrorState, StatusAlert } from '@/components/shared/UIStates';

const PAGE_SIZE = 20;

const TABS = [
  { key: 'Semua', status: '', label: 'Semua' },
  { key: 'Menunggu', status: 'pending', label: 'Menunggu' },
  { key: 'Selesai', status: 'completed', label: 'Selesai' },
];

const TZ = 'Asia/Jakarta';
const dateTimeLabel = (iso) =>
  new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ });

const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 })
    .format(amount || 0)
    .replace('IDR', 'Rp');

// 0812... -> https://wa.me/62812...  (hanya angka, jadi aman dijadikan tautan)
function waLink(number) {
  const digits = String(number || '').replace(/\D/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits.startsWith('0') ? `62${digits.slice(1)}` : digits}`;
}

export default function AdminRefundsPage() {
  const [activeTab, setActiveTab] = useState('Menunggu');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [actionError, setActionError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Pencarian dikirim ke server setelah pengguna berhenti mengetik
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const status = TABS.find((t) => t.key === activeTab)?.status ?? '';

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (status) params.set('status', status);
  if (debouncedSearch) params.set('q', debouncedSearch);
  const { data, error, isLoading, reload } = useApiData(`/api/admin/refunds?${params.toString()}`);

  const items = data?.items ?? [];
  const pagination = data?.pagination;
  const summary = data?.summary ?? { pending: 0, completed: 0, pendingAmount: 0 };

  const openDetail = (item) => {
    setSelected(item);
    setNote('');
    setConfirmed(false);
    setActionError('');
  };

  const closeDetail = () => {
    if (isProcessing) return;
    setSelected(null);
    setActionError('');
  };

  const handleComplete = async () => {
    if (!selected || !confirmed) return;
    setIsProcessing(true);
    setActionError('');
    try {
      const res = await fetch(`/api/admin/refunds/${selected.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(note.trim() ? { note: note.trim() } : {}),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.message || 'Gagal menandai refund.');

      setFeedback(`Refund ${selected.orderCode} (${formatRupiah(selected.amount)}) ditandai selesai. Pembeli mendapat notifikasi.`);
      setTimeout(() => setFeedback(''), 6000);
      setSelected(null);
      reload();
    } catch (err) {
      setActionError(err.message || 'Gagal menandai refund.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xs space-y-8 min-h-[calc(100vh-8rem)]">
      <div className="space-y-1">
        <h2 className="text-xl sm:text-2xl font-extrabold text-[#FF2E9A]">Refund</h2>
        <p className="text-xs text-gray-500">
          Pengembalian dana untuk acara yang dibatalkan. Aplikasi hanya mencatat: transfer dilakukan manual, lalu tandai selesai.
        </p>
      </div>

      {feedback && <StatusAlert type="success" message={feedback} />}

      {/* Ringkasan */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="border border-[#FF2E9A]/60 rounded-2xl px-6 py-5 flex items-center justify-between">
          <span className="text-sm font-bold text-[#FF2E9A]">Menunggu</span>
          <span className="text-3xl font-black text-[#FF2E9A]">{summary.pending}</span>
        </div>
        <div className="border border-[#FF2E9A]/60 rounded-2xl px-6 py-5 flex items-center justify-between">
          <span className="text-sm font-bold text-[#FF2E9A]">Dana belum dikembalikan</span>
          <span className="text-xl font-black text-[#FF2E9A]">{formatRupiah(summary.pendingAmount)}</span>
        </div>
        <div className="border border-[#FF2E9A]/60 rounded-2xl px-6 py-5 flex items-center justify-between">
          <span className="text-sm font-bold text-[#FF2E9A]">Selesai</span>
          <span className="text-3xl font-black text-[#FF2E9A]">{summary.completed}</span>
        </div>
      </div>

      {/* Tab & pencarian */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-stretch bg-[#FFE4F2] border-b-2 border-[#FF2E9A]">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveTab(tab.key);
                setPage(1);
              }}
              className={`px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                activeTab === tab.key ? 'bg-[#FFB8DE] text-[#FF2E9A]' : 'text-[#FF2E9A]/85 hover:bg-[#FFD1E8]/60'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="cari kode pesanan, nama, atau email"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full lg:w-72 bg-[#FFE4F2] text-xs font-medium text-[#FF2E9A] placeholder-[#FF2E9A]/50 rounded-full px-4 py-2 focus:outline-none focus:ring-2 focus:ring-[#FF2E9A]/40"
        />
      </div>

      {/* Tabel */}
      {isLoading ? (
        <div className="space-y-2.5 animate-pulse" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-14 bg-pink-100/60 rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Tidak ada refund"
          description={status === 'pending' ? 'Tidak ada pengembalian dana yang menunggu. Semua beres.' : 'Belum ada refund yang sesuai filter atau pencarian.'}
        />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="text-xs font-extrabold text-[#FF2E9A] border-b border-pink-100">
                  <th className="py-3 px-3">Pesanan</th>
                  <th className="py-3 px-3">Pembeli</th>
                  <th className="py-3 px-3">Jumlah</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pink-100/80 text-xs">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-[#FFF9FC] transition">
                    <td className="py-4 px-3">
                      <p className="font-mono font-bold text-[#FF2E9A]">{item.orderCode}</p>
                      <p className="text-[11px] text-gray-500 mt-0.5">{item.eventTitle}</p>
                    </td>
                    <td className="py-4 px-3">
                      <p className="font-extrabold text-[#1C1C1C]">{item.buyerName}</p>
                      <p className="text-[11px] text-gray-500">{item.buyerEmail}</p>
                      {waLink(item.buyerWhatsapp) && (
                        <a
                          href={waLink(item.buyerWhatsapp)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-bold text-emerald-600 hover:underline"
                        >
                          WhatsApp {item.buyerWhatsapp}
                        </a>
                      )}
                    </td>
                    <td className="py-4 px-3 font-extrabold text-[#1C1C1C]">{formatRupiah(item.amount)}</td>
                    <td className="py-4 px-3">
                      {item.status === 'completed' ? (
                        <div>
                          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-extrabold border bg-emerald-100 text-emerald-700 border-emerald-200">
                            Selesai
                          </span>
                          <p className="text-[11px] text-gray-500 mt-1">{dateTimeLabel(item.completedAt)}</p>
                        </div>
                      ) : (
                        <span className="inline-block px-3 py-1 rounded-full text-[11px] font-extrabold border bg-amber-100 text-amber-800 border-amber-200">
                          Menunggu
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => openDetail(item)}
                        className="bg-[#FFF0F6] hover:bg-[#FFE4F2] text-[#FF2E9A] border border-pink-200 text-[11px] font-extrabold px-3 py-1.5 rounded-lg transition cursor-pointer"
                      >
                        {item.status === 'pending' ? 'Proses' : 'Detail'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination && pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs font-semibold text-gray-500">
                Halaman {pagination.page} dari {pagination.totalPages} ({pagination.total} refund)
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3.5 py-1.5 rounded-lg bg-[#FFF0F6] hover:bg-[#FFE4F2] disabled:opacity-40 disabled:cursor-not-allowed text-[#FF2E9A] text-xs font-extrabold transition cursor-pointer"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3.5 py-1.5 rounded-lg bg-[#FFF0F6] hover:bg-[#FFE4F2] disabled:opacity-40 disabled:cursor-not-allowed text-[#FF2E9A] text-xs font-extrabold transition cursor-pointer"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Dialog proses refund */}
      {selected && (
        <div onClick={closeDetail} className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-pink-100 p-6 space-y-4"
          >
            <div className="space-y-0.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF2E9A]/70">Refund {selected.orderCode}</p>
              <h3 className="text-2xl font-black text-[#1C1C1C]">{formatRupiah(selected.amount)}</h3>
              <p className="text-xs font-semibold text-gray-600">{selected.eventTitle}</p>
            </div>

            <div className="text-xs bg-[#FFF9FC] border border-pink-100 rounded-xl p-4 space-y-1.5">
              <p className="font-extrabold text-[#1C1C1C]">{selected.buyerName}</p>
              <p className="text-gray-600">{selected.buyerEmail}</p>
              {waLink(selected.buyerWhatsapp) && (
                <a
                  href={waLink(selected.buyerWhatsapp)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block font-bold text-emerald-600 hover:underline"
                >
                  Hubungi via WhatsApp ({selected.buyerWhatsapp})
                </a>
              )}
              {selected.paymentMethod && <p className="text-gray-500">Dibayar via {selected.paymentMethod}</p>}
            </div>

            {selected.note && (
              <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {selected.note}
              </p>
            )}

            {selected.status === 'completed' ? (
              <div className="space-y-3">
                <StatusAlert type="success" message={`Sudah dikembalikan pada ${dateTimeLabel(selected.completedAt)}.`} />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={closeDetail}
                    className="bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold px-5 py-2.5 rounded-lg transition cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="refund-note" className="block text-xs font-bold text-gray-700">
                    Catatan (opsional)
                  </label>
                  <textarea
                    id="refund-note"
                    rows={2}
                    maxLength={300}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Contoh: Transfer BCA 28 Nov, bukti dikirim via WhatsApp."
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#FF2E9A]/35"
                  />
                </div>

                <label className="flex items-start gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="mt-0.5 accent-[#FF2E9A]"
                  />
                  <span>Saya sudah mentransfer dana ini ke pembeli.</span>
                </label>

                {actionError && <StatusAlert type="error" message={actionError} />}

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={closeDetail}
                    disabled={isProcessing}
                    className="bg-gray-100 hover:bg-gray-200 disabled:opacity-60 text-gray-700 text-xs font-bold px-5 py-2.5 rounded-lg transition cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleComplete}
                    disabled={!confirmed || isProcessing}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold px-5 py-2.5 rounded-lg transition cursor-pointer"
                  >
                    {isProcessing ? 'Memproses...' : 'Tandai sudah dikembalikan'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
