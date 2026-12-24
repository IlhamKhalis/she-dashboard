/* Alat bersama dashboard SHE: modal detail/pencarian, ekspor CSV, toast,
   dan sinkronisasi filter dengan URL (supaya tampilan bisa dibagikan). */
(function () {
  "use strict";

  var nf = new Intl.NumberFormat("id-ID");
  var MAX_ROWS = 300;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function pad2(n) { return String(n).padStart(2, "0"); }

  function stamp() {
    var d = new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + "-" + pad2(d.getHours()) + pad2(d.getMinutes());
  }

  function downloadFile(name, text, mime) {
    var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }

  function csvCell(v) {
    var s = String(v == null ? "" : v);
    // Cegah formula injection saat CSV dibuka di Excel/Sheets.
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    if (/[";\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  // CSV dipisah ";" + BOM UTF-8 supaya langsung rapi di Excel locale Indonesia.
  function downloadCSV(name, headers, rows) {
    var lines = [headers.map(csvCell).join(";")];
    rows.forEach(function (r) { lines.push(r.map(csvCell).join(";")); });
    downloadFile(name, "\ufeff" + lines.join("\r\n"), "text/csv;charset=utf-8");
  }

  function toast(msg, kind) {
    var el = document.getElementById("she-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "she-toast";
      el.className = "toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.className = "toast show" + (kind ? " " + kind : "");
    el.textContent = msg;
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.className = "toast"; }, 3200);
  }

  function getParams() {
    try { return new URLSearchParams(location.search); }
    catch (e) { return { get: function () { return null; } }; }
  }

  // Simpan hanya parameter yang terisi; URL langsung bisa dibagikan.
  function setParams(obj) {
    var p = new URLSearchParams();
    Object.keys(obj).forEach(function (k) {
      var v = obj[k];
      if (v !== "" && v != null) p.set(k, v);
    });
    var qs = p.toString();
    var url = location.pathname + (qs ? "?" + qs : "") + location.hash;
    try { history.replaceState(null, "", url); } catch (e) { /* ignore */ }
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text)
        .then(function () { return true; })
        .catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  /* ---------------- Unduh grafik (PNG + header laporan) ---------------- */
  var logoPromise = null;

  function getLogoImage() {
    if (!logoPromise) {
      logoPromise = new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { resolve(null); };
        img.src = "assets/logo-mtrans.png";
      });
    }
    return logoPromise;
  }

  function loadDataImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("Gagal memuat gambar grafik.")); };
      img.src = url;
    });
  }

  function slugify(s) {
    return String(s == null ? "" : s).toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "grafik";
  }

  // Potong teks dengan "…" supaya muat di lebar tertentu.
  function fitText(ctx, text, maxW) {
    if (maxW <= 0) return "";
    if (ctx.measureText(text).width <= maxW) return text;
    var lo = 0, hi = text.length;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(text.slice(0, mid) + "…").width <= maxW) lo = mid; else hi = mid - 1;
    }
    return text.slice(0, lo).replace(/\s+$/, "") + "…";
  }

  // Susun PNG final: header (judul + ringkasan filter + logo MTrans), grafik, footer.
  function composeChartPNG(chartImg, logoImg, opts) {
    var S = 2;
    var W = chartImg.naturalWidth;
    var chH = chartImg.naturalHeight;
    var PAD = 26 * S;
    var headerH = 86 * S;
    var footerH = 30 * S;
    var canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = headerH + chH + footerH;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    var logoH = 42 * S, logoW = 0;
    if (logoImg && logoImg.naturalWidth) {
      logoW = Math.round(logoH * logoImg.naturalWidth / logoImg.naturalHeight);
      ctx.drawImage(logoImg, W - PAD - logoW, Math.round((headerH - logoH) / 2), logoW, logoH);
    }
    var textW = W - PAD * 2 - (logoW ? logoW + 20 * S : 0);

    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.font = "700 " + (20 * S) + "px 'Segoe UI', Arial, sans-serif";
    ctx.fillStyle = "#0f2740";
    ctx.fillText(fitText(ctx, String(opts.title || "Grafik"), textW), PAD, Math.round(36 * S));

    var meta = String(opts.meta || "");
    if (meta) {
      ctx.font = "500 " + (11.5 * S) + "px 'Segoe UI', Arial, sans-serif";
      ctx.fillStyle = "#64748b";
      ctx.fillText(fitText(ctx, meta, textW), PAD, Math.round(58 * S));
    }

    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, headerH, W, Math.max(2, Math.round(1.5 * S)));

    ctx.drawImage(chartImg, 0, headerH);

    var fy = headerH + chH + Math.round(20 * S);
    ctx.font = "500 " + (10 * S) + "px 'Segoe UI', Arial, sans-serif";
    ctx.fillStyle = "#94a3b8";
    var rightTxt = "Diunduh " + new Date().toLocaleString("id-ID");
    var rightW = ctx.measureText(rightTxt).width;
    var leftTxt = (opts.doc ? opts.doc + " · " : "") + "PT KACEBE MURNI TRANSPORT · Dashboard SHE";
    ctx.fillText(fitText(ctx, leftTxt, W - PAD * 2 - rightW - 18 * S), PAD, fy);
    ctx.textAlign = "right";
    ctx.fillText(rightTxt, W - PAD, fy);
    ctx.textAlign = "left";
    return canvas.toDataURL("image/png");
  }

  // inst = instance ECharts. opts = { title, meta, fileName (tanpa .png), toastMsg }.
  function downloadChart(inst, opts) {
    opts = opts || {};
    if (!inst) { toast("Grafik belum tersedia.", "warn"); return Promise.resolve(false); }
    var dataURL;
    try {
      dataURL = inst.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: "#ffffff" });
    } catch (e) {
      toast("Grafik belum siap diunduh.", "warn");
      return Promise.resolve(false);
    }
    return Promise.all([loadDataImage(dataURL), getLogoImage()]).then(function (res) {
      var png = composeChartPNG(res[0], res[1], opts);
      var name = (opts.fileName || ("grafik-she-" + stamp())) + ".png";
      var a = document.createElement("a");
      a.href = png;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast(opts.toastMsg || ("Grafik diunduh sebagai PNG: " + name), "ok");
      return true;
    }).catch(function (e) {
      console.error(e);
      toast("Gagal mengunduh grafik.", "err");
      return false;
    });
  }

  /* ---------------- Modal detail / pencarian ---------------- */
  function ensureModal() {
    if (document.getElementById("she-modal")) return;
    var d = document.createElement("div");
    d.id = "she-modal";
    d.className = "modal";
    d.hidden = true;
    d.innerHTML =
      '<div class="modal-backdrop" data-modal-close></div>' +
      '<div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="she-modal-title">' +
        '<div class="modal-head">' +
          '<div class="modal-title-wrap"><h3 id="she-modal-title"></h3><p id="she-modal-sub"></p></div>' +
          '<button type="button" class="modal-x" data-modal-close aria-label="Tutup">&times;</button>' +
        '</div>' +
        '<div class="modal-body" id="she-modal-body"></div>' +
        '<div class="modal-foot">' +
          '<span class="modal-note" id="she-modal-note"></span>' +
          '<button type="button" class="btn-modal" data-modal-close>Tutup</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(d);
    d.addEventListener("click", function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest("[data-modal-close]")) closeModal();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !d.hidden) closeModal();
    });
  }

  function openModal(opts) {
    ensureModal();
    var modal = document.getElementById("she-modal");
    document.getElementById("she-modal-title").textContent = opts.title || "Detail";
    var sub = document.getElementById("she-modal-sub");
    sub.textContent = opts.subtitle || "";
    sub.hidden = !opts.subtitle;
    document.getElementById("she-modal-note").textContent = opts.footNote || "Klik grafik atau gunakan pencarian untuk melihat detail baris.";

    var body = document.getElementById("she-modal-body");
    var html = "";
    (opts.sections || []).forEach(function (sec) {
      if (sec.title) {
        html += '<h4 class="modal-sec-title">' + esc(sec.title) +
          (sec.count != null ? ' <span class="modal-count">' + nf.format(sec.count) + "</span>" : "") + "</h4>";
      }
      var rows = sec.rows || [];
      if (!rows.length) {
        html += '<div class="modal-empty">' + esc(sec.empty || "Tidak ada data.") + "</div>";
        return;
      }
      var shown = rows.slice(0, MAX_ROWS);
      html += '<div class="modal-table-wrap"><table class="modal-table"><thead><tr>' +
        (sec.headers || []).map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") +
        "</tr></thead><tbody>" +
        shown.map(function (r) {
          return "<tr>" + r.map(function (c, i) {
            return "<td" + (i === 0 ? ' class="nowrap"' : "") + ">" + esc(c == null ? "" : c) + "</td>";
          }).join("") + "</tr>";
        }).join("") +
        "</tbody></table></div>";
      if (rows.length > MAX_ROWS) {
        html += '<p class="modal-sec-note">Menampilkan ' + nf.format(MAX_ROWS) + " dari " + nf.format(rows.length) +
          " baris. Persempit filter atau unduh CSV untuk daftar lengkap.</p>";
      }
    });
    body.innerHTML = html || '<div class="modal-empty">Tidak ada data.</div>';
    body.scrollTop = 0;
    modal.hidden = false;
    document.body.classList.add("modal-open");
    var x = modal.querySelector(".modal-x");
    if (x && x.focus) x.focus();
  }

  function closeModal() {
    var modal = document.getElementById("she-modal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("modal-open");
  }

  window.SHEUI = {
    esc: esc,
    downloadFile: downloadFile,
    downloadCSV: downloadCSV,
    toast: toast,
    getParams: getParams,
    setParams: setParams,
    copyText: copyText,
    openModal: openModal,
    closeModal: closeModal,
    stamp: stamp,
    slugify: slugify,
    downloadChart: downloadChart,
  };
})();
