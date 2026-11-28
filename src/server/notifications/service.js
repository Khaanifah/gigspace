import { prisma } from '@/lib/prisma';
import { safeInternalUrl } from '@/lib/notificationUtils';

function toView(n) {
  return {
    id: n.id,
    title: n.title,
    body: n.body,
    url: safeInternalUrl(n.url), // pertahanan berlapis: URL non-internal tidak pernah dikirim ke browser
    isRead: n.readAt !== null,
    createdAt: n.createdAt.toISOString(),
  };
}

const countUnread = (userId) => prisma.notification.count({ where: { userId, readAt: null } });

// Hanya notifikasi milik pemanggil: userId SELALU berasal dari sesi, bukan dari request.
export async function listNotifications(user, { page, pageSize, unread }) {
  const where = { userId: user.id, ...(unread ? { readAt: null } : {}) };

  const [total, rows, unreadCount] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], // urutan stabil agar paginasi tidak melompat
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, title: true, body: true, url: true, readAt: true, createdAt: true },
    }),
    countUnread(user.id),
  ]);

  return {
    items: rows.map(toView),
    unreadCount,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}

// Idempoten: menandai yang sudah dibaca (atau milik orang lain) tidak mengubah apa pun dan tidak error.
export async function markNotificationsRead(user, { ids, all }) {
  const { count } = await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null, ...(all ? {} : { id: { in: ids } }) },
    data: { readAt: new Date() },
  });
  return { marked: count, unreadCount: await countUnread(user.id) };
}
