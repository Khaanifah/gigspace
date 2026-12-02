import { prisma } from '@/lib/prisma';
import { buildSalesReport } from '@/server/admin/sales-report';

// Hanya MEMBACA data (tidak ada tulis/ubah). Dipanggil dari halaman admin /admin/reports.
//
// Aturan hitung (sama dengan dashboard EO, supaya angkanya konsisten):
// - Hanya pesanan berstatus PAID. Harga memakai HARGA SAAT TRANSAKSI (snapshot),
//   tanpa biaya layanan (itu bukan hak EO).
// - Acara yang dibatalkan (CANCELLED) tidak dihitung: uangnya dikembalikan ke pembeli (refund).
// - "Pengunjung" = tiket yang terjual.
// - Tahun mengikuti tanggal acara (zona waktu Asia/Jakarta).

const TZ = 'Asia/Jakarta';

export function currentYearJakarta() {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric' }).format(new Date()));
}

// Daftar tahun yang punya acara tayang/selesai, terbaru dulu.
export async function listReportYears() {
  const rows = await prisma.$queryRaw`
    SELECT DISTINCT EXTRACT(YEAR FROM (e.starts_at AT TIME ZONE 'Asia/Jakarta'))::int AS year
    FROM events e
    WHERE e.status IN ('PUBLISHED', 'COMPLETED')
    ORDER BY year DESC`;
  return rows.map((r) => Number(r.year));
}

// Satu baris per acara x jenis tiket (jenis tiket tanpa penjualan tetap muncul dengan angka 0).
export async function getSalesReport(year) {
  const rows = await prisma.$queryRaw`
    SELECT e.id            AS "eventId",
           e.title         AS "title",
           e.starts_at     AS "startsAt",
           v.name          AS "venueName",
           v.city          AS "city",
           op.organization_name AS "organizerName",
           tt.id           AS "ticketTypeId",
           tt.name         AS "ticketName",
           tt.quota        AS "quota",
           COALESCE(SUM(oi.quantity) FILTER (WHERE o.status = 'PAID'), 0)::int AS sold,
           COALESCE(SUM(oi.quantity::bigint * oi.unit_price_snapshot) FILTER (WHERE o.status = 'PAID'), 0)::bigint AS revenue
    FROM events e
    JOIN venues v               ON v.id = e.venue_id
    JOIN organizer_profiles op  ON op.id = e.organizer_id
    JOIN ticket_types tt        ON tt.event_id = e.id
    LEFT JOIN order_items oi    ON oi.ticket_type_id = tt.id
    LEFT JOIN orders o          ON o.id = oi.order_id
    WHERE e.status IN ('PUBLISHED', 'COMPLETED')
      AND EXTRACT(YEAR FROM (e.starts_at AT TIME ZONE 'Asia/Jakarta'))::int = ${year}::int
    GROUP BY e.id, e.title, e.starts_at, v.name, v.city, op.organization_name,
             tt.id, tt.name, tt.quota, tt.created_at
    ORDER BY e.starts_at ASC, tt.created_at ASC, tt.name ASC`;

  return buildSalesReport(rows, year);
}
