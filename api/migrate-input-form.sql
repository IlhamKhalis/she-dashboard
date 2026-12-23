-- Migrasi untuk database `she` yang sudah ada (menambah kolom opsional dari form input).
-- Jalankan SEKALI:  mysql -u root -p she < api/migrate-input-form.sql
-- Kalau database dibuat baru dari api/schema.sql, kolom ini sudah termasuk (tidak perlu migrasi).

ALTER TABLE insiden
  ADD COLUMN nomor_polisi     VARCHAR(32)      NULL AFTER nickname_bus,
  ADD COLUMN jumlah_penumpang SMALLINT UNSIGNED NULL AFTER nama_pengemudi,
  ADD COLUMN kronologi        TEXT             NULL AFTER detail_lokasi,
  ADD COLUMN kerusakan        VARCHAR(255)     NULL AFTER kronologi;
