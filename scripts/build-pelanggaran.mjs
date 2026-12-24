// Olah data pelanggaran menjadi:
//   - data/pelanggaran.json        (dipakai halaman Pelanggaran sebagai data / fallback)
//   - data/import-pelanggaran.sql  (dengan flag --sql, untuk import ke MySQL)
//
// Sumber asli: spreadsheet "Pelanggaran" (sheet "Sheet1")
//   https://docs.google.com/spreadsheets/d/18CcH0tW-qdbk_sFaGzIYAqktTYJj5yKO1YwaZi_YbJU
// Sheet ini punya format kolom yang berubah-ubah antar baris (kolom No kadang kosong,
// GRUP UNIT kadang di kolom A kadang B, TANGGAL kadang di F kadang G), jadi script
// membaca file .xlsx langsung lalu mendeteksi posisi kolom per baris.
//
// Mode:
//   node scripts/build-pelanggaran.mjs --fetch          unduh ulang xlsx, olah -> data/pelanggaran.json
//   node scripts/build-pelanggaran.mjs                  olah xlsx lokal di data/raw/pelanggaran-sheet.xlsx
//   node scripts/build-pelanggaran.mjs --fetch --sql    sekaligus tulis data/import-pelanggaran.sql
//   node scripts/build-pelanggaran.mjs --sample         data contoh deterministik (tanpa sheet)

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const SHEET_ID = "18CcH0tW-qdbk_sFaGzIYAqktTYJj5yKO1YwaZi_YbJU";
const XLSX_FILE = "pelanggaran-sheet.xlsx";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rawDir = path.join(root, "data", "raw");
fs.mkdirSync(rawDir, { recursive: true });

const args = process.argv.slice(2);
const doFetch = args.includes("--fetch");
const doSql = args.includes("--sql");
const forceSample = args.includes("--sample");
const noGeocode = args.includes("--no-geocode");
const GEO_CACHE_FILE = path.join(root, "data", "geocode-cache.json");

const pad = (n) => String(n).padStart(2, "0");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- Util ---------------- */
const MONTHS = {
  jan: 1, januari: 1, feb: 2, februari: 2, mar: 3, maret: 3, apr: 4, april: 4, may: 5, mei: 5,
  jun: 6, juni: 6, jul: 7, juli: 7, aug: 8, agu: 8, agt: 8, ags: 8, agustus: 8,
  sep: 9, sept: 9, september: 9, oct: 10, okt: 10, oktober: 10, nov: 11, nopember: 11, november: 11,
  dec: 12, des: 12, desember: 12,
};

function clean(s) {
  return String(s ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

/* ---------------- Geocode teks LOKASI (cache di data/geocode-cache.json) ----------------
   Teks LOKASI berasal dari Google Maps (nama jalan + desa + kecamatan + kota/kabupaten).
   Nominatim/OpenStreetMap dipakai gratis tanpa API key (maks. 1 permintaan/detik) untuk
   mendapat titik jalan/desa yang mendekati tampilan peta Looker. Hasil disimpan per teks
   lokasi, jadi refresh berikutnya hanya memanggil API untuk alamat yang benar-benar baru. */
function bacaCacheGeo() {
  try {
    const j = JSON.parse(fs.readFileSync(GEO_CACHE_FILE, "utf8"));
    if (j && typeof j.places === "object") return { meta: j.meta || {}, places: j.places };
  } catch (e) { /* belum ada cache */ }
  return {
    meta: {
      sumber: "Nominatim (OpenStreetMap), sebagian awal via Photon (komoot)",
      catatan: "lat,lon hasil geocode teks LOKASI; null = tidak ditemukan (peta memakai perkiraan pusat kota/kabupaten)",
    },
    places: {},
  };
}
function simpanCacheGeo(cache) {
  const keys = Object.keys(cache.places).sort();
  const lines = keys.map((k) => "    " + JSON.stringify(k) + ": " + JSON.stringify(cache.places[k]));
  const txt = "{\n  \"meta\": " + JSON.stringify(cache.meta) +
    ",\n  \"places\": {\n" + lines.join(",\n") + "\n  }\n}\n";
  fs.writeFileSync(GEO_CACHE_FILE, txt);
}
// Variasi query agar alamat panjang ala Google Maps tetap ketemu di Nominatim:
// buang wilayah generik ("Nusa Tenggara", "Jawa"), kode pos, dan awalan POI/nomor.
function variasiAlamat(lokasi) {
  const asli = clean(lokasi);
  const parts = asli.split(",").map((s) => s.trim()).filter(Boolean);
  const generik = new Set(["nusa tenggara", "jawa", "indonesia"]);
  const inti = parts.filter((s) => !generik.has(s.toLowerCase()) && !/^\d{5}$/.test(s));
  const out = [asli];
  if (inti.length) out.push(inti.join(", ") + ", Indonesia");
  if (inti.length > 1) out.push(inti.slice(1).join(", ") + ", Indonesia");
  if (inti.length > 3) out.push(inti.slice(1, 4).join(", ") + ", Indonesia");
  return [...new Set(out)];
}
let geoReqTerakhir = 0;
async function nominatim(q) {
  // Hormati batas 1 permintaan/detik (jarak antarawal permintaan).
  const tunggu = 1100 - (Date.now() - geoReqTerakhir);
  if (tunggu > 0) await sleep(tunggu);
  geoReqTerakhir = Date.now();
  const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=id&q=" + encodeURIComponent(q);
  const res = await fetch(url, {
    headers: { "User-Agent": "SHE-Dashboard/1.0 (geocode cache; https://github.com/IlhamKhalis/she-dashboard)" },
    signal: AbortSignal.timeout(12000),
  });
  if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
  if (!res.ok) return null;
  const j = await res.json();
  const f = Array.isArray(j) ? j[0] : null;
  if (!f) return null;
  const lon = Number(f.lon), lat = Number(f.lat);
  // Tolak hasil di luar Indonesia (sering terjadi untuk alamat pendek seperti "3, ...").
  if (!isFinite(lat) || !isFinite(lon) || lat < -11.5 || lat > 6.5 || lon < 94 || lon > 142) return null;
  return [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5];
}
async function geocodeSatu(lokasi) {
  let errTerakhir = null;
  for (const q of variasiAlamat(lokasi)) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const hasil = await nominatim(q);
        errTerakhir = null;
        if (hasil) return hasil;
        break; // tidak ketemu -> coba variasi berikutnya
      } catch (e) {
        errTerakhir = e;
        if (attempt === 0) await sleep(2000);
      }
    }
    if (errTerakhir) throw errTerakhir; // jaringan/rate limit -> hentikan batch, lanjut lain kali
  }
  return null;
}
async function lengkapiGeocode(rows) {
  const cache = bacaCacheGeo();
  const target = rows.filter((r) => !r.klasifikasi || r.klasifikasi === "Pelanggaran");
  const uniq = [...new Set(target.map((r) => r.lokasi).filter(Boolean))];
  const missing = noGeocode ? [] : uniq.filter((l) => !(l in cache.places));
  if (missing.length) {
    console.log(`geocode: ${missing.length} lokasi baru -> Nominatim/OpenStreetMap (${uniq.length - missing.length} dari cache)...`);
    let i = 0;
    for (const l of missing) {
      try {
        cache.places[l] = await geocodeSatu(l);
      } catch (e) {
        console.log(`  geocode dihentikan sementara: ${e.message || e} (${missing.length - i} lokasi menyusul saat build berikutnya)`);
        break;
      }
      i++;
      if (i % 20 === 0 || i === missing.length) {
        cache.meta.diperbarui = new Date().toISOString();
        simpanCacheGeo(cache);
        console.log(`  geocode ${i}/${missing.length} — terakhir ${cache.places[l] ? "OK" : "tidak ketemu"}: ${l.slice(0, 64)}`);
      }
    }
    cache.meta.diperbarui = new Date().toISOString();
    simpanCacheGeo(cache);
  }
  let terisi = 0;
  for (const r of rows) {
    const g = r.lokasi ? cache.places[r.lokasi] : null;
    if (Array.isArray(g) && g.length === 2) { r.lat = g[0]; r.lon = g[1]; terisi++; }
    else { delete r.lat; delete r.lon; }
  }
  console.log(`geocode: ${terisi}/${rows.length} baris punya koordinat alamat (cache ${Object.keys(cache.places).length} lokasi)`);
  return rows;
}

// "01 Nov 2025 09:20:51 WIB" | "1 Sept 2026\n08:55:00 WIB" | "4 Sept 2026 08:46:00"
// | "24 Juni 2026 16:00:00 WIB" | "11 Sep 202605:45:53 WIB" | serial Excel
function parseTanggal(v) {
  let s = clean(v);
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000);
    return { tanggal: d.toISOString().slice(0, 10), jam: "" };
  }
  // \s* (bukan \s+) sebelum jam agar "11 Sep 202605:45:53 WIB" tetap terbaca.
  const m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:\s*(\d{1,2})[:.](\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const bln = MONTHS[m[2].toLowerCase()];
  if (!bln) return null;
  const hari = Number(m[1]);
  if (hari < 1 || hari > 31) return null;
  let jam = "";
  if (m[4] != null) {
    const h = Number(m[4]), mi = Number(m[5]);
    if (h > 23 || mi > 59) return null;
    jam = `${pad(h)}:${pad(mi)}`;
    if (m[6]) jam += `:${m[6]}`;
  }
  return { tanggal: `${m[3]}-${pad(bln)}-${pad(hari)}`, jam };
}

function shiftDariJam(jam) {
  const h = parseInt(String(jam || "").slice(0, 2), 10);
  if (!isFinite(h)) return "Tidak diketahui";
  return h >= 6 && h < 18 ? "Siang" : "Malam";
}

// Sheet mencatat insiden DAN pelanggaran. Dashboard "Pelanggaran" di Looker
// hanya menghitung pelanggaran (perilaku driver, kamera/DMS, cara berkendara);
// baris insiden/kejadian lain ditandai "Bukan Pelanggaran" agar bisa disaring.
const BUKAN_PELANGGARAN = new Set([
  "insiden minor", "trouble", "kaca pecah", "accident", "barang hilang",
  "laporan dari crew", "pelemparan batu", "laporan pihak ketiga",
  "posisi tidak nyaman", "lainnya", "berhenti lama", "dms/dc error",
  "pertikaian", "cekcok / adu mulut", "tidak diketahui", "crew sakit",
  "terkena lemparan", "terkena kendaraan lain", "snack hilang",
  "indikasi paket gelap", "penumpang meninggal",
]);
function klasifikasi(detail) {
  return BUKAN_PELANGGARAN.has(String(detail || "").trim().toLowerCase()) ? "Bukan Pelanggaran" : "Pelanggaran";
}

// Kelompokkan JENIS KEJADIAN (detail) menjadi kategori yang dipakai di grafik
// "Jenis Kejadian Berdasarkan Shift" dan "Tren Per Minggu ...".
function kategoriKejadian(detail) {
  const s = detail.toLowerCase();
  if (/kamera/.test(s)) return "Kamera / DMS";
  if (/menggunakan hp|bermain hp|menelepon|merokok|menguap|mata terpejam|mengantuk|seragam|posisi tidak nyaman/.test(s)) return "Perilaku Driver";
  if (/membahayakan|perlambatan|bahu jalan|lampu merah|headway|forward collision/.test(s)) return "Cara Berkendara";
  if (/accident|incident|insiden minor|trouble|kaca pecah|pelemparan|barang hilang|laporan/.test(s)) return "Insiden / Kecelakaan";
  return "Lainnya";
}

/* ---------------- Pembaca .xlsx tanpa dependensi ---------------- */
function unzipEntry(buf, name) {
  const EOCD = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  let eocd = buf.lastIndexOf(EOCD);
  if (eocd < 0) throw new Error("File xlsx tidak valid.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const entryName = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (entryName === name) {
      const lNameLen = buf.readUInt16LE(localOffset + 26);
      const lExtraLen = buf.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(start, start + compSize);
      return method === 0 ? data : zlib.inflateRawSync(data);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`Entri ${name} tidak ada di xlsx.`);
}

function readXlsxRows(buf) {
  const ssXml = unzipEntry(buf, "xl/sharedStrings.xml").toString("utf8");
  const strings = [];
  for (const m of ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    strings.push((m[1].match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((x) => x.replace(/<[^>]+>/g, "")).join(""));
  }
  const xml = unzipEntry(buf, "xl/worksheets/sheet1.xml").toString("utf8");
  const rows = [];
  for (const rm of xml.matchAll(/<row [^>]*>[\s\S]*?<\/row>/g)) {
    const rn = Number(rm[0].match(/r="(\d+)"/)[1]);
    // Tag sel kosong (<c .../>) HARUS dicek sebelum pola <c ...>...</c>; kalau tidak,
    // self-closing tag akan "menelan" sel berikutnya sampai </c> berikutnya dan nilai
    // kolom G (TANGGAL) ikut hilang/berpindah ke kolom D (lihat baris tanpa driver).
    const cells = rm[0].match(/<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/g) || [];
    const obj = {};
    for (const c of cells) {
      const col = c.match(/r="([A-Z]+)\d+"/)[1];
      const t = (c.match(/t="([^"]+)"/) || [])[1] || "";
      const v = c.match(/<v>([\s\S]*?)<\/v>/);
      let val = v ? v[1] : "";
      if (t === "s" && v) val = strings[Number(v[1])] ?? "";
      else if (t === "inlineStr") {
        const is = c.match(/<t[^>]*>([\s\S]*?)<\/t>/);
        val = is ? is[1] : "";
      }
      if (val !== "") obj[col] = val;
    }
    if (Object.keys(obj).length) rows.push({ rn, ...obj });
  }
  return rows;
}

/* ---------------- Normalisasi baris Sheet1 ---------------- */
function rowsToRecords(rows) {
  const out = [];
  let seq = 0;
  for (const r of rows) {
    if (r.rn === 1) continue; // header
    const gDate = parseTanggal(r.G);
    const fDate = parseTanggal(r.F);
    const tgl = gDate || fDate;
    if (!tgl) continue; // baris tanpa tanggal valid dilewati

    // GRUP UNIT: normalnya kolom B; di sebagian baris bergeser ke kolom A (kolom "No" kosong).
    // Kalau NAMA UNIT (kolom C) kosong dan kolom A berisi nama unit, pindahkan ke bus.
    let grup = clean(r.B);
    let bus = clean(r.C).toUpperCase();
    if (!grup && r.A && !/^\d+$/.test(clean(r.A))) {
      if (!bus) { bus = clean(r.A).toUpperCase(); grup = ""; }
      else grup = clean(r.A);
    }

    const jenis = clean(r.I);
    const rec = {
      tanggal: tgl.tanggal,
      jam: (tgl.jam || "").slice(0, 5),
      driver: fDate ? "" : clean(r.F).replace(/^-$/, ""),
      driver_1: clean(r.D).replace(/^-$/, ""),
      driver_2: clean(r.E).replace(/^-$/, ""),
      grup_unit: grup || "Tidak diketahui",
      bus: bus || "Tidak diketahui",
      jenis_detail: /^#/.test(jenis) || !jenis ? "Tidak diketahui" : jenis.length > 60 ? "Lainnya" : jenis,
      shift: /^siang$/i.test(clean(r.H)) ? "Siang" : /^malam$/i.test(clean(r.H)) ? "Malam" : shiftDariJam(tgl.jam),
      lokasi: clean(r.J),
      tindakan: clean(r.L),
      respon: clean(r.M),
      keterangan: clean(r.N),
    };
    rec.driver = rec.driver || "";
    rec.jenis_kejadian = kategoriKejadian(rec.jenis_detail);
    rec.klasifikasi = klasifikasi(rec.jenis_detail);
    out.push(rec);
  }
  out.sort((a, b) => (a.tanggal === b.tanggal ? (a.jam < b.jam ? -1 : a.jam > b.jam ? 1 : 0) : a.tanggal < b.tanggal ? -1 : 1));
  seq = 0;
  return out.map((r) => {
    seq++;
    return {
      id: "PLG-" + String(seq).padStart(4, "0"),
      tanggal: r.tanggal, jam: r.jam,
      driver: r.driver || "Tidak diketahui",
      grup_unit: r.grup_unit, bus: r.bus,
      jenis_pelanggaran: r.jenis_detail,
      jenis_kejadian: r.jenis_kejadian,
      klasifikasi: r.klasifikasi,
      shift: r.shift,
      lokasi: r.lokasi, tindakan: r.tindakan, respon: r.respon, keterangan: r.keterangan,
    };
  });
}

/* ---------------- Data contoh (deterministik, untuk --sample) ---------------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pickWeighted(rnd, entries) {
  let r = rnd() * entries.reduce((s, e) => s + e[1], 0);
  for (const e of entries) { r -= e[1]; if (r <= 0) return e[0]; }
  return entries[entries.length - 1][0];
}
function makeSample() {
  const rnd = mulberry32(20261217);
  const groups = ["DENPASAR - JAWA TIMUR", "MALANG - PONOROGO - JAKARTA", "DENPASAR - JAWA TENGAH - DIY", "MADURA - JAKARTA"];
  const names = ["Subari", "Aldi Wijaya", "Budiyono", "Sutrisno", "Susanto", "Slamet Wibowo", "Sampurno", "Ristanto", "Riris Gilang", "Parwanto", "Ngurah Arya", "Yunan Dermawan", "Agus Setiawan", "Bambang Hartono", "Dedi Kurniawan", "Eko Prasetyo", "Fajar Nugroho", "Gede Mahendra", "Hendra Gunawan", "Joko Susilo"];
  const drivers = names.map((n, i) => ({ nama: n, grup: groups[i % groups.length], bobot: 0.6 + rnd() * 2.2 }));
  const jenisList = [["Menggunakan HP", 18], ["Merokok", 17], ["Insiden Minor", 16], ["Menggeser/Menutup Kamera", 15], ["Kamera Tidak Pas", 13], ["Membahayakan Pengguna jalan Lain", 11], ["Trouble", 9], ["Kaca Pecah", 8], ["Accident", 6]];
  const rows = [];
  for (const per of [{ from: "2025-11-01", to: "2025-12-31", n: 320 }, { from: "2026-01-01", to: "2026-12-15", n: 1360 }]) {
    const a = new Date(per.from + "T00:00:00Z").getTime(), b = new Date(per.to + "T00:00:00Z").getTime();
    for (let i = 0; i < per.n; i++) {
      const d = new Date(a + Math.pow(rnd(), 1.15) * (b - a));
      const drv = pickWeighted(rnd, drivers.map((x) => [x, x.bobot]));
      const shift = pickWeighted(rnd, [["Siang", 46], ["Malam", 54]]);
      const h = shift === "Siang" ? 6 + Math.floor(rnd() * 12) : (18 + Math.floor(rnd() * 12)) % 24;
      const detail = pickWeighted(rnd, jenisList);
      rows.push({
        tanggal: d.toISOString().slice(0, 10), jam: `${pad(h)}:${pad(Math.floor(rnd() * 60))}`,
        driver: drv.nama, grup_unit: drv.grup, bus: "CONTOH-" + String(1 + Math.floor(rnd() * 6)),
        jenis_pelanggaran: detail, jenis_kejadian: kategoriKejadian(detail), klasifikasi: klasifikasi(detail), shift,
        lokasi: "", tindakan: "", respon: "", keterangan: "",
      });
    }
  }
  rows.sort((x, y) => (x.tanggal === y.tanggal ? (x.jam < y.jam ? -1 : 1) : x.tanggal < y.tanggal ? -1 : 1));
  return rows.map((r, i) => ({ id: "PLG-" + String(i + 1).padStart(4, "0"), ...r }));
}

/* ---------------- Main ---------------- */
const xlsxPath = path.join(rawDir, XLSX_FILE);
if (doFetch) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=xlsx`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Gagal unduh spreadsheet pelanggaran: HTTP ${res.status}`);
  fs.writeFileSync(xlsxPath, Buffer.from(await res.arrayBuffer()));
  console.log(`diunduh: data/raw/${XLSX_FILE}`);
}

let rows, sumber, contoh = false;
if (forceSample) {
  rows = makeSample();
  sumber = "Data contoh (mode --sample)";
  contoh = true;
} else if (fs.existsSync(xlsxPath)) {
  rows = rowsToRecords(readXlsxRows(fs.readFileSync(xlsxPath)));
  sumber = "Google Sheets — Pelanggaran (Sheet1)";
} else {
  throw new Error("File data/raw/pelanggaran-sheet.xlsx belum ada. Jalankan: node scripts/build-pelanggaran.mjs --fetch  (atau tambahkan --sample untuk data contoh).");
}

if (!forceSample) rows = await lengkapiGeocode(rows);

const out = {
  meta: {
    judul: "Dashboard Pelanggaran (SHE)",
    perusahaan: "PT KACEBE MURNI TRANSPORT",
    sumber,
    contoh,
    diperbarui: new Date().toISOString(),
    periode: rows.length ? `${rows[0].tanggal} s/d ${rows[rows.length - 1].tanggal}` : "",
    jumlah: rows.length,
  },
  rows,
};
fs.writeFileSync(path.join(root, "data", "pelanggaran.json"), JSON.stringify(out));
console.log(`OK: ${rows.length} pelanggaran -> data/pelanggaran.json (${contoh ? "contoh" : "asli"})`);
console.log(`    periode: ${out.meta.periode}`);

if (doSql) {
  const esc = (v) => (v === "" || v === null || v === undefined ? "NULL" : `'${String(v).replace(/\\/g, "\\\\").replace(/'/g, "''")}'`);
  const sql = ["SET NAMES utf8mb4;", "START TRANSACTION;", "DELETE FROM pelanggaran;"];
  for (const r of rows) {
    sql.push(
      "INSERT INTO pelanggaran (id, tanggal, jam, nama_driver, grup_unit, nickname_bus, jenis_pelanggaran, jenis_kejadian, klasifikasi, shift, lokasi, tindakan, respon, keterangan) VALUES (" +
      [esc(r.id), esc(r.tanggal), esc(r.jam), esc(r.driver), esc(r.grup_unit), esc(r.bus), esc(r.jenis_pelanggaran), esc(r.jenis_kejadian), esc(r.klasifikasi), esc(r.shift), esc(r.lokasi), esc(r.tindakan), esc(r.respon), esc(r.keterangan)].join(", ") +
      ");"
    );
  }
  sql.push("COMMIT;");
  fs.writeFileSync(path.join(root, "data", "import-pelanggaran.sql"), sql.join("\n"));
  console.log("OK: data/import-pelanggaran.sql");
}
