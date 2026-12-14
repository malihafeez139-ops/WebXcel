<?php
require __DIR__ . '/../includes/bootstrap.php';

$a  = $_GET['action'] ?? '';
$in = body();
check_csrf();

switch ($a) {
    case 'me':
        out(['user' => current_user(), 'csrf' => csrf()]);

    case 'register':
        $name  = trim((string)($in['name'] ?? ''));
        $email = strtolower(trim((string)($in['email'] ?? '')));
        $pass  = (string)($in['password'] ?? '');
        if ($name === '' || mb_strlen($name) > 80)        out(['error' => 'Please enter your name'], 422);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL))   out(['error' => 'Enter a valid e-mail address'], 422);
        if (strlen($pass) < 8)                            out(['error' => 'Password must be at least 8 characters'], 422);
        $q = db()->prepare('SELECT id FROM users WHERE email = ?');
        $q->execute([$email]);
        if ($q->fetch()) out(['error' => 'That e-mail is already registered'], 409);
        $q = db()->prepare('INSERT INTO users (name, email, password_hash) VALUES (?,?,?)');
        $q->execute([$name, $email, password_hash($pass, PASSWORD_DEFAULT)]);
        session_regenerate_id(true);
        $_SESSION['uid'] = (int)db()->lastInsertId();
        out(['ok' => true, 'csrf' => csrf()]);

    case 'login':
        $_SESSION['fails'] = $_SESSION['fails'] ?? 0;
        if ($_SESSION['fails'] >= 8) out(['error' => 'Too many attempts. Please wait a few minutes.'], 429);
        $email = strtolower(trim((string)($in['email'] ?? '')));
        $q = db()->prepare('SELECT id, password_hash FROM users WHERE email = ? AND is_guest = 0');
        $q->execute([$email]);
        $u = $q->fetch();
        if (!$u || !password_verify((string)($in['password'] ?? ''), $u['password_hash'])) {
            $_SESSION['fails']++;
            out(['error' => 'Wrong e-mail or password'], 401);
        }
        session_regenerate_id(true);
        $_SESSION['uid'] = (int)$u['id'];
        $_SESSION['fails'] = 0;
        out(['ok' => true, 'csrf' => csrf()]);

    case 'guest':
        $n = 'Guest ' . random_int(100, 999);
        $q = db()->prepare('INSERT INTO users (name, email, password_hash, is_guest) VALUES (?,?,NULL,1)');
        $q->execute([$n, 'guest_' . bin2hex(random_bytes(6)) . '@guest.local']);
        session_regenerate_id(true);
        $_SESSION['uid'] = (int)db()->lastInsertId();
        out(['ok' => true, 'csrf' => csrf()]);

    case 'request_premium':
        $me = need_login();
        $q = db()->prepare("SELECT id FROM upgrade_requests WHERE user_id = ? AND status = 'pending'");
        $q->execute([$me]);
        if ($q->fetch()) out(['ok' => true, 'already' => true]);
        db()->prepare('INSERT INTO upgrade_requests (user_id, note) VALUES (?, ?)')->execute([$me, mb_substr(trim((string)($in['note'] ?? '')), 0, 300)]);
        out(['ok' => true]);

    case 'logout':
        $_SESSION = [];
        session_destroy();
        out(['ok' => true]);

    default:
        out(['error' => 'Unknown action'], 404);
}
