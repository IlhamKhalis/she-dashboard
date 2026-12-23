/**
 * Google Apps Script — backend form input Dashboard SHE (tanpa MySQL).
 *
 * Fungsi:
 *   - Menerima POST dari input.html (JSON: { token, type, payload }).
 *   - Menambah baris baru ke Google Sheets sumber:
 *       type "kecelakaan" -> Spreadsheet "Data Kecelakaan" (tab gid 488599597)
 *       type "control"     -> Spreadsheet "Pelanggaran" (tab "Sheet1")
 *   - Karena data masuk ke sheet yang sama dengan sumber dashboard, cukup jalankan
 *       node scripts/build-data.mjs --fetch --sql
 *       node scripts/build-pelanggaran.mjs --fetch --sql
 *     untuk memperbarui data dashboard.
 *
 * Cara pasang (ringkas — detailnya di README.md):
 *   1. Buka https://script.google.com  ->  New project  ->  tempel file ini sebagai Code.gs.
 *   2. Project Settings (ikon gerigi) -> Script properties -> Add script property:
 *        WRITE_TOKEN = <string acak panjang, sama dengan kolom "Token akses" di input.html>
 *      (opsional) KECELAKAAN_SHEET_ID / PELANGGARAN_SHEET_ID bila ID sheet berubah.
 *   3. Deploy -> New deployment -> Web app:
 *        Execute as: Me
 *        Who has access: Anyone
 *      Salin URL Web App (.../exec), isi sebagai appsScriptUrl di config.js.
 *   4. Isi "Token akses" di halaman input.html, lalu coba simpan 1 data.
 *
 * Catatan keamanan: token TIDAK ditulis di kode ini — simpan di Script Properties.
 * Siapa pun yang punya URL + token bisa menambah baris, jadi jaga kerahasiaan token.
 */

var CONFIG = {
  KECELAKAAN_SHEET_ID: '19K6Vb7lnHYwAuSd2zxAEWsR_FozN7sjz1qvj9P3C9fY',
  KECELAKAAN_GID: 488599597,
  PELANGGARAN_SHEET_ID: '18CcH0tW-qdbk_sFaGzIYAqktTYJj5yKO1YwaZi_YbJU',
  PELANGGARAN_SHEET_NAME: 'Sheet1'
};

/* ==================== doGet / doPost ==================== */

function doGet() {
  return jsonOut_({
    ok: true,
    mode: 'apps-script',
    service: 'SHE Input Web App',
    pesan: 'Gunakan POST dari halaman input.html untuk menyimpan data.'
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = {};
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    } catch (err) {
      return jsonOut_({ ok: false, error: 'Format data tidak valid (JSON).' });
    }
    if (!body || typeof body !== 'object') {
      return jsonOut_({ ok: false, error: 'Format data tidak valid.' });
    }

    var expected = prop_('WRITE_TOKEN', '');
    if (!expected) {
      return jsonOut_({
        ok: false,
        error: 'Server belum dikonfigurasi: isi Script Property WRITE_TOKEN di Apps Script.'
      });
    }
    var sent = String(body.token || '');
    if (!sent || sent !== expected) {
      return jsonOut_({ ok: false, error: 'Token akses salah atau belum diisi.' });
    }

    var type = String(body.type || '');
    if (type !== 'kecelakaan' && type !== 'control') {
      return jsonOut_({ ok: false, error: 'Jenis form tidak dikenal.' });
    }
    var payload = (body.payload && typeof body.payload === 'object') ? body.payload : {};
    var res = (type === 'kecelakaan') ? validateKecelakaan_(payload) : validateControl_(payload);
    if (res.errors && Object.keys(res.errors).length) {
      return jsonOut_({ ok: false, error: 'Data belum lengkap/valid.', fields: res.errors });
    }

    lock.waitLock(15000);
    try {
      var saved = (type === 'kecelakaan') ? appendKecelakaan_(res.data) : appendControl_(res.data);
      return jsonOut_({
        ok: true,
        mode: 'apps-script',
        rowNumber: saved.rowNumber,
        sheet: saved.sheet,
        row: saved.row
      });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: 'Gagal menyimpan ke Google Sheets: ' + (err && err.message ? err.message : err)
    });
  }
}

/* ==================== util ==================== */

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function prop_(key, fallback) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  return (v === null || v === undefined || v === '') ? fallback : String(v);
}

function str_(v) {
  return String(v === null || v === undefined ? '' : v).trim();
}

function limit_(s, max) {
  s = str_(s);
  return s.length > max ? s.substring(0, max) : s;
}

function numOrNull_(v) {
  var s = str_(v);
  if (s === '') return null;
  var n = Number(s.replace(',', '.'));
  return isFinite(n) ? n : null;
}

function isIntInRange_(v, min, max) {
  return v !== null && isFinite(v) && Math.floor(v) === v && v >= min && v <= max;
}

function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}

function tanggalValid_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var p = s.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
}

function jamValid_(s) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** ISO "2026-12-23" -> "12/23/2026" (format kolom Date di sheet Data Kecelakaan) */
function tanggalUS_(iso) {
  var p = iso.split('-');
  return Number(p[1]) + '/' + Number(p[2]) + '/' + p[0];
}

var BULAN_INDO = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** ISO "2026-12-23" -> "23 Des 2026" (format kolom TANGGAL di sheet Pelanggaran) */
function tanggalIndo_(iso) {
  var p = iso.split('-');
  return Number(p[2]) + ' ' + BULAN_INDO[Number(p[1]) - 1] + ' ' + p[0];
}

function bucketMasaKerja_(bulan) {
  if (bulan === null || bulan === undefined || bulan <= 0) return 'Reling';
  if (bulan < 3) return '< 3 bulan';
  if (bulan <= 6) return '> 3 bulan - 6 bulan';
  if (bulan <= 12) return '> 6 bulan - 1 tahun';
  if (bulan <= 24) return '> 1 tahun - 2 tahun';
  return '> 2 tahun';
}

/** Sama dengan BUKAN_PELANGGARAN di scripts/build-pelanggaran.mjs & assets/input.js */
function bukanPelanggaranSet_() {
  var list = [
    'insiden minor', 'trouble', 'kaca pecah', 'accident', 'barang hilang',
    'laporan dari crew', 'pelemparan batu', 'laporan pihak ketiga',
    'posisi tidak nyaman', 'lainnya', 'berhenti lama', 'dms/dc error',
    'pertikaian', 'cekcok / adu mulut', 'tidak diketahui', 'crew sakit',
    'terkena lemparan', 'terkena kendaraan lain', 'snack hilang',
    'indikasi paket gelap', 'penumpang meninggal'
  ];
  var set = {};
  list.forEach(function (x) { set[x] = true; });
  return set;
}

function klasifikasiDari_(detail) {
  var key = str_(detail).toLowerCase();
  return bukanPelanggaranSet_()[key] ? 'Bukan Pelanggaran' : 'Pelanggaran';
}

function kategoriKejadian_(detail) {
  var s = str_(detail).toLowerCase();
  if (/kamera/.test(s)) return 'Kamera / DMS';
  if (/menggunakan hp|bermain hp|menelepon|merokok|menguap|mata terpejam|mengantuk|seragam|posisi tidak nyaman/.test(s)) return 'Perilaku Driver';
  if (/membahayakan|perlambatan|bahu jalan|lampu merah|headway|forward collision/.test(s)) return 'Cara Berkendara';
  if (/accident|incident|insiden minor|trouble|kaca pecah|pelemparan|barang hilang|laporan/.test(s)) return 'Insiden / Kecelakaan';
  return 'Lainnya';
}

function shiftDariJam_(jam) {
  var h = parseInt(String(jam || '').slice(0, 2), 10);
  if (!isFinite(h)) return 'Malam';
  return (h >= 6 && h < 18) ? 'Siang' : 'Malam';
}

/* ==================== validasi + normalisasi ==================== */

function validateKecelakaan_(p) {
  var errors = {};
  var tanggal = str_(p.tanggal);
  var jam = str_(p.jam);
  if (!tanggalValid_(tanggal)) errors.tanggal = 'Tanggal wajib diisi dengan format YYYY-MM-DD.';
  if (!jamValid_(jam)) errors.jam = 'Jam wajib diisi dengan format HH:MM (00:00–23:59).';

  var jenis = str_(p.jenis);
  if (jenis !== 'Lalu Lintas' && jenis !== 'Non Lalu Lintas') {
    errors.jenis = 'Jenis harus "Lalu Lintas" atau "Non Lalu Lintas".';
  }
  var kategori = str_(p.kategori);
  if (['Ringan', 'Sedang', 'Berat', 'Near Miss'].indexOf(kategori) < 0) {
    errors.kategori = 'Kategori harus Ringan, Sedang, Berat, atau Near Miss.';
  }
  var bus = limit_(p.nickname_bus, 128);
  if (!bus) errors.nickname_bus = 'Nama unit/bus wajib diisi.';
  var driver = limit_(p.nama_pengemudi, 128);
  if (!driver) errors.nama_pengemudi = 'Nama driver wajib diisi.';
  var penyebab = limit_(p.penyebab_umum, 191);
  if (!penyebab) errors.penyebab_umum = 'Penyebab wajib dipilih/diisi.';

  var usia = numOrNull_(p.usia_driver);
  if (str_(p.usia_driver) !== '' && !isIntInRange_(usia, 15, 80)) {
    errors.usia_driver = 'Usia driver harus angka 15–80.';
  }
  var mk = numOrNull_(p.masa_kerja_bulan);
  if (str_(p.masa_kerja_bulan) !== '' && !isIntInRange_(mk, 0, 600)) {
    errors.masa_kerja_bulan = 'Masa kerja (bulan) harus angka 0–600.';
  }
  var penumpang = numOrNull_(p.jumlah_penumpang);
  if (str_(p.jumlah_penumpang) !== '' && !isIntInRange_(penumpang, 0, 500)) {
    errors.jumlah_penumpang = 'Jumlah penumpang harus angka 0–500.';
  }

  var meninggal = (p.meninggal === true || p.meninggal === 1 || p.meninggal === '1' ||
                   p.meninggal === 'true' || p.meninggal === 'on' || p.meninggal === 'ya');

  var data = {
    tanggal: tanggal,
    jam: jam,
    jenis: jenis,
    kategori: kategori,
    jenis_kecelakaan: limit_(p.jenis_kecelakaan, 127) || 'Tidak diketahui',
    nickname_bus: bus,
    nomor_polisi: limit_(p.nomor_polisi, 32),
    jumlah_penumpang: penumpang,
    nama_pengemudi: driver,
    usia_driver: usia,
    masa_kerja_bulan: mk,
    masa_kerja: bucketMasaKerja_(mk),
    lokasi_jenis: limit_(p.lokasi_jenis, 128) || 'Tidak diketahui',
    lokasi: limit_(p.lokasi, 191) || 'Tidak diketahui',
    detail_lokasi: limit_(p.detail_lokasi, 255),
    kronologi: limit_(p.kronologi, 5000),
    kerusakan: limit_(p.kerusakan, 255),
    penyebab_umum: penyebab,
    perilaku_tidak_aman: limit_(p.perilaku_tidak_aman, 500),
    tta: /perilaku tidak aman driver/i.test(penyebab) ? 1 : 0,
    meninggal: meninggal
  };
  return { errors: errors, data: data };
}

function validateControl_(p) {
  var errors = {};
  var tanggal = str_(p.tanggal);
  var jam = str_(p.jam);
  if (!tanggalValid_(tanggal)) errors.tanggal = 'Tanggal wajib diisi dengan format YYYY-MM-DD.';
  if (!jamValid_(jam)) errors.jam = 'Jam wajib diisi dengan format HH:MM (00:00–23:59).';

  var detail = limit_(p.jenis_pelanggaran, 191);
  if (!detail) errors.jenis_pelanggaran = 'Jenis kejadian wajib diisi.';

  var klas = str_(p.klasifikasi);
  if (klas !== 'Pelanggaran' && klas !== 'Bukan Pelanggaran') {
    klas = detail ? klasifikasiDari_(detail) : 'Pelanggaran';
  }
  var shift = str_(p.shift);
  if (shift !== 'Siang' && shift !== 'Malam') {
    shift = jamValid_(jam) ? shiftDariJam_(jam) : 'Malam';
  }

  var data = {
    tanggal: tanggal,
    jam: jam,
    nama_driver: limit_(p.nama_driver, 128),
    grup_unit: limit_(p.grup_unit, 128),
    nickname_bus: limit_(p.nickname_bus, 128),
    jenis_pelanggaran: detail,
    klasifikasi: klas,
    shift: shift,
    lokasi: limit_(p.lokasi, 500),
    tindakan: limit_(p.tindakan, 191),
    respon: limit_(p.respon, 2000),
    keterangan: limit_(p.keterangan, 2000)
  };
  return { errors: errors, data: data };
}

/* ==================== akses Google Sheets ==================== */

function normHeader_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
}

function sheetHeaderMap_(sheet, headerRow) {
  var width = Math.max(sheet.getLastColumn(), 1);
  var values = sheet.getRange(headerRow, 1, 1, width).getValues()[0];
  var map = {};
  for (var i = 0; i < values.length; i++) {
    var key = normHeader_(values[i]);
    if (key && !(key in map)) map[key] = i + 1; // kolom berbasis 1
  }
  return map;
}

function getSheetKecelakaan_() {
  var id = prop_('KECELAKAAN_SHEET_ID', CONFIG.KECELAKAAN_SHEET_ID);
  var ss = SpreadsheetApp.openById(id);
  var gid = Number(prop_('KECELAKAAN_GID', CONFIG.KECELAKAAN_GID));
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getSheetId() === gid) return sheets[i];
  }
  // fallback: cari tab yang header-nya punya "Kategori Kecelakaan"
  for (var j = 0; j < sheets.length; j++) {
    var m = sheetHeaderMap_(sheets[j], 1);
    if (m['KATEGORI KECELAKAAN'] && m['KRONOLOGI KECELAKAAN']) return sheets[j];
  }
  throw new Error('Tab sheet Data Kecelakaan (gid ' + gid + ') tidak ditemukan.');
}

function getSheetPelanggaran_() {
  var id = prop_('PELANGGARAN_SHEET_ID', CONFIG.PELANGGARAN_SHEET_ID);
  var ss = SpreadsheetApp.openById(id);
  var name = prop_('PELANGGARAN_SHEET_NAME', CONFIG.PELANGGARAN_SHEET_NAME);
  var sheet = ss.getSheetByName(name) || ss.getSheets()[0];
  if (!sheet) throw new Error('Sheet Pelanggaran tidak ditemukan.');
  return sheet;
}

/* ==================== append baris ==================== */

function appendKecelakaan_(d) {
  var sheet = getSheetKecelakaan_();
  var map = sheetHeaderMap_(sheet, 1);
  var wajib = ['KATEGORI KECELAKAAN', 'JENIS KECELAKAAN', 'DATE', 'JAM', 'JENIS/TYPE', 'NAMA ORANG TERLIBAT', 'PENYEBAB'];
  wajib.forEach(function (h) {
    if (!map[h]) throw new Error('Kolom "' + h + '" tidak ditemukan di sheet Data Kecelakaan.');
  });

  var width = Math.max(sheet.getLastColumn(), 1);
  var rowNo = sheet.getLastRow() + 1;
  var values = [];
  for (var i = 0; i < width; i++) values.push('');

  function put(header, val) {
    var c = map[normHeader_(header)];
    if (c) values[c - 1] = (val === null || val === undefined) ? '' : val;
  }

  put('Kategori Kecelakaan', d.kategori);
  put('Jenis Kecelakaan', d.jenis);
  // Format sama dengan baris lain: "12/23/2026" dan "23.48 wib"
  put('Date', tanggalUS_(d.tanggal));
  put('Jam', d.jam.replace(':', '.') + ' wib');
  put('Unit/Alat Terlibat', 'Bus');
  put('Jenis/Type', d.nickname_bus);
  put('Nomer', d.nomor_polisi);
  put('Nama Orang Terlibat', d.nama_pengemudi);
  put('Jumlah Penumpang', d.jumlah_penumpang === null ? '' : d.jumlah_penumpang);
  put('Jabatan', 'Driver');
  put('Usia', d.usia_driver === null ? '' : d.usia_driver);
  put('Jenis Kelamin', 'Laki');
  put('Masa Kerja di Mtrans', d.masa_kerja_bulan === null ? '' : d.masa_kerja_bulan);
  put('Masa Kerja', d.masa_kerja);
  put('Lokasi Kecelakaan', d.lokasi_jenis);
  put('Detail Lokasi Kecelakaan', d.detail_lokasi);
  put('Detail Lokasi', d.lokasi);
  put('Kronologi Kecelakaan', d.kronologi);
  put('Type/Jenis Kecelakaan', d.jenis_kecelakaan);
  put('Status Korban', d.meninggal ? 'Meninggal' : '');
  put('Unit/Property', d.kerusakan);
  put('Tindakan Tidak Aman', d.perilaku_tidak_aman);
  put('Penyebab', d.penyebab_umum);

  // Format '@' (plain text) dulu supaya "12/23/2026" & "23.48 wib" tidak diubah otomatis
  // menjadi tanggal/jam oleh Google Sheets — CSV tetap sama formatnya dengan baris lain.
  sheet.getRange(rowNo, 1, 1, width).setNumberFormat('@').setValues([values]);

  // Baris yang dikembalikan ke form (bentuk sama seperti data/data.json)
  var row = {
    tanggal: d.tanggal,
    jam: d.jam,
    jenis: d.jenis,
    bus: d.nickname_bus,
    driver: d.nama_pengemudi,
    kategori: d.kategori,
    jenis_kecelakaan: d.jenis_kecelakaan,
    lokasi: d.lokasi,
    lokasi_jenis: d.lokasi_jenis,
    penyebab: d.penyebab_umum
  };
  return { rowNumber: rowNo, sheet: 'Data Kecelakaan', row: row };
}

function appendControl_(d) {
  var sheet = getSheetPelanggaran_();
  var map = sheetHeaderMap_(sheet, 1);
  var wajib = ['GRUP UNIT', 'NAMA UNIT', 'DRIVER MELANGGAR', 'TANGGAL', 'SHIFT', 'JENIS KEJADIAN', 'LOKASI', 'TINDAKAN', 'RESPON', 'KETERANGAN'];
  wajib.forEach(function (h) {
    if (!map[h]) throw new Error('Kolom "' + h + '" tidak ditemukan di sheet Pelanggaran.');
  });

  var width = Math.max(sheet.getLastColumn(), 1);
  var rowNo = sheet.getLastRow() + 1;
  var values = [];
  for (var i = 0; i < width; i++) values.push('');

  function put(header, val) {
    var c = map[normHeader_(header)];
    if (c) values[c - 1] = (val === null || val === undefined) ? '' : val;
  }

  var driver = d.nama_driver || '';
  put('GRUP UNIT', d.grup_unit);
  put('NAMA UNIT', d.nickname_bus);
  put('DRIVER 1', driver);
  put('DRIVER MELANGGAR', driver);
  // Format tanggal di sheet: "23 Des 2026 23:30:00 WIB"
  put('TANGGAL', tanggalIndo_(d.tanggal) + ' ' + d.jam + ':00 WIB');
  put('SHIFT', d.shift);
  put('JENIS KEJADIAN', d.jenis_pelanggaran);
  put('LOKASI', d.lokasi);
  put('TINDAKAN', d.tindakan);
  put('RESPON', d.respon);
  put('KETERANGAN', d.keterangan);

  // Format '@' (plain text) supaya tanggal tidak berubah otomatis menjadi date value.
  sheet.getRange(rowNo, 1, 1, width).setNumberFormat('@').setValues([values]);

  // Baris yang dikembalikan ke form (bentuk sama seperti data/pelanggaran.json)
  var row = {
    tanggal: d.tanggal,
    jam: d.jam,
    driver: d.nama_driver || 'Tidak diketahui',
    grup_unit: d.grup_unit,
    bus: d.nickname_bus,
    jenis_pelanggaran: d.jenis_pelanggaran,
    jenis_kejadian: kategoriKejadian_(d.jenis_pelanggaran),
    klasifikasi: d.klasifikasi,
    shift: d.shift,
    lokasi: d.lokasi,
    tindakan: d.tindakan
  };
  return { rowNumber: rowNo, sheet: 'Pelanggaran', row: row };
}
