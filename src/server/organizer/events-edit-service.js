import { prisma } from '@/lib/prisma';
import { AppError } from '@/server/http';
import { publicImageUrl } from '@/server/events/format';
import { createNotifications, adminRecipientIds } from '@/server/notifications/outbox';

const TX_OPTIONS = { timeout: 15_000, maxWait: 5_000 };

// Hanya acara yang belum tayang yang boleh diubah. Setelah PUBLISHED, harga/jadwal sudah dijanjikan
// ke pembeli, dan isinya sudah lolos kurasi: perubahan harus lewat jalur lain, bukan edit bebas.
export const EDITABLE_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'REJECTED'];

// ORGANIZER hanya miliknya, ADMIN boleh semua. Acara orang lain dijawab 404 agar keberadaannya tidak bocor.
const ownerScope = (user) => (user.role === 'ADMIN' ? {} : { organizer: { userId: user.id } });

// ───────────── DETAIL (untuk mengisi form edit) ─────────────

export async function getOrganizerEvent(user, eventId) {
  const event = await prisma.event.findFirst({
    where: { id: eventId, ...ownerScope(user) },
    include: {
      venue: { select: { name: true, city: true } },
      ticketTypes: { select: { id: true, name: true, price: true, quota: true }, orderBy: [{ price: 'asc' }, { name: 'asc' }] },
    },
  });
  if (!event) throw new AppError('EVENT_NOT_FOUND', 'Acara tidak ditemukan.', 404);

  return {
    id: event.id,
    title: event.title,
    status: event.status,
    editable: EDITABLE_STATUSES.includes(event.status),
    rejectReason: event.status === 'REJECTED' ? event.rejectReason : null,
    genreId: event.genreId,
    venue: event.venue ? { name: event.venue.name, city: event.venue.city } : { name: '', city: '' },
    description: event.description,
    terms: event.terms ?? '',
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt ? event.endsAt.toISOString() : null,
    posterUrl: publicImageUrl(event.posterPath),
    ticketTypes: event.ticketTypes,
  };
}

// ───────────── EDIT & AJUKAN ULANG ─────────────

async function findOrCreateVenue(tx, { name, city }) {
  const existing = await tx.venue.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, city: { equals: city, mode: 'insensitive' } },
  });
  return existing ?? tx.venue.create({ data: { name, city } });
}

// Acara REJECTED yang diedit otomatis masuk lagi ke antrean kurasi (PENDING_REVIEW).
// Seluruh perubahan (acara, venue, jenis tiket) satu transaksi: tidak ada hasil setengah jadi.
export async function updateEvent(user, eventId, input, log) {
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const event = await tx.event.findFirst({
      where: { id: eventId, ...ownerScope(user) },
      select: { id: true, status: true, rejectReason: true },
    });
    if (!event) throw new AppError('EVENT_NOT_FOUND', 'Acara tidak ditemukan.', 404);
    if (!EDITABLE_STATUSES.includes(event.status)) {
      throw new AppError('EVENT_LOCKED', 'Acara yang sudah tayang atau selesai tidak bisa diedit.', 409);
    }

    const genre = await tx.genre.findUnique({ where: { id: input.genreId } });
    if (!genre) throw new AppError('GENRE_NOT_FOUND', 'Genre tidak ditemukan.', 400);
    const venue = await findOrCreateVenue(tx, input.venue);

    const resubmitted = event.status === 'REJECTED';
    const nextStatus = resubmitted ? 'PENDING_REVIEW' : event.status;

    // Penjaga status: bila admin menyetujui/menolak di tengah penyimpanan ini, kita gagal dengan 409,
    // bukan menimpa keputusannya. Dilakukan PERTAMA agar semua perubahan di bawahnya ikut dibatalkan.
    const guard = await tx.event.updateMany({
      where: { id: eventId, status: event.status },
      data: {
        genreId: genre.id,
        venueId: venue.id,
        title: input.title,
        description: input.description,
        terms: input.terms || null,
        startsAt: input.startsAt,
        endsAt: input.endsAt ?? null,
        status: nextStatus,
        rejectReason: resubmitted ? null : event.rejectReason,
      },
    });
    if (guard.count === 0) {
      throw new AppError('EVENT_LOCKED', 'Status acara baru saja berubah. Muat ulang halaman lalu coba lagi.', 409);
    }

    // ── Jenis tiket: yang punya id diperbarui, yang tanpa id dibuat, yang hilang dari daftar dihapus ──
    const current = await tx.ticketType.findMany({ where: { eventId }, select: { id: true } });
    const currentIds = new Set(current.map((t) => t.id));

    for (const t of input.ticketTypes) {
      if (t.id && !currentIds.has(t.id)) {
        throw new AppError('TICKET_INVALID', 'Ada jenis tiket yang bukan milik acara ini.', 400);
      }
    }

    const keptIds = new Set(input.ticketTypes.filter((t) => t.id).map((t) => t.id));
    const removedIds = [...currentIds].filter((id) => !keptIds.has(id));
    if (removedIds.length > 0) {
      // Acara belum tayang jadi seharusnya belum ada pesanan; dicek tetap agar riwayat penjualan tidak hilang.
      const used = await tx.orderItem.count({ where: { ticketTypeId: { in: removedIds } } });
      if (used > 0) throw new AppError('TICKET_HAS_ORDERS', 'Jenis tiket yang sudah punya pesanan tidak bisa dihapus.', 409);
      await tx.ticketType.deleteMany({ where: { id: { in: removedIds } } });
    }

    for (const t of input.ticketTypes) {
      if (t.id) {
        // saleStartsAt tetap; penjualan ditutup saat acara dimulai. Batas CHECK di database
        // (reserved + sold <= quota, sale_ends_at > sale_starts_at) menjadi lapis pengaman terakhir.
        await tx.ticketType.update({
          where: { id: t.id },
          data: { name: t.name, price: t.price, quota: t.quota, saleEndsAt: input.startsAt },
        });
      } else {
        await tx.ticketType.create({
          data: { eventId, name: t.name, price: t.price, quota: t.quota, saleStartsAt: now, saleEndsAt: input.startsAt },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: resubmitted ? 'event.resubmit' : 'event.update',
        entity: 'event',
        entityId: eventId,
        metadata: { title: input.title, from: event.status, to: nextStatus, ticketTypes: input.ticketTypes.length },
      },
    });

    // Admin perlu tahu: pengajuan ulang, atau perubahan pada acara yang sedang antre kurasi.
    if (event.status === 'REJECTED' || event.status === 'PENDING_REVIEW') {
      await createNotifications(tx, {
        recipients: (await adminRecipientIds(tx)).filter((id) => id !== user.id),
        type: resubmitted ? 'EVENT_RESUBMITTED' : 'EVENT_UPDATED',
        entityId: `${eventId}:${now.getTime()}`, // bisa terjadi berulang
        title: resubmitted ? 'Acara diajukan ulang' : 'Pengajuan acara diperbarui',
        body: resubmitted
          ? `"${input.title}" diajukan ulang setelah diperbaiki penyelenggara.`
          : `"${input.title}" diperbarui penyelenggara saat menunggu kurasi.`,
        url: '/admin/curation',
      });
    }

    return { id: eventId, title: input.title, status: nextStatus, resubmitted };
  }, TX_OPTIONS);

  log?.info({ eventId, by: user.id, resubmitted: result.resubmitted }, 'acara diperbarui');
  return result;
}
