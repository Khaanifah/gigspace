import { route, ok } from '@/server/http';
import { requireRole } from '@/server/auth/session';
import { listRefundsSchema } from '@/server/refunds/schemas';
import { listRefunds } from '@/server/refunds/service';

export const GET = route('admin.refunds.list', async (request) => {
  await requireRole('ADMIN');
  const query = listRefundsSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
  return ok(await listRefunds(query));
});
