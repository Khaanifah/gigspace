import { createHash, timingSafeEqual } from 'node:crypto';

// Vercel Cron mengirim "Authorization: Bearer <CRON_SECRET>" otomatis bila CRON_SECRET diatur.
// Dibandingkan lewat hash agar panjang selalu sama: timingSafeEqual tidak melempar dan tidak
// membocorkan panjang rahasia lewat waktu respons.
export function isAuthorizedCron(authorizationHeader, secret) {
  if (typeof secret !== 'string' || secret.length === 0) return false;
  if (typeof authorizationHeader !== 'string') return false;
  const given = createHash('sha256').update(authorizationHeader).digest();
  const expected = createHash('sha256').update(`Bearer ${secret}`).digest();
  return timingSafeEqual(given, expected);
}
