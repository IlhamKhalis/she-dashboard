-- Skema MySQL untuk Dashboard SHE
-- Import: mysql -u root -p she < schema.sql
-- Data asli diisi lewat: node scripts/build-data.mjs --sql  ->  data/import.sql

CREATE DATABASE IF NOT EXISTS she CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE she;

-- Satu baris = satu insiden (sheet "Data Kecelakaan"). Semua grafik dihitung dari tabel ini.
CREATE TABLE IF NOT EXISTS insiden (
  id                     VARCHAR(32)  NOT NULL PRIMARY KEY,
  tanggal                DATE         NOT NULL,
  jam                    TIME         NULL,
  jenis                  VARCHAR(32)  NOT NULL DEFAULT 'Lalu Lintas',   -- Lalu Lintas / Non Lalu Lintas
  nickname_bus           VARCHAR(128) NULL,                              -- kolom "Jenis/Type" di sheet
  nomor_polisi           VARCHAR(32)  NULL,                              -- kolom "Nomer" di sheet (opsional)
  nama_pengemudi         VARCHAR(128) NULL,                              -- kolom "Nama Orang Terlibat"
  jumlah_penumpang       SMALLINT UNSIGNED NULL,                         -- kolom "Jumlah Penumpang" (opsional)
  masa_kerja_bulan       SMALLINT UNSIGNED NULL,                         -- kolom "Masa Kerja di Mtrans" (bulan)
  masa_kerja             VARCHAR(64)  NULL,                              -- bucket: < 3 bulan ... > 2 tahun
  usia_driver            TINYINT UNSIGNED NULL,                          -- kolom "Usia"
  kategori               VARCHAR(32)  NOT NULL DEFAULT 'Ringan',         -- Ringan / Sedang / Berat / Near Miss / Tidak diketahui
  lokasi_jenis           VARCHAR(128) NULL,                              -- kolom "Lokasi Kecelakaan" (Jalan Umum, Pelabuhan, ...)
  lokasi                 VARCHAR(191) NULL,                              -- kolom "Detail Lokasi" (rute)
  detail_lokasi          VARCHAR(255) NULL,                              -- kolom "Detail Lokasi Kecelakaan"
  kronologi              TEXT         NULL,                              -- kolom "Kronologi Kecelakaan"
  kerusakan              VARCHAR(255) NULL,                              -- kolom "Unit/Property" (kerusakan unit)
  penyebab_umum          VARCHAR(191) NULL,                              -- kolom "Penyebab"
  perilaku_tidak_aman    VARCHAR(500) NULL,                              -- kolom "Tindakan Tidak Aman"
  jenis_kecelakaan       VARCHAR(127) NULL,                              -- kolom "Type/Jenis Kecelakaan" (Serempetan, Tabrak Depan, ...)
  tta                    TINYINT(1)   NOT NULL DEFAULT 0,                -- penyebab = Perilaku Tidak Aman Driver
  meninggal              TINYINT(1)   NOT NULL DEFAULT 0,                -- Status Korban mengandung "Meninggal"
  created_at             TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_tanggal (tanggal),
  INDEX idx_bus (nickname_bus),
  INDEX idx_driver (nama_pengemudi),
  INDEX idx_kategori (kategori),
  INDEX idx_jenis (jenis)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Eksposur bulanan (sheet "PM 85/2018") untuk Accident Ratio & Severity Index:
--   AR = total kecelakaan lalin x 100.000 / km
--   SI = korban meninggal / total kecelakaan
-- Batas atas = rata-rata bulanan + simpangan baku (sample) tahun berjalan.
CREATE TABLE IF NOT EXISTS exposure_bulanan (
  bulan            CHAR(7)       NOT NULL PRIMARY KEY,   -- 'YYYY-MM'
  km               DECIMAL(14,2) NOT NULL DEFAULT 0,     -- Jumlah Kendaraan-Km
  korban_meninggal TINYINT UNSIGNED NOT NULL DEFAULT 0,  -- Korban Meninggal bulan itu
  perjalanan       INT UNSIGNED  NOT NULL DEFAULT 0      -- opsional
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Satu baris = satu catatan pelanggaran (spreadsheet Pelanggaran, sheet "Sheet1").
-- Data diisi lewat: node scripts/build-pelanggaran.mjs --fetch --sql  ->  data/import-pelanggaran.sql
CREATE TABLE IF NOT EXISTS pelanggaran (
  id                VARCHAR(32)  NOT NULL PRIMARY KEY,
  tanggal           DATE         NOT NULL,
  jam               TIME         NULL,
  nama_driver       VARCHAR(128) NULL,                       -- DRIVER MELANGGAR (kosong -> "Tidak diketahui")
  grup_unit         VARCHAR(128) NULL,                       -- GRUP UNIT (trayek)
  nickname_bus      VARCHAR(128) NULL,                       -- NAMA UNIT (nama bus)
  jenis_pelanggaran VARCHAR(191) NULL,                       -- JENIS KEJADIAN di sheet (detail, mis. "Menggunakan HP")
  jenis_kejadian    VARCHAR(64)  NULL,                       -- kategori olahan: Perilaku Driver / Kamera / DMS / ...
  klasifikasi       VARCHAR(24)  NOT NULL DEFAULT 'Pelanggaran', -- Pelanggaran / Bukan Pelanggaran (insiden)
  shift             VARCHAR(16)  NULL,                       -- Siang / Malam
  lokasi            TEXT         NULL,
  tindakan          VARCHAR(191) NULL,
  respon            TEXT         NULL,
  keterangan        TEXT         NULL,
  created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_tanggal (tanggal),
  INDEX idx_driver (nama_driver),
  INDEX idx_grup (grup_unit),
  INDEX idx_shift (shift),
  INDEX idx_jenis (jenis_pelanggaran),
  INDEX idx_kejadian (jenis_kejadian),
  INDEX idx_klasifikasi (klasifikasi)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
