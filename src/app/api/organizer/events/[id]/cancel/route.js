import { route, ok, parseJson } from '@/server/http';
import { requireRole } from '@/server/auth/session';
import { rateLimit } from '@/server/rate-limit';
import { eventIdSchema, cancelEventSchema } from '@/server/organizer/events-schemas';
import { cancelEvent } from '@/server/events/cancel-service';

// Pemilik acara atau admin. Aturan kepemilikan ditegakkan di dalam cancelEvent.
export const POST = route('organizer.events.cancel', async (request, { params }, { log }) => {
  const user = await requireRole('ORGANIZER', 'ADMIN');
  rateLimit(`event-cancel:${user.id}`, { limit: 5, windowMs: 10 * 60 * 1000 });
  const id = eventIdSchema.parse((await params).id);
  const { reason } = await parseJson(request, cancelEventSchema);
  const summary = await cancelEvent(user, id, reason, log);
  return ok({ summary }, 'Acara dibatalkan.');
});
