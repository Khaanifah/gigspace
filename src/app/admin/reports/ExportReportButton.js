'use client';

import { exportToExcel } from '@/lib/exportExcel';

// Tombol unduh rekap. Data sudah dirakit di server; di sini hanya dijadikan file CSV
// memakai helper yang sama dengan halaman admin lain.
export default function ExportReportButton({ filename, headers, rows }) {
  return (
    <button
      type="button"
      onClick={() => exportToExcel(filename, headers, rows)}
      disabled={rows.length === 0}
      className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl transition shadow-xs cursor-pointer"
    >
      <svg className="w-4 h-4 stroke-current" fill="none" strokeWidth="2.2" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
      </svg>
      <span>Export Excel</span>
    </button>
  );
}
