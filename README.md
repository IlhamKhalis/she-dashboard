# Dashboard SHE — Website

Rekreasi **Dashboard Keselamatan Kerja (SHE) PT KACEBE MURNI TRANSPORT** dari Looker Studio
menjadi website statis (HTML + JS + ECharts) dengan **2 halaman**:

| Halaman | File | Sumber data | Looker Studio |
|---|---|---|---|
| **Dashboard Kecelakaan** | `index.html` | Google Sheets — sheet `Data Kecelakaan` + `PM 85/2018` | `datastudio.google.com/s/uMTkdaTOxb4` |
| **Dashboard Pelanggaran** | `pelanggaran.html` | Google Sheets — spreadsheet Pelanggaran, sheet `Sheet1` | `datastudio.google.com/s/lKSvLXLivQo` |

Keduanya bisa diakses lewat tab di header. Susunan kartu, judul, jenis grafik, dan angka
mengikuti halaman Looker Studio masing-masing (filter default: tahun terbaru = 2026).
Data diolah oleh script Node (tanpa dependency) menjadi `data/*.json`, atau live dari MySQL
lewat endpoint PHP.

Angka dashboard kecelakaan tervalidasi sama dengan sheet `PM 85/2018` dan Looker: untuk 2026 →
total 200, lalu lintas 182, lalin berat 5, AR YTD 0,850, batas atas AR 1,162 (rata-rata 0,868 +
simpangan baku 0,294), batas atas SI 0,041 (rata-rata 0,014 + simpangan baku 0,027).

---

## Struktur

```
she-dashboard/
├─ index.html              Dashboard Kecelakaan (3 KPI + 20 kartu grafik)
├─ pelanggaran.html        Dashboard Pelanggaran (2 KPI + 10 kartu grafik/peta)
├─ input.html              Form input Data Kecelakaan & Control Room
├─ config.js               ★ URL API MySQL / data JSON, auto-refresh
├─ assets/
│  ├─ styles.css           tampilan responsif + gaya cetak (print/PDF)
│  ├─ input.css            tampilan halaman input
│  ├─ dashboard-tools.js   bersama: modal detail, unduh CSV & grafik PNG, toast, filter via URL
│  ├─ logo-mtrans.png      logo MTrans di header (latar transparan)
│  ├─ app.js               logika Dashboard Kecelakaan
│  ├─ pelanggaran.js       logika Dashboard Pelanggaran
│  └─ input.js             logika form input (POST + antrean lokal)
├─ data/
│  ├─ data.json            olahan Data Kecelakaan + PM 85/2018 (dipakai index.html)
│  ├─ pelanggaran.json     olahan sheet Pelanggaran (dipakai pelanggaran.html, termasuk lat/lon)
│  ├─ geocode-cache.json   cache geocode teks LOKASI -> [lat, lon] (Nominatim/OpenStreetMap)
│  ├─ import.sql           INSERT MySQL tabel insiden + exposure_bulanan
│  ├─ import-pelanggaran.sql  INSERT MySQL tabel pelanggaran
│  └─ raw/                 file mentah hasil unduhan
│     ├─ insiden-sheet.csv
│     ├─ pm-85-2018.csv
│     └─ pelanggaran-sheet.xlsx
├─ api/
│  ├─ schema.sql           struktur tabel MySQL
│  ├─ migrate-input-form.sql  migrasi kolom opsional untuk DB lama
│  ├─ config.sample.php    contoh konfigurasi koneksi
│  ├─ insiden.php          endpoint JSON Dashboard Kecelakaan (GET + POST)
│  └─ pelanggaran.php      endpoint JSON Dashboard Pelanggaran (GET + POST)
├─ apps-script/
│  └─ Code.gs              Web App Google Apps Script (form input -> Google Sheets, tanpa MySQL)
├─ .github/
│  └─ workflows/
│     └─ refresh-data.yml  GitHub Actions: refresh data/*.json otomatis dari Google Sheets
└─ scripts/
   ├─ build-data.mjs          ★ olah sheet Kecelakaan + PM 85/2018
   ├─ build-pelanggaran.mjs   ★ olah sheet Pelanggaran (xlsx) + geocode lokasi baru (Nominatim/OSM)
   └─ serve.mjs               server lokal
```

## Lihat lokal

```powershell
node scripts/serve.mjs
# buka http://localhost:5500  (kecelakaan),  /pelanggaran.html,  dan  /input.html
```

---

## Dashboard Kecelakaan (Looker: `uMTkdaTOxb4`)

### Rumus PM 85/2018

| Indikator | Rumus |
|---|---|
| Kecelakaan terhitung (H) | jumlah kecelakaan **Lalu Lintas** kategori **Ringan + Sedang + Berat** pada bulan itu (Near Miss & non lalin tidak dihitung) |
| **Accident Ratio (AR)** | `H × 100.000 ÷ Jumlah Kendaraan-Km` |
| **Severity Index (SI)** | `Korban Meninggal ÷ H` (0 jika H = 0) |
| Rata-rata tahunan | `AVERAGE` AR/SI 12 bulan dalam tahun berjalan |
| **Batas atas** | `rata-rata + STDEV` (simpangan baku sample) bulanan tahun berjalan |

### Kartu & grafik (urutan mengikuti Looker)

1. KPI dengan sparkline: **Total Kecelakaan** (200), **Total Kecelakaan Lalu Lintas** (182), **Total Kecelakaan Lalin (Berat)** (5).
2. **Accident Ratio by Per Month** — batang AR per bulan + garis *Batas Atas AR* & *Rata Rata AR*.
3. **Severity Index by Per Month** — batang SI per bulan + garis *Rata Rata SI* & *Batas Atas SI*.
4. **Accident Ratio by Year to Date** — batang AR kumulatif + garis batas.
5. **Severity Index by Year to Date** — batang SI kumulatif + garis batas.
6. **Tren Kecelakaan Lalu Lintas Per Minggu** — garis per minggu (1–52).
7. **Kecelakaan Lalu Lintas** — batang per bulan (13, 8, 11, 10, 20, 14, 14, 22, 21, 23, 13, 13).
8. **Total Kecelakaan** — batang Lalu Lintas vs Non Lalu Lintas (182 vs 18).
9. **Kategori Kecelakaan** — donut Ringan/Sedang/Berat/Nearmiss/Tidak diketahui.
10. **Berdasarkan Penyebab Umum** — batang per penyebab.
11. **Tren Kecelakaan Lalin Akibat TTA Driver** — batang per bulan.
12. **Berdasarkan Perilaku Tidak Aman Driver** — batang horizontal `Type/Jenis Kecelakaan` (Serempetan, Tabrak Depan, ...).
13. **Detail Lokasi Kecelakaan** — batang horizontal jenis lokasi (Jalan Umum/Jalan Negara, Jalan Toll, Pelabuhan, ...).
14. **Lokasi Kecelakaan** — batang horizontal rute (Gilimanuk - Denpasar, Lain - lain, Probolinggo - Ketapang, ...).
15. **Berdasarkan Masa Kerja Driver** — batang bucket masa kerja (Reling, < 3 bulan, > 3 bulan - 6 bulan, > 6 bulan - 1 tahun, > 1 tahun - 2 tahun, > 2 tahun).
16. **Berdasarkan Usia Driver** — batang bucket usia (25 - 30, 30 - 35, 35 - 40, 40 - 45, 45 - 50, 50 tahun, Tidak Terdata).
17. **Tren Kecelakaan Berdasarkan Masa Kerja Driver** — kombinasi batang + garis per bulan.
18. **Berdasarkan Nama Pengemudi** — batang top 25 pengemudi.
19. **Berdasarkan Nickname Bus** — batang alfabetis **semua** bus tanpa pengelompokan *Lainnya*
    (2026: 104 bus; semua tahun: 121 bus; bus `Tidak diketahui` tidak diikutkan). Label diputar 90°
    agar seluruh nama terbaca; grafik lebih tinggi (400px) dan punya **slider zoom** di bawah
    (geser/cubit untuk memperbesar; saat di-zoom label yang tampil menyesuaikan jumlah bar yang
    terlihat). Di layar sempit
    yang tidak memuat semua label, label ditampilkan tiap beberapa bus dan sisanya lewat tooltip.
20. **Hari Kecelakaan and Hari Bebas Kecelakaan** — batang 100% bertumpuk per bulan dengan label jumlah hari.
21. **Korelasi Pelanggaran Driver vs Insiden** — garis bulanan: Insiden (kecelakaan lalin) vs Pelanggaran (hanya baris pelanggaran dari `pelanggaran.json`).

Filter: Tahun, rentang tanggal, Jenis (Lalu Lintas/Non Lalu Lintas), Bus, Kategori; tombol Reset & Muat ulang.
Data 2026: 200 insiden (182 lalu lintas, 18 non lalu lintas); 2025: 50 insiden; 2024: 33 insiden.

## Dashboard Pelanggaran (Looker: `lKSvLXLivQo`)

Data berasal dari spreadsheet terpisah:
`https://docs.google.com/spreadsheets/d/18CcH0tW-qdbk_sFaGzIYAqktTYJj5yKO1YwaZi_YbJU`
(sheet **Sheet1**, 1.724 baris data, periode Nov 2025 – Des 2026; default tampilan tahun terbaru = 2026).

Format sheet ini "berantakan": kolom `No` kadang kosong, `GRUP UNIT` kadang bergeser ke kolom A,
`TANGGAL` kadang ada di kolom F kadang G, ada nilai `#N/A`/`#VALUE!`. Karena itu
`scripts/build-pelanggaran.mjs` membaca file `.xlsx` langsung dan mendeteksi posisi kolom per baris.

### Hanya pelanggaran (bukan insiden)

Sheet mencampur catatan **pelanggaran** (perilaku driver, kamera/DMS, cara berkendara) dengan
**insiden/kejadian lain** (Insiden Minor, Trouble, Kaca Pecah, Accident, Barang Hilang, Laporan
Dari Crew, Pelemparan Batu, Laporan pihak ketiga, Posisi Tidak Nyaman, Lainnya, Berhenti Lama,
DMS/DC Error, Pertikaian, Cekcok / Adu mulut, Tidak diketahui, Crew Sakit, Terkena lemparan,
Terkena kendaraan lain, Snack Hilang, Indikasi Paket Gelap, Penumpang Meninggal).

Looker hanya menghitung baris pelanggaran, sehingga setiap baris diberi field `klasifikasi`:

- `Pelanggaran` → 1.207 baris (2026: **887**, 240 driver unik)
- `Bukan Pelanggaran` → 517 baris (insiden/kejadian lain, tetap tersimpan di JSON/MySQL tapi tidak ditampilkan)

`assets/pelanggaran.js` menyaring `klasifikasi === "Pelanggaran"` (plus daftar cadangan bila
API/data lama belum punya kolom ini).

**Kenapa Looker menampilkan 879, web 887 (selisih 8 baris 2026)?** Looker membaca kolom
`TANGGAL` (teks) sebagai tanggal; 8 baris pelanggaran valid di sheet memakai format tanggal yang
tidak terbaca sebagai tanggal oleh Looker (nama bulan Indonesia panjang `Juni`/`Juli`/`Des`, atau
tahun dan jam menyatu), sehingga terbuang filter `Hanya 2026` / `Exclude Null Date`:

| Baris sheet | TANGGAL di sheet | Jenis | Bulan |
|---|---|---|---|
| 1150, 1151 | `24 Juni 2026 16:00:00 WIB` | Kamera Tidak Pas, Menggunakan HP | Jun (+2) |
| 1211, 1212 | `10 Juli 2026 ...` | Kamera Tidak Pas (2) | Jul |
| 1268 | `23 Juli 2026 22:17:54 WIB` | Merokok | Jul |
| 1291 | `28 Juli 2026 02:25.00 WIB` | Menggeser/Menutup Kamera | Jul (+4 total) |
| 1457 | `11 Sep 202605:45:53 WIB` (tahun & jam menyatu) | Menggunakan HP | Sep (+1) |
| 1721 | `21 Des 2026 15:23:44 WIB` | Menggeser/Menutup Kamera DMS | Des (+1) |

Kalau 8 baris itu dikeluarkan, angka web cocok persis dengan Looker: total 879, rincian 12 bulan
sama semua, shift Siang 435 / Malam 444, dan semua jenis pelanggaran sama (kategori
`Menggeser/Menutup Kamera ` dengan spasi di belakang di Looker = 1 baris dari 160 baris web).
Jadi selisih ini murni karena format `TANGGAL` di sheet, bukan data hilang atau cache Looker.
Script web sendiri membaca semua format itu (nama bulan panjang, tahun–jam menyatu, `Sept`,
`wib` huruf kecil, spasi ganda) sehingga datanya lengkap 887.

Catatan driver: KPI **DRIVER MELANGGAR** web = 240 nama unik (spasi dirapikan, tanpa
`Tidak diketahui`) dari 887 baris. Looker juga 240, tetapi dari 879 baris dan menghitung teks
mentah tanpa trim — mis. `"Sutrisno "` dan `"Sutrisno"` dianggap dua nama (kalau dirapikan
tinggal 239). Karena itu di chart top driver, `Dwi Atmoko Mardani` di Looker 13 sedangkan web 14
(baris `24 Juni` ikut terhitung di web), dan urutan Eko Suprianto/Dwi bisa berbeda. Agar Looker
ikut 887, perbaiki format `TANGGAL` kedelapan baris di sheet menjadi format standar
`DD Mon YYYY HH:MM:SS WIB` (mis. `24 Jun 2026 16:00:00 WIB`).

Catatan perbaikan: parser `.xlsx` sebelumnya (regex sel self-closing) sempat melewatkan 8 baris
yang kolom DRIVER 1/2/MELANGGAR-nya kosong dan tanggalnya di kolom G — 5 di antaranya pelanggaran
(4 Oktober + 1 Juli), sehingga web lama menampilkan 882 dan Oktober terlihat kurang 4.

### Pemetaan kolom sheet → data

| Kolom sheet `Sheet1` | Field | Catatan |
|---|---|---|
| `GRUP UNIT` | `grup_unit` | trayek/unit grup (DENPASAR - JAWA TIMUR, MALANG - PONOROGO - JAKARTA, ...) |
| `NAMA UNIT` | `bus` | nama unit bus (ADRIENNE, THERESIA, ...) |
| `DRIVER MELANGGAR` | `driver` | kosong → "Tidak diketahui" (tidak diikutsertakan di chart driver) |
| `TANGGAL` | `tanggal`, `jam` | format "01 Nov 2025 09:20:51 WIB" |
| `SHIFT` | `shift` | Siang / Malam |
| `JENIS KEJADIAN` | `jenis_pelanggaran` | detail, mis. "Menggunakan HP", "Merokok", "Insiden Minor" |
| `JENIS KEJADIAN` (dikelompokkan) | `jenis_kejadian` | Perilaku Driver, Kamera / DMS, Cara Berkendara, Insiden / Kecelakaan, Lainnya |
| `JENIS KEJADIAN` (klasifikasi) | `klasifikasi` | `Pelanggaran` / `Bukan Pelanggaran` |
| `LOKASI`, `TINDAKAN`, `RESPON`, `KETERANGAN` | sama | ditampilkan di API/JSON |

### Kartu & grafik (urutan mengikuti Looker)

1. KPI dengan sparkline: **Total Pelanggaran** (887) dan **DRIVER MELANGGAR** (240).
2. **Total Pelanggaran** — batang per bulan (Jan–Des: 126, 121, 80, 102, 96, 89, 88, 61, 49, 33, 31, 11).
3. **Tren Pelanggaran Per Minggu** — `Pelanggaran 2026` (garis merah + area, sumbu kiri) vs `Pelanggaran 2025` (garis kuning, sumbu kanan), minggu 1–52.
4. **Berdasarkan Jenis Pelanggaran** — batang jenis detail terurut menurun (Menggunakan HP 187, Merokok 170, Menggeser/Menutup Kamera 161, ...).
5. **Berdasarkan Shift** — donut Siang 49,6% vs Malam 50,4%.
6. **Jenis Kejadian Berdasarkan Shift** — batang bertumpuk per jenis detail (Siang amber, Malam gelap).
7. **Driver yang Sering Melanggar** — batang top 10 (Triyono 21, Silva Praditya 17, Eko Suprianto 14, ...).
8. **Peta sebaran lokasi** — bubble map Leaflet/OpenStreetMap ala Looker: **satu bulatan per titik
   alamat** hasil geocode teks `LOKASI` (lat/lon per baris di `data/pelanggaran.json`, sumber
   Nominatim/OpenStreetMap yang di-cache di `data/geocode-cache.json`; alamat yang sama digabung dan
   titik yang koordinatnya sama dijadikan satu bulatan). Ukuran bulatan proporsional jumlah
   pelanggaran (`radius = 2.6 + 2.9√n`, maks. 30 px), warna = grup unit dominan, fill semi
   transparan + garis putih. Alamat yang belum/tidak ditemukan di-geocode memakai perkiraan pusat
   kota/kabupaten dari tabel `GEO` di `assets/pelanggaran.js` (nama jalan dilewati agar *Jalan Raya
   Denpasar–Gilimanuk* tidak dianggap kota Denpasar; hasil geocode yang > 160 km dari kota di teks
   alamat ditolak). Hover menampilkan tooltip alamat + jumlah + grup dominan; klik bulatan membuka
   modal rincian baris lokasi tersebut. Lokasi baru otomatis di-geocode saat build / GitHub Actions
   (hanya alamat baru yang memanggil API; `node scripts/build-pelanggaran.mjs --no-geocode` untuk
   build offline tanpa jaringan).
9. **Berdasarkan Grup Unit** — batang top 9 grup + *Lainnya*.
10. **Pelanggaran Berdasarkan Jenis Kejadian 2026** — batang bertumpuk per jenis detail, seri = bulan Januari–Desember.
11. **Tren Per Minggu Pelanggaran yang Sering Terjadi** — 6 grafik kecil garis/area per minggu untuk 6 jenis teratas (Menggunakan HP, Menggeser/Menutup Kamera, Merokok, Membahayakan Pengguna Jalan Lain, Kamera Tidak Pas, Perlambatan Mendadak).

Filter: Tahun, rentang tanggal, Jenis Pelanggaran, Grup Unit, Shift; tombol Reset & Muat ulang.

---

## Fitur bersama kedua dashboard

Semua fitur bekerja statis di GitHub Pages (tanpa backend tambahan), memakai `assets/dashboard-tools.js`.

- **Filter tersimpan di URL & bisa dibagikan** — setiap perubahan filter langsung ditulis ke query
  string (`history.replaceState`). Parameter Kecelakaan: `tahun`, `from`, `to`, `jenis`, `bus`,
  `kategori`. Parameter Pelanggaran: `tahun`, `from`, `to`, `jenis`, `grup`, `shift`.
  Contoh: `pelanggaran.html?tahun=2026&jenis=Menggunakan%20HP&shift=Malam`.
  Membuka link tersebut langsung menampilkan filter yang sama; tombol **Salin link** menyalin URL
  lengkap ke clipboard dan menampilkan toast.
- **Unduh CSV** — tombol **Unduh CSV** mengekspor semua baris pada filter aktif (bukan hanya yang
  tampil di layar) dengan pemisah `;`, BOM UTF-8 agar rapi di Excel Indonesia, dan penjagaan formula
  injection (sel berawalan `= + - @` diberi tanda kutip tunggal). Kolom Kecelakaan 16, Pelanggaran 12.
- **Unduh grafik (PNG)** — setiap kartu grafik punya tombol kecil **PNG** di kanan atas judul
  (termasuk 6 grafik kecil tren mingguan di Dashboard Pelanggaran). Sekali klik menyimpan gambar
  resolusi 2× (`getDataURL` ECharts, latar putih) yang sudah dilengkapi header laporan: judul grafik,
  ringkasan filter aktif + jumlah baris, logo MTrans, serta footer sumber & waktu unduh. Nama file
  memuat halaman, nama grafik, dan stempel waktu, mis. `kecelakaan-ar-month-20261224-0902.png` atau
  `pelanggaran-mingguan-menggunakan-hp-20261224-0902.png`. Peta sebaran (Leaflet + tile OSM) tidak
  ikut karena tile lintas-domain tidak bisa diekspor langsung dari canvas.
- **Cetak / PDF** — tombol **Cetak / PDF** memanggil `window.print()`; CSS `@media print` (A4
  landscape) menyembunyikan filter/tombol/tab, menampilkan header laporan berisi judul, ringkasan
  filter aktif, jumlah baris, dan waktu cetak, lalu menyusun kartu agar tidak terpotong antar halaman.
  Pilih *Save as PDF* di dialog cetak browser.
- **Klik grafik → detail baris** — klik batang/titik/donut/judul grafik kecil membuka modal berisi
  tabel baris yang membentuk angka tersebut (maks. 300 baris per tampilan; persempit filter atau
  unduh CSV untuk daftar penuh), sudah diurutkan terbaru, dengan tombol Tutup / Esc / klik latar.
- **Pencarian cepat driver / bus** — kotak **Cari driver / bus…** (Enter atau tombol Cari) mencari
  nama pengemudi atau nickname bus tanpa membedakan huruf besar/kecil di antara baris yang lolos
  filter aktif, lalu menampilkan hasilnya di modal.
- **Logo MTrans** — logo perusahaan dipasang di header ketiga halaman (badge putih transparan di
  atas latar topbar). Sumber: `logo-mtrans.png` (640×192, latar abu-abu dihapus).

---

## Alur data

### A. Statis (paling cepat, tanpa server)

Website membaca `data/data.json` dan `data/pelanggaran.json`.

```powershell
node scripts/build-data.mjs --fetch --sql          # sheet Kecelakaan + PM 85/2018
node scripts/build-pelanggaran.mjs --fetch --sql   # sheet Pelanggaran
git add -A; git commit -m "Update data"; git push
```

- `--fetch` mengunduh ulang sumber dari Google Sheets (pastikan link tetap publik).
- `--sql` sekaligus menulis `data/import.sql` / `data/import-pelanggaran.sql`.
- Tanpa `--fetch`: `build-data.mjs` memakai CSV di `data/raw/`; `build-pelanggaran.mjs` memakai
  `data/raw/pelanggaran-sheet.xlsx`. `build-pelanggaran.mjs --sample` membuat data contoh.

### B. MySQL (data live dari database)

GitHub Pages statis, jadi browser tidak boleh memegang password MySQL. Alurnya:

```
MySQL → api/insiden.php & api/pelanggaran.php (hosting PHP) → JSON → website di GitHub Pages
```

1. **Buat database & tabel**

   ```bash
   mysql -u root -p < api/schema.sql
   ```

2. **Import data**

   ```powershell
   node scripts/build-data.mjs --sql
   node scripts/build-pelanggaran.mjs --fetch --sql
   ```

   Import `data/import.sql` dan `data/import-pelanggaran.sql` lewat phpMyAdmin / MySQL Workbench /
   `mysql -u root -p she < data/import.sql`. Isi: `insiden` (289 baris), `exposure_bulanan`
   (24 bulan, 2025–2026), `pelanggaran` (1.724 baris, kolom `klasifikasi` sudah termasuk).

   Kalau database sudah dibuat dari `schema.sql` versi lama (sebelum form input ada), jalankan
   sekali: `mysql -u root -p she < api/migrate-input-form.sql`.

3. **Upload API** ke hosting PHP, salin `api/config.sample.php` → `api/config.php`,
   isi kredensial, set `allowed_origin` ke `https://USERNAME.github.io`, dan isi `write_token`
   dengan string acak panjang (token untuk form input).

4. **Arahkan website** — edit `config.js`:

   ```js
   window.SHE_CONFIG = {
     apiUrl: "https://domainanda.com/api/insiden.php",
     dataUrl: "data/data.json",
     apiPelanggaranUrl: "https://domainanda.com/api/pelanggaran.php",
     pelanggaranUrl: "data/pelanggaran.json",
     refreshMs: 300000,           // auto-refresh 5 menit (0 = mati)
   };
   ```

5. **Deploy ke GitHub Pages** — push folder `she-dashboard` ke repo, lalu
   *Settings → Pages → Branch: main / root*. `.nojekyll` sudah disertakan.

> Saat data di Google Sheets bertambah, untuk mode MySQL Anda tinggal memperbarui tabel
> (mis. import ulang file SQL di atas). Untuk mode statis, jalankan script `--fetch` lalu push.

### C. Google Apps Script (form input → Google Sheets, tanpa MySQL)

Opsi gratis: form `input.html` menulis langsung ke dua spreadsheet sumber lewat **Web App
Google Apps Script** (`apps-script/Code.gs`). Dashboard tetap membaca `data/*.json`, jadi setelah
input tinggal jalankan ulang `build-data.mjs --fetch` / `build-pelanggaran.mjs --fetch`.

1. **Buat project Apps Script**

   Buka <https://script.google.com> → **New project** → ganti isi `Code.gs` dengan file
   `apps-script/Code.gs` → simpan.

2. **Isi token** (jangan ditulis di kode)

   **Project Settings** (ikon gerigi) → **Script properties** → **Add script property**:

   | Property | Nilai |
   |---|---|
   | `WRITE_TOKEN` | string acak panjang (nanti diketik di kolom "Token akses" halaman input) |
   | `KECELAKAAN_SHEET_ID` | opsional — default sudah ID spreadsheet Data Kecelakaan |
   | `PELANGGARAN_SHEET_ID` | opsional — default sudah ID spreadsheet Pelanggaran |

3. **Deploy**

   **Deploy** → **New deployment** → pilih **Web app**:

   - *Execute as*: **Me**
   - *Who has access*: **Anyone** (supaya halaman statis bisa mengirim data tanpa login Google)
   - Klik **Deploy**, izinkan akses, lalu salin URL yang berakhiran `/exec`.

4. **Hubungkan ke website** — isi `appsScriptUrl` di `config.js`:

   ```js
   window.SHE_CONFIG = {
     appsScriptUrl: "https://script.google.com/macros/s/XXXX/exec",
     dataUrl: "data/data.json",
     pelanggaranUrl: "data/pelanggaran.json",
     // apiUrl / apiPelanggaranUrl biarkan kosong bila memakai Apps Script
   };
   ```

5. **Pakai** — buka `input.html`, isi **Token akses** = `WRITE_TOKEN`, simpan data.
   Cek baris baru di Google Sheets, lalu perbarui dashboard:

   ```powershell
   node scripts/build-data.mjs --fetch --sql
   node scripts/build-pelanggaran.mjs --fetch --sql
   ```

Cara kerja singkat:

- `appsScriptUrl` (bila diisi) dipakai untuk kedua form dan mengalahkan `apiUrl` / `apiPelanggaranUrl`.
- Request dikirim sebagai `POST` dengan `Content-Type: text/plain` (tanpa preflight CORS),
  body JSON `{ token, type: "kecelakaan" | "control", payload }`. Token tidak lewat header.
- `doPost` memvalidasi token, field wajib, tanggal/jam, lalu menambah **1 baris** di tab yang sesuai:
  - **kecelakaan** → spreadsheet *Data Kecelakaan*, tab gid `488599597` (kolom C–AE, format tanggal
    `M/D/YYYY`, jam `HH.MM wib`, teks kronologi, `Status Korban` = `Meninggal` bila dicentang);
  - **control** → spreadsheet *Pelanggaran*, tab `Sheet1` (kolom B–N, tanggal `23 Des 2026 23:30:00 WIB`).
  Kolom dicari berdasarkan **nama header** (bukan nomor kolom tetap), dan baris baru dipaksa
  berformat teks (`@`) agar tanggal/jam tidak diubah otomatis oleh Google Sheets.
- Respons Apps Script selalu HTTP 200; form membaca `{ ok: true, rowNumber, row }` atau
  `{ ok: false, error, fields }`. Bila URL tidak bisa dihubungi, data masuk antrean lokal seperti biasa.
- ID `INS-xxxx` / `PLG-xxxx` tidak disimpan di sheet (ID dibuat saat `build-*.mjs` dijalankan).
- Deploy ulang (**Deploy → Manage deployments → Edit → Version: New version**) setiap kali
  `Code.gs` diubah. Selalu pakai URL **`/exec`** (bukan `/dev` — URL `/dev` hanya untuk akun Google
  pemilik dan tidak cocok untuk dipanggil dari website).
- Uji cepat: buka URL `/exec` di browser → harus muncul JSON `{"ok":true,"mode":"apps-script",...}`.

### D. Hosting GitHub Pages + refresh otomatis (GitHub Actions)

Website statis (`index.html`, `pelanggaran.html`, `input.html`, `assets/`, `data/`, `config.js`)
di-hosting gratis di **GitHub Pages**; form input menulis ke Google Sheets lewat Apps Script.

1. Buat repo **publik** di GitHub, push folder `she-dashboard` ke branch `main`.
2. Repo → **Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save**.
   `.nojekyll` sudah ada sehingga file `_*` tidak diabaikan.
3. Situs aktif di `https://USERNAME.github.io/she-dashboard/` (± 1 menit).
4. `config.js` → `appsScriptUrl` sudah diisi URL Web App `/exec` (boleh terlihat publik;
   yang rahasia hanya `WRITE_TOKEN`).

**Refresh otomatis** — `.github/workflows/refresh-data.yml` menjalankan
`build-data.mjs --fetch` + `build-pelanggaran.mjs --fetch` tiap 3 jam (UTC) dan bisa dipicu manual
di tab **Actions → Refresh data dari Google Sheets → Run workflow**. Bila isi `data/*.json` berubah,
workflow otomatis commit & push (`chore: refresh data dari Google Sheets (...)`); bila tidak ada
perubahan, tidak ada commit. Karena workflow butuh izin menulis, pastikan
**Settings → Actions → General → Workflow permissions = Read and write permissions**.

Refresh manual di komputer:

```powershell
node scripts/build-data.mjs --fetch
node scripts/build-pelanggaran.mjs --fetch
git add data; git commit -m "Update data"; git push
```

> Dokumen internal berisi data pribadi (`ringkasan-driver-zakaria-maskur.*`,
> `ringkasan-data-control-room.*`, `materi-safety-talk.*`) dikecualikan lewat `.gitignore` dan
> tetap tersedia di folder lokal. `data/import*.sql` dan `api/config.php` juga tidak ikut repo.

---

## Form Input Data (`input.html`)

Halaman `input.html` (tab **Input Data** di header dashboard) berisi dua form:

| Form | Isi | Tujuan |
|---|---|---|
| **Data Kecelakaan** | tanggal, jam, jenis, kategori, tipe kecelakaan, unit/bus, nopol, jumlah penumpang, driver, usia, masa kerja, lokasi, penyebab, kerusakan, TTA, kronologi, korban meninggal | Apps Script → sheet *Data Kecelakaan*, atau `POST api/insiden.php` → tabel `insiden` |
| **Control Room** | tanggal, jam, shift (otomatis), jenis kejadian/pelanggaran, klasifikasi (otomatis), driver, grup unit, unit/bus, lokasi, tindakan, keterangan, respon | Apps Script → sheet *Pelanggaran*, atau `POST api/pelanggaran.php` → tabel `pelanggaran` |

Cara kerja:

- **Google Apps Script** — isi `appsScriptUrl` di `config.js`; token = Script Property `WRITE_TOKEN`
  (lihat bagian *C. Google Apps Script* di atas). Data langsung masuk Google Sheets sumber.
- **Langsung ke MySQL** — panel **Token akses** diisi nilai `write_token` dari `api/config.php`
  (disimpan di browser, dikirim lewat header `X-Write-Token`). ID baru dibuat otomatis (`INS-xxxx` /
  `PLG-xxxx`), bucket masa kerja, TTA, kategori kejadian, dan klasifikasi dihitung di server.
- **Tanpa backend / server gagal** — bila `appsScriptUrl` dan `apiUrl` / `apiPelanggaranUrl` di `config.js`
  kosong atau server tidak bisa dihubungi, entri masuk **antrean lokal** (localStorage browser) dan bisa
  diekspor ke **JSON** atau **SQL** (tinggal `mysql -u root -p she < hasil-ekspor.sql`), lalu diimpor dan
  dihapus dari antrean.
- **Aturan Control Room** — `insiden minor, trouble, kaca pecah, accident, barang hilang, ...` otomatis
  ditandai **Bukan Pelanggaran** (tidak dihitung di Dashboard Pelanggaran). Daftar ini sama dengan
  `BUKAN_PELANGGARAN` di `scripts/build-pelanggaran.mjs` dan `api/pelanggaran.php`.
- **Dashboard** — data baru tampil setelah halaman dashboard dimuat ulang (mode MySQL), atau setelah
  `build-data.mjs --fetch` / `build-pelanggaran.mjs --fetch` dijalankan ulang (mode JSON statis maupun
  Apps Script) lalu di-push.
- **Autocomplete** — semua kolom yang punya daftar acuan (driver, bus, grup unit, jenis kecelakaan,
  rute/lokasi, jenis pelanggaran, tindakan) menampilkan dropdown saran yang bisa dicari di tengah
  kata (mis. ketik `agus` → Agus Joko, Agus Ruspito, Agus Siswanto). Navigasi dengan panah atas/bawah
  + Enter atau klik; nilai tetap boleh diketik bebas.
- **Validasi tanggal & jam** — tanggal harus tanggal kalender yang nyata, tidak boleh di masa depan
  (input `max` = hari ini), dan tidak lebih lampau dari 1 Januari 2020; jam harus berformat `HH:MM`.
  Pelanggaran ditandai merah di kolom terkait dan fokus pindah ke kolom pertama yang salah.
- **Peringatan duplikat** — sebelum menyimpan, form membandingkan data dengan JSON tersimpan dan
  antrean lokal:
  - Kecelakaan: kunci `tanggal | jam | bus | driver`.
  - Control Room: kunci `tanggal | jam | bus | driver | jenis pelanggaran`.
  Jika ada yang mirip, muncul kotak peringatan kuning di bawah form (langsung saat mengisi) dan
  konfirmasi *"Data serupa sudah ada di … Tetap simpan data ini?"* saat submit. Duplikat tidak
  diblokir keras karena di data Control Room ada beberapa baris kembar yang sah (mis. satu driver
  melanggar dua kali di jam yang sama).

---

## Menyesuaikan

| Ingin ubah | Di mana |
|---|---|
| Judul / nama perusahaan | `index.html`, `pelanggaran.html` (header), `config.js` |
| Warna tema | `assets/styles.css` bagian `:root` |
| Nama kolom spreadsheet kecelakaan | `ALIAS` di `assets/app.js` dan mapping `C`/`P` di `scripts/build-data.mjs` |
| Mapping kolom & ID sheet pelanggaran | konstanta `SHEET_ID` dan `clean`/`rowsToRecords` di `scripts/build-pelanggaran.mjs` |
| Daftar jenis yang bukan pelanggaran | konstanta `BUKAN_PELANGGARAN` di `scripts/build-pelanggaran.mjs`, `assets/pelanggaran.js`, `assets/input.js`, `api/pelanggaran.php`, `apps-script/Code.gs` |
| Koordinat peta lokasi pelanggaran | geocode Nominatim/OSM via `scripts/build-pelanggaran.mjs` + cache `data/geocode-cache.json`; fallback pusat kota/kabupaten di objek `GEO` `assets/pelanggaran.js` |
| Ukuran kartu grafik | `index.html` / `pelanggaran.html`, class `w4` `w6` `w8` `w12` |
| Rumus AR/SI | `computeLimits()` dan blok `monthly` di `assets/app.js` |
| Bucket usia / masa kerja | `ageBucket()` / `BUCKETS` di `assets/app.js`, `normBucket()` di `scripts/build-data.mjs` |

Catatan pemetaan kolom penting di sheet **Data Kecelakaan**:

| Kolom sheet | Dipakai sebagai |
|---|---|
| `Date`, `Jam` | tanggal & jam kejadian |
| `Kategori Kecelakaan` | Ringan / Sedang / Berat / Near Miss |
| `Jenis Kecelakaan` | Lalu Lintas / Non Lalu Lintas |
| `Type/Jenis Kecelakaan` | jenis kecelakaan (Serempetan, Tabrak Depan, ...) untuk grafik *Berdasarkan Perilaku Tidak Aman Driver* |
| `Jenis/Type` | nickname bus |
| `Nama Orang Terlibat` | nama pengemudi (bagian sebelum `/` bila ada dua nama) |
| `Usia` | usia driver (fallback hitung dari `Tgl Lahir`); > 80 / kosong → "Tidak Terdata" |
| `Masa Kerja di Mtrans`, `Masa Kerja` | masa kerja (bulan) & bucket masa kerja; kosong ditampilkan sebagai "Reling" seperti di Looker |
| `Lokasi Kecelakaan` | jenis lokasi (Jalan Umum/Jalan Negara, Jalan Toll, Pelabuhan, ...) |
| `Detail Lokasi` | rute (Gilimanuk - Denpasar, Probolinggo - Ketapang, ...) |
| `Penyebab` | penyebab umum; `Perilaku Tidak Aman Driver` = TTA driver |
| `Tindakan Tidak Aman` | deskripsi perilaku tidak aman |
| `Status Korban` | mengandung "Meninggal" → korban meninggal |

Kolom `eksposur` (`Jumlah Kendaraan-Km`, `Korban Meninggal`) diambil dari sheet **PM 85/2018**
dan disimpan di tabel `exposure_bulanan` (`bulan`, `km`, `korban_meninggal`).

## Catatan keamanan

- Jangan pernah menaruh kredensial MySQL di `config.js` atau file statis apa pun.
- `api/config.php` berisi password & `write_token` — sudah masuk `.gitignore`.
- `api/insiden.php` & `api/pelanggaran.php` memakai *prepared statement* untuk SELECT dan INSERT.
  POST hanya diterima bila header `X-Write-Token` sama dengan `write_token`; kosongkan `write_token`
  untuk menonaktifkan form input.
- Batasi `allowed_origin` ke domain Anda setelah uji coba selesai.
- Siapa pun yang tahu `write_token` bisa menambah data — bagikan hanya ke petugas yang berwenang
  dan ganti token bila bocor.
- Apps Script: `WRITE_TOKEN` disimpan di **Script Properties** (tidak ikut repo). Web App harus
  di-deploy dengan akses **Anyone** agar bisa dipanggil dari GitHub Pages — karena itu token adalah
  satu-satunya pengaman; jangan bagikan URL + token ke publik, dan ganti token bila bocor.
