-- Kunci akses langsung ke database lewat REST API Supabase (PostgREST).
--
-- Latar belakang: NEXT_PUBLIC_SUPABASE_ANON_KEY ada di bundle browser (publik), dan Supabase membuka
-- tabel di schema "public" lewat REST untuk key itu. Tanpa RLS, siapa pun yang punya anon key bisa
-- membaca/mengubah tabel langsung, melewati semua validasi di aplikasi.
--
-- Aplikasi ini hanya mengakses tabel lewat Prisma di server (koneksi database langsung), tidak pernah
-- lewat REST dari browser. Jadi RLS tanpa policy + pencabutan hak "anon"/"authenticated" tidak mengubah
-- perilaku aplikasi, hanya menutup pintu yang tidak dipakai.
--
-- CATATAN: setiap migrasi yang menambah tabel baru harus diikuti ENABLE ROW LEVEL SECURITY
-- (atau jalankan ulang bagian pertama di bawah). Pemeriksa: node --env-file=.env scripts/check-rls.mjs

-- 1) Aktifkan RLS di SEMUA tabel schema public (termasuk yang dibuat migrasi sebelumnya, mis. "refunds").
--    Tanpa policy, role biasa tidak bisa melihat atau mengubah satu baris pun.
--    Pemilik tabel dan role dengan BYPASSRLS (koneksi Prisma) tidak terpengaruh. FORCE sengaja TIDAK dipakai.
--    Tabel yang bukan milik role migrasi (mis. tabel bawaan ekstensi) dilewati dengan peringatan, bukan
--    membatalkan seluruh migrasi; periksa hasilnya dengan prisma/verify-rls.sql (query A).
DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN SELECT tablename, tableowner FROM pg_tables WHERE schemaname = 'public' LOOP
    IF pg_has_role(current_user, t.tableowner, 'MEMBER') THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    ELSE
      RAISE NOTICE 'RLS dilewati untuk public.% (pemilik: %)', t.tablename, t.tableowner;
    END IF;
  END LOOP;
END
$$;

-- 2) Cabut hak role REST ("anon" = publik, "authenticated" = pengguna login) atas tabel dan sequence,
--    termasuk untuk objek yang dibuat di masa depan. Lapis kedua: walau suatu saat ada tabel tanpa RLS,
--    role ini tetap tidak punya hak atasnya. Role ini ada di Supabase tetapi tidak di Postgres biasa
--    (mis. database bayangan "prisma migrate dev"), jadi dicek dulu supaya migrasi tidak gagal di sana.
DO $$
DECLARE
  r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
    END IF;
  END LOOP;
END
$$;
