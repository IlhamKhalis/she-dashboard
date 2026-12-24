/* Dashboard Pelanggaran (SHE) — logika data & grafik.
   Sumber: sheet "Sheet1" pada spreadsheet Pelanggaran (lihat scripts/build-pelanggaran.mjs),
   hasil olahannya ada di data/pelanggaran.json / API api/pelanggaran.php.
   Semua agregasi dihitung di browser. Susunan kartu mengikuti halaman
   "Dashboard Pelanggaran" di Looker Studio: hanya baris berklasifikasi
   "Pelanggaran" (baris insiden/kejadian lain tidak dihitung). */
(function () {
  "use strict";

  var CFG = window.SHE_CONFIG || {};
  var nf = new Intl.NumberFormat("id-ID");

  var RED = "#d93025";
  var AMBER = "#f9ab00";
  var DARK = "#202124";
  var GREEN = "#188038";
  var BLUE = "#1a73e8";
  var SLATE = "#94a3b8";

  var SHIFT_ORDER = ["Siang", "Malam"];
  var SHIFT_COLOR = { "Siang": AMBER, "Malam": DARK, "Tidak diketahui": SLATE };
  var MONTH_COLOR = ["#1a73e8", "#d93025", "#f9ab00", "#188038", "#9334e6", "#e8710a", "#12b5cb", "#d01884", "#7cb342", "#5f6368", "#8e24aa", "#00897b"];
  var GROUP_COLOR = ["#d93025", "#1a73e8", "#f9ab00", "#188038", "#9334e6", "#e8710a", "#12b5cb", "#d01884", "#5f6368", "#7cb342", "#8e24aa", "#00897b", "#c5221f", "#3949ab", "#3949ab"];

  var BULAN_PENDEK = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  var BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

  // Jenis yang sebenarnya insiden/kejadian lain (bukan pelanggaran) — cadangan bila data belum punya kolom klasifikasi
  var BUKAN_PELANGGARAN = [
    "insiden minor", "trouble", "kaca pecah", "accident", "barang hilang",
    "laporan dari crew", "pelemparan batu", "laporan pihak ketiga",
    "posisi tidak nyaman", "lainnya", "berhenti lama", "dms/dc error",
    "pertikaian", "cekcok / adu mulut", "tidak diketahui", "crew sakit",
    "terkena lemparan", "terkena kendaraan lain", "snack hilang",
    "indikasi paket gelap", "penumpang meninggal",
  ];

  // Koordinat perkiraan untuk peta (berdasarkan nama kota/kabupaten di teks LOKASI)
  var GEO = {
    "denpasar": [-8.65, 115.2167], "gilimanuk": [-8.1667, 114.4333], "melaya": [-8.2, 114.5],
    "jembrana": [-8.3, 114.6], "tabanan": [-8.5167, 115.1333], "singaraja": [-8.1167, 115.0833],
    "buleleng": [-8.15, 115.0], "kuta": [-8.7167, 115.1667], "gianyar": [-8.5333, 115.3167],
    "klungkung": [-8.5333, 115.4], "karangasem": [-8.45, 115.6], "amlapura": [-8.45, 115.6],
    "bangli": [-8.45, 115.35], "badung": [-8.6, 115.2], "mengwi": [-8.55, 115.17],
    "abiansemal": [-8.55, 115.2], "ubud": [-8.5, 115.2667], "sanur": [-8.6833, 115.2667],
    "mataram": [-8.5833, 116.1167], "lombok": [-8.5833, 116.1167],
    "surabaya": [-7.2575, 112.7521], "sidoarjo": [-7.45, 112.7], "gresik": [-7.15, 112.65],
    "malang": [-7.9667, 112.6333], "pasuruan": [-7.65, 112.9], "probolinggo": [-7.75, 113.2167],
    "ketapang": [-7.75, 113.2167], "banyuwangi": [-8.2167, 114.3667], "jember": [-8.1667, 113.7],
    "lumajang": [-8.1333, 113.2167], "bondowoso": [-7.9167, 113.8167], "situbondo": [-7.7, 114.0],
    "madura": [-7.0, 113.0], "bangkalan": [-7.0, 112.75], "sampang": [-7.2, 113.25],
    "pamekasan": [-7.15, 113.5], "sumenep": [-7.0, 113.85], "blitar": [-8.1, 112.1667],
    "kediri": [-7.8167, 112.0167], "tulungagung": [-8.0667, 111.9], "trenggalek": [-8.05, 111.7],
    "ponorogo": [-7.8667, 111.4667], "madiun": [-7.6333, 111.5], "ngawi": [-7.4, 111.45],
    "magetan": [-7.65, 111.3333], "jombang": [-7.55, 112.2333], "mojokerto": [-7.4667, 112.4333],
    "kertosono": [-7.6, 112.1], "nganjuk": [-7.6, 111.9], "lamongan": [-7.1167, 112.4],
    "tuban": [-6.9, 112.05], "bojonegoro": [-7.15, 111.8833], "pacitan": [-8.2, 111.1],
    "surakarta": [-7.5667, 110.8167], "solo": [-7.5667, 110.8167], "krian": [-7.4, 112.58],
    "semarang": [-6.9667, 110.4167], "kudus": [-6.8, 110.8333], "pati": [-6.75, 111.0333],
    "rembang": [-6.7, 111.3333], "demak": [-6.8833, 110.6333], "kendal": [-7.0167, 110.2],
    "pekalongan": [-6.8833, 109.6667], "tegal": [-6.8667, 109.1333], "brebes": [-6.8667, 109.05],
    "pemalang": [-6.9, 109.3833], "cirebon": [-6.7333, 108.55], "indramayu": [-6.3333, 108.3167],
    "subang": [-6.5667, 107.7667], "purwokerto": [-7.4333, 109.2333], "banyumas": [-7.45, 109.2],
    "kebumen": [-7.6667, 109.65], "purworejo": [-7.7, 110.0], "magelang": [-7.4667, 110.2167],
    "temanggung": [-7.3167, 110.1667], "wonosobo": [-7.3667, 109.9], "banjarnegara": [-7.4, 109.6833],
    "purbalingga": [-7.3833, 109.3667], "cilacap": [-7.7333, 109.0], "grobogan": [-7.1, 110.9],
    "blora": [-6.9667, 111.4167], "jepara": [-6.5833, 110.6667], "sragen": [-7.4333, 111.0167],
    "karanganyar": [-7.6, 110.95], "sukoharjo": [-7.6833, 110.8333], "wonogiri": [-7.8, 110.9167],
    "klaten": [-7.7, 110.6], "boyolali": [-7.5333, 110.6], "salatiga": [-7.3167, 110.5],
    "batang": [-6.9, 109.7333],
    "jakarta": [-6.2088, 106.8456], "bekasi": [-6.2383, 106.9756], "karawang": [-6.3, 107.3],
    "cikampek": [-6.4167, 107.45], "purwakarta": [-6.55, 107.45], "bandung": [-6.9175, 107.6191],
    "cimahi": [-6.87, 107.54], "lampung": [-5.45, 105.2667], "bandar lampung": [-5.4292, 105.261],
    "bakauheni": [-5.8667, 105.75], "merak": [-6.0, 106.0], "serang": [-6.1167, 106.15],
    "tangerang": [-6.1783, 106.6319], "depok": [-6.4, 106.8167], "bogor": [-6.6, 106.8],
    "palembang": [-2.9761, 104.7754], "ogan komering ilir": [-3.2, 104.8], "sumatera selatan": [-3.3, 104.5],
    "garut": [-7.2, 107.9], "tasikmalaya": [-7.3274, 108.2207], "ciamis": [-7.3333, 108.35],
    "banjar": [-7.3667, 108.5333], "kroya": [-7.6333, 109.25], "sumpyuh": [-7.3, 109.1],
    "ajibarang": [-7.4, 109.05], "bumiayu": [-7.25, 109.0], "slawi": [-6.9833, 109.1333],
    "ketanggungan": [-6.95, 108.8833], "losari": [-6.85, 108.8], "klampis": [-6.9, 112.9],
    "ngemplak": [-7.35, 110.7], "jawa timur": [-7.5361, 112.2384], "jawa tengah": [-7.1509, 110.1403],
    "jawa barat": [-6.9147, 107.6098], "jawa": [-7.3, 110.0], "bali": [-8.4, 115.2],
  };
  var GEO_KEYS = Object.keys(GEO).sort(function (a, b) { return b.length - a.length; });

  var $ = function (id) { return document.getElementById(id); };
  var charts = {};

  function chart(id) {
    if (!charts[id]) charts[id] = echarts.init($(id), null, { renderer: "canvas" });
    return charts[id];
  }

  /* ---------------- Alias kolom ---------------- */
  var ALIAS = {
    id: ["id", "no", "kode"],
    tanggal: ["tanggal", "date", "tgl", "tanggal kejadian"],
    jam: ["jam", "time", "waktu"],
    driver: ["driver", "nama_driver", "driver melanggar", "nama driver", "nama orang terlibat"],
    grupUnit: ["grup_unit", "grup unit", "grup", "unit"],
    bus: ["bus", "nickname_bus", "nama_unit", "nama unit", "jenis/type"],
    jenis: ["jenis_pelanggaran", "jenis pelanggaran", "jenis kejadian", "jenis"],
    kejadian: ["jenis_kejadian", "kategori kejadian", "kejadian"],
    klasifikasi: ["klasifikasi", "klasifikasi_kejadian", "kategori_klasifikasi"],
    shift: ["shift", "sif"],
    lokasi: ["lokasi"],
    tindakan: ["tindakan"],
    respon: ["respon", "respons"],
    keterangan: ["keterangan", "catatan"],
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

  function toDate(v) {
    if (!v) return "";
    var s = String(v).trim();
    var m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (m) {
      var a = +m[1], b = +m[2];
      if (a > 12 && b <= 12) { var t = a; a = b; b = t; }
      if (a >= 1 && a <= 12 && b >= 1 && b <= 31) return m[3] + "-" + String(a).padStart(2, "0") + "-" + String(b).padStart(2, "0");
    }
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
    return "";
  }

  function normShift(v) {
    var s = String(v || "").trim().toLowerCase();
    if (s.indexOf("siang") > -1) return "Siang";
    if (s.indexOf("malam") > -1) return "Malam";
    if (s.indexOf("pagi") > -1) return "Pagi";
    return "Tidak diketahui";
  }

  function cleanName(v) {
    var s = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
    if (!s || s === "-") return "Tidak diketahui";
    return s;
  }

  function isPelanggaran(jenisRaw, klasRaw) {
    var k = String(klasRaw || "").trim().toLowerCase();
    if (k) return k === "pelanggaran";
    return BUKAN_PELANGGARAN.indexOf(String(jenisRaw || "").trim().toLowerCase()) === -1;
  }

  /* ---------------- Normalisasi ---------------- */
  function normalize(payload) {
    var rowsIn = Array.isArray(payload) ? payload : payload.rows || payload.data || [];
    var all = rowsIn.map(function (raw, i) {
      var m = lowerKeys(raw);
      var tgl = toDate(pickField(m, "tanggal"));
      var jenis = String(pickField(m, "jenis") || "Tidak diketahui").trim();
      var kejadian = String(pickField(m, "kejadian") || "").trim();
      if (!kejadian) kejadian = kategoriKejadian(jenis);
      var klas = String(pickField(m, "klasifikasi") || "").trim();
      return {
        id: String(pickField(m, "id") || i),
        tanggal: tgl,
        bulan: tgl.slice(0, 7),
        jam: String(pickField(m, "jam") || "").trim(),
        driver: cleanName(pickField(m, "driver")),
        grupUnit: String(pickField(m, "grupUnit") || "Tidak diketahui").replace(/\s+/g, " ").trim() || "Tidak diketahui",
        bus: String(pickField(m, "bus") || "Tidak diketahui").trim(),
        jenis: jenis,
        kejadian: kejadian,
        shift: normShift(pickField(m, "shift")),
        lokasi: String(pickField(m, "lokasi") || "").trim(),
        lat: (m.lat !== undefined && m.lat !== null && m.lat !== "" && isFinite(Number(m.lat))) ? Number(m.lat) : null,
        lon: (m.lon !== undefined && m.lon !== null && m.lon !== "" && isFinite(Number(m.lon))) ? Number(m.lon) : null,
        tindakan: String(pickField(m, "tindakan") || "").trim(),
        pelanggaran: isPelanggaran(jenis, klas),
      };
    }).filter(function (r) { return r.tanggal; });
    // Hanya pelanggaran (baris insiden/kejadian lain tidak ditampilkan, sama seperti Looker)
    var rows = all.filter(function (r) { return r.pelanggaran; });
    rows.sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : 0; });
    return { rows: rows, totalMentah: all.length, meta: (payload && payload.meta) || {} };
  }

  function kategoriKejadian(detail) {
    var s = String(detail || "").toLowerCase();
    if (s.indexOf("kamera") > -1) return "Kamera / DMS";
    if (/menggunakan hp|bermain hp|menelepon|merokok|menguap|mata terpejam|mengantuk|seragam|posisi tidak nyaman/.test(s)) return "Perilaku Driver";
    if (/membahayakan|perlambatan|bahu jalan|lampu merah|headway|forward collision/.test(s)) return "Cara Berkendara";
    if (/accident|incident|insiden minor|trouble|kaca pecah|pelemparan|barang hilang|laporan/.test(s)) return "Insiden / Kecelakaan";
    return "Lainnya";
  }

  /* ---------------- Pemuat data ---------------- */
  function loadData() {
    var urls = [];
    if (CFG.apiPelanggaranUrl) urls.push({ url: CFG.apiPelanggaranUrl, label: "MySQL (API)" });
    urls.push({ url: CFG.pelanggaranUrl || "data/pelanggaran.json", label: "file JSON" });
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

  function monthAxis(m, multi) {
    var p = m.split("-");
    var nm = BULAN_PENDEK[parseInt(p[1], 10) - 1];
    return multi ? nm + " '" + p[0].slice(2) : nm;
  }

  function monthName(m) {
    return BULAN_PANJANG[parseInt(m.split("-")[1], 10) - 1];
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // Provinsi dipakai hanya sebagai perkiraan kalau alamat tidak menyebut kota/kabupaten.
  var GEO_PROV = {
    "jawa timur": 1, "jawa tengah": 1, "jawa barat": 1, "bali": 1, "jawa": 1,
    "sumatera selatan": 1, "lombok": 1,
  };
  var GEO_PATTERNS = GEO_KEYS.map(function (k) {
    var q = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return { key: k, re: new RegExp("(^|[^a-z])" + q + "([^a-z]|$)") };
  });
  function matchGeo(text) {
    for (var i = 0; i < GEO_PATTERNS.length; i++) {
      if (GEO_PATTERNS[i].re.test(text)) return GEO_PATTERNS[i].key;
    }
    return null;
  }
  // Teks LOKASI berformat "Jalan ..., Desa, Kecamatan, Kota/Kabupaten, Provinsi, ...".
  // Nama jalan sering memuat nama kota (mis. "Jalan Raya Denpasar-Gilimanuk"), jadi bagian
  // jalan dilewati dulu lalu komponen dicek berurutan dari yang paling spesifik (kota/kabupaten
  // lebih dulu daripada provinsi).
  function findPlace(lokasi) {
    var s = String(lokasi || "").trim();
    if (!s) return null;
    var parts = s.split(",").map(function (p) { return p.trim().toLowerCase(); }).filter(Boolean);
    if (!parts.length) return null;
    for (var i = 1; i < parts.length; i++) {
      var k = matchGeo(parts[i]);
      if (k) return { key: k, coord: GEO[k], level: GEO_PROV[k] ? "provinsi" : "kota" };
    }
    if (parts.length === 1) {
      var sk = matchGeo(parts[0]);
      if (sk) return { key: sk, coord: GEO[sk], level: GEO_PROV[sk] ? "provinsi" : "kota" };
    }
    return null;
  }

  var AXIS = {
    axisLine: { lineStyle: { color: "#cbd5e1" } },
    axisTick: { show: false },
    axisLabel: { color: "#64748b", fontSize: 11 },
    splitLine: { lineStyle: { color: "#eef2f6" } },
  };
  var GRID = { left: 10, right: 16, top: 30, bottom: 6, containLabel: true };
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
      legend: { show: false },
      graphic: [{ type: "text", left: "center", top: "middle", style: { text: text || "Tidak ada data", fill: "#94a3b8", fontSize: 12 } }],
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

  // Kolom vertikal (satu seri) dengan label di atas batang
  function columnChart(id, entries, opt) {
    opt = opt || {};
    if (!entries.length) { emptyGraphic(id); return; }
    var many = entries.length > 10;
    chart(id).setOption({
      grid: Object.assign({}, GRID, opt.grid || {}),
      tooltip: TOOLTIP,
      xAxis: {
        type: "category",
        data: entries.map(function (d) { return String(d[0]); }),
        axisLine: AXIS.axisLine, axisTick: { show: false },
        axisLabel: {
          color: "#475569", fontSize: opt.fontSize || 11,
          interval: 0, rotate: opt.rotate || 0, hideOverlap: false,
        },
      },
      yAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
      series: [{
        type: "bar", barMaxWidth: opt.barMaxWidth || 34,
        data: entries.map(function (d, i) {
          var c = opt.colorFn ? opt.colorFn(d[0], i) : (opt.color || RED);
          return { value: d[1], itemStyle: { color: c, borderRadius: [4, 4, 0, 0] } };
        }),
        label: { show: opt.label !== false, position: "top", fontSize: opt.labelSize || 10, color: "#475569", fontWeight: 600, formatter: function (p) { return p.value > 0 ? p.value : ""; } },
      }],
    }, true);
  }

  /* ---------------- State ---------------- */
  var DATA = { rows: [], meta: {}, totalMentah: 0 };
  var state = { from: "", to: "", tahun: "", jenis: "", grup: "", shift: "" };
  var lastRows = [];
  var lastMonths = [];
  var lastCtx = {};
  var urlHydrated = false;
  var drillBound = false;

  function matchNonDate(r) {
    if (state.jenis && r.jenis !== state.jenis) return false;
    if (state.grup && r.grupUnit !== state.grup) return false;
    if (state.shift && r.shift !== state.shift) return false;
    return true;
  }

  function filtered() {
    return DATA.rows.filter(function (r) {
      if (state.from && r.tanggal < state.from) return false;
      if (state.to && r.tanggal > state.to) return false;
      return matchNonDate(r);
    });
  }

  /* ---------------- Peta (Leaflet) ---------------- */
  var map = null, markerLayer = null, mapReady = false;

  function initMap() {
    if (mapReady || typeof L === "undefined") return;
    map = L.map("map", { scrollWheelZoom: false });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: "&copy; OpenStreetMap",
    }).addTo(map);
    markerLayer = L.layerGroup().addTo(map);
    map.setView([-7.5, 112.5], 6);
    mapReady = true;
    setTimeout(function () { if (map) map.invalidateSize(); }, 250);
  }

  function jarakKm(a, b) {
    var R = 6371, rad = Math.PI / 180;
    var dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function shortLokasi(s) {
    var p = String(s || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
    if (!p.length) return "-";
    if (p.length === 1) return p[0];
    var a = p[0].length > 34 ? p[0].slice(0, 33) + "…" : p[0];
    var b = p[1].length > 22 ? p[1].slice(0, 21) + "…" : p[1];
    return a + ", " + b;
  }

  function renderMap(rows) {
    var el = $("map"), legendEl = $("map-legend");
    if (typeof L === "undefined") {
      legendEl.innerHTML = "";
      el.innerHTML = '<div style="display:grid;place-items:center;height:100%;color:#64748b;font-size:12px">Pustaka peta tidak tersedia</div>';
      return;
    }
    initMap();
    markerLayer.clearLayers();
    var groupEntries = countBy(rows, function (r) { return r.grupUnit; });
    var colorMap = {};
    var legendHtml = "";
    groupEntries.forEach(function (d, i) {
      var isUnknown = d[0] === "Tidak diketahui";
      var c = isUnknown ? SLATE : GROUP_COLOR[i % GROUP_COLOR.length];
      colorMap[d[0]] = c;
      legendHtml += '<span><i style="background:' + c + '"></i>' + esc(d[0]) + " (" + nf.format(d[1]) + ")</span>";
    });

    // Bubble map gaya Looker: satu bulatan per titik alamat hasil geocode teks LOKASI
    // (lat/lon dari data/geocode-cache.json); alamat yang tidak ditemukan memakai
    // perkiraan pusat kota/kabupaten. Ukuran bulatan proporsional jumlah pelanggaran.
    var places = [], byKey = {}, unmapped = 0, nAlamat = 0, nWilayah = 0;
    rows.forEach(function (r) {
      var fp = findPlace(r.lokasi);
      var lat = Number(r.lat), lon = Number(r.lon);
      var geoOk = r.lat != null && r.lon != null && isFinite(lat) && isFinite(lon) &&
        lat > -11.5 && lat < 6.5 && lon > 94 && lon < 142;
      // Tolak hasil geocode yang terlalu jauh dari kota/kabupaten di teks alamat.
      if (geoOk && fp && jarakKm([lat, lon], fp.coord) > 160) geoOk = false;
      var key, coord, level, label;
      if (geoOk) {
        var rl = [Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4];
        key = "alamat:" + rl[0] + "," + rl[1];
        coord = [lat, lon]; level = "alamat"; label = shortLokasi(r.lokasi);
      } else if (fp) {
        key = "wilayah:" + fp.key;
        coord = fp.coord; level = fp.level;
        label = fp.key.charAt(0).toUpperCase() + fp.key.slice(1) + (fp.level === "provinsi" ? " (provinsi)" : "");
      } else { unmapped++; return; }
      var g = byKey[key];
      if (!g) {
        g = byKey[key] = { key: key, coord: coord, level: level, label: label, rows: [], groups: {}, locs: {} };
        places.push(g);
      }
      g.rows.push(r);
      g.groups[r.grupUnit] = (g.groups[r.grupUnit] || 0) + 1;
      var loc = String(r.lokasi || "").trim();
      if (loc) g.locs[loc] = (g.locs[loc] || 0) + 1;
    });
    // Untuk titik yang menggabungkan beberapa alamat, pakai alamat yang paling sering muncul.
    places.forEach(function (p) {
      if (p.level !== "alamat") return;
      var top = Object.keys(p.locs).sort(function (a, b) { return p.locs[b] - p.locs[a]; })[0];
      if (top) p.label = shortLokasi(top);
      nAlamat++;
    });
    nWilayah = places.length - nAlamat;
    function bubbleRadius(n) { return Math.max(4.5, Math.min(30, 2.6 + Math.sqrt(n) * 2.9)); }

    var bounds = [];
    places.forEach(function (p) {
      bounds.push(p.coord);
      var n = p.rows.length;
      var dom = Object.keys(p.groups).sort(function (a, b) { return p.groups[b] - p.groups[a]; })[0];
      var color = colorMap[dom] || SLATE;
      var name = p.label;
      var marker = L.circleMarker(p.coord, {
        radius: bubbleRadius(n), color: "#ffffff", weight: 1.2,
        fillColor: color, fillOpacity: 0.72, opacity: 0.95,
      });
      marker.bindTooltip(
        "<b>" + esc(name) + "</b><br>" + nf.format(n) + " pelanggaran" +
        "<br><span style='color:#64748b'>Grup dominan: " + esc(dom) + " · klik untuk rincian</span>" +
        (p.level === "provinsi" ? "<br><span style='color:#64748b'>Koordinat perkiraan pusat provinsi</span>" :
          p.level !== "alamat" ? "<br><span style='color:#64748b'>Perkiraan pusat kota/kabupaten</span>" : ""),
        { direction: "top", offset: [0, -2], opacity: 0.96 }
      );
      marker.on("mouseover", function () { marker.setStyle({ fillOpacity: 0.9, weight: 2 }); });
      marker.on("mouseout", function () { marker.setStyle({ fillOpacity: 0.72, weight: 1.2 }); });
      marker.on("click", function () { openRows("Lokasi: " + name, p.rows); });
      marker.addTo(markerLayer);
      var pathEl = marker.getElement && marker.getElement();
      if (pathEl) {
        pathEl.setAttribute("data-level", p.level);
        pathEl.setAttribute("data-count", String(n));
        pathEl.setAttribute("data-label", name);
      }
    });
    legendEl.innerHTML = (legendHtml || '<span style="color:#94a3b8">Tidak ada lokasi</span>') +
      '<span class="map-note">Ukuran bulatan = jumlah pelanggaran · ' + nf.format(nAlamat) + " titik alamat" +
      (nWilayah ? " + " + nf.format(nWilayah) + " perkiraan kota/kabupaten" : "") +
      (unmapped ? " · " + nf.format(unmapped) + " baris belum terpetakan" : "") + "</span>";
    if (bounds.length) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [24, 24], maxZoom: 11 });
      setTimeout(function () { if (map) map.invalidateSize(); }, 100);
    }
  }

  /* ---------------- Render ---------------- */
  function render() {
    var rows = filtered();
    lastRows = rows;
    var years = Array.from(new Set(rows.map(function (r) { return r.tanggal.slice(0, 4); }))).sort();
    var curYear = state.tahun || (years.length ? years[years.length - 1] : (DATA.defaultYear || ""));
    var multiYear = years.length > 1;
    var months = state.tahun
      ? (function () { var a = []; for (var m = 1; m <= 12; m++) a.push(state.tahun + "-" + String(m).padStart(2, "0")); return a; })()
      : Array.from(new Set(rows.map(function (r) { return r.bulan; }))).sort();
    lastMonths = months;
    var monthType = multiYear && !state.tahun;

    /* --- KPI + sparkline --- */
    var knownDrivers = rows.filter(function (r) { return r.driver !== "Tidak diketahui"; });
    var driverCount = new Set(knownDrivers.map(function (r) { return r.driver; })).size;
    var uniqPerMonth = function (m) {
      return new Set(knownDrivers.filter(function (r) { return r.bulan === m; }).map(function (r) { return r.driver; })).size;
    };
    $("k-total").textContent = nf.format(rows.length);
    $("k-total-sub").textContent = "dari " + nf.format(months.length) + " bulan" + (state.tahun ? " · tahun " + state.tahun : "");
    $("k-driver").textContent = nf.format(driverCount);
    $("k-driver-sub").textContent = rows.length ? Math.round(driverCount / rows.length * 100) + "% dari total pelanggaran" : "pengemudi unik";
    sparkline("sp-total", months.map(function (m) { return rows.filter(function (r) { return r.bulan === m; }).length; }), RED);
    sparkline("sp-driver", months.map(uniqPerMonth), AMBER);

    /* --- 1. Total Pelanggaran (per bulan) --- */
    columnChart("c-bulanan", months.map(function (m) {
      return [monthAxis(m, monthType), rows.filter(function (r) { return r.bulan === m; }).length];
    }), { color: RED, barMaxWidth: 38, rotate: monthType ? 0 : 0, fontSize: 11 });

    /* --- 2. Tren Pelanggaran Per Minggu (tahun berjalan vs tahun sebelumnya) --- */
    var weekCats = [];
    for (var w = 1; w <= 52; w++) weekCats.push(String(w));
    var prevYear = curYear ? String(Number(curYear) - 1) : "";
    lastCtx.curYear = curYear;
    lastCtx.prevYear = prevYear;
    function weeklyCounts(list, year) {
      var arr = weekCats.map(function () { return 0; });
      list.forEach(function (r) {
        if (r.tanggal.slice(0, 4) !== year) return;
        var wn = isoWeekNum(r.tanggal);
        if (wn >= 1 && wn <= 52) arr[wn - 1]++;
      });
      return arr;
    }
    var curRows = rows.filter(function (r) { return r.tanggal.slice(0, 4) === curYear; });
    var prevRows = DATA.rows.filter(function (r) { return r.tanggal.slice(0, 4) === prevYear && matchNonDate(r); });
    var curWeek = weeklyCounts(curRows, curYear);
    var prevWeek = weeklyCounts(prevRows, prevYear);
    var hasPrev = prevRows.length > 0;
    chart("c-weekly").setOption({
      grid: { left: 10, right: 14, top: 36, bottom: 6, containLabel: true },
      tooltip: TOOLTIP,
      legend: Object.assign({}, LEGEND),
      xAxis: {
        type: "category", data: weekCats, boundaryGap: false,
        axisLine: AXIS.axisLine, axisTick: { show: false },
        axisLabel: Object.assign({}, AXIS.axisLabel, { interval: 3 }),
      },
      yAxis: [
        { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
        { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: { show: false } },
      ],
      series: [
        {
          name: "Pelanggaran " + curYear, type: "line", smooth: true, symbol: "none",
          data: curWeek, yAxisIndex: 0,
          lineStyle: { width: 2.4, color: RED }, itemStyle: { color: RED },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: "rgba(217,48,37,.35)" }, { offset: 1, color: "rgba(217,48,37,.03)" }]) },
        },
        {
          name: "Pelanggaran " + prevYear, type: "line", smooth: true, symbol: "none",
          data: hasPrev ? prevWeek : weekCats.map(function () { return null; }),
          yAxisIndex: 1,
          lineStyle: { width: 2.2, color: AMBER }, itemStyle: { color: AMBER },
          connectNulls: false,
        },
      ],
    }, true);

    /* --- 3. Berdasarkan Jenis Pelanggaran --- */
    var jenisEntries = countBy(rows, function (r) { return r.jenis; });
    columnChart("c-jenis", jenisEntries, {
      color: RED, barMaxWidth: 30, rotate: 32, fontSize: 10, label: true, labelSize: 10,
      grid: { bottom: 10 },
    });

    /* --- 4. Berdasarkan Shift (donut) --- */
    var shiftCounts = countBy(rows, function (r) { return r.shift; });
    var shiftEntries = shiftCounts.slice().sort(function (a, b) {
      var ia = SHIFT_ORDER.indexOf(a[0]), ib = SHIFT_ORDER.indexOf(b[0]);
      if (ia < 0) ia = 9; if (ib < 0) ib = 9;
      return ia - ib;
    });
    if (!rows.length) {
      emptyGraphic("c-shift");
    } else {
      chart("c-shift").setOption({
        tooltip: { trigger: "item", backgroundColor: "rgba(15,23,42,.94)", borderWidth: 0, borderRadius: 10, padding: [8, 12], textStyle: { color: "#fff", fontSize: 12 }, formatter: "{b}: {c} ({d}%)", extraCssText: "border-radius:10px;box-shadow:0 12px 28px -10px rgba(15,23,42,.45);" },
        legend: {
          bottom: 0, left: "center", itemWidth: 10, itemHeight: 10, itemGap: 18,
          textStyle: { fontSize: 11, color: "#475569" },
          formatter: function (name) {
            var it = shiftEntries.filter(function (d) { return d[0] === name; })[0];
            var pct = it && rows.length ? (it[1] / rows.length * 100).toFixed(1).replace(".", ",") + "%" : "";
            return name + (pct ? " " + pct : "");
          },
        },
        series: [{
          type: "pie", radius: ["46%", "74%"], center: ["50%", "45%"], avoidLabelOverlap: true,
          itemStyle: { borderColor: "#fff", borderWidth: 2 },
          label: { show: false },
          emphasis: { label: { show: true, position: "center", fontSize: 13, fontWeight: 700, formatter: "{b}\n{c}" } },
          data: shiftEntries.map(function (d) {
            return { name: d[0], value: d[1], itemStyle: { color: SHIFT_COLOR[d[0]] || SLATE } };
          }),
        }],
        graphic: [
          { type: "text", left: "center", top: "38%", style: { text: nf.format(rows.length), fill: "#0f172a", fontSize: 20, fontWeight: 700, textAlign: "center" } },
          { type: "text", left: "center", top: "48%", style: { text: "pelanggaran", fill: "#64748b", fontSize: 9, textAlign: "center" } },
        ],
      }, true);
    }

    /* --- 5. Jenis Kejadian Berdasarkan Shift (stacked) --- */
    var shiftCats = shiftEntries.map(function (d) { return d[0]; });
    if (!rows.length) {
      emptyGraphic("c-jenis-shift");
    } else {
      chart("c-jenis-shift").setOption({
        grid: { left: 10, right: 16, top: 36, bottom: 8, containLabel: true },
        tooltip: TOOLTIP,
        legend: Object.assign({}, LEGEND),
        xAxis: {
          type: "category",
          data: jenisEntries.map(function (d) { return d[0]; }),
          axisLine: AXIS.axisLine, axisTick: { show: false },
          axisLabel: { color: "#475569", fontSize: 10, interval: 0, rotate: 34, hideOverlap: false },
        },
        yAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
        series: SHIFT_ORDER.map(function (s) {
          return {
            name: s, type: "bar", stack: "shift", barMaxWidth: 28,
            itemStyle: { color: SHIFT_COLOR[s] },
            label: { show: true, position: "inside", color: s === "Malam" ? "#fff" : "#202124", fontSize: 9, formatter: function (p) { return p.value > 0 ? p.value : ""; } },
            data: jenisEntries.map(function (d) {
              return rows.filter(function (r) { return r.jenis === d[0] && r.shift === s; }).length;
            }),
          };
        }),
      }, true);
    }

    /* --- 6. Driver yang Sering Melanggar (top 10) --- */
    var driverEntries = countBy(knownDrivers, function (r) { return r.driver; }).slice(0, 10);
    columnChart("c-driver", driverEntries, { color: RED, barMaxWidth: 44, rotate: 24, fontSize: 11, grid: { bottom: 8 } });

    /* --- 7. Peta sebaran lokasi --- */
    renderMap(rows);

    /* --- 8. Berdasarkan Grup Unit (top 9 + Lainnya) --- */
    var grupAll = countBy(rows, function (r) { return r.grupUnit; });
    var grupItems;
    lastCtx.grupTop = grupAll.length > 9 ? grupAll.slice(0, 9).map(function (d) { return d[0]; }) : null;
    if (grupAll.length > 9) {
      var rest = grupAll.slice(9).reduce(function (s, d) { return s + d[1]; }, 0);
      grupItems = grupAll.slice(0, 9).slice();
      if (rest > 0) grupItems.push(["Lainnya", rest]);
    } else {
      grupItems = grupAll;
    }
    columnChart("c-grup", grupItems, {
      colorFn: function (name) { return name === "Lainnya" ? SLATE : RED; },
      barMaxWidth: 44, rotate: 22, fontSize: 10, grid: { bottom: 8 },
    });

    /* --- 9. Pelanggaran Berdasarkan Jenis Kejadian {tahun} (stacked per bulan) --- */
    var tahunJudul = state.tahun ? " " + state.tahun : (multiYear ? " Semua Tahun" : (curYear ? " " + curYear : ""));
    $("h-kejadian").textContent = "Pelanggaran Berdasarkan Jenis Kejadian" + tahunJudul;
    if (!rows.length) {
      emptyGraphic("c-kejadian");
    } else {
      var stackMonths = months.filter(function (m) { return rows.some(function (r) { return r.bulan === m; }); });
      lastCtx.kejadianMonths = stackMonths.map(function (m) { return { name: monthName(m), m: m }; });
      chart("c-kejadian").setOption({
        grid: { left: 10, right: 16, top: 62, bottom: 8, containLabel: true },
        tooltip: TOOLTIP,
        legend: { top: 0, left: 0, type: "scroll", itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 10, color: "#475569" } },
        xAxis: {
          type: "category",
          data: jenisEntries.map(function (d) { return d[0]; }),
          axisLine: AXIS.axisLine, axisTick: { show: false },
          axisLabel: { color: "#475569", fontSize: 10, interval: 0, rotate: 34, hideOverlap: false },
        },
        yAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: AXIS.axisLabel, splitLine: AXIS.splitLine },
        series: stackMonths.map(function (m, i) {
          return {
            name: monthName(m), type: "bar", stack: "bulan", barMaxWidth: 26,
            itemStyle: { color: MONTH_COLOR[i % MONTH_COLOR.length] },
            data: jenisEntries.map(function (d) {
              return rows.filter(function (r) { return r.bulan === m && r.jenis === d[0]; }).length;
            }),
          };
        }),
      }, true);
    }

    /* --- 10. Tren Per Minggu Pelanggaran yang Sering Terjadi (small multiples) --- */
    renderSmallMultiples(rows, jenisEntries.slice(0, 6), curYear, weekCats);

    /* --- Meta --- */
    var src = DATA.meta.sumber || DATA.__source || "—";
    $("f-meta").textContent = "Sumber data: " + src + (DATA.meta.periode ? " · periode " + DATA.meta.periode : "") + (DATA.meta.diperbarui ? " · diperbarui " + new Date(DATA.meta.diperbarui).toLocaleString("id-ID") : "");

    var notice = $("notice");
    if (DATA.meta.contoh) {
      notice.hidden = false;
      notice.innerHTML = "<b>Data masih contoh.</b> Spreadsheet pelanggaran belum terhubung — angka di halaman ini hanya ilustrasi. " +
        "Jalankan <code>node scripts/build-pelanggaran.mjs --fetch --sql</code> untuk mengambil data asli.";
    } else {
      notice.hidden = true;
    }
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
    if (state.grup) parts.push("Grup: " + state.grup);
    if (state.shift) parts.push("Shift: " + state.shift);
    return "Filter: " + parts.join(" · ");
  }

  function syncUrl() {
    if (!window.SHEUI) return;
    SHEUI.setParams({
      tahun: state.tahun || "", from: state.from || "", to: state.to || "",
      jenis: state.jenis || "", grup: state.grup || "", shift: state.shift || "",
    });
  }

  function hydrateUrl() {
    var p = window.SHEUI ? SHEUI.getParams() : null;
    function g(k) { return (p && p.get(k)) || ""; }
    var q = { tahun: g("tahun"), from: g("from"), to: g("to"), jenis: g("jenis"), grup: g("grup"), shift: g("shift") };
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
    $("f-jenis").value = q.jenis; $("f-grup").value = q.grup; $("f-shift").value = q.shift;
    state.jenis = $("f-jenis").value;
    state.grup = $("f-grup").value;
    state.shift = $("f-shift").value;
  }

  var CSV_HEADERS = ["ID", "Tanggal", "Jam", "Driver", "Grup Unit", "Bus", "Jenis Pelanggaran", "Kategori Kejadian", "Klasifikasi", "Shift", "Lokasi", "Tindakan"];
  var DETAIL_HEADERS = ["Tanggal", "Jam", "Driver", "Grup Unit", "Bus", "Jenis Pelanggaran", "Shift", "Lokasi", "Tindakan"];

  function byDateDesc(a, b) {
    var ka = a.tanggal + " " + (a.jam || ""), kb = b.tanggal + " " + (b.jam || "");
    return ka < kb ? 1 : ka > kb ? -1 : 0;
  }

  function detailRow(r) {
    return [r.tanggal, r.jam || "—", r.driver, r.grupUnit, r.bus, r.jenis, r.shift, r.lokasi || "—", r.tindakan || "—"];
  }

  function exportCSV() {
    if (!window.SHEUI) return;
    var rows = filtered().slice().sort(byDateDesc);
    if (!rows.length) { SHEUI.toast("Tidak ada baris untuk diekspor.", "warn"); return; }
    SHEUI.downloadCSV("pelanggaran-she-" + SHEUI.stamp() + ".csv", CSV_HEADERS, rows.map(function (r) {
      return [r.id, r.tanggal, r.jam, r.driver, r.grupUnit, r.bus, r.jenis, r.kejadian, "Pelanggaran", r.shift, r.lokasi, r.tindakan];
    }));
    SHEUI.toast(nf.format(rows.length) + " baris pelanggaran diunduh sebagai CSV.", "ok");
  }

  function fillPrintHead() {
    var el = $("print-head");
    if (!el || !window.SHEUI) return;
    el.innerHTML = "<h2>Laporan Dashboard Pelanggaran — PT KACEBE MURNI TRANSPORT</h2>" +
      "<p>" + SHEUI.esc(filterSummary()) + " · " + nf.format(lastRows.length) + " pelanggaran · Dicetak " +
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
        title: "Rincian Pelanggaran", headers: DETAIL_HEADERS, rows: list.map(detailRow), count: list.length,
        empty: "Tidak ada pelanggaran yang cocok dengan pilihan ini.",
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
      subtitle: nf.format(list.length) + " dari " + nf.format(lastRows.length) + " pelanggaran sesuai filter aktif",
      footNote: "Pencarian mencocokkan nama driver dan nickname bus (tidak membedakan huruf besar/kecil).",
      sections: [{
        title: "Pelanggaran cocok", headers: DETAIL_HEADERS, rows: list.map(detailRow), count: list.length,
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
    on("c-bulanan", function (p) {
      var m = monthOf(p.dataIndex);
      if (!m) return;
      openRows("Bulan " + monthTitle(m), lastRows.filter(function (r) { return r.bulan === m; }));
    });
    on("c-weekly", function (p) {
      var wk = parseInt(p.name, 10);
      var mt = /(\d{4})/.exec(String(p.seriesName || ""));
      if (!isFinite(wk) || !mt) return;
      var yr = mt[1];
      var list;
      if (yr === lastCtx.curYear) {
        list = lastRows.filter(function (r) { return r.tanggal.slice(0, 4) === yr && isoWeekNum(r.tanggal) === wk; });
      } else {
        // Seri pembanding memakai filter non-tanggal (sama seperti grafik).
        list = DATA.rows.filter(function (r) {
          return r.tanggal.slice(0, 4) === yr && matchNonDate(r) && isoWeekNum(r.tanggal) === wk;
        });
      }
      openRows("Minggu ke-" + wk + " · " + yr + (yr === lastCtx.curYear ? "" : " · pembanding"), list);
    });
    on("c-jenis", function (p) {
      openRows("Jenis pelanggaran: " + p.name, lastRows.filter(function (r) { return r.jenis === p.name; }));
    });
    on("c-shift", function (p) {
      openRows("Shift: " + p.name, lastRows.filter(function (r) { return r.shift === p.name; }));
    });
    on("c-jenis-shift", function (p) {
      openRows(p.name + " · shift " + p.seriesName, lastRows.filter(function (r) { return r.jenis === p.name && r.shift === p.seriesName; }));
    });
    on("c-driver", function (p) {
      openRows("Driver: " + p.name, lastRows.filter(function (r) { return r.driver === p.name; }));
    });
    on("c-grup", function (p) {
      var name = String(p.name || "");
      if (name === "Lainnya" && lastCtx.grupTop) {
        openRows("Grup unit lainnya (di luar 9 teratas)", lastRows.filter(function (r) { return lastCtx.grupTop.indexOf(r.grupUnit) === -1; }));
      } else {
        openRows("Grup unit: " + name, lastRows.filter(function (r) { return r.grupUnit === name; }));
      }
    });
    on("c-kejadian", function (p) {
      var sname = String(p.seriesName || "");
      var ms = (lastCtx.kejadianMonths || []).filter(function (x) { return x.name === sname; }).map(function (x) { return x.m; });
      if (!ms.length) return;
      openRows(p.name + " · " + sname, lastRows.filter(function (r) { return r.jenis === p.name && ms.indexOf(r.bulan) > -1; }));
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
    return filterSummary() + " · " + nf.format(lastRows.length) + " pelanggaran";
  }

  function makeDlButton(title, getInst, opts) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chart-dl";
    btn.title = 'Unduh grafik "' + title + '" sebagai gambar PNG';
    btn.setAttribute("aria-label", "Unduh grafik " + title + " sebagai PNG");
    btn.innerHTML = DL_ICON + "<span>PNG</span>";
    btn.addEventListener("click", function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      var inst = null;
      try { inst = getInst(); } catch (e) { inst = null; }
      SHEUI.downloadChart(inst, {
        title: title,
        meta: opts.meta(),
        doc: "Dashboard Pelanggaran",
        fileName: opts.fileName(),
      });
    });
    return btn;
  }

  function bindChartDownloads() {
    if (!window.SHEUI) return;
    Array.prototype.forEach.call(document.querySelectorAll(".grid .card"), function (card) {
      var h2 = card.querySelector("h2");
      var chartEl = card.querySelector(".chart[id]");
      if (!h2 || !chartEl || card.querySelector(".chart-dl")) return;
      card.classList.add("has-dl");
      card.appendChild(makeDlButton(h2.textContent.trim(), function () {
        return echarts.getInstanceByDom(chartEl) || charts[chartEl.id];
      }, {
        meta: chartMetaLine,
        fileName: function () {
          return "pelanggaran-" + (chartEl.id || "grafik").replace(/^c-/, "") + "-" + SHEUI.stamp();
        },
      }));
    });
  }

  var smCharts = [];

  function renderSmallMultiples(rows, entries, curYear, weekCats) {
    var host = $("sm-sering");
    smCharts.forEach(function (c) { try { c.dispose(); } catch (e) { /* ignore */ } });
    smCharts = [];
    host.innerHTML = "";
    if (!entries.length) {
      host.innerHTML = '<div style="padding:18px;text-align:center;color:#94a3b8;font-size:12px">Tidak ada data</div>';
      return;
    }
    var yearRows = rows.filter(function (r) { return r.tanggal.slice(0, 4) === curYear; });
    entries.forEach(function (d) {
      var item = document.createElement("div");
      item.className = "sm-item";
      var title = document.createElement("div");
      title.className = "sm-title";
      title.textContent = d[0] + " (" + nf.format(d[1]) + ")";
      title.title = d[0];
      var box = document.createElement("div");
      box.className = "chart";
      item.appendChild(title);
      item.appendChild(box);
      host.appendChild(item);

      var arr = weekCats.map(function () { return 0; });
      yearRows.forEach(function (r) {
        if (r.jenis !== d[0]) return;
        var wn = isoWeekNum(r.tanggal);
        if (wn >= 1 && wn <= 52) arr[wn - 1]++;
      });
      var c = echarts.init(box, null, { renderer: "canvas" });
      c.setOption({
        animation: false,
        grid: { left: 4, right: 10, top: 10, bottom: 4, containLabel: true },
        tooltip: { trigger: "axis", backgroundColor: "rgba(15,23,42,.94)", borderWidth: 0, borderRadius: 8, padding: [6, 10], textStyle: { color: "#fff", fontSize: 11 }, extraCssText: "border-radius:8px;box-shadow:0 10px 24px -10px rgba(15,23,42,.45);" },
        xAxis: {
          type: "category", data: weekCats, boundaryGap: false,
          axisLine: { lineStyle: { color: "#cbd5e1" } }, axisTick: { show: false },
          axisLabel: { color: "#94a3b8", fontSize: 9, interval: 6 },
        },
        yAxis: { type: "value", minInterval: 1, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: "#94a3b8", fontSize: 9 }, splitLine: { lineStyle: { color: "#eef2f6" } } },
        series: [{
          name: d[0], type: "line", smooth: true, symbol: "none", data: arr,
          lineStyle: { width: 2, color: RED }, itemStyle: { color: RED },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: "rgba(217,48,37,.35)" }, { offset: 1, color: "rgba(217,48,37,.03)" }]) },
        }],
      });
      c.on("click", function (p) {
        var wk = parseInt(p.name, 10);
        if (!isFinite(wk)) return;
        openRows(d[0] + " · minggu ke-" + wk + " · " + curYear, yearRows.filter(function (r) {
          return r.jenis === d[0] && isoWeekNum(r.tanggal) === wk;
        }));
      });
      title.style.cursor = "pointer";
      title.title = d[0] + " — klik untuk melihat semua baris tahun " + curYear;
      title.addEventListener("click", function () {
        openRows(d[0] + " · " + curYear, yearRows.filter(function (r) { return r.jenis === d[0]; }));
      });
      item.classList.add("has-dl");
      item.appendChild(makeDlButton(d[0] + " (" + nf.format(d[1]) + ")", function () {
        return c;
      }, {
        meta: function () {
          return "Tren mingguan tahun " + curYear + " · " + filterSummary();
        },
        fileName: function () {
          return "pelanggaran-mingguan-" + SHEUI.slugify(d[0]) + "-" + SHEUI.stamp();
        },
      }));
      smCharts.push(c);
    });
  }

  /* ---------------- Filter ---------------- */
  function fillSelect(id, values) {
    var el = $(id);
    var cur = el.value;
    el.innerHTML = '<option value="">Semua</option>' + values.map(function (v) {
      return '<option value="' + String(v).replace(/"/g, "&quot;") + '">' + esc(v) + "</option>";
    }).join("");
    el.value = values.indexOf(cur) > -1 ? cur : "";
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
    ["f-from", "f-to", "f-jenis", "f-grup", "f-shift"].forEach(function (id) {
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
      state.jenis = ""; state.grup = ""; state.shift = "";
      $("f-jenis").value = ""; $("f-grup").value = ""; $("f-shift").value = "";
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

    loadData().then(function (payload) {
      DATA = normalize(payload);
      DATA.__source = payload.__source;
      if (!DATA.rows.length) throw new Error("Data kosong");

      DATA.minDate = DATA.rows[0].tanggal;
      DATA.maxDate = DATA.rows[DATA.rows.length - 1].tanggal;
      DATA.defaultYear = DATA.maxDate.slice(0, 4);
      var years = Array.from(new Set(DATA.rows.map(function (r) { return r.tanggal.slice(0, 4); }))).sort().reverse();
      DATA.years = years;

      $("f-from").min = DATA.minDate; $("f-from").max = DATA.maxDate;
      $("f-to").min = DATA.minDate; $("f-to").max = DATA.maxDate;

      fillSelect("f-tahun", years);
      fillSelect("f-jenis", countBy(DATA.rows, function (r) { return r.jenis; }).map(function (d) { return d[0]; }).sort());
      fillSelect("f-grup", countBy(DATA.rows, function (r) { return r.grupUnit; }).map(function (d) { return d[0]; }).filter(function (g) { return g !== "Tidak diketahui"; }).sort());
      fillSelect("f-shift", Array.from(new Set(DATA.rows.map(function (r) { return r.shift; }))).filter(function (s) { return s !== "Tidak diketahui"; }).sort().reverse());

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
      $("status").textContent = nf.format(DATA.rows.length) + " pelanggaran · " + (DATA.__source || "data");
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
    rz = setTimeout(function () {
      Object.keys(charts).forEach(function (k) { charts[k].resize(); });
      smCharts.forEach(function (c) { c.resize(); });
      if (map) map.invalidateSize();
    }, 120);
  });

  bindFilters();
  bindTools();
  boot(false);
})();
