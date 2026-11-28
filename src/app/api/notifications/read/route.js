import { route, ok, parseJson } from '@/server/http';
import { requireUser } from '@/server/auth/session';
import { rateLimit } from '@/server/rate-limit';
import { markReadSchema } from '@/server/notifications/schemas';
import { markNotificationsRead } from '@/server/notifications/service';

export const POST = route('notifications.read', async (request) => {
  const user = await requireUser();
  rateLimit(`notif-read:${user.id}`, { limit: 60, windowMs: 60 * 1000 });
  const input = await parseJson(request, markReadSchema);
  return ok(await markNotificationsRead(user, input));
});
