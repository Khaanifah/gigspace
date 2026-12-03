import { prisma } from '@/lib/prisma';
import { AppError } from '@/server/http';
import { adminRecipientIds } from '@/server/notifications/outbox';
import { createNotificationsBulk } from '@/server/notifications/bulk';

// Pembatalan menyentuh banyak baris sekaligus, jadi batas waktunya lebih longgar daripada transaksi biasa.
const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 };

const NOTE_UNVERIFIED =
  'Bukti bayar belum diverifikasi saat acara dibatalkan. Pastikan dana benar-benar diterima sebelum mengembalikan.';

const rupiah = (n) => `Rp${new Intl.NumberFormat('id-ID').format(n)}`;
const inEvent = (eventId) => ({ items: { some: { ticketType: { eventId } } } });

// Menyelesaikan pesanan PENDING dari acara yang dibatalkan.
//
// URUTAN KUNCI (penting): payment dulu, baru order. approvePayment memakai urutan yang sama
// (payment -> order), sehingga dua transaksi tidak saling menunggu (deadlock) bila admin menyetujui
// pembayaran tepat saat acara dibatalkan.
//
// Kolom `reserved` sengaja TIDAK dikembalikan: penjualan acara ini ditutup selamanya, dan menyentuh
// ticket_types di sini akan membuat urutan kunci berlawanan dengan approvePayment
// (payment -> order -> ticket_types).
async function settlePendingOrders(tx, where, take) {
  const orders = await tx.order.findMany({
    where: { status: 'PENDING', ...where },
    select: { id: true, userId: true, payment: { select: { id: true, amount: true } } },
    orderBy: { id: 'asc' }, // urutan tetap antar-transaksi
    ...(take ? { take } : {}),
  });

  const out = { cancelled: 0, refunds: [], refundUsers: new Set(), plainUsers: new Set() };

  for (const order of orders) {
    // Selalu dicoba, tidak bergantung pada status yang terbaca tadi: bila pembeli baru saja mengunggah
    // bukti (UNDER_REVIEW), uangnya mungkin sudah dikirim dan harus masuk daftar refund.
    let underReview = false;
    if (order.payment) {
      const moved = await tx.payment.updateMany({
        where: { id: order.payment.id, status: 'UNDER_REVIEW' },
        data: { status: 'REJECTED' }, // keluar dari antrean verifikasi
      });
      underReview = moved.count === 1;
    }

    const flipped = await tx.order.updateMany({ where: { id: order.id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
    if (flipped.count === 0) {
      // Pembayaran sempat diubah tetapi pesanan sudah bukan PENDING: jangan lanjut dengan data setengah jadi.
      if (underReview) throw new AppError('CONFLICT', 'Status pesanan berubah saat diproses. Coba lagi.', 409);
      continue; // disetujui pihak lain: akan tertangkap di tahap PAID
    }

    out.cancelled += 1;
    if (underReview) {
      out.refunds.push({ orderId: order.id, amount: order.payment.amount, note: NOTE_UNVERIFIED });
      out.refundUsers.add(order.userId);
    } else {
      out.plainUsers.add(order.userId);
    }
  }
  return out;
}

// ───────────── BATALKAN ACARA ─────────────

// Hanya acara yang sedang tayang. Semuanya dalam satu transaksi: bila ada langkah yang gagal,
// acara tetap PUBLISHED dan tidak ada pembeli yang menerima notifikasi palsu.
export async function cancelEvent(user, eventId, reason, log) {
  const summary = await prisma.$transaction(async (tx) => {
    // Pemilik acara atau admin. Acara orang lain dijawab 404 agar keberadaannya tidak bocor.
    const event = await tx.event.findFirst({
      where: { id: eventId, ...(user.role === 'ADMIN' ? {} : { organizer: { userId: user.id } }) },
      select: { id: true, title: true, organizer: { select: { userId: true } } },
    });
    if (!event) throw new AppError('EVENT_NOT_FOUND', 'Acara tidak ditemukan.', 404);

    // Penjaga status: dua klik/permintaan bersamaan -> satu berhasil, satu 409.
    const guard = await tx.event.updateMany({ where: { id: eventId, status: 'PUBLISHED' }, data: { status: 'CANCELLED' } });
    if (guard.count === 0) {
      throw new AppError('EVENT_NOT_CANCELLABLE', 'Hanya acara yang sedang tayang yang bisa dibatalkan.', 409);
    }

    // 1) Pesanan belum lunas. Pembeli baru tidak bisa masuk lagi: createOrder hanya menerima acara PUBLISHED.
    const pending = await settlePendingOrders(tx, inEvent(eventId));

    // 2) Pesanan lunas, dibaca SETELAH tahap 1 agar persetujuan yang baru saja commit ikut terhitung.
    const paid = await tx.order.findMany({
      where: { status: 'PAID', ...inEvent(eventId) },
      select: { id: true, userId: true, total: true },
    });

    // Refund = total yang benar-benar dibayar (termasuk biaya layanan). Unik per pesanan: aman bila diulang.
    const refunds = [...pending.refunds, ...paid.map((o) => ({ orderId: o.id, amount: o.total, note: null }))];
    if (refunds.length > 0) await tx.refund.createMany({ data: refunds, skipDuplicates: true });
    const refundTotal = refunds.reduce((sum, r) => sum + r.amount, 0);

    // Tiket yang belum dipakai dibatalkan (yang sudah USED dibiarkan sebagai catatan).
    const tickets = await tx.ticket.updateMany({ where: { eventId, status: 'ACTIVE' }, data: { status: 'CANCELLED' } });

    // 3) Notifikasi untuk pembeli, dikelompokkan menurut ada/tidaknya uang yang harus dikembalikan.
    const refundUsers = new Set([...pending.refundUsers, ...paid.map((o) => o.userId)]);
    const notices = [
      ...[...refundUsers].map((userId) => ({
        userId,
        title: `Acara dibatalkan: ${event.title}`,
        body: `Tiket Anda untuk "${event.title}" dibatalkan. Alasan: ${reason}. Admin akan menghubungi Anda lewat WhatsApp atau email pesanan untuk mengembalikan dana.`,
        url: '/my-tickets',
        dedupKey: `EVENT_CANCELLED_REFUND:${eventId}:${userId}`,
      })),
      ...[...pending.plainUsers].map((userId) => ({
        userId,
        title: `Acara dibatalkan: ${event.title}`,
        body: `Pesanan Anda untuk "${event.title}" dibatalkan karena acara dibatalkan. Alasan: ${reason}.`,
        url: '/my-tickets',
        dedupKey: `EVENT_CANCELLED:${eventId}:${userId}`,
      })),
    ];

    // 4) Pihak yang perlu tahu: admin (ada uang yang harus dikembalikan) dan pemilik acara bila bukan dia yang membatalkan.
    const actorName = user.fullName || user.email;
    const admins = (await adminRecipientIds(tx)).filter((id) => id !== user.id);
    for (const userId of admins) {
      notices.push({
        userId,
        title: 'Acara dibatalkan',
        body:
          refunds.length > 0
            ? `"${event.title}" dibatalkan oleh ${actorName}. ${refunds.length} pesanan perlu refund, total ${rupiah(refundTotal)}.`
            : `"${event.title}" dibatalkan oleh ${actorName}. Tidak ada pesanan yang perlu direfund.`,
        url: '/admin/refunds',
        dedupKey: `EVENT_CANCELLED_ADMIN:${eventId}:${userId}`,
      });
    }
    if (event.organizer.userId !== user.id && !admins.includes(event.organizer.userId)) {
      notices.push({
        userId: event.organizer.userId,
        title: 'Acara Anda dibatalkan',
        body: `"${event.title}" dibatalkan oleh admin. Alasan: ${reason}.`,
        url: '/organizer/events',
        dedupKey: `EVENT_CANCELLED_ORGANIZER:${eventId}:${event.organizer.userId}`,
      });
    }
    await createNotificationsBulk(tx, notices);

    const result = {
      eventId,
      title: event.title,
      paidOrders: paid.length,
      cancelledPendingOrders: pending.cancelled,
      refunds: refunds.length,
      refundTotal,
      ticketsCancelled: tickets.count,
    };

    await tx.auditLog.create({
      data: { actorId: user.id, action: 'event.cancel', entity: 'event', entityId: eventId, metadata: { ...result, reason } },
    });

    return result;
  }, TX_OPTIONS);

  log?.info({ ...summary, by: user.id }, 'acara dibatalkan');
  return summary;
}

// ───────────── PENYAPU (dipanggil job terjadwal) ─────────────

// Menangkap sisa kasus yang lolos dari transaksi pembatalan karena waktu:
//  - pesanan yang baru dibuat sesaat sebelum acara dibatalkan (createOrder membaca status acara
//    terpisah dari UPDATE stoknya), dan
//  - bukti bayar yang masuk sesudah pesanan dibatalkan (uangnya terlanjur dikirim).
// Idempoten: refund unik per pesanan, dan baris yang sudah ditangani tidak terpilih lagi.
export async function settleStrayOrders(log) {
  const cancelledEvent = { items: { some: { ticketType: { event: { status: 'CANCELLED' } } } } };

  const result = await prisma.$transaction(async (tx) => {
    const pending = await settlePendingOrders(tx, cancelledEvent, 50);

    const orphans = await tx.payment.findMany({
      where: { status: 'UNDER_REVIEW', order: { status: 'CANCELLED', ...cancelledEvent } },
      select: { id: true, amount: true, orderId: true, order: { select: { userId: true } } },
      orderBy: { id: 'asc' },
      take: 50,
    });

    const refunds = [...pending.refunds];
    const refundUsers = new Set(pending.refundUsers);
    for (const p of orphans) {
      const moved = await tx.payment.updateMany({ where: { id: p.id, status: 'UNDER_REVIEW' }, data: { status: 'REJECTED' } });
      if (moved.count === 1) {
        refunds.push({ orderId: p.orderId, amount: p.amount, note: NOTE_UNVERIFIED });
        refundUsers.add(p.order.userId);
      }
    }
    if (refunds.length > 0) await tx.refund.createMany({ data: refunds, skipDuplicates: true });

    const salt = `sweep:${Date.now()}`;
    await createNotificationsBulk(tx, [
      ...[...refundUsers].map((userId) => ({
        userId,
        title: 'Pesanan dibatalkan',
        body: 'Pesanan Anda dibatalkan karena acara dibatalkan. Admin akan menghubungi Anda untuk pengembalian dana.',
        url: '/my-tickets',
        dedupKey: `EVENT_CANCELLED_REFUND:${salt}:${userId}`,
      })),
      ...[...pending.plainUsers].map((userId) => ({
        userId,
        title: 'Pesanan dibatalkan',
        body: 'Pesanan Anda dibatalkan karena acara dibatalkan.',
        url: '/my-tickets',
        dedupKey: `EVENT_CANCELLED:${salt}:${userId}`,
      })),
    ]);

    return { cancelledOrders: pending.cancelled, refundsCreated: refunds.length };
  }, TX_OPTIONS);

  if (result.cancelledOrders || result.refundsCreated) log?.info(result, 'sisa pesanan acara batal dirapikan');
  return result.cancelledOrders + result.refundsCreated;
}
