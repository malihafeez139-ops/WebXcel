<?php
declare(strict_types=1);

$CFG = require __DIR__ . '/../config.php';

session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax']);
if (session_status() === PHP_SESSION_NONE) session_start();

function db(): PDO {
    static $pdo = null;
    global $CFG;
    if (!$pdo) {
        $pdo = new PDO(
            "mysql:host={$CFG['db_host']};dbname={$CFG['db_name']};charset=utf8mb4",
            $CFG['db_user'], $CFG['db_pass'],
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
        );
        migrate($pdo);
    }
    return $pdo;
}

/** Adds the premium/admin columns + tables to databases created from the first schema.sql, and seeds the admin account. */
function migrate(PDO $pdo): void {
    if (!empty($_SESSION['migrated_v2'])) return;
    $has = $pdo->query("SHOW COLUMNS FROM users LIKE 'is_admin'")->fetch();
    if (!$has) {
        $pdo->exec("ALTER TABLE users ADD COLUMN is_admin TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN plan VARCHAR(10) NOT NULL DEFAULT 'free', ADD COLUMN premium_until DATE NULL");
    }
    $pdo->exec("CREATE TABLE IF NOT EXISTS upgrade_requests (
        id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, note VARCHAR(300) NOT NULL DEFAULT '',
        status VARCHAR(12) NOT NULL DEFAULT 'pending', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, resolved_at TIMESTAMP NULL,
        INDEX (status), INDEX (user_id)) ENGINE=InnoDB");
    $q = $pdo->prepare('SELECT id FROM users WHERE email = ?'); $q->execute([$CFG['admin_email']]);
    if (!$q->fetch()) {
        $pdo->prepare("INSERT INTO users (name, email, password_hash, is_admin, plan) VALUES ('Administrator', ?, ?, 1, 'premium')")
            ->execute([$CFG['admin_email'], password_hash($CFG['admin_password'], PASSWORD_DEFAULT)]);
    }
    $_SESSION['migrated_v2'] = 1;
}

function is_premium(?array $u): bool {
    if (!$u || !empty($u['is_guest'])) return false;
    if (!empty($u['is_admin'])) return true;
    if (($u['plan'] ?? 'free') !== 'premium') return false;
    return empty($u['premium_until']) || $u['premium_until'] >= date('Y-m-d');
}

function need_premium(): array {
    $u = current_user();
    if (!$u) out(['error' => 'Please sign in'], 401);
    if (!is_premium($u)) out(['error' => 'This is a Premium feature. Upgrade your plan to use it.', 'premium_required' => true], 402);
    return $u;
}

function need_admin(): array {
    $u = current_user();
    if (!$u) out(['error' => 'Please sign in'], 401);
    if (empty($u['is_admin'])) out(['error' => 'Administrators only'], 403);
    return $u;
}

function out($data, int $code = 200): never {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function uid(): ?int { return isset($_SESSION['uid']) ? (int)$_SESSION['uid'] : null; }

function need_login(): int {
    $u = uid();
    if (!$u) out(['error' => 'Please sign in'], 401);
    return $u;
}

function csrf(): string {
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
    return $_SESSION['csrf'];
}

function check_csrf(): void {
    $h = $_SERVER['HTTP_X_CSRF'] ?? '';
    if (!hash_equals(csrf(), $h)) out(['error' => 'Security token expired - reload the page'], 403);
}

function body(): array {
    $j = json_decode(file_get_contents('php://input') ?: '', true);
    return is_array($j) ? $j : [];
}

function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }

function current_user(): ?array {
    $u = uid();
    if (!$u) return null;
    $q = db()->prepare('SELECT id, name, email, is_guest, is_admin, plan, premium_until FROM users WHERE id = ?');
    $q->execute([$u]);
    $r = $q->fetch();
    if (!$r) return null;
    $r['premium'] = is_premium($r) ? 1 : 0;
    return $r;
}

/** Role of a user on a workbook: owner | editor | viewer | null */
function role_of(int $bid, ?int $u): ?string {
    $q = db()->prepare('SELECT owner_id FROM workbooks WHERE id = ?');
    $q->execute([$bid]);
    $w = $q->fetch();
    if (!$w) return null;
    if ($u && (int)$w['owner_id'] === $u) return 'owner';
    if ($u) {
        $s = db()->prepare('SELECT role FROM shares WHERE workbook_id = ? AND user_id = ?');
        $s->execute([$bid, $u]);
        $r = $s->fetch();
        if ($r) return $r['role'];
    }
    return null;
}

function json_for_html($data): string {
    return json_encode($data, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
}
