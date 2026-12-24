-- Peran yang dipakai aplikasi. Bukan pemilik tabel dan tidak punya hak menembus RLS.
-- Kata sandinya dipasang scripts/migrate.ts, jadi di sini peran ini belum bisa masuk.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'restu_app') THEN
    CREATE ROLE restu_app NOLOGIN;
  END IF;
END
$$;
