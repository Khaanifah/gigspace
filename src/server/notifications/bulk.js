import { randomUUID } from 'node:crypto';

// Versi massal createNotifications untuk kejadian yang mengenai banyak orang sekaligus
// (mis. pembatalan acara). Tetap dua tabel seperti createNotifications (notifikasi + outbox),
// tetapi memakai createMany sehingga jumlah query tidak bertambah seiring jumlah penerima.
// items: [{ userId, title, body, url, dedupKey }]
export async function createNotificationsBulk(tx, items) {
  if (items.length === 0) return 0;
  const rows = items.map((item) => ({ ...item, id: randomUUID() }));

  await tx.notification.createMany({
    data: rows.map(({ id, userId, title, body, url }) => ({ id, userId, title, body, url })),
  });
  await tx.outboxEvent.createMany({
    data: rows.map((r) => ({
      type: 'PUSH_NOTIFICATION',
      dedupKey: r.dedupKey, // UNIQUE: mencegah push ganda bila proses diulang
      payload: { notificationId: r.id, userId: r.userId, title: r.title, body: r.body, url: r.url },
    })),
    skipDuplicates: true,
  });
  return rows.length;
}
