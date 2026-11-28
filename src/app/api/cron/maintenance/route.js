import { route, ok, AppError } from '@/server/http';
import { isAuthorizedCron } from '@/server/maintenance/auth';
import { runMaintenance } from '@/server/maintenance/service';

// Dipanggil terjadwal (Vercel Cron memakai GET). Mati bila CRON_SECRET tidak diatur.
export const GET = route('cron.maintenance', async (request, _ctx, { log }) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new AppError('NOT_FOUND', 'Tidak ditemukan.', 404); // pura-pura tidak ada

  if (!isAuthorizedCron(request.headers.get('authorization'), secret)) {
    throw new AppError('UNAUTHENTICATED', 'Tidak diizinkan.', 401);
  }

  const { result, failed } = await runMaintenance(log);
  if (failed.length > 0) {
    // Status 500 agar kegagalan terlihat di dasbor cron; tugas lain sudah selesai dijalankan.
    throw new AppError('MAINTENANCE_FAILED', `Tugas gagal: ${failed.join(', ')}.`, 500);
  }
  return ok(result, 'Pemeliharaan selesai.');
});
