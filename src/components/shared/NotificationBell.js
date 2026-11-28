'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { formatRelativeTime, safeInternalUrl } from '@/lib/notificationUtils';

const POLL_MS = 60_000;

// tone="dark" untuk header gelap (Navbar publik), "light" untuk header putih (admin & EO).
export default function NotificationBell({ tone = 'light' }) {
  const router = useRouter();
  // status: loading | ok | error | guest (belum login: lonceng disembunyikan dan polling berhenti)
  const [state, setState] = useState({ status: 'loading', items: [], unreadCount: 0 });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef(null);
  const guestRef = useRef(false);

  const load = useCallback(async () => {
    if (guestRef.current) return;
    try {
      const res = await fetch('/api/notifications?pageSize=15', { cache: 'no-store' });
      if (res.status === 401 || res.status === 403) {
        guestRef.current = true;
        setState({ status: 'guest', items: [], unreadCount: 0 });
        return;
      }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        // Data lama tetap ditampilkan bila sebelumnya sudah berhasil: gagal sesaat tidak mengosongkan daftar
        setState((s) => (s.status === 'ok' ? s : { ...s, status: 'error' }));
        return;
      }
      setState({ status: 'ok', items: json.data.items, unreadCount: json.data.unreadCount });
    } catch {
      setState((s) => (s.status === 'ok' ? s : { ...s, status: 'error' }));
    }
  }, []);

  // Muat saat tampil, lalu periksa tiap menit selama tab terlihat, dan saat tab kembali aktif.
  useEffect(() => {
    load();
    const visible = () => document.visibilityState === 'visible';
    const timer = setInterval(() => {
      if (visible()) load();
    }, POLL_MS);
    const onVisibility = () => {
      if (visible()) load();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [load]);

  // Tutup panel saat klik di luar atau menekan Escape
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const postRead = async (body) => {
    try {
      await fetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      // gagal sesaat: polling berikutnya menyelaraskan tampilan dengan server
    }
  };

  const handleToggle = () => {
    setOpen((prev) => !prev);
    if (!open) load(); // segarkan saat dibuka
  };

  const handleItemClick = (item) => {
    setOpen(false);
    if (!item.isRead) {
      setState((s) => ({
        ...s,
        items: s.items.map((i) => (i.id === item.id ? { ...i, isRead: true } : i)),
        unreadCount: Math.max(0, s.unreadCount - 1),
      }));
      postRead({ ids: [item.id] });
    }
    const target = safeInternalUrl(item.url);
    if (target) router.push(target);
  };

  const handleMarkAll = async () => {
    if (busy || state.unreadCount === 0) return;
    setBusy(true);
    setState((s) => ({ ...s, items: s.items.map((i) => ({ ...i, isRead: true })), unreadCount: 0 }));
    await postRead({ all: true });
    await load();
    setBusy(false);
  };

  if (state.status === 'guest') return null;

  const { items, unreadCount } = state;
  const badge = unreadCount > 9 ? '9+' : String(unreadCount);
  const buttonTone =
    tone === 'dark'
      ? 'text-gray-300 hover:text-white hover:bg-white/10'
      : 'text-gray-600 hover:text-[#FF2E9A] hover:bg-[#FFF0F6]';

  return (
    <div className="relative flex-shrink-0" ref={rootRef}>
      <button
        type="button"
        onClick={handleToggle}
        aria-label={unreadCount > 0 ? `Notifikasi, ${unreadCount} belum dibaca` : 'Notifikasi'}
        aria-expanded={open}
        aria-haspopup="true"
        className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2E9A]/60 ${buttonTone}`}
      >
        <svg className="w-5 h-5 stroke-current" fill="none" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF2E9A] text-white text-[10px] font-bold leading-none flex items-center justify-center">
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto top-16 sm:top-auto sm:right-0 sm:mt-2.5 sm:w-96 bg-white text-[#1C1C1C] rounded-2xl shadow-xl border border-pink-100 z-50 overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-pink-100">
            <p className="text-sm font-extrabold">Notifikasi</p>
            <button
              type="button"
              onClick={handleMarkAll}
              disabled={busy || unreadCount === 0}
              className="text-[11px] font-bold text-[#FF2E9A] hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed cursor-pointer"
            >
              Tandai semua dibaca
            </button>
          </div>

          <div className="max-h-[70vh] sm:max-h-96 overflow-y-auto">
            {state.status === 'error' && items.length === 0 ? (
              <div className="px-4 py-8 text-center space-y-2">
                <p className="text-xs font-semibold text-gray-500">Notifikasi gagal dimuat.</p>
                <button
                  type="button"
                  onClick={load}
                  className="text-xs font-extrabold text-[#FF2E9A] hover:underline cursor-pointer"
                >
                  Coba lagi
                </button>
              </div>
            ) : state.status === 'loading' ? (
              <p className="px-4 py-8 text-center text-xs font-semibold text-gray-400">Memuat...</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs font-semibold text-gray-400">Belum ada notifikasi.</p>
            ) : (
              <ul className="divide-y divide-pink-50">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleItemClick(item)}
                      className={`w-full text-left px-4 py-3 flex gap-3 hover:bg-[#FFF9FC] transition cursor-pointer ${
                        item.isRead ? '' : 'bg-[#FFF9FC]'
                      }`}
                    >
                      <span
                        className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${
                          item.isRead ? 'bg-transparent' : 'bg-[#FF2E9A]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-extrabold text-[#1C1C1C]">{item.title}</span>
                        <span className="block text-xs text-gray-600 mt-0.5 break-words">{item.body}</span>
                        <span className="block text-[11px] text-gray-400 mt-1">{formatRelativeTime(item.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
