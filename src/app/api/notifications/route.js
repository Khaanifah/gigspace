import { route, ok } from '@/server/http';
import { requireUser } from '@/server/auth/session';
import { rateLimit } from '@/server/rate-limit';
import { listNotificationsSchema } from '@/server/notifications/schemas';
import { listNotifications } from '@/server/notifications/service';

export const GET = route('notifications.list', async (request) => {
  const user = await requireUser();
  rateLimit(`notif:${user.id}`, { limit: 120, windowMs: 60 * 1000 }); // lonceng memeriksa tiap menit
  const query = listNotificationsSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  return ok(await listNotifications(user, query));
});
