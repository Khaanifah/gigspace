import { z } from 'zod';

export const listNotificationsSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  unread: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});

// Tandai sebagian (ids) ATAU semuanya (all: true), tidak boleh keduanya.
export const markReadSchema = z
  .strictObject({
    ids: z.array(z.string().uuid('ID notifikasi tidak valid.')).min(1, 'Pilih minimal satu notifikasi.').max(100, 'Maksimal 100 notifikasi sekali tandai.').optional(),
    all: z.literal(true, { error: 'Nilai all harus true.' }).optional(),
  })
  .refine((v) => (v.ids === undefined) !== (v.all === undefined), {
    message: 'Kirim ids atau all (salah satu).',
  });
