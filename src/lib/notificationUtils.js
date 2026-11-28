// Fungsi murni untuk notifikasi, dipakai server (membersihkan URL) dan browser (tampilan).

// Hanya path internal yang boleh dijadikan tujuan klik: "/organizer/events", bukan
// "https://situs-lain", "//situs-lain", atau "/\situs-lain" (browser menganggapnya sama dengan "//").
export function safeInternalUrl(url) {
  if (typeof url !== 'string') return null;
  if (!url.startsWith('/') || url.startsWith('//')) return null;
  if (/[\\\u0000-\u001f\u007f\s]/.test(url)) return null;
  return url;
}

export function formatRelativeTime(iso, now = Date.now()) {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  const seconds = Math.floor((now - time) / 1000);
  if (seconds < 60) return 'baru saja'; // termasuk selisih jam yang sedikit maju
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} hari lalu`;
  return new Date(time).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
}
