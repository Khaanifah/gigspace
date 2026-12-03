import { z } from 'zod';

export const refundIdSchema = z.string().uuid('ID refund tidak valid.');

export const listRefundsSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(['pending', 'completed']).optional(),
  q: z.string().trim().min(1).max(100).optional(),
});

// Catatan bebas dari admin, mis. "Transfer BCA 28 Nov, bukti dikirim via WhatsApp".
export const completeRefundSchema = z.strictObject({
  note: z.string().trim().max(300, 'Catatan maksimal 300 karakter.').optional(),
});
