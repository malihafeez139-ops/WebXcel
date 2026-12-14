<?php
require __DIR__ . '/../includes/bootstrap.php';
need_admin(); check_csrf();
$a = $_GET['action'] ?? ''; $in = body(); $pdo = db();
switch ($a) {
    case 'overview':
        $n = fn($sql) => (int)$pdo->query($sql)->fetchColumn();
        out(['users' => $n("SELECT COUNT(*) FROM users WHERE is_guest=0"), 'guests' => $n("SELECT COUNT(*) FROM users WHERE is_guest=1"),
             'premium' => $n("SELECT COUNT(*) FROM users WHERE plan='premium' AND is_guest=0 AND (premium_until IS NULL OR premium_until >= CURDATE())"),
             'books' => $n("SELECT COUNT(*) FROM workbooks WHERE trashed=0"), 'scrapes' => $n("SELECT COUNT(*) FROM scrape_log"),
             'pending' => $n("SELECT COUNT(*) FROM upgrade_requests WHERE status='pending'")]);
    case 'users':
        $q = $pdo->query("SELECT u.id, u.name, u.email, u.is_guest, u.is_admin, u.plan, u.premium_until, u.created_at,
              (SELECT COUNT(*) FROM workbooks w WHERE w.owner_id=u.id AND w.trashed=0) AS books,
              (SELECT COUNT(*) FROM upgrade_requests r WHERE r.user_id=u.id AND r.status='pending') AS pending
              FROM users u WHERE u.is_guest = 0 ORDER BY pending DESC, u.created_at DESC LIMIT 500");
        out(['users' => $q->fetchAll()]);
    case 'set_plan':
        $id = (int)($in['id'] ?? 0); $plan = ($in['plan'] ?? '') === 'premium' ? 'premium' : 'free';
        $days = (int)($in['days'] ?? 0); $until = ($plan === 'premium' && $days > 0) ? date('Y-m-d', strtotime("+$days days")) : null;
        $pdo->prepare('UPDATE users SET plan = ?, premium_until = ? WHERE id = ? AND is_guest = 0')->execute([$plan, $until, $id]);
        $pdo->prepare("UPDATE upgrade_requests SET status = ?, resolved_at = NOW() WHERE user_id = ? AND status = 'pending'")->execute([$plan === 'premium' ? 'approved' : 'declined', $id]);
        out(['ok' => true]);
    case 'set_admin':
        $id = (int)($in['id'] ?? 0); if ($id === uid()) out(['error' => 'You cannot change your own admin status'], 422);
        $pdo->prepare('UPDATE users SET is_admin = ? WHERE id = ? AND is_guest = 0')->execute([!empty($in['admin']) ? 1 : 0, $id]);
        out(['ok' => true]);
    case 'delete_user':
        $id = (int)($in['id'] ?? 0); if ($id === uid()) out(['error' => 'You cannot delete yourself'], 422);
        $pdo->prepare('DELETE FROM users WHERE id = ? AND is_admin = 0')->execute([$id]);
        out(['ok' => true]);
    case 'decline':
        $pdo->prepare("UPDATE upgrade_requests SET status='declined', resolved_at=NOW() WHERE user_id = ? AND status='pending'")->execute([(int)($in['id'] ?? 0)]);
        out(['ok' => true]);
    default: out(['error' => 'Unknown action'], 404);
}
