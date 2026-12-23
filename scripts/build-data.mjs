// Mengubah data mentah dari Google Sheets menjadi:
//   - data/data.json  (dipakai website sebagai data / fallback)
//   - data/import.sql (opsional, dengan flag --sql, untuk import ke MySQL)
//
// Sumber:
//   Sheet "Data Kecelakaan" (gid 488599597)
//   Sheet "PM 85/2018"      (AR & SI bulanan + km + korban meninggal)
//
// Pakai:
//   node scripts/build-data.mjs            (dari data/raw/*.csv yang sudah ada)
//   node scripts/build-data.mjs --sql      (sekaligus tulis data/import.sql)
//   node scripts/build-data.mjs --fetch    (unduh ulang CSV dari Google Sheets)
//   node scripts/build-data.mjs --fetch --sql

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SHEET_ID = "19K6Vb7lnHYwAuSd2zxAEWsR_FozN7sjz1qvj9P3C9fY";
const SOURCES = {
  insiden: {
    file: "insiden-sheet.csv",
    url: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&gid=488599597`,
  },
  pm: {
    file: "pm-85-2018.csv",
    url: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent("PM 85/2018")}`,
  },
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rawDir = path.join(root, "data", "raw");
fs.mkdirSync(rawDir, { recursive: true });

const args = process.argv.slice(2);
const doFetch = args.includes("--fetch");
const doSql = args.includes("--sql");

function parseCsv(text) {
  const rows = [];
  let row = [], f = "", q = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows;
}

async function loadSource(key) {
  const src = SOURCES[key];
  const file = path.join(rawDir, src.file);
  if (doFetch) {
    const res = await fetch(src.url);
    if (!res.ok) throw new Error(`Gagal unduh ${key}: HTTP ${res.status}`);
    fs.writeFileSync(file, await res.text());
    console.log(`diunduh: ${src.file}`);
  }
  if (!fs.existsSync(file)) {
    throw new Error(`File ${src.file} belum ada. Jalankan dengan --fetch.`);
  }
  return parseCsv(fs.readFileSync(file, "utf8"));
}

/* ---------------- util ---------------- */
const pad = (n) => String(n).padStart(2, "0");

function toIsoDate(s) {
  s = String(s || "").trim();
  // format spreadsheet: M/D/YYYY (1/22/2024), tapi toleransi kalau D/M/YYYY
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (m) {
    let bln = +m[1], hari = +m[2];
    if (bln > 12 && hari <= 12) [bln, hari] = [hari, bln]; // kalau ternyata D/M/YYYY
    if (bln < 1 || bln > 12 || hari < 1 || hari > 31) return "";
    return `${m[3]}-${pad(bln)}-${pad(hari)}`;
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  return "";
}

function toJam(s) {
  const m = String(s || "").trim().match(/(\d{1,2})[.:](\d{2})/);
  if (!m) return "";
  const h = parseInt(m[1], 10), mi = parseInt(m[2], 10);
  if (h > 23 || mi > 59) return "";
  return `${pad(h)}:${pad(mi)}`;
}

function usiaDari(tglLahir, tgl) {
  if (!tglLahir || !tgl) return "";
  const [ty, tm, td] = tgl.split("-").map(Number);
  const [by, bm, bd] = tglLahir.split("-").map(Number);
  if (!by) return "";
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age--;
  return age >= 15 && age <= 75 ? String(age) : "";
}

function normJenis(v) {
  const s = String(v || "").toLowerCase();
  if (s.includes("non") || s.includes("kerja") || s.includes("work")) return "Non Lalu Lintas";
  if (s.includes("lalin") || s.includes("lalu lintas")) return "Lalu Lintas";
  return String(v || "").trim() || "Lainnya";
}

function normKategori(v) {
  const s = String(v || "").trim().toLowerCase();
  if (s.includes("near")) return "Near Miss";
  if (s.includes("berat") || s.includes("fatal")) return "Berat";
  if (s.includes("sedang") || s.includes("medium")) return "Sedang";
  if (s.includes("ringan") || s.includes("minor")) return "Ringan";
  return "Tidak diketahui";
}

const BUCKETS = ["Reling", "< 3 bulan", "> 3 bulan - 6 bulan", "> 6 bulan - 1 tahun", "> 1 tahun - 2 tahun", "> 2 tahun"];
function normBucket(text, bulan) {
  const s = String(text || "").trim();
  if (s === "Reling") return "Reling"; // nilai apa adanya di sheet (bucket tak diketahui)
  for (const b of BUCKETS) if (s === b) return b;
  if (s.includes("3 bulan") && s.includes("<")) return "< 3 bulan";
  if (s.includes("6 bulan")) return "> 3 bulan - 6 bulan";
  if (s.includes("1 tahun")) return "> 6 bulan - 1 tahun";
  if (s.includes("2 tahun")) return "> 1 tahun - 2 tahun";
  if (/^>\s*2\s*tahun/.test(s)) return "> 2 tahun";
  // turunkan dari angka bulan kalau kolom bucket kosong
  const n = Number(String(bulan).replace(",", "."));
  if (Number.isFinite(n) && n > 0 && String(bulan).trim() !== "") {
    if (n < 3) return "< 3 bulan";
    if (n <= 6) return "> 3 bulan - 6 bulan";
    if (n <= 12) return "> 6 bulan - 1 tahun";
    if (n <= 24) return "> 1 tahun - 2 tahun";
    return "> 2 tahun";
  }
  return "Reling"; // kosong -> tampil sebagai "Reling" seperti di Looker
}

/* ---------------- 1. Data Kecelakaan ---------------- */
const rawInsiden = await loadSource("insiden");
const head = rawInsiden[0].map((h) => h.trim());
const col = (name) => head.indexOf(name);
const C = {
  no: col("No"), kat: col("Kategori Kecelakaan"), jenis: col("Jenis Kecelakaan"), date: col("Date"), jam: col("Jam"),
  bus: col("Jenis/Type"), nopol: col("Nomer"), driver: col("Nama Orang Terlibat"), jabatan: col("Jabatan"),
  usia: col("Usia"), tglLahir: col("Tgl Lahir"), mkBulan: col("Masa Kerja di Mtrans"), mk: col("Masa Kerja"),
  lokasiJenis: col("Lokasi Kecelakaan"), lokasiDetail: col("Detail Lokasi"), detailLokasi: col("Detail Lokasi Kecelakaan"),
  penyebab: col("Penyebab"), tta: col("Tindakan Tidak Aman"), status: col("Status Korban"),
  typeKecelakaan: col("Type/Jenis Kecelakaan"),
};
if (C.date < 0 || C.kat < 0) throw new Error("Header sheet Data Kecelakaan tidak dikenali.");

const body = rawInsiden.slice(1).filter((r) => r.some((v) => v.trim() !== ""));
const rows = [];
let seq = 0;
for (const r of body) {
  const tgl = toIsoDate(r[C.date]);
  if (!tgl) continue;
  seq++;
  const rawDriver = (r[C.driver] || "").trim();
  const driver = rawDriver.split("/")[0].trim() || "Tidak diketahui";
  const tglLahir = toIsoDate(r[C.tglLahir]);
  const usia = (r[C.usia] || "").trim() || usiaDari(tglLahir, tgl);
  const mkBulan = (r[C.mkBulan] || "").trim();
  const penyebab = (r[C.penyebab] || "").trim() || "Tidak diketahui";
  const status = (r[C.status] || "").trim();
  let bus = (r[C.bus] || "").trim();
  if (!bus || bus === "-") bus = "Tidak diketahui";

  rows.push({
    id: "INS-" + String(seq).padStart(4, "0"),
    tanggal: tgl,
    jam: toJam(r[C.jam]),
    jenis: normJenis(r[C.jenis]),
    bus,
    driver,
    masa_kerja_bulan: mkBulan === "" ? "" : Number(mkBulan),
    masa_kerja: normBucket(r[C.mk], mkBulan),
    usia: usia === "" ? "" : Number(usia),
    kategori: normKategori(r[C.kat]),
    lokasi: (r[C.lokasiDetail] || "").trim() || "Tidak diketahui",
    lokasi_jenis: (r[C.lokasiJenis] || "").trim() || "Tidak diketahui",
    penyebab,
    perilaku: (r[C.tta] || "").trim(),
    jenis_kecelakaan: C.typeKecelakaan >= 0 ? ((r[C.typeKecelakaan] || "").trim() || "Tidak diketahui") : "Tidak diketahui",
    tta: /perilaku tidak aman driver/i.test(penyebab) ? 1 : 0,
    meninggal: /meninggal/i.test(status) ? 1 : 0,
  });
}
rows.sort((a, b) => (a.tanggal === b.tanggal ? (a.jam < b.jam ? -1 : 1) : a.tanggal < b.tanggal ? -1 : 1));

/* ---------------- 2. PM 85/2018: km & korban meninggal bulanan ---------------- */
const rawPm = await loadSource("pm");
const pmHead = rawPm[0].map((h) => h.trim());
const P = {
  bulan: pmHead.indexOf("Bulan"), tahun: pmHead.indexOf("Tahun"), km: pmHead.indexOf("Jumlah Kendaraan-Km"),
  korban: pmHead.indexOf("Korban Meninggal"),
};
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const exposure = [];
for (const r of rawPm.slice(1)) {
  const bln = (r[P.bulan] || "").trim();
  const thn = (r[P.tahun] || "").trim();
  const km = Number(String(r[P.km] || "").replace(/[^\d.]/g, ""));
  if (!thn || km <= 0) continue;
  const mi = BULAN.indexOf(bln);
  if (mi < 0) continue;
  exposure.push({
    bulan: `${thn}-${pad(mi + 1)}`,
    km,
    korban_meninggal: Number(String(r[P.korban] || "0").replace(/[^\d.]/g, "")) || 0,
  });
}
exposure.sort((a, b) => (a.bulan < b.bulan ? -1 : 1));

/* ---------------- 3. Tulis data.json ---------------- */
const maxDate = rows.length ? rows[rows.length - 1].tanggal : "";
const out = {
  meta: {
    judul: "Dashboard Keselamatan Kerja (SHE)",
    perusahaan: "PT KACEBE MURNI TRANSPORT",
    sumber: "Google Sheets — Data Kecelakaan & PM 85/2018",
    diperbarui: new Date().toISOString(),
    periode: rows.length ? `${rows[0].tanggal} s/d ${maxDate}` : "",
    jumlah: rows.length,
  },
  rows,
  exposure,
};
fs.writeFileSync(path.join(root, "data", "data.json"), JSON.stringify(out));
console.log(`OK: ${rows.length} insiden, ${exposure.length} bulan eksposur -> data/data.json`);

/* ---------------- 4. Opsional: import.sql ---------------- */
if (doSql) {
  const esc = (v) => (v === "" || v === null || v === undefined ? "NULL" : `'${String(v).replace(/\\/g, "\\\\").replace(/'/g, "''")}'`);
  const sql = ["SET NAMES utf8mb4;", "START TRANSACTION;", "DELETE FROM insiden;"];
  for (const r of rows) {
    sql.push(
      "INSERT INTO insiden (id, tanggal, jam, jenis, nickname_bus, nama_pengemudi, masa_kerja_bulan, masa_kerja, usia_driver, kategori, lokasi_jenis, lokasi, penyebab_umum, perilaku_tidak_aman, jenis_kecelakaan, tta, meninggal) VALUES (" +
      [esc(r.id), esc(r.tanggal), esc(r.jam), esc(r.jenis), esc(r.bus), esc(r.driver), esc(r.masa_kerja_bulan === "" ? "" : Math.round(r.masa_kerja_bulan)), esc(r.masa_kerja), esc(r.usia), esc(r.kategori), esc(r.lokasi_jenis), esc(r.lokasi), esc(r.penyebab), esc(r.perilaku), esc(r.jenis_kecelakaan), r.tta, r.meninggal].join(", ") +
      ");"
    );
  }
  sql.push("DELETE FROM exposure_bulanan;");
  for (const e of exposure) {
    sql.push(`INSERT INTO exposure_bulanan (bulan, km, perjalanan, korban_meninggal) VALUES (${esc(e.bulan)}, ${e.km}, 0, ${e.korban_meninggal});`);
  }
  sql.push("COMMIT;");
  fs.writeFileSync(path.join(root, "data", "import.sql"), sql.join("\n"));
  console.log("OK: data/import.sql");
}
