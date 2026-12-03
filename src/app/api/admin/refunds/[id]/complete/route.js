import { route, ok, parseJson } from '@/server/http';
import { requireRole } from '@/server/auth/session';
import { refundIdSchema, completeRefundSchema } from '@/server/refunds/schemas';
import { completeRefund } from '@/server/refunds/service';

export const POST = route('admin.refunds.complete', async (request, { params }, { log }) => {
  const admin = await requireRole('ADMIN');
  const id = refundIdSchema.parse((await params).id);
  const { note } = await parseJson(request, completeRefundSchema);
  return ok({ refund: await completeRefund(admin, id, note, log) }, 'Refund ditandai selesai.');
});
