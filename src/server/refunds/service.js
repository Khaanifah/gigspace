import { prisma } from '@/lib/prisma';
import { AppError } from '@/server/http';
import { createNotifications } from '@/server/notifications/outbox';

const TX_OPTIONS = { timeout: 15_000, maxWait: 5_000 };

const rupiah = (n) => `Rp${new Intl.NumberFormat('id-ID').format(n)}`;

const refundInclude = {
  order: {
    select: {
      code: true,
      buyerName: true,
      buyerWhatsapp: true,
      buyerEmail: true,
      // satu pesanan selalu milik satu acara, jadi cukup ambil acara dari item pertama
      items: { take: 1, select: { ticketType: { select: { event: { select: { title: true } } } } } },
      payment: { select: { method: { select: { name: true } } } },
    },
  },
};

function toView(r) {
  return {
    id: r.id,
    orderCode: r.order.code,
    eventTitle: r.order.items[0]?.ticketType.event.title ?? '-',
    buyerName: r.order.buyerName,
    buyerWhatsapp: r.order.buyerWhatsapp,
    buyerEmail: r.order.buyerEmail,
    paymentMethod: r.order.payment?.method.name ?? null,
    amount: r.amount,
    status: r.status === 'COMPLETED' ? 'completed' : 'pending',
    note: r.note,
    createdAt: r.createdAt.toISOString(),
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
  };
}

// ───────────── DAFTAR REFUND (admin) ─────────────

export async function listRefunds({ page, pageSize, status, q }) {
  const where = {
    ...(status ? { status: status === 'completed' ? 'COMPLETED' : 'PENDING' } : {}),
    ...(q
      ? {
          OR: [
            { order: { code: { contains: q, mode: 'insensitive' } } },
            { order: { buyerName: { contains: q, mode: 'insensitive' } } },
            { order: { buyerEmail: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [total, rows, grouped, pendingSum] = await Promise.all([
    prisma.refund.count({ where }),
    prisma.refund.findMany({
      where,
      include: refundInclude,
      // yang menunggu: terlama dulu (paling lama menunggu uang); yang selesai: terbaru dulu
      orderBy: [{ createdAt: status === 'completed' ? 'desc' : 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    // angka kartu ringkasan: tidak terpengaruh filter/pencarian
    prisma.refund.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.refund.aggregate({ where: { status: 'PENDING' }, _sum: { amount: true } }),
  ]);

  const count = Object.fromEntries(grouped.map((g) => [g.status, g._count._all]));
  return {
    items: rows.map(toView),
    summary: {
      pending: count.PENDING ?? 0,
      completed: count.COMPLETED ?? 0,
      pendingAmount: pendingSum._sum.amount ?? 0,
    },
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}

// ───────────── TANDAI SUDAH DIKEMBALIKAN ─────────────

// Aplikasi tidak memindahkan uang: admin mentransfer sendiri, lalu menandai di sini.
export async function completeRefund(admin, refundId, note, log) {
  const result = await prisma.$transaction(async (tx) => {
    const refund = await tx.refund.findUnique({
      where: { id: refundId },
      include: { order: { select: { code: true, userId: true } } },
    });
    if (!refund) throw new AppError('REFUND_NOT_FOUND', 'Refund tidak ditemukan.', 404);

    // Penjaga: hanya PENDING yang bisa diselesaikan, dan hanya sekali (dua admin bersamaan -> satu 409).
    const guard = await tx.refund.updateMany({
      where: { id: refundId, status: 'PENDING' },
      data: { status: 'COMPLETED', completedAt: new Date(), note: note || refund.note },
    });
    if (guard.count === 0) throw new AppError('REFUND_NOT_PENDING', 'Refund ini sudah ditandai selesai.', 409);

    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: 'refund.complete',
        entity: 'refund',
        entityId: refundId,
        metadata: { orderCode: refund.order.code, amount: refund.amount, note: note || null },
      },
    });

    await createNotifications(tx, {
      recipients: [refund.order.userId],
      type: 'REFUND_COMPLETED',
      entityId: refundId,
      title: 'Pengembalian dana diproses',
      body: `Dana ${rupiah(refund.amount)} untuk pesanan ${refund.order.code} sudah dikembalikan. Cek rekening atau e-wallet Anda.`,
      url: '/my-tickets',
    });

    return { id: refundId, orderCode: refund.order.code, amount: refund.amount };
  }, TX_OPTIONS);

  log?.info({ ...result, adminId: admin.id }, 'refund ditandai selesai');
  return result;
}
