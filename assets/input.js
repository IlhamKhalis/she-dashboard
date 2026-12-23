/* Halaman Input Data SHE — form Data Kecelakaan & Control Room.
 * Simpan lewat API MySQL (POST api/insiden.php atau api/pelanggaran.php).
 * Bila API belum dikonfigurasi / tidak dapat dihubungi, entri masuk antrean
 * lokal (localStorage) dan bisa diekspor JSON / SQL untuk diimpor ke MySQL.
 */
(function () {
  "use strict";

  var CFG = window.SHE_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };
  var LS_TOKEN = "she.input.token.v1";
  var LS_QUEUE = "she.input.queue.v1";

  /* Daftar JENIS KEJADIAN yang BUKAN pelanggaran — samakan dengan
   * scripts/build-pelanggaran.mjs & api/pelanggaran.php. */
  var BUKAN_PELANGGARAN = {
    "insiden minor": 1, "trouble": 1, "kaca pecah": 1, "accident": 1, "barang hilang": 1,
    "laporan dari crew": 1, "pelemparan batu": 1, "laporan pihak ketiga": 1,
    "posisi tidak nyaman": 1, "lainnya": 1, "berhenti lama": 1, "dms/dc error": 1,
    "pertikaian": 1, "cekcok / adu mulut": 1, "tidak diketahui": 1, "crew sakit": 1,
    "terkena lemparan": 1, "terkena kendaraan lain": 1, "snack hilang": 1,
    "indikasi paket gelap": 1, "penumpang meninggal": 1
  };

  var state = {
    kec: [],       // baris Data Kecelakaan (bentuk ternormalisasi)
    cr: [],        // baris Control Room
    queue: [],
    active: "kecelakaan"
  };

  /* ==================== util ==================== */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function lsGet(key, fallback) {
    try { var v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); }
    catch (e) { return fallback; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }
  function uniq(list) {
    var seen = Object.create(null), out = [];
    list.forEach(function (v) {
      v = String(v == null ? "" : v).trim();
      if (!v) return;
      var k = v.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1; out.push(v);
    });
    return out.sort(function (a, b) { return a.localeCompare(b, "id"); });
  }
  var BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  function fmtDate(iso) {
    var p = String(iso || "").slice(0, 10).split("-");
    if (p.length !== 3) return String(iso || "—");
    var m = parseInt(p[1], 10);
    return parseInt(p[2], 10) + " " + (BULAN[m - 1] || p[1]) + " " + p[0];
  }
  function todayIso() {
    var d = new Date();
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    var dd = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + mm + "-" + dd;
  }

  function showFlash(type, html) {
    var el = $("flash");
    el.className = "flash " + type;
    el.innerHTML = html;
    el.hidden = false;
    try { el.scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (e) {}
  }
  function hideFlash() { $("flash").hidden = true; }

  /* ==================== token ==================== */
  function getToken() {
    var el = $("write-token");
    return (el && el.value ? el.value : "").trim();
  }
  function initToken() {
    var el = $("write-token");
    var saved = lsGet(LS_TOKEN, "");
    if (typeof saved === "string" && saved) {
      el.value = saved;
      $("token-hint").textContent = "Token tersimpan di browser ini.";
    }
    el.addEventListener("input", function () {
      var v = el.value.trim();
      lsSet(LS_TOKEN, v);
      $("token-hint").textContent = v ? "Token tersimpan di browser ini." : "Disimpan di browser ini saja.";
    });
    $("token-toggle").addEventListener("click", function () {
      var show = el.type === "password";
      el.type = show ? "text" : "password";
      this.textContent = show ? "Tutup" : "Lihat";
      this.setAttribute("aria-label", show ? "Sembunyikan token" : "Tampilkan token");
    });
  }

  /* ==================== tabs ==================== */
  function setTab(kind) {
    state.active = kind;
    Array.prototype.forEach.call(document.querySelectorAll(".seg-btn"), function (b) {
      var on = b.getAttribute("data-form") === kind;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("form-kecelakaan").hidden = kind !== "kecelakaan";
    $("form-control").hidden = kind !== "control";
    hideFlash();
    try { history.replaceState(null, "", kind === "control" ? "#control" : "#kecelakaan"); } catch (e) {}
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ==================== validasi ==================== */
  function fieldWrap(input) {
    return input ? input.closest(".field") : null;
  }
  function setFieldError(form, name, msg) {
    var input = form.elements[name];
    if (!input || !input.closest) return;
    var wrap = fieldWrap(input);
    if (!wrap) return;
    input.classList.toggle("invalid", !!msg);
    var err = wrap.querySelector(".err");
    if (err) err.textContent = msg || "";
  }
  function clearErrors(form) {
    Array.prototype.forEach.call(form.querySelectorAll(".field"), function (wrap) {
      var input = wrap.querySelector("input, select, textarea");
      if (input) input.classList.remove("invalid");
      var err = wrap.querySelector(".err");
      if (err) err.textContent = "";
    });
  }
  function requiredList(kind) {
    return kind === "kecelakaan"
      ? [["tanggal", "Tanggal wajib diisi."], ["jam", "Jam wajib diisi."],
         ["nickname_bus", "Nama unit/bus wajib diisi."], ["nama_pengemudi", "Nama driver wajib diisi."],
         ["penyebab_umum", "Penyebab wajib dipilih."]]
      : [["tanggal", "Tanggal wajib diisi."], ["jam", "Jam wajib diisi."],
         ["jenis_pelanggaran", "Jenis kejadian/pelanggaran wajib diisi."]];
  }
  function validate(kind, form) {
    var ok = true;
    requiredList(kind).forEach(function (pair) {
      var el = form.elements[pair[0]];
      var v = el ? String(el.value || "").trim() : "";
      if (!v) { setFieldError(form, pair[0], pair[1]); ok = false; }
    });
    return ok;
  }
  function applyServerErrors(form, fields) {
    clearErrors(form);
    var first = null;
    Object.keys(fields || {}).forEach(function (name) {
      setFieldError(form, name, fields[name]);
      if (!first) first = form.elements[name];
    });
    if (first && first.focus) first.focus();
  }

  /* ==================== payload ==================== */
  function bucketMasaKerja(bulan) {
    if (bulan === null || bulan === undefined || bulan === "" || !isFinite(bulan) || bulan <= 0) return "Reling";
    if (bulan < 3) return "< 3 bulan";
    if (bulan <= 6) return "> 3 bulan - 6 bulan";
    if (bulan <= 12) return "> 6 bulan - 1 tahun";
    if (bulan <= 24) return "> 1 tahun - 2 tahun";
    return "> 2 tahun";
  }
  function numOrNull(v) {
    var s = String(v == null ? "" : v).trim();
    if (s === "") return null;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  function str(v) { return String(v == null ? "" : v).trim(); }

  function payloadKecelakaan() {
    var f = $("form-kecelakaan");
    var mk = numOrNull(f.elements.masa_kerja_bulan.value);
    return {
      tanggal: str(f.elements.tanggal.value),
      jam: str(f.elements.jam.value),
      jenis: f.elements.jenis.value,
      kategori: f.elements.kategori.value,
      jenis_kecelakaan: str(f.elements.jenis_kecelakaan.value),
      nickname_bus: str(f.elements.nickname_bus.value),
      nomor_polisi: str(f.elements.nomor_polisi.value),
      jumlah_penumpang: numOrNull(f.elements.jumlah_penumpang.value),
      nama_pengemudi: str(f.elements.nama_pengemudi.value),
      usia_driver: numOrNull(f.elements.usia_driver.value),
      masa_kerja_bulan: mk,
      lokasi_jenis: f.elements.lokasi_jenis.value,
      lokasi: str(f.elements.lokasi.value),
      detail_lokasi: str(f.elements.detail_lokasi.value),
      penyebab_umum: f.elements.penyebab_umum.value,
      kerusakan: str(f.elements.kerusakan.value),
      perilaku_tidak_aman: str(f.elements.perilaku_tidak_aman.value),
      kronologi: str(f.elements.kronologi.value),
      meninggal: !!f.elements.meninggal.checked
    };
  }
  function payloadControl() {
    var f = $("form-control");
    return {
      tanggal: str(f.elements.tanggal.value),
      jam: str(f.elements.jam.value),
      shift: f.elements.shift.value,
      jenis_pelanggaran: str(f.elements.jenis_pelanggaran.value),
      klasifikasi: f.elements.klasifikasi.value,
      nama_driver: str(f.elements.nama_driver.value),
      grup_unit: str(f.elements.grup_unit.value),
      nickname_bus: str(f.elements.nickname_bus.value),
      lokasi: str(f.elements.lokasi.value),
      tindakan: str(f.elements.tindakan.value),
      keterangan: str(f.elements.keterangan.value),
      respon: str(f.elements.respon.value)
    };
  }

  /* ==================== antrean lokal ==================== */
  function loadQueue() {
    var q = lsGet(LS_QUEUE, []);
    state.queue = Array.isArray(q) ? q.filter(function (x) { return x && x.type && x.payload; }) : [];
    renderQueue();
  }
  function saveQueue() {
    if (!lsSet(LS_QUEUE, state.queue)) {
      showFlash("err", "<b>Penyimpanan browser penuh/diblokir.</b> Ekspor antrean lalu kosongkan agar bisa lanjut.");
    }
  }
  function addQueue(type, payload) {
    state.queue.push({ type: type, savedAt: new Date().toISOString(), payload: payload });
    saveQueue();
    renderQueue();
  }
  function renderQueue() {
    var panel = $("queue-panel");
    var list = $("queue-list");
    $("queue-count").textContent = String(state.queue.length);
    panel.hidden = state.queue.length === 0;
    if (!state.queue.length) { list.innerHTML = ""; return; }

    list.innerHTML = state.queue.map(function (item, idx) {
      var p = item.payload || {};
      var head, sub;
      if (item.type === "kecelakaan") {
        head = "<b>" + esc(fmtDate(p.tanggal)) + " " + esc(p.jam || "") + "</b> · " +
               esc(p.nama_pengemudi || "—") + " · " + esc(p.nickname_bus || "—") +
               " · " + esc(p.kategori || "") + (p.jenis_kecelakaan ? " (" + esc(p.jenis_kecelakaan) + ")" : "");
        sub = "Kecelakaan — " + esc(p.jenis || "") + " · " + esc(p.lokasi_jenis || "") +
              (p.lokasi ? " · " + esc(p.lokasi) : "") + " · penyebab: " + esc(p.penyebab_umum || "");
      } else {
        head = "<b>" + esc(fmtDate(p.tanggal)) + " " + esc(p.jam || "") + "</b> · " +
               esc(p.nama_driver || "Tidak diketahui") + (p.nickname_bus ? " · " + esc(p.nickname_bus) : "") +
               " · " + esc(p.klasifikasi || "") + " (" + esc(p.shift || "") + ")";
        sub = "Control Room — " + esc(p.jenis_pelanggaran || "") +
              (p.lokasi ? " · " + esc(p.lokasi) : "") +
              (p.tindakan ? " · tindakan: " + esc(p.tindakan) : "");
      }
      return '<li><div class="q-main">' + head + '<span class="q-sub">' + sub + '</span></div>' +
             '<button type="button" class="q-del" data-q-del="' + idx + '">Hapus</button></li>';
    }).join("");
  }

  function downloadFile(name, text, mime) {
    var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function stamp() {
    var d = new Date();
    function p(n) { return String(n).padStart(2, "0"); }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes());
  }
  function exportQueueJson() {
    if (!state.queue.length) return;
    downloadFile("antrean-input-she-" + stamp() + ".json",
      JSON.stringify({ diekspor: new Date().toISOString(), jumlah: state.queue.length, entri: state.queue }, null, 2),
      "application/json;charset=utf-8");
  }

  function sqlStr(v) {
    if (v === null || v === undefined) return "NULL";
    return "'" + String(v).replace(/\\/g, "\\\\").replace(/'/g, "''").replace(/\r?\n/g, " ") + "'";
  }
  function sqlNum(v) { return v === null || v === undefined || v === "" ? "NULL" : String(Number(v)); }

  function kategoriKejadian(detail) {
    var s = String(detail || "").toLowerCase();
    if (/kamera/.test(s)) return "Kamera / DMS";
    if (/menggunakan hp|bermain hp|menelepon|merokok|menguap|mata terpejam|mengantuk|seragam|posisi tidak nyaman/.test(s)) return "Perilaku Driver";
    if (/membahayakan|perlambatan|bahu jalan|lampu merah|headway|forward collision/.test(s)) return "Cara Berkendara";
    if (/accident|incident|insiden minor|trouble|kaca pecah|pelemparan|barang hilang|laporan/.test(s)) return "Insiden / Kecelakaan";
    return "Lainnya";
  }

  function sqlKecelakaan(p) {
    var jam = p.jam ? p.jam + ":00" : null;
    var vals = [
      sqlStr(p.tanggal), sqlStr(jam), sqlStr(p.jenis || "Lalu Lintas"),
      sqlStr(p.nickname_bus), sqlStr(p.nomor_polisi || null), sqlStr(p.nama_pengemudi),
      sqlNum(p.jumlah_penumpang), sqlNum(p.masa_kerja_bulan), sqlStr(bucketMasaKerja(p.masa_kerja_bulan)),
      sqlNum(p.usia_driver), sqlStr(p.kategori || "Ringan"),
      sqlStr(p.lokasi_jenis || "Tidak diketahui"), sqlStr(p.lokasi || "Tidak diketahui"),
      sqlStr(p.detail_lokasi || null), sqlStr(p.kronologi || null), sqlStr(p.kerusakan || null),
      sqlStr(p.penyebab_umum), sqlStr(p.perilaku_tidak_aman || null),
      sqlStr(p.jenis_kecelakaan || "Tidak diketahui"),
      /perilaku tidak aman driver/i.test(p.penyebab_umum || "") ? "1" : "0",
      p.meninggal ? "1" : "0"
    ];
    return "INSERT INTO `insiden` (`id`, `tanggal`, `jam`, `jenis`, `nickname_bus`, `nomor_polisi`, `nama_pengemudi`, `jumlah_penumpang`, `masa_kerja_bulan`, `masa_kerja`, `usia_driver`, `kategori`, `lokasi_jenis`, `lokasi`, `detail_lokasi`, `kronologi`, `kerusakan`, `penyebab_umum`, `perilaku_tidak_aman`, `jenis_kecelakaan`, `tta`, `meninggal`)\n" +
      "SELECT CONCAT('INS-', LPAD(COALESCE(MAX(CAST(SUBSTRING(`id`, 5) AS UNSIGNED)), 0) + 1, 4, '0')), " +
      vals.join(", ") + "\nFROM `insiden`;";
  }
  function sqlPelanggaran(p) {
    var jam = p.jam ? p.jam + ":00" : null;
    var detail = p.jenis_pelanggaran || "";
    var klas = p.klasifikasi === "Bukan Pelanggaran" ? "Bukan Pelanggaran" : "Pelanggaran";
    var h = parseInt(String(p.jam || "").slice(0, 2), 10);
    var shift = p.shift === "Siang" || p.shift === "Malam" ? p.shift : (isFinite(h) && h >= 6 && h < 18 ? "Siang" : "Malam");
    var vals = [
      sqlStr(p.tanggal), sqlStr(jam), sqlStr(p.nama_driver || "Tidak diketahui"),
      sqlStr(p.grup_unit || null), sqlStr(p.nickname_bus || null),
      sqlStr(detail), sqlStr(kategoriKejadian(detail)), sqlStr(klas), sqlStr(shift),
      sqlStr(p.lokasi || null), sqlStr(p.tindakan || null), sqlStr(p.respon || null), sqlStr(p.keterangan || null)
    ];
    return "INSERT INTO `pelanggaran` (`id`, `tanggal`, `jam`, `nama_driver`, `grup_unit`, `nickname_bus`, `jenis_pelanggaran`, `jenis_kejadian`, `klasifikasi`, `shift`, `lokasi`, `tindakan`, `respon`, `keterangan`)\n" +
      "SELECT CONCAT('PLG-', LPAD(COALESCE(MAX(CAST(SUBSTRING(`id`, 5) AS UNSIGNED)), 0) + 1, 4, '0')), " +
      vals.join(", ") + "\nFROM `pelanggaran`;";
  }
  function exportQueueSql() {
    if (!state.queue.length) return;
    var lines = [
      "-- Antrean input SHE (diekspor " + new Date().toISOString() + ")",
      "-- Impor: mysql -u root -p she < file-ini.sql",
      "-- Catatan: bila database lama belum punya kolom tambahan, jalankan dulu api/migrate-input-form.sql",
      ""
    ];
    state.queue.forEach(function (item) {
      lines.push(item.type === "kecelakaan" ? sqlKecelakaan(item.payload) : sqlPelanggaran(item.payload));
      lines.push("");
    });
    downloadFile("antrean-input-she-" + stamp() + ".sql", lines.join("\n"), "application/sql;charset=utf-8");
  }

  /* ==================== data referensi ==================== */
  function fetchFirst(urls) {
    var list = urls.filter(Boolean);
    var i = 0;
    function next() {
      if (i >= list.length) return Promise.resolve(null);
      var url = list[i++];
      return fetch(url, { cache: "no-store" })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (j) { return j && Array.isArray(j.rows) ? j : next(); })
        .catch(function () { return next(); });
    }
    return next();
  }
  function normKec(r) {
    return {
      id: r.id || "",
      tanggal: String(r.tanggal || "").slice(0, 10),
      jam: String(r.jam || "").slice(0, 5),
      jenis: r.jenis || "",
      bus: r.bus || r.nickname_bus || "",
      driver: r.driver || r.nama_pengemudi || "",
      kategori: r.kategori || "",
      jenis_kecelakaan: r.jenis_kecelakaan || "",
      lokasi: r.lokasi || "",
      lokasi_jenis: r.lokasi_jenis || "",
      penyebab: r.penyebab || r.penyebab_umum || ""
    };
  }
  function normShift(v, jam) {
    var s = String(v || "").trim().toLowerCase();
    if (s === "siang") return "Siang";
    if (s === "malam") return "Malam";
    var h = parseInt(String(jam || "").slice(0, 2), 10);
    if (!isFinite(h)) return "";
    return (h >= 6 && h < 18) ? "Siang" : "Malam";
  }
  function normCr(r) {
    var jam = String(r.jam || "").slice(0, 5);
    return {
      id: r.id || "",
      tanggal: String(r.tanggal || "").slice(0, 10),
      jam: jam,
      driver: r.driver || r.nama_driver || "Tidak diketahui",
      grup: r.grup_unit || "",
      bus: r.bus || r.nickname_bus || "",
      jenis: r.jenis_pelanggaran || "",
      kategori: r.jenis_kejadian || "",
      klasifikasi: (String(r.klasifikasi || "").toLowerCase() === "bukan pelanggaran") ? "Bukan Pelanggaran" : "Pelanggaran",
      shift: normShift(r.shift, jam),
      lokasi: r.lokasi || "",
      tindakan: r.tindakan || ""
    };
  }
  function sortRows(rows) {
    return rows.filter(function (r) { return r.tanggal; }).sort(function (a, b) {
      var ka = a.tanggal + " " + (a.jam || ""), kb = b.tanggal + " " + (b.jam || "");
      return ka < kb ? 1 : ka > kb ? -1 : 0; // terbaru dulu
    });
  }
  function fillDatalist(id, values) {
    var dl = $(id);
    if (!dl) return;
    dl.innerHTML = values.map(function (v) { return '<option value="' + esc(v) + '"></option>'; }).join("");
  }

  function renderRecentKec() {
    var ul = $("recent-kecelakaan");
    var rows = state.kec.slice(0, 5);
    if (!rows.length) { ul.innerHTML = '<li class="empty">Belum ada data kecelakaan yang bisa dimuat.</li>'; return; }
    ul.innerHTML = rows.map(function (r) {
      var sub = [r.jenis, r.lokasi_jenis, r.penyebab].filter(Boolean).join(" · ");
      return '<li><span class="r-date">' + esc(fmtDate(r.tanggal)) + '<small>' + esc(r.jam || "") + '</small></span>' +
        '<span class="r-body"><b>' + esc(r.driver || "—") + '</b> · ' + esc(r.bus || "—") +
        ' · ' + esc(r.kategori || "") + (r.jenis_kecelakaan ? " — " + esc(r.jenis_kecelakaan) : "") +
        '<small>' + esc(sub) + '</small></span></li>';
    }).join("");
  }
  function renderRecentCr() {
    var ul = $("recent-control");
    var rows = state.cr.slice(0, 5);
    if (!rows.length) { ul.innerHTML = '<li class="empty">Belum ada data Control Room yang bisa dimuat.</li>'; return; }
    ul.innerHTML = rows.map(function (r) {
      var pel = r.klasifikasi === "Bukan Pelanggaran";
      var pill = '<span class="pill-klas ' + (pel ? "bukan" : "pel") + '">' + esc(r.klasifikasi) + '</span>';
      var sub = [r.kategori, r.bus && r.bus !== "Tidak diketahui" ? r.bus : "", r.lokasi, r.tindakan ? "Tindakan: " + r.tindakan : ""]
        .filter(Boolean).join(" · ");
      return '<li><span class="r-date">' + esc(fmtDate(r.tanggal)) + '<small>' + esc(r.jam || "") + (r.shift ? " · " + esc(r.shift) : "") + '</small></span>' +
        '<span class="r-body"><b>' + esc(r.driver) + '</b>' + pill + ' — ' + esc(r.jenis) +
        '<small>' + esc(sub) + '</small></span></li>';
    }).join("");
  }

  function prependKec(row) {
    state.kec.unshift(normKec(row || {}));
    state.kec = sortRows(state.kec);
    renderRecentKec();
  }
  function prependCr(row) {
    state.cr.unshift(normCr(row || {}));
    state.cr = sortRows(state.cr);
    renderRecentCr();
  }

  function loadReference() {
    var kecUrl = CFG.apiUrl && CFG.apiUrl !== "api/insiden.php" ? CFG.apiUrl : null;
    var kecFallback = CFG.dataUrl || "data/data.json";
    var crUrl = CFG.apiPelanggaranUrl && CFG.apiPelanggaranUrl !== "api/pelanggaran.php" ? CFG.apiPelanggaranUrl : null;
    var crFallback = CFG.pelanggaranUrl || "data/pelanggaran.json";

    Promise.all([fetchFirst([kecUrl, kecFallback]), fetchFirst([crUrl, crFallback])]).then(function (res) {
      var dKec = res[0], dCr = res[1];
      if (dKec) {
        state.kec = sortRows(dKec.rows.map(normKec));
        fillDatalist("dl-bus", uniq(state.kec.map(function (r) { return r.bus; }).filter(function (b) { return b && b !== "Tidak diketahui"; })));
        fillDatalist("dl-driver", uniq(state.kec.map(function (r) { return r.driver; }).filter(function (d) { return d && d !== "Tidak diketahui"; })));
        fillDatalist("dl-rute", uniq(state.kec.map(function (r) { return r.lokasi; })));
        fillDatalist("dl-jenis-kecelakaan", uniq(state.kec.map(function (r) { return r.jenis_kecelakaan; }).filter(function (x) { return x && x !== "Tidak diketahui"; })));
      }
      if (dCr) {
        state.cr = sortRows(dCr.rows.map(normCr));
        fillDatalist("dl-driver-cr", uniq(state.cr.map(function (r) { return r.driver; }).filter(function (d) { return d && d !== "Tidak diketahui"; })));
        fillDatalist("dl-grup", uniq(state.cr.map(function (r) { return r.grup; })));
        fillDatalist("dl-bus-cr", uniq(state.cr.map(function (r) { return r.bus; }).filter(function (b) { return b && b !== "Tidak diketahui"; })));
        fillDatalist("dl-jenis-pelanggaran", uniq(state.cr.map(function (r) { return r.jenis; })));
        fillDatalist("dl-tindakan", uniq(state.cr.map(function (r) { return r.tindakan; })));
      }
      renderRecentKec();
      renderRecentCr();

      var status = $("status");
      if (dKec || dCr) {
        var parts = [];
        if (dKec) parts.push(state.kec.length + " kecelakaan");
        if (dCr) parts.push(state.cr.length + " control room");
        status.textContent = "referensi: " + parts.join(" · ");
      } else {
        status.textContent = "referensi belum termuat";
      }
      status.classList.remove("err");
      if (!(dKec || dCr) && $("status").classList) $("status").classList.add("err");
    });
  }

  /* ==================== auto hints ==================== */
  function updateMkHint() {
    var v = $("k-mk").value;
    var el = $("k-mk-hint");
    if (v === "") { el.textContent = "Kategori masa kerja: — (otomatis)"; return; }
    el.textContent = "Kategori masa kerja: " + bucketMasaKerja(numOrNull(v));
  }
  function updateTtaHint() {
    var p = $("k-penyebab").value;
    $("k-tta-hint").textContent = "Tindakan tidak aman driver (TTA): " +
      (/perilaku tidak aman driver/i.test(p) ? "Ya" : "Tidak");
  }
  function updateShiftHint() {
    var jam = $("c-jam").value;
    var h = parseInt(String(jam || "").slice(0, 2), 10);
    if (!isFinite(h) || jam === "") {
      $("c-shift-hint").textContent = "Shift otomatis: 06:00–17:59 Siang · 18:00–05:59 Malam";
      return;
    }
    var shift = (h >= 6 && h < 18) ? "Siang" : "Malam";
    $("c-shift").value = shift;
    $("c-shift-hint").textContent = "Shift otomatis dari jam " + jam + ": " + shift;
  }
  function updateControlChips(reset) {
    var jenisEl = $("c-jenis");
    var v = reset ? "" : String(jenisEl.value || "").trim();
    var low = v.toLowerCase();
    var chipKat = $("c-chip-kategori");
    var chipKlas = $("c-chip-klas");
    chipKat.className = "chip chip-blue";
    chipKlas.className = "chip";
    if (!v) {
      chipKat.textContent = "Kategori kejadian: —";
      chipKlas.textContent = "Klasifikasi otomatis: —";
      if (reset) {
        $("c-klasifikasi").value = "Pelanggaran";
        $("c-klasifikasi").classList.remove("invalid");
      }
      return;
    }
    var kat = kategoriKejadian(low);
    var bukan = !!BUKAN_PELANGGARAN[low];
    chipKat.textContent = "Kategori kejadian: " + kat;
    chipKlas.textContent = "Klasifikasi otomatis: " + (bukan ? "Bukan Pelanggaran" : "Pelanggaran");
    chipKlas.className = "chip " + (bukan ? "chip-slate" : "chip-red");
    $("c-klasifikasi").value = bukan ? "Bukan Pelanggaran" : "Pelanggaran";
  }
  function afterReset(kind) {
    if (kind === "kecelakaan") { updateMkHint(); updateTtaHint(); }
    else { updateShiftHint(); updateControlChips(true); }
  }

  /* ==================== submit ==================== */
  function refreshHint(kind) {
    return kind === "kecelakaan"
      ? "node scripts/build-data.mjs --fetch --sql"
      : "node scripts/build-pelanggaran.mjs --fetch --sql";
  }

  function submitData(kind, form, payload, btn) {
    clearErrors(form);
    var scriptUrl = String(CFG.appsScriptUrl || "").trim();
    var endpoint = kind === "kecelakaan" ? CFG.apiUrl : CFG.apiPelanggaranUrl;
    var label = kind === "kecelakaan" ? "Data Kecelakaan" : "Control Room";
    var mode = scriptUrl ? "apps-script" : "mysql";
    var target = scriptUrl || endpoint;

    if (!target) {
      addQueue(kind, payload);
      showFlash("warn",
        "<b>Backend belum dikonfigurasi.</b> " + label + " tersimpan di <b>antrean lokal</b> browser ini " +
        "(belum masuk database/sheet). Isi <code>appsScriptUrl</code> (Google Sheets) atau " +
        "<code>apiUrl</code> / <code>apiPelanggaranUrl</code> (MySQL) di <code>config.js</code>, " +
        "atau ekspor antrean ke JSON/SQL di bawah.");
      form.reset();
      afterReset(kind);
      return;
    }

    if (!getToken()) {
      showFlash("err", "<b>Token akses belum diisi.</b> Isi kolom <b>Token akses</b> di bagian atas dengan nilai " +
        (mode === "apps-script"
          ? "Script Property <code>WRITE_TOKEN</code> di Apps Script."
          : "nilai <code>write_token</code> dari <code>api/config.php</code>."));
      $("write-token").focus();
      return;
    }

    var oldLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Menyimpan…";

    var req;
    if (mode === "apps-script") {
      // Content-Type text/plain = permintaan "simple" tanpa preflight CORS
      // (Apps Script Web App tidak melayani OPTIONS). Token dikirim di body.
      req = {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          token: getToken(),
          type: kind === "kecelakaan" ? "kecelakaan" : "control",
          payload: payload
        })
      };
    } else {
      req = {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Write-Token": getToken() },
        body: JSON.stringify(payload)
      };
    }

    fetch(target, req).then(function (res) {
      return res.text().then(function (txt) {
        var body = null;
        try { body = txt ? JSON.parse(txt) : null; } catch (e) {}
        return { status: res.status, body: body, raw: txt };
      });
    }).then(function (r) {
      var b = r.body || {};
      if ((r.status === 201 || r.status === 200) && b.ok) {
        if (mode === "apps-script") {
          showFlash("ok", "<b>Data tersimpan di Google Sheets</b>" +
            (b.rowNumber ? " (baris " + esc(b.rowNumber) + ")" : "") + ". " +
            "Jalankan <code>" + refreshHint(kind) + "</code> agar dashboard ikut menampilkan data ini.");
        } else {
          showFlash("ok", "<b>Data tersimpan di database.</b> ID <code>" + esc(b.id) + "</code> — " +
            label + " berhasil ditambahkan dan akan tampil di dashboard (muat ulang halaman dashboard).");
        }
        if (b.row) {
          if (kind === "kecelakaan") prependKec(b.row); else prependCr(b.row);
        }
        form.reset();
        afterReset(kind);
        return;
      }
      if (b.fields) {
        applyServerErrors(form, b.fields);
        showFlash("err", "<b>Data belum lengkap/valid.</b> Periksa kolom yang ditandai merah.");
        return;
      }
      var msg = b.error ? b.error : ("HTTP " + r.status);
      showFlash("err", "<b>Gagal menyimpan.</b> " + esc(msg));
      if (/token/i.test(msg)) {
        var tk = $("write-token");
        if (tk) { tk.focus(); if (tk.select) tk.select(); }
      }
    }).catch(function () {
      addQueue(kind, payload);
      showFlash("warn", "<b>Server tidak dapat dihubungi.</b> " + label + " tersimpan di <b>antrean lokal</b> " +
        "browser ini. Ekspor ke JSON/SQL di bawah untuk diimpor, atau coba kirim ulang nanti.");
      form.reset();
      afterReset(kind);
    }).then(function () {
      btn.disabled = false;
      btn.textContent = oldLabel;
    });
  }

  /* ==================== init ==================== */
  function init() {
    initToken();
    loadQueue();

    Array.prototype.forEach.call(document.querySelectorAll(".seg-btn"), function (b) {
      b.addEventListener("click", function () { setTab(b.getAttribute("data-form")); });
    });

    var fK = $("form-kecelakaan");
    var fC = $("form-control");

    fK.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (!validate("kecelakaan", fK)) {
        showFlash("err", "<b>Lengkapi dulu kolom wajib</b> yang ditandai merah.");
        var firstBad = fK.querySelector(".invalid");
        if (firstBad && firstBad.focus) firstBad.focus();
        return;
      }
      submitData("kecelakaan", fK, payloadKecelakaan(), $("btn-submit-kecelakaan"));
    });

    fC.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (!validate("control", fC)) {
        showFlash("err", "<b>Lengkapi dulu kolom wajib</b> yang ditandai merah.");
        var firstBad = fC.querySelector(".invalid");
        if (firstBad && firstBad.focus) firstBad.focus();
        return;
      }
      submitData("control", fC, payloadControl(), $("btn-submit-control"));
    });

    Array.prototype.forEach.call(document.querySelectorAll("[data-reset]"), function (b) {
      b.addEventListener("click", function () {
        var kind = b.getAttribute("data-reset");
        var form = kind === "kecelakaan" ? fK : fC;
        form.reset();
        clearErrors(form);
        hideFlash();
        afterReset(kind);
      });
    });

    // bersihkan tanda error saat user memperbaiki isian
    Array.prototype.forEach.call(document.querySelectorAll(".entry-form input, .entry-form select, .entry-form textarea"), function (el) {
      var evName = el.tagName === "SELECT" || el.type === "checkbox" || el.type === "date" || el.type === "time" ? "change" : "input";
      el.addEventListener(evName, function () {
        if (el.classList.contains("invalid")) {
          el.classList.remove("invalid");
          var wrap = fieldWrap(el);
          var err = wrap && wrap.querySelector(".err");
          if (err) err.textContent = "";
        }
      });
    });

    $("k-mk").addEventListener("input", updateMkHint);
    $("k-penyebab").addEventListener("change", updateTtaHint);
    $("c-jam").addEventListener("input", updateShiftHint);
    $("c-jam").addEventListener("change", updateShiftHint);
    $("c-jenis").addEventListener("input", function () { updateControlChips(false); });

    // tanggal default = hari ini (tetap bisa diubah)
    if (!$("k-tanggal").value) $("k-tanggal").value = todayIso();
    if (!$("c-tanggal").value) $("c-tanggal").value = todayIso();

    // antrean lokal
    $("queue-export-json").addEventListener("click", exportQueueJson);
    $("queue-export-sql").addEventListener("click", exportQueueSql);
    $("queue-clear").addEventListener("click", function () {
      if (!state.queue.length) return;
      if (!window.confirm("Kosongkan antrean lokal (" + state.queue.length + " entri)? Pastikan sudah diekspor/diimpor.")) return;
      state.queue = [];
      saveQueue();
      renderQueue();
      showFlash("ok", "<b>Antrean lokal dikosongkan.</b>");
    });
    $("queue-list").addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest("[data-q-del]") : null;
      if (!btn) return;
      var idx = parseInt(btn.getAttribute("data-q-del"), 10);
      if (!isFinite(idx) || idx < 0 || idx >= state.queue.length) return;
      if (!window.confirm("Hapus 1 entri dari antrean lokal?")) return;
      state.queue.splice(idx, 1);
      saveQueue();
      renderQueue();
    });

    afterReset("kecelakaan");
    afterReset("control");
    if (location.hash === "#control") {
      state.active = "control";
      Array.prototype.forEach.call(document.querySelectorAll(".seg-btn"), function (b) {
        var on = b.getAttribute("data-form") === "control";
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
      $("form-kecelakaan").hidden = true;
      $("form-control").hidden = false;
    }
    window.addEventListener("hashchange", function () {
      var kind = location.hash === "#control" ? "control" : "kecelakaan";
      if (kind !== state.active) setTab(kind);
    });
    loadReference();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
