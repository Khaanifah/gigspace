import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/server/auth/session';
import { currentYearJakarta, getSalesReport, listReportYears } from '@/server/admin/reports';
import ExportReportButton from './ExportReportButton';

function formatRupiah(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  })
    .format(Number(amount) || 0)
    .replace('IDR', 'Rp');
}

function formatDate(value) {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value));
}

// Judul acara dibuat oleh EO (tidak dipercaya). Sel yang diawali = + - @ bisa dijalankan
// sebagai rumus saat file dibuka di Excel, jadi diberi tanda petik di depannya.
function safeCell(value) {
  return typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

const EXPORT_HEADERS = [
  'Tahun',
  'Acara',
  'Tanggal Acara',
  'Lokasi',
  'Penyelenggara',
  'Jenis Tiket',
  'Tiket Terjual (Pengunjung)',
  'Pendapatan (IDR)',
];

function buildExportRows(report) {
  const rows = [];
  for (const ev of report.events) {
    const base = [report.year, safeCell(ev.title), formatDate(ev.startsAt), safeCell(ev.venueName), safeCell(ev.organizerName)];
    for (const t of ev.tickets) {
      rows.push([...base, safeCell(t.name), t.sold, t.revenue]);
    }
    rows.push([...base, 'SUBTOTAL ACARA', ev.sold, ev.revenue]);
  }
  if (report.events.length > 0) {
    rows.push([report.year, `TOTAL TAHUN ${report.year}`, '', '', '', '', report.totals.sold, report.totals.revenue]);
  }
  return rows;
}

export default async function AdminReportsPage({ searchParams }) {
  // Jangan hanya mengandalkan layout: data laporan dijaga di sini juga.
  const user = await getSessionUser();
  if (!user) redirect('/auth');
  if (user.role !== 'ADMIN') redirect('/');

  const resolved = await searchParams;
  const requested = Number.parseInt(String(resolved?.year ?? ''), 10);

  const availableYears = await listReportYears();
  const thisYear = currentYearJakarta();
  const years = availableYears.length > 0 ? availableYears : [thisYear];

  const year =
    Number.isInteger(requested) && requested >= 2000 && requested <= 2100
      ? requested
      : years.includes(thisYear)
        ? thisYear
        : years[0];

  const report = await getSalesReport(year);
  const { totals } = report;
  const exportRows = buildExportRows(report);

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xs space-y-8 min-h-[calc(100vh-8rem)]">
      {/* Judul & tombol export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#FF2E9A]">Rekap Penjualan</h2>
          <p className="text-xs text-gray-500 mt-1">
            Rekap per acara dan per jenis tiket. Dibagikan ke EO oleh admin.
          </p>
        </div>
        <ExportReportButton
          filename={`Gigspace_Rekap_Penjualan_${year}`}
          headers={EXPORT_HEADERS}
          rows={exportRows}
        />
      </div>

      {/* Pilih tahun */}
      <div className="flex flex-wrap gap-2">
        {years.map((y) => (
          <Link
            key={y}
            href={`/admin/reports?year=${y}`}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
              y === year
                ? 'bg-[#FF2E9A] text-white'
                : 'bg-[#FFF0F6] text-[#FF2E9A] hover:bg-[#FFE4F2]'
            }`}
          >
            {y}
          </Link>
        ))}
      </div>

      {/* Ringkasan setahun */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="border border-[#FF2E9A]/60 rounded-2xl px-6 py-5 space-y-1">
          <span className="block text-sm font-bold text-[#FF2E9A]">Pendapatan {year}</span>
          <span className="block text-2xl sm:text-3xl font-black text-[#FF2E9A]">
            {formatRupiah(totals.revenue)}
          </span>
        </div>
        <div className="border border-[#FF2E9A]/60 rounded-2xl px-6 py-5 space-y-1">
          <span className="block text-sm font-bold text-[#FF2E9A]">Tiket Terjual (Pengunjung)</span>
          <span className="block text-2xl sm:text-3xl font-black text-[#FF2E9A]">{totals.sold}</span>
        </div>
        <div className="border border-[#FF2E9A]/60 rounded-2xl px-6 py-5 space-y-1">
          <span className="block text-sm font-bold text-[#FF2E9A]">Jumlah Acara</span>
          <span className="block text-2xl sm:text-3xl font-black text-[#FF2E9A]">{totals.eventCount}</span>
        </div>
      </div>

      {/* Tabel per acara */}
      {report.events.length === 0 ? (
        <div className="rounded-2xl bg-[#FFF9FC] border border-pink-100 p-8 text-center space-y-2">
          <p className="text-sm font-extrabold text-[#1C1C1C]">Belum ada acara pada tahun {year}</p>
          <p className="text-xs text-gray-500">Pilih tahun lain di atas.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[560px]">
            <thead>
              <tr className="border-b border-pink-100 text-xs font-extrabold text-[#FF2E9A]">
                <th className="py-3 px-3">Acara / Jenis Tiket</th>
                <th className="py-3 px-3 text-right">Tiket Terjual</th>
                <th className="py-3 px-3 text-right">Pendapatan</th>
              </tr>
            </thead>

            {report.events.map((ev) => (
              <tbody key={ev.id} className="border-b border-pink-100 text-xs">
                <tr className="bg-[#FFF9FC]">
                  <td className="py-3 px-3">
                    <p className="font-extrabold text-[#1C1C1C]">{ev.title}</p>
                    <p className="text-[11px] font-medium text-gray-500 mt-0.5">
                      {formatDate(ev.startsAt)} &bull; {ev.venueName} &bull; {ev.organizerName}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-right font-extrabold text-[#1C1C1C]">{ev.sold}</td>
                  <td className="py-3 px-3 text-right font-extrabold text-[#1C1C1C]">
                    {formatRupiah(ev.revenue)}
                  </td>
                </tr>
                {ev.tickets.map((t) => (
                  <tr key={t.id} className="text-gray-600">
                    <td className="py-2 px-3 pl-8">{t.name}</td>
                    <td className="py-2 px-3 text-right font-semibold">
                      {t.sold}
                      <span className="text-gray-400"> / {t.quota}</span>
                    </td>
                    <td className="py-2 px-3 text-right font-semibold">{formatRupiah(t.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            ))}

            <tfoot>
              <tr className="bg-[#FFF0F6] text-sm">
                <td className="py-3.5 px-3 font-black text-[#FF2E9A]">Total {year}</td>
                <td className="py-3.5 px-3 text-right font-black text-[#FF2E9A]">{totals.sold}</td>
                <td className="py-3.5 px-3 text-right font-black text-[#FF2E9A]">
                  {formatRupiah(totals.revenue)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <p className="text-[11px] text-gray-400 leading-relaxed">
        Pendapatan dihitung dari pesanan yang sudah lunas, memakai harga saat transaksi, tanpa biaya layanan.
        Acara yang dibatalkan tidak dihitung karena uangnya dikembalikan ke pembeli. Tahun mengikuti tanggal acara.
      </p>
    </div>
  );
}
