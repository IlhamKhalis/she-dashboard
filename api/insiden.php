<?php
/**
 * Endpoint JSON untuk Dashboard SHE — Data Kecelakaan.
 *
 * GET  /api/insiden.php?from=2026-01-01&to=2026-12-31
 *      Respons: { meta, rows: [...], exposure: [...] }
 *
 * POST /api/insiden.php   (header: X-Write-Token: <write_token di config.php>)
 *      Body JSON: { tanggal, jam, jenis, kategori, nickname_bus, nama_pengemudi, ... }
 *      Respons 201: { ok: true, id: "INS-0290", row: {...} }
 *
 * Semua agregasi grafik dihitung di browser, jadi endpoint ini cukup
 * mengembalikan baris mentah.
 */
declare(strict_types=1);

$cfgFile = __DIR__ . '/config.php';
if (!is_file($cfgFile)) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'config.php belum dibuat. Salin dari config.sample.php.']);
    exit;
}
$cfg = require $cfgFile;

$origin = (string)($cfg['allowed_origin'] ?? '*');
header('Access-Control-Allow-Origin: ' . $origin);
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Write-Token');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$table = (string)($cfg['table'] ?? 'insiden');
$expTable = (string)($cfg['exposure_table'] ?? 'exposure_bulanan');
if (!preg_match('/^[A-Za-z0-9_]+$/', $table) || !preg_match('/^[A-Za-z0-9_]+$/', $expTable)) {
    http_response_code(500);
    echo json_encode(['error' => 'Nama tabel tidak valid.']);
    exit;
}

/* ---------------- helper ---------------- */
function jsonOut(int $code, array $data): void {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function readJsonBody(): array {
    $raw = file_get_contents('php://input');
    $data = json_decode((string)$raw, true);
    return is_array($data) ? $data : [];
}

function checkToken(array $cfg): void {
    $expected = (string)($cfg['write_token'] ?? '');
    if ($expected === '') {
        jsonOut(503, ['error' => 'Form input belum diaktifkan: isi write_token di api/config.php.']);
    }
    $sent = (string)($_SERVER['HTTP_X_WRITE_TOKEN'] ?? '');
    if ($sent === '' || !hash_equals($expected, $sent)) {
        jsonOut(401, ['error' => 'Token akses salah atau belum diisi. Periksa kolom "Token akses" di form.']);
    }
}

function strField(array $in, string $key, int $max): string {
    $v = trim((string)($in[$key] ?? ''));
    return mb_substr($v, 0, $max);
}

function nullableStr(array $in, string $key, int $max): ?string {
    $v = trim((string)($in[$key] ?? ''));
    return $v === '' ? null : mb_substr($v, 0, $max);
}

/** Bucket masa kerja — sama dengan aturan scripts/build-data.mjs */
function bucketMasaKerja(?int $bulan): string {
    if ($bulan === null || $bulan <= 0) return 'Reling';
    if ($bulan < 3) return '< 3 bulan';
    if ($bulan <= 6) return '> 3 bulan - 6 bulan';
    if ($bulan <= 12) return '> 6 bulan - 1 tahun';
    if ($bulan <= 24) return '> 1 tahun - 2 tahun';
    return '> 2 tahun';
}

function nextId(PDO $pdo, string $table, string $prefix): string {
    $max = 0;
    $like = $prefix . '-%';
    $stmt = $pdo->prepare("SELECT id FROM `{$table}` WHERE id LIKE :p");
    $stmt->execute([':p' => $like]);
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $id) {
        if (preg_match('/^' . preg_quote($prefix, '/') . '-(\d+)$/', (string)$id, $m)) {
            $max = max($max, (int)$m[1]);
        }
    }
    return $prefix . '-' . str_pad((string)($max + 1), 4, '0', STR_PAD_LEFT);
}

$isDate = static fn(string $s): bool => (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', $s);

try {
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
        $cfg['host'], (int)$cfg['port'], $cfg['db']
    );
    $pdo = new PDO($dsn, (string)$cfg['user'], (string)$cfg['pass'], [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);

    /* ==================== POST: tambah data kecelakaan ==================== */
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        checkToken($cfg);
        $in = readJsonBody();
        $errors = [];

        $tanggal = trim((string)($in['tanggal'] ?? ''));
        $d = DateTime::createFromFormat('Y-m-d', $tanggal);
        if (!$isDate($tanggal) || !$d || $d->format('Y-m-d') !== $tanggal) {
            $errors['tanggal'] = 'Tanggal wajib diisi dengan format YYYY-MM-DD.';
        }

        $jam = trim((string)($in['jam'] ?? ''));
        if ($jam === '') {
            $errors['jam'] = 'Jam wajib diisi.';
        } elseif (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $jam)) {
            $errors['jam'] = 'Format jam harus HH:MM (00:00–23:59).';
        }

        $jenis = trim((string)($in['jenis'] ?? ''));
        if (!in_array($jenis, ['Lalu Lintas', 'Non Lalu Lintas'], true)) {
            $errors['jenis'] = 'Jenis harus "Lalu Lintas" atau "Non Lalu Lintas".';
        }

        $kategori = trim((string)($in['kategori'] ?? ''));
        if (!in_array($kategori, ['Ringan', 'Sedang', 'Berat', 'Near Miss'], true)) {
            $errors['kategori'] = 'Kategori harus Ringan, Sedang, Berat, atau Near Miss.';
        }

        $bus = strField($in, 'nickname_bus', 128);
        if ($bus === '') $errors['nickname_bus'] = 'Nama unit/bus wajib diisi.';

        $driver = strField($in, 'nama_pengemudi', 128);
        if ($driver === '') $errors['nama_pengemudi'] = 'Nama driver wajib diisi.';

        $penyebab = strField($in, 'penyebab_umum', 191);
        if ($penyebab === '') $errors['penyebab_umum'] = 'Penyebab wajib dipilih/diisi.';

        $usia = null;
        if (trim((string)($in['usia_driver'] ?? '')) !== '') {
            if (!is_numeric($in['usia_driver']) || (int)$in['usia_driver'] < 15 || (int)$in['usia_driver'] > 80) {
                $errors['usia_driver'] = 'Usia driver harus angka 15–80.';
            } else {
                $usia = (int)$in['usia_driver'];
            }
        }

        $mkBulan = null;
        if (trim((string)($in['masa_kerja_bulan'] ?? '')) !== '') {
            if (!is_numeric($in['masa_kerja_bulan']) || (int)$in['masa_kerja_bulan'] < 0 || (int)$in['masa_kerja_bulan'] > 600) {
                $errors['masa_kerja_bulan'] = 'Masa kerja (bulan) harus angka 0–600.';
            } else {
                $mkBulan = (int)$in['masa_kerja_bulan'];
            }
        }

        $penumpang = null;
        if (trim((string)($in['jumlah_penumpang'] ?? '')) !== '') {
            if (!is_numeric($in['jumlah_penumpang']) || (int)$in['jumlah_penumpang'] < 0 || (int)$in['jumlah_penumpang'] > 500) {
                $errors['jumlah_penumpang'] = 'Jumlah penumpang harus angka 0–500.';
            } else {
                $penumpang = (int)$in['jumlah_penumpang'];
            }
        }

        if ($errors) {
            jsonOut(422, ['error' => 'Data belum lengkap/valid.', 'fields' => $errors]);
        }

        $meninggal = in_array($in['meninggal'] ?? false, [true, 1, '1', 'true', 'on', 'ya'], true) ? 1 : 0;
        $tta = preg_match('/perilaku tidak aman driver/i', $penyebab) ? 1 : 0;

        $data = [
            'tanggal'             => $tanggal,
            'jam'                 => $jam . ':00',
            'jenis'               => $jenis,
            'nickname_bus'        => $bus,
            'nomor_polisi'        => nullableStr($in, 'nomor_polisi', 32),
            'nama_pengemudi'      => $driver,
            'jumlah_penumpang'    => $penumpang,
            'masa_kerja_bulan'    => $mkBulan,
            'masa_kerja'          => bucketMasaKerja($mkBulan),
            'usia_driver'         => $usia,
            'kategori'            => $kategori,
            'lokasi_jenis'        => strField($in, 'lokasi_jenis', 128) ?: 'Tidak diketahui',
            'lokasi'              => strField($in, 'lokasi', 191) ?: 'Tidak diketahui',
            'detail_lokasi'       => nullableStr($in, 'detail_lokasi', 255),
            'kronologi'           => nullableStr($in, 'kronologi', 5000),
            'kerusakan'           => nullableStr($in, 'kerusakan', 255),
            'penyebab_umum'       => $penyebab,
            'perilaku_tidak_aman' => nullableStr($in, 'perilaku_tidak_aman', 500),
            'jenis_kecelakaan'    => strField($in, 'jenis_kecelakaan', 127) ?: 'Tidak diketahui',
            'tta'                 => $tta,
            'meninggal'           => $meninggal,
        ];

        // Hanya masukkan kolom yang benar-benar ada di tabel (kompatibel dengan DB lama
        // yang belum menjalankan api/migrate-input-form.sql).
        $existing = [];
        foreach ($pdo->query("SHOW COLUMNS FROM `{$table}`")->fetchAll(PDO::FETCH_ASSOC) as $c) {
            $existing[$c['Field']] = true;
        }
        $data = array_intersect_key($data, $existing);

        $newId = nextId($pdo, $table, 'INS');
        $cols = array_keys($data);
        $sql = "INSERT INTO `{$table}` (`id`, `" . implode('`, `', $cols) . "`) VALUES (:id, :" . implode(', :', $cols) . ")";
        $params = [':id' => $newId];
        foreach ($data as $k => $v) $params[':' . $k] = $v;
        $pdo->prepare($sql)->execute($params);

        $stmt = $pdo->prepare("SELECT * FROM `{$table}` WHERE id = :id");
        $stmt->execute([':id' => $newId]);
        $row = $stmt->fetch() ?: [];
        if (isset($row['tanggal'])) $row['tanggal'] = substr((string)$row['tanggal'], 0, 10);
        if (isset($row['jam']))     $row['jam']     = substr((string)$row['jam'], 0, 5);
        unset($row['created_at'], $row['updated_at']);
        jsonOut(201, ['ok' => true, 'id' => $newId, 'row' => $row]);
    }

    /* ==================== GET: daftar data ==================== */
    $from = isset($_GET['from']) ? trim((string)$_GET['from']) : '';
    $to   = isset($_GET['to'])   ? trim((string)$_GET['to'])   : '';

    $where  = [];
    $params = [];
    if ($from !== '' && $isDate($from)) { $where[] = 'tanggal >= :from'; $params[':from'] = $from; }
    if ($to !== ''   && $isDate($to))   { $where[] = 'tanggal <= :to';   $params[':to']   = $to; }

    $sql = "SELECT * FROM `{$table}`"
         . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
         . ' ORDER BY tanggal ASC, jam ASC';

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    $numeric = ['masa_kerja_bulan', 'usia_driver', 'masa_kerja_tahun', 'jumlah_pelanggaran', 'tta', 'meninggal', 'korban_luka', 'estimasi_kerugian_juta', 'jumlah_penumpang'];
    foreach ($rows as &$row) {
        foreach ($numeric as $col) {
            if (array_key_exists($col, $row) && $row[$col] !== null) $row[$col] = (float)$row[$col];
        }
        if (isset($row['tta'])) $row['tta'] = ((int)$row['tta']) ? 1 : 0;
        if (isset($row['meninggal'])) $row['meninggal'] = ((int)$row['meninggal']) ? 1 : 0;
        if (isset($row['tanggal'])) $row['tanggal'] = substr((string)$row['tanggal'], 0, 10);
    }
    unset($row);

    $exposure = [];
    try {
        $exposure = $pdo->query("SELECT bulan, km, korban_meninggal, perjalanan FROM `{$expTable}` ORDER BY bulan ASC")
                        ->fetchAll();
        foreach ($exposure as &$e) {
            $e['km'] = (float)$e['km'];
            $e['korban_meninggal'] = (int)$e['korban_meninggal'];
            $e['perjalanan'] = (int)$e['perjalanan'];
        }
        unset($e);
    } catch (Throwable $e) {
        $exposure = []; // tabel eksposur belum ada -> AR/SI tidak bisa dihitung
    }

    echo json_encode([
        'meta' => [
            'sumber'     => 'MySQL: ' . $cfg['db'] . '.' . $table,
            'diperbarui' => gmdate('c'),
            'jumlah'     => count($rows),
        ],
        'rows'     => $rows,
        'exposure' => $exposure,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'error'   => 'Gagal memproses data',
        'detail'  => $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
}
