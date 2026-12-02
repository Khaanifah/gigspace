-- Pemeriksaan hanya-baca. Jalankan di Supabase → SQL Editor, sebelum dan sesudah migrasi enable_rls.

-- A) Status RLS tiap tabel. Harapan setelah migrasi: kolom rls_aktif = true untuk SEMUA baris.
SELECT c.relname AS tabel,
       c.relrowsecurity AS rls_aktif,
       pg_get_userbyid(c.relowner) AS pemilik
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
ORDER BY c.relrowsecurity, c.relname;

-- B) Hak yang masih dimiliki role REST atas tabel public. Harapan setelah migrasi: 0 baris.
SELECT grantee, table_name, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS hak
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')
GROUP BY grantee, table_name
ORDER BY grantee, table_name;

-- C) Role yang dipakai koneksi aplikasi (DATABASE_URL) HARUS bisa mem-bypass RLS atau menjadi pemilik tabel,
--    kalau tidak, query Prisma akan mengembalikan data kosong setelah RLS aktif.
--    Harapan: bypass_rls = true ATAU pemilik di query A sama dengan current_user.
--    (Jalankan dengan koneksi yang sama dengan aplikasi, bukan hanya lewat SQL Editor.)
SELECT current_user AS role_koneksi,
       (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypass_rls;

-- D) Bucket storage: payment-proofs harus public = false, event-images boleh true.
SELECT id, public FROM storage.buckets ORDER BY id;

-- ── PEMULIHAN DARURAT (hanya bila aplikasi tiba-tiba mengembalikan data kosong setelah migrasi) ──
-- Penyebab paling mungkin: role koneksi bukan pemilik tabel dan tidak punya BYPASSRLS (lihat query C).
-- Perbaikan yang benar adalah memberi role itu BYPASSRLS:  ALTER ROLE <role_koneksi> BYPASSRLS;
-- Pilihan terakhir (membuka lagi pintu yang tadi ditutup, jangan dibiarkan):
--   DO $$ DECLARE t RECORD; BEGIN
--     FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
--       EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY', t.tablename);
--     END LOOP; END $$;
