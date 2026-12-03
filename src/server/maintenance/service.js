import { prisma } from '@/lib/prisma';
import { expireOverdueOrders } from '@/server/orders/service';
import { settleStrayOrders } from '@/server/events/cancel-service';

const SIX_HOURS = 6 * 60 * 60 * 1000; // harus sama dengan eventEndsAt di tickets/service.js
const DAY = 24 * 60 * 60 * 1000;
const READ_NOTIFICATION_RETENTION_DAYS = 90;
const OUTBOX_RETENTION_DAYS = 30;

// Acara PUBLISHED yang sudah berakhir -> COMPLETED. Batas akhir = endsAt, atau 6 jam setelah mulai
// bila endsAt kosong (aturan yang sama dengan check-in). Dua updateMany karena Prisma tidak bisa
// mengekspresikan COALESCE; keduanya dijaga status PUBLISHED sehingga aman diulang.
export async function completePastEvents(now = new Date()) {
  const withEnd = await prisma.event.updateMany({
    where: { status: 'PUBLISHED', endsAt: { lt: now } },
    data: { status: 'COMPLETED' },
  });
  const withoutEnd = await prisma.event.updateMany({
    where: { status: 'PUBLISHED', endsAt: null, startsAt: { lt: new Date(now.getTime() - SIX_HOURS) } },
    data: { status: 'COMPLETED' },
  });
  return withEnd.count + withoutEnd.count;
}

// Hanya notifikasi yang SUDAH dibaca dan lama; yang belum dibaca tidak pernah dihapus otomatis.
export async function purgeOldReadNotifications(now = new Date()) {
  const { count } = await prisma.notification.deleteMany({
    where: { readAt: { lt: new Date(now.getTime() - READ_NOTIFICATION_RETENTION_DAYS * DAY) } },
  });
  return count;
}

// Belum ada worker Web Push, jadi baris outbox menumpuk selamanya. Push yang berumur >30 hari
// sudah tidak berguna dikirim, jadi dibersihkan agar tabel tidak membengkak.
export async function purgeOldOutbox(now = new Date()) {
  const { count } = await prisma.outboxEvent.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - OUTBOX_RETENTION_DAYS * DAY) } },
  });
  return count;
}

// Setiap tugas berdiri sendiri: satu yang gagal tidak menghentikan yang lain. Bila ada yang gagal,
// kegagalannya dikembalikan ke pemanggil agar cron tercatat gagal (bukan diam-diam "sukses").
export async function runMaintenance(log) {
  const tasks = [
    ['expiredOrders', () => expireOverdueOrders(200)],
    ['strayOrdersSettled', () => settleStrayOrders(log)],
    ['completedEvents', () => completePastEvents()],
    ['purgedNotifications', () => purgeOldReadNotifications()],
    ['purgedOutbox', () => purgeOldOutbox()],
  ];

  const result = {};
  const failed = [];
  for (const [name, run] of tasks) {
    try {
      result[name] = await run();
    } catch (err) {
      failed.push(name);
      result[name] = null;
      log?.error({ err, task: name }, 'tugas pemeliharaan gagal');
    }
  }

  log?.info({ ...result, failed }, 'pemeliharaan selesai');
  return { result, failed };
}
