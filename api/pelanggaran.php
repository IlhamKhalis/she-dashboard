<?php
/**
 * Endpoint JSON untuk Dashboard Pelanggaran (SHE) — data Control Room.
 *
 * GET  /api/pelanggaran.php?from=2026-01-01&to=2026-12-31
 *      Respons: { meta, rows: [...] }
 *
 * POST /api/pelanggaran.php   (header: X-Write-Token: <write_token di config.php>)
 *      Body JSON: { tanggal, jam, nama_driver, grup_unit, nickname_bus,
 *                   jenis_pelanggaran, klasifikasi, shift, lokasi, tindakan, respon, keterangan }
 *      Respons 201: { ok: true, id: "PLG-1716", row: {...} }
 *
 * Hanya baris berklasifikasi "Pelanggaran" yang dihitung di Dashboard Pelanggaran;
 * "Bukan Pelanggaran" (insiden) tetap disimpan terpisah.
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

$table = (string)($cfg['pelanggaran_table'] ?? 'pelanggaran');
if (!preg_match('/^[A-Za-z0-9_]+$/', $table)) {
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

/** Daftar JENIS KEJADIAN yang BUKAN pelanggaran — sama dengan scripts/build-pelanggaran.mjs */
function bukanPelanggaranList(): array {
    return [
        'insiden minor', 'trouble', 'kaca pecah', 'accident', 'barang hilang',
        'laporan dari crew', 'pelemparan batu', 'laporan pihak ketiga',
        'posisi tidak nyaman', 'lainnya', 'berhenti lama', 'dms/dc error',
        'pertikaian', 'cekcok / adu mulut', 'tidak diketahui', 'crew sakit',
        'terkena lemparan', 'terkena kendaraan lain', 'snack hilang',
        'indikasi paket gelap', 'penumpang meninggal',
    ];
}

function klasifikasiDari(string $detail): string {
    return in_array(mb_strtolower(trim($detail)), bukanPelanggaranList(), true) ? 'Bukan Pelanggaran' : 'Pelanggaran';
}

/** Kategori olahan dari JENIS KEJADIAN detail — sama dengan scripts/build-pelanggaran.mjs */
function kategoriKejadian(string $detail): string {
    $s = mb_strtolower($detail);
    if (preg_match('/kamera/', $s)) return 'Kamera / DMS';
    if (preg_match('/menggunakan hp|bermain hp|menelepon|merokok|menguap|mata terpejam|mengantuk|seragam|posisi tidak nyaman/', $s)) return 'Perilaku Driver';
    if (preg_match('/membahayakan|perlambatan|bahu jalan|lampu merah|headway|forward collision/', $s)) return 'Cara Berkendara';
    if (preg_match('/accident|incident|insiden minor|trouble|kaca pecah|pelemparan|barang hilang|laporan/', $s)) return 'Insiden / Kecelakaan';
    return 'Lainnya';
}

function shiftDariJam(string $jam): string {
    $h = (int)substr($jam, 0, 2);
    return ($h >= 6 && $h < 18) ? 'Siang' : 'Malam';
}

function nextId(PDO $pdo, string $table, string $prefix): string {
    $max = 0;
    $stmt = $pdo->prepare("SELECT id FROM `{$table}` WHERE id LIKE :p");
    $stmt->execute([':p' => $prefix . '-%']);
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

    /* ==================== POST: tambah catatan Control Room ==================== */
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

        $detail = strField($in, 'jenis_pelanggaran', 191);
        if ($detail === '') $errors['jenis_pelanggaran'] = 'Jenis kejadian wajib diisi.';

        $klas = trim((string)($in['klasifikasi'] ?? ''));
        if (!in_array($klas, ['Pelanggaran', 'Bukan Pelanggaran'], true)) {
            $klas = $detail !== '' ? klasifikasiDari($detail) : 'Pelanggaran';
        }

        $shift = trim((string)($in['shift'] ?? ''));
        if (!in_array($shift, ['Siang', 'Malam'], true)) {
            $shift = $jam !== '' ? shiftDariJam($jam) : 'Malam';
        }

        if ($errors) {
            jsonOut(422, ['error' => 'Data belum lengkap/valid.', 'fields' => $errors]);
        }

        $driver = strField($in, 'nama_driver', 128);
        if ($driver === '') $driver = 'Tidak diketahui';

        $data = [
            'tanggal'           => $tanggal,
            'jam'               => $jam . ':00',
            'nama_driver'       => $driver,
            'grup_unit'         => nullableStr($in, 'grup_unit', 128),
            'nickname_bus'      => nullableStr($in, 'nickname_bus', 128),
            'jenis_pelanggaran' => $detail,
            'jenis_kejadian'    => kategoriKejadian($detail),
            'klasifikasi'       => $klas,
            'shift'             => $shift,
            'lokasi'            => nullableStr($in, 'lokasi', 500),
            'tindakan'          => nullableStr($in, 'tindakan', 191),
            'respon'            => nullableStr($in, 'respon', 2000),
            'keterangan'        => nullableStr($in, 'keterangan', 2000),
        ];

        $existing = [];
        foreach ($pdo->query("SHOW COLUMNS FROM `{$table}`")->fetchAll(PDO::FETCH_ASSOC) as $c) {
            $existing[$c['Field']] = true;
        }
        $data = array_intersect_key($data, $existing);

        $newId = nextId($pdo, $table, 'PLG');
        $cols = array_keys($data);
        $sql = "INSERT INTO `{$table}` (`id`, `" . implode('`, `', $cols) . "`) VALUES (:id, :" . implode(', :', $cols) . ")";
        $params = [':id' => $newId];
        foreach ($data as $k => $v) $params[':' . $k] = $v;
        $pdo->prepare($sql)->execute($params);

        $stmt = $pdo->prepare(
            "SELECT id, tanggal, jam, nama_driver, grup_unit, nickname_bus,
                    jenis_pelanggaran, jenis_kejadian, klasifikasi, shift, lokasi, tindakan, respon, keterangan
             FROM `{$table}` WHERE id = :id"
        );
        $stmt->execute([':id' => $newId]);
        $row = $stmt->fetch() ?: [];
        if (isset($row['tanggal'])) $row['tanggal'] = substr((string)$row['tanggal'], 0, 10);
        if (isset($row['jam']))     $row['jam']     = substr((string)$row['jam'], 0, 5);
        jsonOut(201, ['ok' => true, 'id' => $newId, 'row' => $row]);
    }

    /* ==================== GET: daftar data ==================== */
    $from = isset($_GET['from']) ? trim((string)$_GET['from']) : '';
    $to   = isset($_GET['to'])   ? trim((string)$_GET['to'])   : '';

    $where  = [];
    $params = [];
    if ($from !== '' && $isDate($from)) { $where[] = 'tanggal >= :from'; $params[':from'] = $from; }
    if ($to !== ''   && $isDate($to))   { $where[] = 'tanggal <= :to';   $params[':to']   = $to; }

    $sql = "SELECT id, tanggal, jam, nama_driver, grup_unit, nickname_bus,
                   jenis_pelanggaran, jenis_kejadian, klasifikasi, shift, lokasi, tindakan, respon, keterangan
            FROM `{$table}`"
         . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
         . ' ORDER BY tanggal ASC, jam ASC';

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    foreach ($rows as &$row) {
        if (isset($row['tanggal'])) $row['tanggal'] = substr((string)$row['tanggal'], 0, 10);
        if (isset($row['jam']))     $row['jam']     = substr((string)$row['jam'], 0, 5);
    }
    unset($row);

    echo json_encode([
        'meta' => [
            'sumber'     => 'MySQL: ' . $cfg['db'] . '.' . $table,
            'diperbarui' => gmdate('c'),
            'jumlah'     => count($rows),
        ],
        'rows' => $rows,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'error'  => 'Gagal memproses data',
        'detail' => $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
}
