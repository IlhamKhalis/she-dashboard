/* Dashboard Kecelakaan (SHE) — logika data & grafik.
   Sumber: sheet "Data Kecelakaan" + "PM 85/2018" (AR, SI, km, korban meninggal).
   Semua agregasi dihitung di browser dari baris insiden + tabel eksposur bulanan.
   Susunan kartu mengikuti halaman "Dashboard Kecelakaan" di Looker Studio. */
(function () {
  "use strict";

  var CFG = window.SHE_CONFIG || {};
  var nf = new Intl.NumberFormat("id-ID");
  var nf2 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
  var nf3 = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  var nf4 = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

  var RED = "#c62828";
  var AMBER = "#f5a524";
  var DARK = "#0f172a";
  var GREEN = "#0e9384";
  var BLUE = "#1e63c6";

  var KAT3 = ["Ringan", "Sedang", "Berat"];
  var KAT_ORDER = ["Ringan", "Sedang", "Berat", "Near Miss", "Tidak diketahui"];
  var KAT_LABEL = { "Near Miss": "Nearmiss" };
  var KAT_COLOR = { "Ringan": "#0e9384", "Sedang": "#f5a524", "Berat": "#e2453c", "Near Miss": "#7f8c3a", "Tidak diketahui": "#94a3b8" };
  var BUCKETS = ["Reling", "< 3 bulan", "> 3 bulan - 6 bulan", "> 6 bulan - 1 tahun", "> 1 tahun - 2 tahun", "> 2 tahun"];
  var BUCKET_COLOR = ["#0f172a", "#f5a524", "#1e63c6", "#2e9d4f", "#8b5cf6", "#e2453c"];
  var AGE_BUCKETS = ["25 - 30 tahun", "30 - 35 tahun", "35 - 40 tahun", "40 - 45 tahun", "45 - 50 tahun", "50 tahun", "Tidak Terdata"];
  var BULAN_PENDEK = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  var BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  var BULAN_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  // Jenis pelanggaran yang sebenarnya insiden (bukan pelanggaran) — cadangan bila data belum punya kolom klasifikasi
  var BUKAN_PELANGGARAN = [
    "insiden minor", "trouble", "kaca pecah", "accident", "barang hilang",
    "laporan dari crew", "pelemparan batu", "laporan pihak ketiga",
    "posisi tidak nyaman", "lainnya", "berhenti lama", "dms/dc error",
    "pertikaian", "cekcok / adu mulut", "tidak diketahui", "crew sakit",
    "terkena lemparan", "terkena kendaraan lain", "snack hilang",
    "indikasi paket gelap", "penumpang meninggal",
  ];

  var $ = function (id) { return document.getElementById(id); };
  var charts = {};

  function chart(id) {
    if (!charts[id]) charts[id] = echarts.init($(id), null, { renderer: "canvas" });
    return charts[id];
  }

  /* ---------------- Alias kolom ---------------- */
  var ALIAS = {
    id: ["id", "no", "kode", "kode_insiden"],
    tanggal: ["tanggal", "date", "tgl", "tgl_kejadian"],
    jam: ["jam", "time", "pukul"],
    jenis: ["jenis", "jenis_kecelakaan", "jenis_insiden", "tipe", "type"],
    bus: ["bus", "nickname_bus", "nickname", "jenis/type", "armada", "kode_bus"],
    driver: ["driver", "nama_pengemudi", "nama_orang_terlibat", "pengemudi"],
    masaKerjaBulan: ["masa_kerja_bulan", "masa_kerja_di_mtrans", "masa_kerja_tahun"],
    masaKerja: ["masa_kerja", "masa_kerja_bucket"],
    usia: ["usia", "usia_driver", "umur", "age"],
    tglLahir: ["tgl_lahir", "tanggal_lahir"],
    kategori: ["kategori", "kategori_kecelakaan", "tingkat", "severity"],
    lokasi: ["lokasi", "detail_lokasi", "detail_lokasi_kecelakaan", "rute"],
    lokasiJenis: ["lokasi_jenis", "lokasi_kecelakaan", "tempat"],
    penyebab: ["penyebab", "penyebab_umum", "cause"],
    perilaku: ["perilaku", "tindakan_tidak_aman", "perilaku_tidak_aman", "unsafe_action"],
    jenisKecelakaan: ["jenis_kecelakaan", "type_kecelakaan", "type/jenis kecelakaan"],
    tta: ["tta", "akibat_tta", "is_tta"],
    meninggal: ["meninggal", "status_korban"],
  };

  function lowerKeys(raw) {
    var map = {};
    Object.keys(raw).forEach(function (k) { map[k.toLowerCase().trim()] = raw[k]; });
    return map;
  }

  function pickField(map, field) {
    var keys = ALIAS[field] || [field];
    for (var i = 0; i < keys.length; i++) {
      var v = map[keys[i]];
      if (v !== undefined && v !== null && String(v).trim() !== "") return v;
    }
    return "";
  }

  function num(v) {
    if (typeof v === "number") return isFinite(v) ? v : 0;
    var s = String(v == null ? "" : v).replace(/[^\d.,-]/g, "");
    if (s.indexOf(",") > -1 && s.indexOf(".") > -1) s = s.replace(/\./g, "").replace(",", ".");
    else if (s.indexOf(",") > -1) s = s.replace(",", ".");
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  function toDate(v) {
    if (!v) return "";
    if (typeof v === "number" && v > 20000 && v < 80000) {
      return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10);
    }
    var s = String(v).trim();
    var m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (m) {
      var a = +m[1], b = +m[2];
      if (a > 12 && b <= 12) { var t = a; a = b; b = t; }
      if (a >= 1 && a <= 12 && b >= 1 && b <= 31) return m[3] + "-" + String(a).padStart(2, "0") + "-" + String(b).padStart(2, "0");
    }
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
    var d2 = new Date(s);
    return isNaN(d2) ? "" : d2.toISOString().slice(0, 10);
  }

  function ageFrom(birth, onDate) {
    if (!birth || !onDate) return 0;
    var b = birth.split("-").map(Number), d = onDate.split("-").map(Number);
    var age = d[0] - b[0];
    if (d[1] < b[1] || (d[1] === b[1] && d[2] < b[2])) age--;
    return age > 0 && age < 100 ? age : 0;
  }

  function normJenis(v) {
    var s = String(v || "").toLowerCase();
    if (s.indexOf("non") > -1 || s.indexOf("kerja") > -1 || s.indexOf("work") > -1) return "Non Lalu Lintas";
    if (s.indexOf("lalin") > -1 || s.indexOf("lalu lintas") > -1) return "Lalu Lintas";
    return String(v || "").trim() || "Lainnya";
  }

  function normKategori(v) {
    var s = String(v || "").trim().toLowerCase();
    if (s.indexOf("near") > -1) return "Near Miss";
    if (s.indexOf("berat") > -1) return "Berat";
    if (s.indexOf("sedang") > -1) return "Sedang";
    if (s.indexOf("ringan") > -1) return "Ringan";
    return "Tidak diketahui";
  }

  function normBucket(text, bulan) {
    var s = String(text || "").trim();
    if (s === "Reling") return "Reling";
    for (var i = 0; i < BUCKETS.length; i++) if (s === BUCKETS[i]) return s;
    var l = s.toLowerCase();
    if (l.indexOf("3 bulan") > -1) return "< 3 bulan";
    if (l.indexOf("6 bulan") > -1) return "> 3 bulan - 6 bulan";
    if (l.indexOf("1 tahun") > -1) return "> 6 bulan - 1 tahun";
    if (l.indexOf("2 tahun") > -1) return "> 1 tahun - 2 tahun";
    if (l.indexOf("tahun") > -1) return "> 2 tahun";
    var n = Number(bulan);
    if (isFinite(n) && n > 0 && String(bulan).trim() !== "") {
      if (n < 3) return "< 3 bulan";
      if (n <= 6) return "> 3 bulan - 6 bulan";
      if (n <= 12) return "> 6 bulan - 1 tahun";
      if (n <= 24) return "> 1 tahun - 2 tahun";
      return "> 2 tahun";
    }
    return "Reling";
  }

  function ageBucket(a) {
    if (!a || a < 15 || a > 80) return "Tidak Terdata";
    if (a <= 30) return "25 - 30 tahun";
    if (a <= 35) return "30 - 35 tahun";
    if (a <= 40) return "35 - 40 tahun";
    if (a <= 45) return "40 - 45 tahun";
    if (a <= 50) return "45 - 50 tahun";
    return "50 tahun";
  }

  /* ---------------- Normalisasi ---------------- */
  function normalize(payload) {
    var rowsIn = Array.isArray(payload) ? payload : payload.rows || payload.data || [];
    var expIn = (payload && payload.exposure) || [];
    var rows = rowsIn.map(function (raw, i) {
      var m = lowerKeys(raw);
      var tgl = toDate(pickField(m, "tanggal"));
      var jenis = normJenis(pickField(m, "jenis"));
      var driver = String(pickField(m, "driver") || "Tidak diketahui").split("/")[0].trim() || "Tidak diketahui";
      var penyebab = String(pickField(m, "penyebab") || "Tidak diketahui").trim();
      var status = String(pickField(m, "status_korban") || "").toLowerCase();
      var usia = num(pickField(m, "usia"));
      if (!usia) usia = ageFrom(toDate(pickField(m, "tglLahir")), tgl);
      var mkBulan = num(pickField(m, "masaKerjaBulan"));
      var meninggalRaw = String(pickField(m, "meninggal")).toLowerCase();
      var meninggal = meninggalRaw === "1" || meninggalRaw === "true" || meninggalRaw === "ya" || status.indexOf("meninggal") > -1;
      var ttaRaw = String(pickField(m, "tta")).toLowerCase();
      var tta = ttaRaw === "1" || ttaRaw === "true" || ttaRaw === "ya" || /perilaku tidak aman driver/i.test(penyebab);
      var bus = String(pickField(m, "bus") || "").trim();
      if (!bus || bus === "-") bus = "Tidak diketahui";
      return {
        id: String(pickField(m, "id") || i),
        tanggal: tgl,
        bulan: tgl.slice(0, 7),
        jam: String(pickField(m, "jam") || ""),
        jenis: jenis,
        bus: bus,
        driver: driver,
        masaKerjaBulan: mkBulan,
        masaKerja: normBucket(pickField(m, "masaKerja"), mkBulan),
        usia: usia,
        kategori: normKategori(pickField(m, "kategori")),
        lokasi: String(pickField(m, "lokasi") || "Tidak diketahui").trim() || "Tidak diketahui",
        lokasiJenis: String(pickField(m, "lokasiJenis") || "Tidak diketahui").trim() || "Tidak diketahui",
        penyebab: penyebab,
        perilaku: String(pickField(m, "perilaku") || "").trim(),
        jenisKecelakaan: String(pickField(m, "jenisKecelakaan") || "Tidak diketahui").trim() || "Tidak diketahui",
        tta: tta,
        meninggal: meninggal,
      };
    }).filter(function (r) { return r.tanggal; });

    rows.sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : 0; });

    var exposure = expIn.map(function (e) {
      var bulan = String(e.bulan || e.month || "").slice(0, 7);
      var km = num(e.km || e.jumlah_km || e.kendaraan_km);
      var korban = num(e.korban_meninggal != null ? e.korban_meninggal : e.korban);
      return { bulan: bulan, km: km, korban: korban };
    }).filter(function (e) { return /^\d{4}-\d{2}$/.test(e.bulan); });

    return { rows: rows, exposure: exposure, meta: (payload && payload.meta) || {} };
  }

  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }
  function stdev(a) {
    if (a.length < 2) return 0;
    var m = mean(a);
    return Math.sqrt(a.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (a.length - 1));
  }

  /* ---------------- Batas kendali AR/SI per tahun (PM 85/2018) ----------------
     AR = total kecelakaan lalin (Ringan+Sedang+Berat) × 100.000 / jumlah kendaraan-km
     SI = korban meninggal / total kecelakaan
     Batas atas = rata-rata bulanan + standar deviasi (sample) tahun berjalan. */
  function computeLimits(rows, exposure) {
    var limits = {};
    var expMap = {};
    var countMap = {};
    rows.forEach(function (r) {
      if (r.jenis === "Lalu Lintas" && KAT3.indexOf(r.kategori) > -1) {
        countMap[r.bulan] = (countMap[r.bulan] || 0) + 1;
      }
    });
    exposure.forEach(function (e) {
      expMap[e.bulan] = e;
      var y = e.bulan.slice(0, 4);
      (limits[y] = limits[y] || []).push(e);
    });
    Object.keys(limits).forEach(function (y) {
      var ars = [], sis = [];
      limits[y].forEach(function (e) {
        if (!e.km) return;
        var h = countMap[e.bulan] || 0;
        ars.push(h * 100000 / e.km);
        sis.push(h > 0 ? e.korban / h : 0);
      });
      var arMean = mean(ars), arSd = stdev(ars), siMean = mean(sis), siSd = stdev(sis);
      limits[y] = { arMean: arMean, arSd: arSd, arUpper: arMean + arSd, siMean: siMean, siSd: siSd, siUpper: siMean + siSd, n: ars.length };
    });
    return { limits: limits, expMap: expMap };
  }

  /* ---------------- Pemuat data ---------------- */
  function fetchFirst(urls) {
    var i = 0;
    function next() {
      if (i >= urls.length) return Promise.reject(new Error("Semua sumber data gagal dimuat."));
      var src = urls[i++];
      return fetch(src.url, { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (json) { json.__source = src.label; return json; })
        .catch(function () { return next(); });
    }
    return next();
  }

  function loadData() {
    var urls = [];
    if (CFG.apiUrl) urls.push({ url: CFG.apiUrl, label: "MySQL (API)" });
    urls.push({ url: CFG.dataUrl || "data/data.json", label: "file JSON" });
    return fetchFirst(urls);
  }

  // Data pelanggaran hanya dipakai untuk grafik "Korelasi Pelanggaran Driver vs Insiden".
  function loadPelanggaran() {
    var urls = [];
    if (CFG.apiPelanggaranUrl) urls.push({ url: CFG.apiPelanggaranUrl, label: "MySQL (API)" });
    urls.push({ url: CFG.pelanggaranUrl || "data/pelanggaran.json", label: "file JSON" });
    return fetchFirst(urls).then(function (payload) {
      var list = Array.isArray(payload) ? payload : payload.rows || payload.data || [];
      var out = {};
      list.forEach(function (raw) {
        var m = lowerKeys(raw);
        var tgl = toDate(pickField(m, "tanggal"));
        if (!tgl) return;
        var jenis = String(pickField(m, "jenis") || "").trim().toLowerCase();
        var klas = String(m["klasifikasi"] || "").trim();
        var ok = klas ? klas === "Pelanggaran" : BUKAN_PELANGGARAN.indexOf(jenis) === -1;
        if (!ok) return;
        var bln = tgl.slice(0, 7);
        out[bln] = (out[bln] || 0) + 1;
      });
      return out;
    }).catch(function () { return {}; });
  }

  /* ---------------- Util ---------------- */
  function countBy(rows, fn) {
    var m = new Map();
    rows.forEach(function (r) {
      var k = fn(r);
      if (k === "" || k == null) return;
      m.set(k, (m.get(k) || 0) + 1);
    });
    return Array.from(m.entries()).sort(function (a, b) { return b[1] - a[1]; });
  }

  function isoWeekNum(dstr) {
    var d = new Date(dstr + "T00:00:00Z");
    var day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    var ys = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d - ys) / 86400000 + 1) / 7);
  }

  function monthLabel(m) {
    var p = m.split("-");
    return BULAN_PENDEK[parseInt(p[1], 10) - 1] + " '" + p[0].slice(2);
  }

  function monthName(m) {
    var p = m.split("-");
    return BULAN_PANJANG[parseInt(p[1], 10) - 1];
  }

  function monthAxis(m, multi) {
    return multi ? monthLabel(m) : monthName(m);
  }

  function daysInMonth(m) {
    var p = m.split("-");
    return new Date(+p[0], +p[1], 0).getDate();
  }

  var AXIS = {
    axisLine: { lineStyle: { color: "#cbd5e1" } },
    axisTick: { show: false },
    axisLabel: { color: "#64748b", fontSize: 11 },
    splitLine: { lineStyle: { color: "#eef2f6" } },
  };
  var GRID = { left: 10, right: 16, top: 34, bottom: 6, containLabel: true };
  var TOOLTIP = {
    trigger: "axis", axisPointer: { type: "shadow" },
    backgroundColor: "rgba(15,23,42,.94)", borderWidth: 0, borderRadius: 10, padding: [8, 12],
    textStyle: { color: "#fff", fontSize: 12 },
    extraCssText: "border-radius:10px;box-shadow:0 12px 28px -10px rgba(15,23,42,.45);",
  };
  var LEGEND = { top: 0, left: 0, itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 11, color: "#475569" } };

  function emptyGraphic(id, text) {
    chart(id).setOption({
      series: [],
      xAxis: { show: false }, yAxis: { show: false },
      graphic: [{ type: "text", left: "center", top: "middle", style: { text: text || "Tidak ada data", fill: "#94a3b8", fontSize: 12 } }],
    }, true);
  }

  function hbar(id, entries, opt) {
    opt = opt || {};
    if (!entries.length) { emptyGraphic(id); return; }
    var list = entries.slice(0, opt.max || 99).map(function (d, i) {
      return {
        name: String(d[0]),
        value: d[1],
        color: opt.colorFn ? opt.colorFn(d[0], i) : (opt.color || RED),
      };
    }).reverse();
    chart(id).setOption({
      grid: { left: 8, right: 40, top: 8, bottom: 6, containLabel: true },
      tooltip: TOOLTIP,
      xAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
      yAxis: {
        type: "category", data: list.map(function (i) { return i.name; }),
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: "#475569", fontSize: 11, width: opt.labelWidth || 130, overflow: "truncate" },
      },
      series: [{
        type: "bar", barMaxWidth: 15,
        data: list.map(function (i) { return { value: i.value, itemStyle: { color: i.color, borderRadius: [0, 6, 6, 0] } }; }),
        label: { show: true, position: "right", fontSize: 11, color: "#475569", fontWeight: 600 },
      }],
    }, true);
  }

  function vbar(id, entries, opt) {
    opt = opt || {};
    if (!entries.length) { emptyGraphic(id); return; }
    var many = entries.length > 12;
    var seriesData = entries.map(function (d) {
      var color = opt.colorFn ? opt.colorFn(d[0]) : (opt.color || RED);
      return { value: d[1], itemStyle: { color: color, borderRadius: [4, 4, 0, 0] } };
    });
    chart(id).setOption({
      grid: Object.assign({}, GRID, opt.grid || {}),
      tooltip: TOOLTIP,
      legend: opt.legend || { show: false },
      xAxis: {
        type: "category", data: entries.map(function (d) { return String(d[0]); }),
        axisLine: AXIS.axisLine, axisTick: { show: false },
        axisLabel: {
          color: "#475569", fontSize: opt.fontSize || 11,
          interval: 0, rotate: opt.rotate || 0,
          hideOverlap: false,
          formatter: opt.xFormatter || undefined,
        },
      },
      yAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
      series: [{
        type: "bar", data: seriesData, barMaxWidth: opt.barMaxWidth || 34,
        label: { show: opt.label !== false && !many, position: "top", fontSize: 10, color: "#475569", fontWeight: 600 },
      }],
    }, true);
  }

  function sparkline(id, vals, color) {
    chart(id).setOption({
      animation: false,
      grid: { left: 0, right: 0, top: 5, bottom: 2 },
      xAxis: { type: "category", show: false, data: vals.map(function (_, i) { return i; }) },
      yAxis: { type: "value", show: false, min: 0 },
      series: [{
        type: "line", data: vals, smooth: true, symbol: "none",
        lineStyle: { width: 1.8, color: color },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: color + "55" }, { offset: 1, color: color + "05" }]) },
      }],
    }, true);
  }

  /* ---------------- State ---------------- */
  var DATA = { rows: [], exposure: [], meta: {}, limits: {}, expMap: {}, pelanggaranBulan: {} };
  var state = { from: "", to: "", jenis: "", bus: "", kategori: "", tahun: "" };
  var lastRows = [];
  var lastMonths = [];
  var lastBusTop = null;
  var lastBusCount = 0;
  var urlHydrated = false;
  var drillBound = false;

  function filtered() {
    return DATA.rows.filter(function (r) {
      if (state.from && r.tanggal < state.from) return false;
      if (state.to && r.tanggal > state.to) return false;
      if (state.jenis && r.jenis !== state.jenis) return false;
      if (state.bus && r.bus !== state.bus) return false;
      if (state.kategori && r.kategori !== state.kategori) return false;
      return true;
    });
  }

  function monthList(rows) {
    if (state.tahun) {
      var out = [];
      for (var m = 1; m <= 12; m++) out.push(state.tahun + "-" + String(m).padStart(2, "0"));
      return out;
    }
    return Array.from(new Set(rows.map(function (r) { return r.bulan; }))).sort();
  }

  /* ---------------- Render ---------------- */
  function render() {
    var rows = filtered();
    lastRows = rows;
    var lalin = rows.filter(function (r) { return r.jenis === "Lalu Lintas"; });
    var counted = lalin.filter(function (r) { return KAT3.indexOf(r.kategori) > -1; });
    var berat = lalin.filter(function (r) { return r.kategori === "Berat"; });
    var months = monthList(rows);
    lastMonths = months;
    var multiYear = new Set(months.map(function (m) { return m.slice(0, 4); })).size > 1;
    var expMap = DATA.expMap;

    /* --- Metrik bulanan --- */
    var monthly = months.map(function (m) {
      var e = expMap[m];
      var h = counted.filter(function (r) { return r.bulan === m; }).length;
      var km = e ? e.km : 0;
      var jRows = lalin.filter(function (r) { return r.bulan === m && r.meninggal; }).length;
      var j = Math.max(e ? e.korban : 0, jRows);
      var lim = DATA.limits[m.slice(0, 4)] || null;
      return {
        bulan: m, h: h, km: km, j: j,
        ar: km > 0 ? h * 100000 / km : null,
        si: h > 0 ? j / h : 0,
        lim: lim,
      };
    });

    /* --- KPI + sparkline --- */
    function perMonth(arr) { return months.map(function (m) { return arr.filter(function (r) { return r.bulan === m; }).length; }); }
    $("k-total").textContent = nf.format(rows.length);
    $("k-total-sub").textContent = nf.format(lalin.length) + " lalu lintas · " + nf.format(rows.length - lalin.length) + " non lalu lintas";
    $("k-lalin").textContent = nf.format(lalin.length);
    $("k-lalin-sub").textContent = rows.length ? Math.round(lalin.length / rows.length * 100) + "% dari total insiden" : "—";
    $("k-berat").textContent = nf.format(berat.length);
    $("k-berat-sub").textContent = lalin.length ? Math.round(berat.length / lalin.length * 100) + "% dari insiden lalin" : "—";
    sparkline("sp-total", perMonth(rows), RED);
    sparkline("sp-lalin", perMonth(lalin), RED);
    sparkline("sp-berat", perMonth(berat), RED);

    /* --- 1. Accident Ratio by Per Month --- */
    var hasAr = monthly.some(function (x) { return x.ar != null; });
    chart("c-ar-month").setOption({
      grid: { left: 10, right: 16, top: 40, bottom: 6, containLabel: true },
      tooltip: TOOLTIP,
      legend: Object.assign({}, LEGEND, { data: ["Angka Kecelakaan (AR)", "Batas Atas AR", "Rata Rata AR"] }),
      xAxis: { type: "category", data: months.map(function (m) { return monthAxis(m, multiYear); }), axisLine: AXIS.axisLine, axisTick: { show: false }, axisLabel: AXIS.axisLabel },
      yAxis: { type: "value", axisLine: { show: false }, axisTick: { show: false }, axisLabel: Object.assign({}, AXIS.axisLabel, { formatter: function (v) { return nf2.format(v); } }), splitLine: AXIS.splitLine },
      series: [
        {
          name: "Angka Kecelakaan (AR)", type: "bar", barMaxWidth: 26,
          data: hasAr ? monthly.map(function (x) { return x.ar == null ? null : +x.ar.toFixed(3); }) : [],
          itemStyle: { borderRadius: [4, 4, 0, 0], color: RED },
        },
        {
          name: "Batas Atas AR", type: "line", symbol: "none", connectNulls: true,
          data: monthly.map(function (x) { return x.lim ? +x.lim.arUpper.toFixed(3) : null; }),
          lineStyle: { width: 2, color: AMBER }, itemStyle: { color: AMBER },
        },
        {
          name: "Rata Rata AR", type: "line", symbol: "none", connectNulls: true,
          data: monthly.map(function (x) { return x.lim ? +x.lim.arMean.toFixed(3) : null; }),
          lineStyle: { width: 2, color: DARK }, itemStyle: { color: DARK },
        },
      ],
    }, true);

    /* --- 2. Severity Index by Per Month --- */
    chart("c-si-month").setOption({
      grid: { left: 10, right: 16, top: 40, bottom: 6, containLabel: true },
      tooltip: TOOLTIP,
      legend: Object.assign({}, LEGEND, { data: ["Severity Index (SI)", "Rata Rata SI", "Batas Atas SI"] }),
      xAxis: { type: "category", data: months.map(function (m) { return monthAxis(m, multiYear); }), axisLine: AXIS.axisLine, axisTick: { show: false }, axisLabel: AXIS.axisLabel },
      yAxis: { type: "value", axisLine: { show: false }, axisTick: { show: false }, axisLabel: Object.assign({}, AXIS.axisLabel, { formatter: function (v) { return nf2.format(v); } }), splitLine: AXIS.splitLine },
      series: [
        {
          name: "Severity Index (SI)", type: "bar", barMaxWidth: 26,
          data: monthly.map(function (x) { return +x.si.toFixed(4); }),
          itemStyle: { borderRadius: [4, 4, 0, 0], color: RED },
        },
        {
          name: "Rata Rata SI", type: "line", symbol: "none", connectNulls: true,
          data: monthly.map(function (x) { return x.lim ? +x.lim.siMean.toFixed(4) : null; }),
          lineStyle: { width: 2, color: DARK }, itemStyle: { color: DARK },
        },
        {
          name: "Batas Atas SI", type: "line", symbol: "none", connectNulls: true,
          data: monthly.map(function (x) { return x.lim ? +x.lim.siUpper.toFixed(4) : null; }),
          lineStyle: { width: 2, color: AMBER }, itemStyle: { color: AMBER },
        },
      ],
    }, true);

    /* --- 3–4. Year to Date (kumulatif per tahun) --- */
    var byYear = {};
    var ytd = monthly.map(function (x) {
      var y = x.bulan.slice(0, 4);
      var acc = byYear[y] || (byYear[y] = { h: 0, km: 0, j: 0 });
      acc.h += x.h; acc.km += x.km; acc.j += x.j;
      return {
        bulan: x.bulan,
        ar: acc.km > 0 ? acc.h * 100000 / acc.km : null,
        si: acc.h > 0 ? acc.j / acc.h : 0,
        lim: x.lim,
      };
    });
    var hasArY = ytd.some(function (x) { return x.ar != null; });
    chart("c-ar-ytd").setOption({
      grid: { left: 10, right: 16, top: 40, bottom: 6, containLabel: true },
      tooltip: TOOLTIP,
      legend: Object.assign({}, LEGEND, { data: ["Angka Kecelakaan (AR)", "Batas Atas AR", "Rata Rata AR"] }),
      xAxis: { type: "category", data: months.map(function (m) { return monthAxis(m, multiYear); }), axisLine: AXIS.axisLine, axisTick: { show: false }, axisLabel: AXIS.axisLabel },
      yAxis: { type: "value", axisLine: { show: false }, axisTick: { show: false }, axisLabel: Object.assign({}, AXIS.axisLabel, { formatter: function (v) { return nf2.format(v); } }), splitLine: AXIS.splitLine },
      series: [
        { name: "Angka Kecelakaan (AR)", type: "bar", barMaxWidth: 26, data: hasArY ? ytd.map(function (x) { return x.ar == null ? null : +x.ar.toFixed(3); }) : [], itemStyle: { borderRadius: [4, 4, 0, 0], color: RED } },
        { name: "Batas Atas AR", type: "line", symbol: "none", connectNulls: true, data: ytd.map(function (x) { return x.lim ? +x.lim.arUpper.toFixed(3) : null; }), lineStyle: { width: 2, color: AMBER }, itemStyle: { color: AMBER } },
        { name: "Rata Rata AR", type: "line", symbol: "none", connectNulls: true, data: ytd.map(function (x) { return x.lim ? +x.lim.arMean.toFixed(3) : null; }), lineStyle: { width: 2, color: DARK }, itemStyle: { color: DARK } },
      ],
    }, true);

    chart("c-si-ytd").setOption({
      grid: { left: 10, right: 16, top: 40, bottom: 6, containLabel: true },
      tooltip: TOOLTIP,
      legend: Object.assign({}, LEGEND, { data: ["Severity Index (SI)", "Rata Rata SI", "Batas Atas SI"] }),
      xAxis: { type: "category", data: months.map(function (m) { return monthAxis(m, multiYear); }), axisLine: AXIS.axisLine, axisTick: { show: false }, axisLabel: AXIS.axisLabel },
      yAxis: { type: "value", axisLine: { show: false }, axisTick: { show: false }, axisLabel: Object.assign({}, AXIS.axisLabel, { formatter: function (v) { return nf2.format(v); } }), splitLine: AXIS.splitLine },
      series: [
        { name: "Severity Index (SI)", type: "bar", barMaxWidth: 26, data: ytd.map(function (x) { return +x.si.toFixed(4); }), itemStyle: { borderRadius: [4, 4, 0, 0], color: RED } },
        { name: "Rata Rata SI", type: "line", symbol: "none", connectNulls: true, data: ytd.map(function (x) { return x.lim ? +x.lim.siMean.toFixed(4) : null; }), lineStyle: { width: 2, color: DARK }, itemStyle: { color: DARK } },
        { name: "Batas Atas SI", type: "line", symbol: "none", connectNulls: true, data: ytd.map(function (x) { return x.lim ? +x.lim.siUpper.toFixed(4) : null; }), lineStyle: { width: 2, color: AMBER }, itemStyle: { color: AMBER } },
      ],
    }, true);

    /* --- 5. Tren Kecelakaan Lalu Lintas Per Minggu --- */
    var years = Array.from(new Set(rows.map(function (r) { return r.tanggal.slice(0, 4); }))).sort();
    if (!rows.length) {
      emptyGraphic("c-weekly");
    } else {
      var weekCats = [];
      for (var w = 1; w <= 53; w++) weekCats.push(String(w));
      var weekSeries = years.map(function (y, yi) {
        var arr = weekCats.map(function () { return 0; });
        lalin.forEach(function (r) {
          if (r.tanggal.slice(0, 4) !== y) return;
          var wn = isoWeekNum(r.tanggal);
          if (wn >= 1 && wn <= 53) arr[wn - 1]++;
        });
        var c = years.length === 1 ? GREEN : [GREEN, "#f5a524", "#1e63c6", "#8b5cf6", "#e2453c"][yi % 5];
        return {
          name: y, type: "line", smooth: true, symbol: "circle", symbolSize: 4, data: arr,
          lineStyle: { width: 2.4, color: c }, itemStyle: { color: c },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: c + "33" }, { offset: 1, color: c + "05" }]) },
        };
      });
      chart("c-weekly").setOption({
        grid: { left: 10, right: 18, top: 34, bottom: 6, containLabel: true },
        tooltip: TOOLTIP,
        legend: Object.assign({}, LEGEND),
        xAxis: { type: "category", data: weekCats, boundaryGap: false, axisLine: AXIS.axisLine, axisTick: { show: false }, axisLabel: Object.assign({}, AXIS.axisLabel, { interval: 1 }) },
        yAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
        series: weekSeries,
      }, true);
    }

    /* --- 6. Kecelakaan Lalu Lintas (per bulan) --- */
    vbar("c-lalin-month", months.map(function (m) {
      return [monthAxis(m, multiYear), lalin.filter(function (r) { return r.bulan === m; }).length];
    }), { color: RED, barMaxWidth: 22, rotate: multiYear ? 0 : 45 });

    /* --- 7. Total Kecelakaan: Lalu Lintas vs Non Lalu Lintas --- */
    if (!rows.length) {
      emptyGraphic("c-total-jenis");
    } else {
      var jYears = Array.from(new Set(rows.map(function (r) { return r.tanggal.slice(0, 4); }))).sort();
      var cntL = jYears.map(function (y) { return rows.filter(function (r) { return r.tanggal.slice(0, 4) === y && r.jenis === "Lalu Lintas"; }).length; });
      var cntN = jYears.map(function (y) { return rows.filter(function (r) { return r.tanggal.slice(0, 4) === y && r.jenis !== "Lalu Lintas"; }).length; });
      chart("c-total-jenis").setOption({
        grid: { left: 10, right: 16, top: 38, bottom: 6, containLabel: true },
        tooltip: TOOLTIP,
        legend: Object.assign({}, LEGEND, { data: ["Lalu Lintas", "Non Lalu Lintas"] }),
        xAxis: { type: "category", data: jYears, axisLine: AXIS.axisLine, axisTick: { show: false }, axisLabel: AXIS.axisLabel },
        yAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
        series: [
          { name: "Lalu Lintas", type: "bar", data: cntL, barMaxWidth: 70, itemStyle: { color: RED, borderRadius: [4, 4, 0, 0] }, label: { show: true, position: "top", fontSize: 11, fontWeight: 600, color: "#475569" } },
          { name: "Non Lalu Lintas", type: "bar", data: cntN, barMaxWidth: 70, itemStyle: { color: AMBER, borderRadius: [4, 4, 0, 0] }, label: { show: true, position: "top", fontSize: 11, fontWeight: 600, color: "#475569" } },
        ],
      }, true);
    }

    /* --- 8. Kategori Kecelakaan (donut) --- */
    var katCount = countBy(rows, function (r) { return r.kategori; });
    var katData = KAT_ORDER.map(function (k) {
      var f = katCount.find(function (d) { return d[0] === k; });
      return { name: KAT_LABEL[k] || k, value: f ? f[1] : 0, key: k };
    }).filter(function (d) { return d.value > 0; }).map(function (d) {
      return { name: d.name, value: d.value, itemStyle: { color: KAT_COLOR[d.key] || "#64748b" } };
    });
    var ringanCount = (katCount.find(function (d) { return d[0] === "Ringan"; }) || [0, 0])[1];
    chart("c-kategori").setOption({
      tooltip: { trigger: "item", backgroundColor: "rgba(15,23,42,.94)", borderWidth: 0, borderRadius: 10, padding: [8, 12], textStyle: { color: "#fff" }, formatter: "{b}: {c} ({d}%)", extraCssText: "border-radius:10px;box-shadow:0 12px 28px -10px rgba(15,23,42,.45);" },
      legend: { bottom: 0, left: "center", itemWidth: 9, itemHeight: 9, textStyle: { fontSize: 11, color: "#475569" } },
      series: [{
        type: "pie", radius: ["52%", "76%"], center: ["50%", "44%"], avoidLabelOverlap: true,
        itemStyle: { borderColor: "#fff", borderWidth: 2 },
        label: { show: false },
        emphasis: { label: { show: true, fontSize: 13, fontWeight: 700, formatter: "{b}\n{c}" } },
        data: katData,
      }],
      graphic: [
        { type: "text", left: "center", top: "38%", style: { text: rows.length ? Math.round(ringanCount / rows.length * 100) + "%" : "–", fill: "#0f172a", fontSize: 22, fontWeight: 700, textAlign: "center" } },
        { type: "text", left: "center", top: "49%", style: { text: "Ringan", fill: "#64748b", fontSize: 10, textAlign: "center" } },
      ],
    }, true);

    /* --- 9. Berdasarkan Penyebab Umum --- */
    vbar("c-penyebab", countBy(rows.filter(function (r) { return r.penyebab && r.penyebab !== "Tidak diketahui"; }), function (r) { return r.penyebab; }), { color: RED, barMaxWidth: 90, fontSize: 10 });

    /* --- 10. Tren Kecelakaan Lalin Akibat TTA Driver --- */
    vbar("c-tta", months.map(function (m) {
      return [monthAxis(m, multiYear), lalin.filter(function (r) { return r.bulan === m && r.tta; }).length];
    }), { color: RED, barMaxWidth: 22, rotate: multiYear ? 0 : 45 });

    /* --- 11. Berdasarkan Perilaku Tidak Aman Driver (Type/Jenis Kecelakaan) --- */
    var perilakuColors = [RED, BLUE, AMBER, "#64748b", "#ea6a2a", GREEN, "#8b5cf6"];
    hbar("c-perilaku", countBy(rows.filter(function (r) { return r.jenisKecelakaan && r.jenisKecelakaan !== "Tidak diketahui"; }), function (r) { return r.jenisKecelakaan; }),
      { colorFn: function (_, i) { return perilakuColors[i % perilakuColors.length]; }, labelWidth: 170 });

    /* --- 12. Detail Lokasi Kecelakaan (jenis lokasi) --- */
    hbar("c-lokasi-jenis", countBy(rows.filter(function (r) { return r.lokasiJenis && r.lokasiJenis !== "Tidak diketahui"; }), function (r) { return r.lokasiJenis; }),
      { color: RED, max: 10, labelWidth: 170 });

    /* --- 13. Lokasi Kecelakaan (rute) --- */
    hbar("c-lokasi", countBy(rows.filter(function (r) { return r.lokasi && r.lokasi !== "Tidak diketahui"; }), function (r) { return r.lokasi; }),
      { color: RED, max: 10, labelWidth: 170 });

    /* --- 14. Berdasarkan Masa Kerja Driver --- */
    vbar("c-tenure", BUCKETS.map(function (b) {
      return [b, rows.filter(function (r) { return r.masaKerja === b; }).length];
    }), { color: RED, barMaxWidth: 46, fontSize: 10 });

    /* --- 15. Berdasarkan Usia Driver --- */
    vbar("c-usia", AGE_BUCKETS.map(function (b) {
      return [b, rows.filter(function (r) { return ageBucket(r.usia) === b; }).length];
    }), { color: RED, barMaxWidth: 46, fontSize: 10 });

    /* --- 16. Tren Kecelakaan Berdasarkan Masa Kerja Driver --- */
    var barBuckets = ["> 6 bulan - 1 tahun", "< 3 bulan", "> 2 tahun"];
    chart("c-tenure-trend").setOption({
      grid: { left: 10, right: 48, top: 40, bottom: 6, containLabel: true },
      tooltip: TOOLTIP,
      legend: Object.assign({}, LEGEND, { type: "scroll", width: "92%" }),
      xAxis: { type: "category", data: months.map(function (m) { return monthAxis(m, multiYear); }), axisLine: AXIS.axisLine, axisTick: { show: false }, axisLabel: AXIS.axisLabel },
      yAxis: [
        { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
        { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: { show: false } },
      ],
      series: BUCKETS.map(function (b, i) {
        var data = months.map(function (m) { return rows.filter(function (r) { return r.bulan === m && r.masaKerja === b; }).length; });
        if (barBuckets.indexOf(b) > -1) {
          return { name: b, type: "bar", data: data, barMaxWidth: 18, itemStyle: { color: BUCKET_COLOR[i], borderRadius: [3, 3, 0, 0] } };
        }
        return { name: b, type: "line", yAxisIndex: 1, data: data, smooth: true, symbol: "circle", symbolSize: 4, lineStyle: { width: 2, color: BUCKET_COLOR[i] }, itemStyle: { color: BUCKET_COLOR[i] } };
      }),
    }, true);

    /* --- 17. Berdasarkan Nama Pengemudi --- */
    var driverEntries = countBy(rows.filter(function (r) { return r.driver && r.driver !== "Tidak diketahui"; }), function (r) { return r.driver; }).slice(0, 25);
    vbar("c-driver", driverEntries, { color: RED, barMaxWidth: 24, rotate: 42, fontSize: 10, label: false, grid: { bottom: 12 } });

    /* --- 18. Berdasarkan Nickname Bus (semua bus ditampilkan, tanpa "Lainnya") --- */
    var busAll = countBy(rows.filter(function (r) { return r.bus && r.bus !== "Tidak diketahui"; }), function (r) { return r.bus; });
    var busEntries = busAll.slice().sort(function (a, b) { return a[0].localeCompare(b[0]); });
    lastBusTop = null;
    lastBusCount = busEntries.length;
    if (!busEntries.length) {
      emptyGraphic("c-bus", "Tidak ada data bus");
    } else {
      var busEl = $("c-bus");
      var busW = Math.max(300, busEl.clientWidth || 1000);
      // Label vertikal (90°) butuh ±10,4px per bus. Kalau tidak muat, tampilkan tiap N bus
      // dan pengguna bisa zoom lewat slider / cubit untuk membaca nama lainnya.
      var busStep = Math.max(1, Math.ceil(busEntries.length * 10.4 / busW));
      var busZoom = busEntries.length > 30;
      var busOpt = {
        grid: { left: 10, right: 16, top: 34, bottom: busZoom ? 56 : 12, containLabel: true },
        tooltip: Object.assign({}, TOOLTIP, {
          formatter: function (ps) {
            var p = ps[0];
            return "<b>" + p.name + "</b><br/>" + nf.format(p.value) + " insiden";
          },
        }),
        xAxis: {
          type: "category", data: busEntries.map(function (d) { return d[0]; }),
          axisLine: AXIS.axisLine, axisTick: { show: false },
          axisLabel: {
            color: "#475569", fontSize: 9, rotate: 90, margin: 6,
            interval: busStep - 1, hideOverlap: false,
            formatter: function (v) { return v.length > 20 ? v.slice(0, 19) + "…" : v; },
          },
        },
        yAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
        series: [{
          type: "bar", barMaxWidth: 16,
          data: busEntries.map(function (d) { return { value: d[1], itemStyle: { color: RED, borderRadius: [3, 3, 0, 0] } }; }),
        }],
      };
      if (busZoom) {
        busOpt.dataZoom = [
          { type: "inside", xAxisIndex: 0, start: 0, end: 100, zoomOnMouseWheel: false, moveOnMouseMove: true, moveOnMouseWheel: false },
          {
            type: "slider", xAxisIndex: 0, start: 0, end: 100, height: 16, bottom: 6,
            brushSelect: false, showDetail: false, borderColor: "transparent",
            backgroundColor: "#f1f5f9", fillerColor: "rgba(14,107,138,.16)",
            handleStyle: { color: "#fff", borderColor: "#0e6b8a" }, moveHandleSize: 0,
            dataBackground: { lineStyle: { color: "#cbd5e1" }, areaStyle: { color: "#e2e8f0", opacity: .6 } },
            selectedDataBackground: { lineStyle: { color: "#0e6b8a" }, areaStyle: { color: "#bfe0ec" } },
            textStyle: { color: "#64748b", fontSize: 10 },
          },
        ];
      }
      var busChart = chart("c-bus");
      busChart.off("datazoom");
      busChart.setOption(busOpt, true);
      if (busZoom) {
        // Saat di-zoom, tampilkan lebih banyak label sesuai jumlah bar yang terlihat.
        var busCurStep = busStep;
        busChart.on("datazoom", function () {
          var dz = (busChart.getOption().dataZoom || [])[0];
          if (!dz) return;
          var s = dz.start != null ? dz.start : 0, e = dz.end != null ? dz.end : 100;
          var vis = Math.max(1, Math.round((e - s) / 100 * busEntries.length));
          var step = Math.max(1, Math.ceil(vis * 10.4 / busW));
          if (step !== busCurStep) {
            busCurStep = step;
            busChart.setOption({ xAxis: { axisLabel: { interval: step - 1 } } });
          }
        });
      }
    }

    /* --- 19. Hari Kecelakaan and Hari Bebas Kecelakaan (100% stacked) --- */
    var hari = months.map(function (m) {
      var acc = new Set(lalin.filter(function (r) { return r.bulan === m; }).map(function (r) { return r.tanggal; })).size;
      var total = daysInMonth(m);
      var free = Math.max(0, total - acc);
      return { bulan: m, acc: acc, free: free, total: total };
    });
    chart("c-hari").setOption({
      grid: { left: 10, right: 16, top: 40, bottom: 6, containLabel: true },
      tooltip: {
        trigger: "axis", axisPointer: { type: "shadow" }, backgroundColor: "rgba(15,23,42,.94)", borderWidth: 0, borderRadius: 10, padding: [8, 12], textStyle: { color: "#fff", fontSize: 12 },
        extraCssText: "border-radius:10px;box-shadow:0 12px 28px -10px rgba(15,23,42,.45);",
        formatter: function (ps) {
          var x = hari[ps[0].dataIndex];
          return x.bulan + "<br/>Hari Kecelakaan: " + x.acc + " hari<br/>Hari Bebas Kecelakaan: " + x.free + " hari";
        },
      },
      legend: Object.assign({}, LEGEND, { data: ["Hari Kecelakaan", "Hari Bebas Kecelakaan"] }),
      xAxis: { type: "category", data: hari.map(function (x) { return monthAxis(x.bulan, multiYear); }), axisLine: AXIS.axisLine, axisTick: { show: false }, axisLabel: AXIS.axisLabel },
      yAxis: { type: "value", min: 0, max: 100, interval: 25, axisLine: { show: false }, axisTick: { show: false }, axisLabel: Object.assign({}, AXIS.axisLabel, { formatter: "{value}%" }), splitLine: AXIS.splitLine },
      series: [
        {
          name: "Hari Kecelakaan", type: "bar", stack: "h", barMaxWidth: 64,
          data: hari.map(function (x) { return { value: x.total ? x.acc / x.total * 100 : 0, raw: x.acc }; }),
          itemStyle: { color: RED },
          label: { show: true, position: "inside", color: "#fff", fontSize: 11, fontWeight: 600, formatter: function (p) { return p.data.raw > 0 ? p.data.raw : ""; } },
        },
        {
          name: "Hari Bebas Kecelakaan", type: "bar", stack: "h", barMaxWidth: 64,
          data: hari.map(function (x) { return { value: x.total ? x.free / x.total * 100 : 0, raw: x.free }; }),
          itemStyle: { color: "#2e7d32", borderRadius: [4, 4, 0, 0] },
          label: { show: true, position: "inside", color: "#fff", fontSize: 11, fontWeight: 600, formatter: function (p) { return p.data.raw > 0 ? p.data.raw : ""; } },
        },
      ],
    }, true);

    /* --- 20. Korelasi Pelanggaran Driver vs Insiden --- */
    var korInsiden = months.map(function (m) { return lalin.filter(function (r) { return r.bulan === m; }).length; });
    var korPelanggaran = months.map(function (m) { return DATA.pelanggaranBulan[m] || 0; });
    chart("c-korelasi").setOption({
      grid: { left: 10, right: 18, top: 40, bottom: 6, containLabel: true },
      tooltip: TOOLTIP,
      legend: Object.assign({}, LEGEND, { data: ["Insiden", "Pelanggaran"] }),
      xAxis: { type: "category", data: months.map(function (m) { var p = m.split("-"); return BULAN_EN[parseInt(p[1], 10) - 1] + " " + p[0]; }), boundaryGap: false, axisLine: AXIS.axisLine, axisTick: { show: false }, axisLabel: AXIS.axisLabel },
      yAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
      series: [
        {
          name: "Insiden", type: "line", smooth: true, symbol: "circle", symbolSize: 6, data: korInsiden,
          lineStyle: { width: 2.2, color: RED }, itemStyle: { color: RED },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: "rgba(198,40,40,.18)" }, { offset: 1, color: "rgba(198,40,40,.02)" }]) },
        },
        {
          name: "Pelanggaran", type: "line", smooth: true, symbol: "circle", symbolSize: 6, data: korPelanggaran,
          lineStyle: { width: 2.2, color: AMBER }, itemStyle: { color: AMBER },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: "rgba(245,165,36,.35)" }, { offset: 1, color: "rgba(245,165,36,.04)" }]) },
        },
      ],
    }, true);

    /* --- Meta --- */
    var src = DATA.meta.sumber || DATA.__source || "—";
    $("f-meta").textContent = "Sumber data: " + src + (DATA.meta.diperbarui ? " · diperbarui " + new Date(DATA.meta.diperbarui).toLocaleString("id-ID") : "");
    syncUrl();
  }

  /* ---------------- Ekspor, bagikan, drill-down, pencarian ---------------- */
  function fmtTgl(iso) {
    return iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "—";
  }

  function filterSummary() {
    var parts = [state.tahun ? "Tahun " + state.tahun : "Semua tahun"];
    if (state.from || state.to) parts.push(fmtTgl(state.from) + " – " + fmtTgl(state.to));
    if (state.jenis) parts.push("Jenis: " + state.jenis);
    if (state.bus) parts.push("Bus: " + state.bus);
    if (state.kategori) parts.push("Kategori: " + state.kategori);
    return "Filter: " + parts.join(" · ");
  }

  function syncUrl() {
    if (!window.SHEUI) return;
    SHEUI.setParams({
      tahun: state.tahun || "", from: state.from || "", to: state.to || "",
      jenis: state.jenis || "", bus: state.bus || "", kategori: state.kategori || "",
    });
  }

  function hydrateUrl() {
    var p = window.SHEUI ? SHEUI.getParams() : null;
    function g(k) { return (p && p.get(k)) || ""; }
    var q = { tahun: g("tahun"), from: g("from"), to: g("to"), jenis: g("jenis"), bus: g("bus"), kategori: g("kategori") };
    var years = DATA.years || [];
    var hasRange = q.tahun || q.from || q.to;
    if (q.tahun && !q.from && !q.to) {
      setTahun(years.indexOf(q.tahun) > -1 ? q.tahun : DATA.defaultYear);
    } else if (hasRange) {
      state.tahun = q.tahun && years.indexOf(q.tahun) > -1 ? q.tahun : "";
      state.from = /^\d{4}-\d{2}-\d{2}$/.test(q.from) ? q.from : DATA.minDate;
      state.to = /^\d{4}-\d{2}-\d{2}$/.test(q.to) ? q.to : DATA.maxDate;
      if (state.from < DATA.minDate) state.from = DATA.minDate;
      if (state.to > DATA.maxDate) state.to = DATA.maxDate;
      if (state.from > state.to) { state.from = DATA.minDate; state.to = DATA.maxDate; state.tahun = ""; }
      $("f-from").value = state.from; $("f-to").value = state.to; $("f-tahun").value = state.tahun;
    } else {
      setTahun(DATA.defaultYear);
    }
    $("f-jenis").value = q.jenis; $("f-bus").value = q.bus; $("f-kategori").value = q.kategori;
    state.jenis = $("f-jenis").value;
    state.bus = $("f-bus").value;
    state.kategori = $("f-kategori").value;
  }

  var CSV_HEADERS = ["ID", "Tanggal", "Jam", "Jenis", "Kategori", "Bus", "Driver", "Masa Kerja (bulan)", "Masa Kerja", "Usia", "Jenis Lokasi", "Lokasi", "Penyebab", "Jenis Kecelakaan", "TTA", "Meninggal"];
  var DETAIL_HEADERS = ["Tanggal", "Jam", "Jenis", "Kategori", "Bus", "Driver", "Jenis Kecelakaan", "Penyebab", "Lokasi", "Masa Kerja"];

  function byDateDesc(a, b) {
    var ka = a.tanggal + " " + (a.jam || ""), kb = b.tanggal + " " + (b.jam || "");
    return ka < kb ? 1 : ka > kb ? -1 : 0;
  }

  function detailRow(r) {
    return [r.tanggal, r.jam || "—", r.jenis, r.kategori, r.bus, r.driver, r.jenisKecelakaan, r.penyebab, r.lokasi, r.masaKerja];
  }

  function exportCSV() {
    if (!window.SHEUI) return;
    var rows = filtered().slice().sort(byDateDesc);
    if (!rows.length) { SHEUI.toast("Tidak ada baris untuk diekspor.", "warn"); return; }
    SHEUI.downloadCSV("kecelakaan-she-" + SHEUI.stamp() + ".csv", CSV_HEADERS, rows.map(function (r) {
      return [r.id, r.tanggal, r.jam, r.jenis, r.kategori, r.bus, r.driver, r.masaKerjaBulan, r.masaKerja, r.usia || "",
        r.lokasiJenis, r.lokasi, r.penyebab, r.jenisKecelakaan, r.tta ? "Ya" : "Tidak", r.meninggal ? "Ya" : "Tidak"];
    }));
    SHEUI.toast(nf.format(rows.length) + " baris kecelakaan diunduh sebagai CSV.", "ok");
  }

  function fillPrintHead() {
    var el = $("print-head");
    if (!el || !window.SHEUI) return;
    el.innerHTML = "<h2>Laporan Dashboard Kecelakaan — PT KACEBE MURNI TRANSPORT</h2>" +
      "<p>" + SHEUI.esc(filterSummary()) + " · " + nf.format(lastRows.length) + " insiden · Dicetak " +
      SHEUI.esc(new Date().toLocaleString("id-ID")) + "</p>";
  }

  function printReport() {
    if (window.SHEUI) SHEUI.closeModal();
    fillPrintHead();
    setTimeout(function () { window.print(); }, 40);
  }

  function shareLink() {
    if (!window.SHEUI) return;
    syncUrl();
    SHEUI.copyText(location.href).then(function (ok) {
      SHEUI.toast(ok ? "Link dengan filter aktif disalin — tinggal tempel & bagikan." :
        "Gagal menyalin otomatis. Salin link dari address bar.", ok ? "ok" : "warn");
    });
  }

  function openRows(title, rows) {
    if (!window.SHEUI) return;
    var list = rows.slice().sort(byDateDesc);
    SHEUI.openModal({
      title: title,
      subtitle: nf.format(list.length) + " baris · " + filterSummary(),
      footNote: "Klik grafik atau gunakan pencarian untuk melihat detail baris. Data mengikuti filter aktif.",
      sections: [{
        title: "Rincian Kecelakaan", headers: DETAIL_HEADERS, rows: list.map(detailRow), count: list.length,
        empty: "Tidak ada insiden yang cocok dengan pilihan ini.",
      }],
    });
  }

  function monthOf(i) { return lastMonths[i]; }
  function monthTitle(m) {
    if (!m) return "—";
    return BULAN_PANJANG[parseInt(m.slice(5, 7), 10) - 1] + " " + m.slice(0, 4);
  }

  function runSearch() {
    var input = $("q");
    if (!input || !window.SHEUI) return;
    var q = input.value.trim();
    if (!q) { input.focus(); SHEUI.toast("Ketik nama driver atau bus yang dicari.", "warn"); return; }
    var low = q.toLowerCase();
    var list = lastRows.filter(function (r) {
      return String(r.driver).toLowerCase().indexOf(low) > -1 || String(r.bus).toLowerCase().indexOf(low) > -1;
    }).sort(byDateDesc);
    SHEUI.openModal({
      title: 'Hasil pencarian "' + q + '"',
      subtitle: nf.format(list.length) + " dari " + nf.format(lastRows.length) + " insiden sesuai filter aktif",
      footNote: "Pencarian mencocokkan nama driver dan nickname bus (tidak membedakan huruf besar/kecil).",
      sections: [{
        title: "Insiden cocok", headers: DETAIL_HEADERS, rows: list.map(detailRow), count: list.length,
        empty: "Tidak ada driver atau bus yang cocok dengan \"" + q + "\" pada filter aktif.",
      }],
    });
  }

  function bindDrill() {
    if (!window.SHEUI) return;
    function on(id, fn) {
      if (!$(id)) return;
      chart(id).on("click", function (p) { try { fn(p); } catch (e) { console.error(e); } });
    }
    function byMonth(id, onlyLalin, onlyTta, ytd) {
      on(id, function (p) {
        var m = monthOf(p.dataIndex);
        if (!m) return;
        var list = lastRows.filter(function (r) {
          if (ytd ? r.bulan.slice(0, 4) !== m.slice(0, 4) || r.bulan > m : r.bulan !== m) return false;
          if (onlyLalin && r.jenis !== "Lalu Lintas") return false;
          if (onlyTta && !r.tta) return false;
          return true;
        });
        var title = (ytd ? "Kumulatif s.d. " : "Bulan ") + monthTitle(m) +
          (onlyTta ? " · akibat TTA driver" : onlyLalin ? " · lalu lintas" : "");
        openRows(title, list);
      });
    }
    byMonth("c-ar-month", false, false, false);
    byMonth("c-si-month", false, false, false);
    byMonth("c-ar-ytd", false, false, true);
    byMonth("c-si-ytd", false, false, true);
    byMonth("c-lalin-month", true, false, false);
    byMonth("c-tta", true, true, false);

    on("c-weekly", function (p) {
      var wk = parseInt(p.name, 10), yr = String(p.seriesName || "");
      if (!isFinite(wk) || !yr) return;
      openRows("Minggu ke-" + wk + " · " + yr + " · lalu lintas", lastRows.filter(function (r) {
        return r.jenis === "Lalu Lintas" && r.tanggal.slice(0, 4) === yr && isoWeekNum(r.tanggal) === wk;
      }));
    });
    on("c-total-jenis", function (p) {
      var yr = String(p.name || ""), jenis = String(p.seriesName || "");
      openRows(yr + " · " + jenis, lastRows.filter(function (r) {
        return r.tanggal.slice(0, 4) === yr && (jenis === "Lalu Lintas" ? r.jenis === "Lalu Lintas" : r.jenis !== "Lalu Lintas");
      }));
    });
    on("c-kategori", function (p) {
      var key = null;
      Object.keys(KAT_LABEL).forEach(function (k) { if (KAT_LABEL[k] === p.name) key = k; });
      if (!key) key = KAT_ORDER.indexOf(p.name) > -1 ? p.name : null;
      if (!key) return;
      openRows("Kategori: " + (KAT_LABEL[key] || key), lastRows.filter(function (r) { return r.kategori === key; }));
    });
    on("c-penyebab", function (p) {
      openRows("Penyebab: " + p.name, lastRows.filter(function (r) { return r.penyebab === p.name; }));
    });
    on("c-perilaku", function (p) {
      openRows("Jenis kecelakaan: " + p.name, lastRows.filter(function (r) { return r.jenisKecelakaan === p.name; }));
    });
    on("c-lokasi-jenis", function (p) {
      openRows("Jenis lokasi: " + p.name, lastRows.filter(function (r) { return r.lokasiJenis === p.name; }));
    });
    on("c-lokasi", function (p) {
      openRows("Lokasi: " + p.name, lastRows.filter(function (r) { return r.lokasi === p.name; }));
    });
    on("c-tenure", function (p) {
      openRows("Masa kerja: " + p.name, lastRows.filter(function (r) { return r.masaKerja === p.name; }));
    });
    on("c-usia", function (p) {
      openRows("Usia: " + p.name, lastRows.filter(function (r) { return ageBucket(r.usia) === p.name; }));
    });
    on("c-tenure-trend", function (p) {
      var m = monthOf(p.dataIndex), b = String(p.seriesName || "");
      if (!m) return;
      openRows("Masa kerja " + b + " · " + monthTitle(m), lastRows.filter(function (r) { return r.bulan === m && r.masaKerja === b; }));
    });
    on("c-driver", function (p) {
      openRows("Driver: " + p.name, lastRows.filter(function (r) { return r.driver === p.name; }));
    });
    on("c-bus", function (p) {
      var name = String(p.name || "");
      if (name === "Lainnya" && lastBusTop) {
        openRows("Bus lainnya (di luar 30 teratas)", lastRows.filter(function (r) {
          return r.bus && r.bus !== "Tidak diketahui" && lastBusTop.indexOf(r.bus) === -1;
        }));
      } else {
        openRows("Bus: " + name, lastRows.filter(function (r) { return r.bus === name; }));
      }
    });
    on("c-hari", function (p) {
      var m = monthOf(p.dataIndex);
      if (!m) return;
      var lalin = lastRows.filter(function (r) { return r.jenis === "Lalu Lintas" && r.bulan === m; });
      if (String(p.seriesName).indexOf("Bebas") > -1) {
        var accDays = new Set(lalin.map(function (r) { return r.tanggal; })).size;
        SHEUI.toast("Hari Bebas Kecelakaan " + monthTitle(m) + ": " + Math.max(0, daysInMonth(m) - accDays) + " hari tanpa insiden lalu lintas.", "ok");
        return;
      }
      openRows("Hari Kecelakaan · " + monthTitle(m), lalin);
    });
    on("c-korelasi", function (p) {
      var m = monthOf(p.dataIndex);
      if (!m) return;
      if (String(p.seriesName) === "Pelanggaran") {
        var n = DATA.pelanggaranBulan[m] || 0;
        SHEUI.openModal({
          title: "Pelanggaran · " + monthTitle(m),
          subtitle: nf.format(n) + " pelanggaran pada bulan ini (tidak terpengaruh filter halaman ini)",
          sections: [{
            title: "Rincian pelanggaran", rows: [],
            empty: "Rincian pelanggaran (driver, jenis, shift) ada di Dashboard Pelanggaran. Jumlah pelanggaran bulan ini: " + nf.format(n) + ".",
          }],
        });
        return;
      }
      openRows("Insiden lalu lintas · " + monthTitle(m), lastRows.filter(function (r) { return r.bulan === m && r.jenis === "Lalu Lintas"; }));
    });
  }

  function bindTools() {
    if ($("btn-csv")) $("btn-csv").addEventListener("click", exportCSV);
    if ($("btn-print")) $("btn-print").addEventListener("click", printReport);
    if ($("btn-share")) $("btn-share").addEventListener("click", shareLink);
    if ($("q-btn")) $("q-btn").addEventListener("click", runSearch);
    var q = $("q");
    if (q) q.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); runSearch(); } });
    window.addEventListener("beforeprint", fillPrintHead);
  }

  /* ---------------- Unduh grafik (PNG) ---------------- */
  var DL_ICON = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/></svg>';

  function chartMetaLine() {
    return filterSummary() + " · " + nf.format(lastRows.length) + " insiden";
  }

  function bindChartDownloads() {
    if (!window.SHEUI) return;
    Array.prototype.forEach.call(document.querySelectorAll(".grid .card"), function (card) {
      var h2 = card.querySelector("h2");
      var chartEl = card.querySelector(".chart[id]");
      if (!h2 || !chartEl || card.querySelector(".chart-dl")) return;
      card.classList.add("has-dl");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chart-dl";
      btn.title = 'Unduh grafik "' + h2.textContent.trim() + '" sebagai gambar PNG';
      btn.setAttribute("aria-label", "Unduh grafik " + h2.textContent.trim() + " sebagai PNG");
      btn.innerHTML = DL_ICON + "<span>PNG</span>";
      btn.addEventListener("click", function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        var inst = null;
        try { inst = echarts.getInstanceByDom(chartEl); } catch (e) { inst = null; }
        SHEUI.downloadChart(inst || charts[chartEl.id], {
          title: h2.textContent.trim(),
          meta: chartMetaLine(),
          doc: "Dashboard Kecelakaan",
          fileName: "kecelakaan-" + (chartEl.id || "grafik").replace(/^c-/, "") + "-" + SHEUI.stamp(),
        });
      });
      card.appendChild(btn);
    });
  }

  /* ---------------- Filter ---------------- */
  function fillSelect(id, values) {
    var el = $(id);
    var cur = el.value;
    el.innerHTML = '<option value="">Semua</option>' + values.map(function (v) {
      return '<option value="' + String(v).replace(/"/g, "&quot;") + '">' + v + "</option>";
    }).join("");
    el.value = cur;
  }

  function setTahun(y) {
    state.tahun = y;
    if (y === "") {
      state.from = DATA.minDate;
      state.to = DATA.maxDate;
    } else {
      state.from = y + "-01-01";
      state.to = y === DATA.maxDate.slice(0, 4) ? DATA.maxDate : y + "-12-31";
      if (state.to > DATA.maxDate) state.to = DATA.maxDate;
    }
    $("f-from").value = state.from;
    $("f-to").value = state.to;
    $("f-tahun").value = y;
  }

  function bindFilters() {
    $("f-tahun").addEventListener("change", function () {
      setTahun($("f-tahun").value);
      render();
    });
    ["f-from", "f-to", "f-jenis", "f-bus", "f-kategori"].forEach(function (id) {
      $(id).addEventListener("change", function () {
        state[id.slice(2)] = $(id).value;
        if (id === "f-from" || id === "f-to") {
          var y1 = state.from.slice(0, 4), y2 = state.to.slice(0, 4);
          var same = y1 === y2 && state.from === y1 + "-01-01" && (state.to === y2 + "-12-31" || state.to === DATA.maxDate);
          state.tahun = same ? y1 : "";
          $("f-tahun").value = state.tahun;
        }
        render();
      });
    });
    $("f-reset").addEventListener("click", function () {
      state.jenis = ""; state.bus = ""; state.kategori = "";
      $("f-jenis").value = ""; $("f-bus").value = ""; $("f-kategori").value = "";
      setTahun(DATA.defaultYear);
      render();
    });
    $("refresh").addEventListener("click", function () { boot(true); });
  }

  function boot(isReload) {
    var loading = $("loading");
    loading.hidden = false;
    $("status").className = "status";
    $("status").textContent = isReload ? "memuat ulang…" : "memuat data…";

    Promise.all([loadData(), loadPelanggaran()]).then(function (res) {
      var payload = res[0];
      DATA = normalize(payload);
      DATA.__source = payload.__source;
      DATA.pelanggaranBulan = res[1] || {};
      if (!DATA.rows.length) throw new Error("Data kosong");
      var lim = computeLimits(DATA.rows, DATA.exposure);
      DATA.limits = lim.limits;
      DATA.expMap = lim.expMap;

      DATA.minDate = DATA.rows[0].tanggal;
      DATA.maxDate = DATA.rows[DATA.rows.length - 1].tanggal;
      var years = Array.from(new Set(DATA.rows.map(function (r) { return r.tanggal.slice(0, 4); }))).sort().reverse();
      DATA.years = years;
      DATA.defaultYear = DATA.maxDate.slice(0, 4);

      $("f-from").min = DATA.minDate; $("f-from").max = DATA.maxDate;
      $("f-to").min = DATA.minDate; $("f-to").max = DATA.maxDate;

      fillSelect("f-tahun", years);
      fillSelect("f-bus", Array.from(new Set(DATA.rows.map(function (r) { return r.bus; }))).sort());

      if (!urlHydrated) {
        hydrateUrl();
        urlHydrated = true;
      } else if (!state.from) {
        setTahun(DATA.defaultYear);
      } else {
        $("f-from").value = state.from;
        $("f-to").value = state.to;
        $("f-tahun").value = state.tahun;
      }

      render();
      if (!drillBound) { bindDrill(); bindChartDownloads(); drillBound = true; }
      loading.hidden = true;
      $("status").textContent = nf.format(DATA.rows.length) + " baris · " + (DATA.__source || "data");
      if (CFG.refreshMs > 0 && !boot.timer) boot.timer = setInterval(function () { boot(true); }, CFG.refreshMs);
    }).catch(function (err) {
      loading.hidden = true;
      $("status").className = "status err";
      $("status").textContent = "gagal memuat data";
      console.error(err);
    });
  }

  var rz;
  window.addEventListener("resize", function () {
    clearTimeout(rz);
    rz = setTimeout(function () { Object.keys(charts).forEach(function (k) { charts[k].resize(); }); }, 120);
  });

  bindFilters();
  bindTools();
  boot(false);
})();
