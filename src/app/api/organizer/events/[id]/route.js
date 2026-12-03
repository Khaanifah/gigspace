import { route, ok, parseJson } from '@/server/http';
import { requireRole } from '@/server/auth/session';
import { rateLimit } from '@/server/rate-limit';
import { eventIdSchema, updateEventSchema } from '@/server/organizer/events-schemas';
import { getOrganizerEvent, updateEvent } from '@/server/organizer/events-edit-service';

export const GET = route('organizer.events.get', async (_request, { params }) => {
  const user = await requireRole('ORGANIZER', 'ADMIN');
  const id = eventIdSchema.parse((await params).id);
  return ok({ event: await getOrganizerEvent(user, id) });
});

export const PATCH = route('organizer.events.update', async (request, { params }, { log }) => {
  const user = await requireRole('ORGANIZER', 'ADMIN');
  rateLimit(`event-update:${user.id}`, { limit: 30, windowMs: 60 * 60 * 1000 });
  const id = eventIdSchema.parse((await params).id);
  const input = await parseJson(request, updateEventSchema);
  const event = await updateEvent(user, id, input, log);
  return ok(
    { event },
    event.resubmitted ? 'Perubahan disimpan dan acara diajukan ulang ke antrean kurasi.' : 'Perubahan disimpan.'
  );
});
