-- Skema PostgreSQL (Supabase) untuk Aplikasi Indeks Demokrasi Indonesia (E-IDI) Kabupaten Ponorogo

CREATE TABLE IF NOT EXISTS idi_meta (
  id SMALLINT PRIMARY KEY DEFAULT 1,
  tahun SMALLINT NOT NULL,
  periode_data SMALLINT NOT NULL,
  skor_total NUMERIC(5,2) NOT NULL,
  sumber_tren VARCHAR(255) NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idi_instansi_akses (
  kode VARCHAR(50) PRIMARY KEY,
  nama VARCHAR(200) NOT NULL,
  sesi_terbuka BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO idi_instansi_akses (kode, nama, sesi_terbuka) VALUES
  ('dukcapil', 'Dinas Kependudukan dan Pencatatan Sipil', FALSE),
  ('bappeda', 'Badan Perencanaan Pembangunan Daerah', FALSE),
  ('diskominfo', 'Dinas Komunikasi dan Informatika', FALSE),
  ('dinsos', 'Dinas Sosial', FALSE),
  ('disdik', 'Dinas Pendidikan', FALSE)
ON CONFLICT (kode) DO NOTHING;

CREATE TABLE IF NOT EXISTS idi_aspek (
  kode VARCHAR(50) PRIMARY KEY,
  romawi VARCHAR(20) NOT NULL,
  judul VARCHAR(100) NOT NULL,
  singkat VARCHAR(100) NOT NULL,
  deskripsi VARCHAR(255) NOT NULL,
  skor NUMERIC(5,2) NOT NULL,
  ikon VARCHAR(60) NOT NULL,
  urutan SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS idi_tren (
  tahun SMALLINT PRIMARY KEY,
  nilai NUMERIC(5,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS idi_indikator (
  id VARCHAR(32) PRIMARY KEY,
  aspek VARCHAR(50) NOT NULL REFERENCES idi_aspek(kode) ON UPDATE CASCADE ON DELETE RESTRICT,
  indikator VARCHAR(200) NOT NULL,
  catatan TEXT NOT NULL DEFAULT '',
  skor NUMERIC(5,2) NOT NULL,
  dokumen VARCHAR(255) NOT NULL DEFAULT '',
  dokumen_nama VARCHAR(120) NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_idi_indikator_aspek ON idi_indikator(aspek);
CREATE INDEX IF NOT EXISTS idx_idi_indikator_updated ON idi_indikator(updated_at DESC);

CREATE TABLE IF NOT EXISTS idi_dokumen (
  id VARCHAR(32) PRIMARY KEY,
  mime_type VARCHAR(64) NOT NULL,
  filename VARCHAR(120) NOT NULL,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idi_audit (
  id BIGSERIAL PRIMARY KEY,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor_ip VARCHAR(64) NOT NULL DEFAULT '',
  action VARCHAR(16) NOT NULL CHECK (action IN ('TAMBAH', 'UBAH', 'HAPUS')),
  detail VARCHAR(500) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_idi_audit_occurred ON idi_audit(occurred_at DESC);
