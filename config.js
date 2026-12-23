// Konfigurasi website. Ubah di sini saja, tidak perlu menyentuh kode lain.

window.SHE_CONFIG = {
  // URL API MySQL Dashboard Kecelakaan (lihat api/insiden.php). Kosongkan untuk memakai data/data.json.
  // URL ini juga dipakai form input.html (POST) untuk menyimpan Data Kecelakaan.
  apiUrl: "",

  // Fallback bila apiUrl kosong atau gagal diakses.
  dataUrl: "data/data.json",

  // URL Web App Google Apps Script untuk form input (lihat apps-script/Code.gs).
  // Bila diisi (https://script.google.com/macros/s/.../exec), form input.html mengirim data
  // ke Google Sheets lewat URL ini dan mengalahkan apiUrl / apiPelanggaranUrl.
  appsScriptUrl: "https://script.google.com/macros/s/AKfycbwaA47LEw_-k8yrIucXLzqklAs6EA5KbYehSxmocVfdj6GdQ7OnSIKkPLc3abzvCsL-OA/exec",

  // URL API MySQL Dashboard Pelanggaran (lihat api/pelanggaran.php). Kosongkan untuk memakai data/pelanggaran.json.
  // URL ini juga dipakai form input.html (POST) untuk menyimpan data Control Room.
  apiPelanggaranUrl: "",

  // Fallback data pelanggaran.
  pelanggaranUrl: "data/pelanggaran.json",

  // Auto-refresh data tiap N milidetik. 0 = nonaktif.
  refreshMs: 0,

  // Info di footer.
  perusahaan: "PT KACEBE MURNI TRANSPORT",
};
