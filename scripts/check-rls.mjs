#!/usr/bin/env node
// Memeriksa apakah tabel database bisa dijangkau lewat REST API Supabase memakai ANON KEY (yang publik).
//
//   node --env-file=.env scripts/check-rls.mjs
//
// Butuh: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
// Aman dijalankan di data sungguhan: hanya membaca jumlah baris, tidak mencetak isi data, dan uji tulis
// memakai filter yang tidak mungkin cocok (UUID nol), jadi tidak mengubah apa pun.
// Kode keluar 0 = semua tertutup, 1 = ada yang terbuka, 2 = skrip tidak bisa berjalan.

const URL_BASE = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

if (!URL_BASE || !ANON || !SERVICE) {
  console.error('Env belum lengkap: butuh NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.');
  console.error('Contoh: node --env-file=.env scripts/check-rls.mjs');
  process.exit(2);
}

const headers = (key, extra = {}) => ({ apikey: key, Authorization: `Bearer ${key}`, ...extra });
const call = (path, key, init = {}) =>
  fetch(`${URL_BASE}/rest/v1${path}`, { ...init, headers: headers(key, init.headers), signal: AbortSignal.timeout(15000) });

// "0-0/5" atau "*/0" -> 5 atau 0 (jumlah baris yang TERLIHAT oleh pemanggil)
const countFrom = (res) => {
  const m = /\/(\d+)$/.exec(res.headers.get('content-range') || '');
  return m ? Number(m[1]) : null;
};
const blocked = (status) => status === 401 || status === 403;

// ── Daftar tabel: dibaca dengan service role supaya tetap lengkap walau anon sudah dicabut ──
async function listTables() {
  const res = await call('/', SERVICE);
  if (!res.ok) throw new Error(`Gagal membaca daftar tabel (HTTP ${res.status}). Periksa URL dan service role key.`);
  const spec = await res.json();
  return Object.keys(spec.paths || {})
    .filter((p) => p !== '/' && !p.startsWith('/rpc/'))
    .map((p) => p.slice(1))
    .sort();
}

// Jumlah baris sebenarnya (service role) dan yang terlihat oleh anon.
// Dibandingkan agar tabel kosong tidak salah dikira "aman".
async function checkRead(table) {
  const q = `/${encodeURIComponent(table)}?select=id&limit=1`;
  const real = await call(q, SERVICE, { headers: { Prefer: 'count=exact' } });
  const anon = await call(q, ANON, { headers: { Prefer: 'count=exact' } });

  if (blocked(anon.status)) return { verdict: 'TERTUTUP', note: 'hak baca dicabut' };
  if (anon.status === 404) return { verdict: 'TIDAK TERPAPAR', note: 'tidak ada di REST API' };
  if (anon.status !== 200) return { verdict: 'ERROR', note: `HTTP ${anon.status}` };

  const seen = countFrom(anon);
  const total = real.status === 200 ? countFrom(real) : null;
  if (seen > 0) return { verdict: 'BOCOR', note: `anon melihat ${seen} baris` };
  if (total > 0) return { verdict: 'TERTUTUP', note: `RLS menyembunyikan ${total} baris` };
  return { verdict: 'KOSONG', note: 'tabel kosong, tidak bisa dipastikan lewat baca' };
}

// PATCH dengan filter UUID nol: tidak mengubah baris mana pun. 401/403 = hak tulis dicabut;
// 2xx = hak tulis MASIH ada (hanya RLS yang menahan baris sungguhan).
async function checkWrite(table) {
  const res = await call(`/${encodeURIComponent(table)}?id=eq.${NIL_UUID}`, ANON, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ id: NIL_UUID }),
  });
  if (blocked(res.status)) return { verdict: 'TERTUTUP', note: 'hak tulis dicabut' };
  if (res.status === 404) return { verdict: 'TIDAK TERPAPAR', note: '' };
  if (res.status >= 200 && res.status < 300) return { verdict: 'TERBUKA', note: 'hak tulis masih ada' };
  return { verdict: 'TIDAK PASTI', note: `HTTP ${res.status}` };
}

const OK = new Set(['TERTUTUP', 'TIDAK TERPAPAR']);

async function main() {
  const tables = await listTables();
  if (tables.length === 0) {
    console.log('REST API tidak mengekspos tabel apa pun. Aman.');
    return 0;
  }

  const rows = [];
  for (const table of tables) {
    try {
      rows.push({ table, read: await checkRead(table), write: await checkWrite(table) });
    } catch (err) {
      rows.push({ table, read: { verdict: 'ERROR', note: err.message }, write: { verdict: 'ERROR', note: '' } });
    }
  }

  const w = Math.max(...rows.map((r) => r.table.length), 5);
  console.log(`${'TABEL'.padEnd(w)}  ${'BACA'.padEnd(15)} ${'TULIS'.padEnd(15)} KETERANGAN`);
  for (const r of rows) {
    const note = [r.read.note, r.write.verdict === 'TERBUKA' ? r.write.note : ''].filter(Boolean).join('; ');
    console.log(`${r.table.padEnd(w)}  ${r.read.verdict.padEnd(15)} ${r.write.verdict.padEnd(15)} ${note}`);
  }

  const leaks = rows.filter((r) => r.read.verdict === 'BOCOR');
  const writable = rows.filter((r) => r.write.verdict === 'TERBUKA');
  const unsure = rows.filter((r) => r.read.verdict === 'KOSONG' || r.read.verdict === 'ERROR' || r.write.verdict === 'TIDAK PASTI');

  console.log('');
  if (leaks.length) console.log(`BOCOR: ${leaks.length} tabel bisa DIBACA publik: ${leaks.map((r) => r.table).join(', ')}`);
  if (writable.length) console.log(`TERBUKA: ${writable.length} tabel masih punya hak tulis untuk publik: ${writable.map((r) => r.table).join(', ')}`);
  if (unsure.length) console.log(`Tidak bisa dipastikan: ${unsure.map((r) => r.table).join(', ')} (kosong atau error; isi data atau cek manual)`);
  if (!leaks.length && !writable.length) console.log('Semua tabel yang terjangkau tertutup untuk publik.');
  return leaks.length || writable.length ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err.message);
    process.exit(2);
  }
);
