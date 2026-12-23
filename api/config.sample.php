<?php
// Salin file ini menjadi config.php lalu isi kredensial MySQL Anda.
// config.php jangan di-commit ke Git (sudah ada di .gitignore).

return [
    'host'           => 'localhost',
    'port'           => 3306,
    'db'             => 'she',
    'user'           => 'she_user',
    'pass'           => 'GANTI_PASSWORD',

    'table'             => 'insiden',
    'exposure_table'    => 'exposure_bulanan',
    'pelanggaran_table' => 'pelanggaran',

    // Domain website Anda. Pakai '*' hanya untuk uji coba lokal.
    'allowed_origin' => 'https://USERNAME.github.io',

    // Token untuk form input (POST). Isi string acak panjang, lalu masukkan token yang sama
    // di halaman input.html (kolom "Token akses"). Kosongkan = form input dinonaktifkan.
    'write_token' => 'GANTI_TOKEN_ACAK_PANJANG',
];
