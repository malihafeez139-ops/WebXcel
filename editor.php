<?php
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/head.php';
$id    = (int)($_GET['id'] ?? 0);
$token = preg_replace('/[^a-f0-9]/i', '', (string)($_GET['t'] ?? ''));
$u     = uid();
$pdo   = db();
$w = null; $role = null;
if ($token !== '') {
    $q = $pdo->prepare('SELECT * FROM workbooks WHERE link_token = ? AND link_role IS NOT NULL AND trashed = 0');
    $q->execute([$token]); $w = $q->fetch();
    if ($w) { $role = 'viewer'; $id = (int)$w['id']; if ($u && ($r = role_of($id, $u))) { $role = $r; $token = ''; } }
} elseif ($id && $u) {
    $q = $pdo->prepare('SELECT * FROM workbooks WHERE id = ? AND trashed = 0');
    $q->execute([$id]); $w = $q->fetch();
    if ($w) $role = role_of($id, $u);
} elseif (!$u) { header('Location: login.php'); exit; }
if (!$w || !$role) { http_response_code(404); page_head('Not found'); echo '<body style="font-family:Inter,sans-serif;display:grid;place-items:center;height:100vh;text-align:center"><div><h1>Spreadsheet not found</h1><p>It may have been deleted, or you do not have access.</p><a href="dashboard.php">Back to dashboard</a></div></body></html>'; exit; }
$user = current_user() ?: ['id' => 0, 'name' => 'Viewer', 'email' => '', 'is_guest' => 1];
$opsLast = -1; try { if (is_file(__DIR__ . '/.wx_ops_v1')) $opsLast = (int)$pdo->query('SELECT COALESCE(MAX(id),0) FROM wb_ops WHERE workbook_id = ' . (int)$id)->fetchColumn(); } catch (Throwable $e) { $opsLast = -1; }
$boot = ['id' => $id, 'token' => $token ?: null, 'role' => $role, 'title' => $w['title'], 'rev' => (int)$w['rev'], 'csrf' => csrf(), 'user' => $user, 'data' => json_decode($w['data'], true) ?: new stdClass, 'opsLast' => $opsLast];
page_head($w['title'] . ' – WebXcel');
?>
<body class="editor-body">
<div id="app"><noscript>WebXcel needs JavaScript.</noscript></div>
<?php foreach (['icons','engine','ui','funcs','model','grid','charts','editor','commands','dialogs','dialogs2','plan','premium','live'] as $s): ?>
<script src="assets/js/<?= $s ?>.js?v=<?= @filemtime(__DIR__ . '/assets/js/' . $s . '.js') ?>"></script>
<?php endforeach; ?>
<script>window.editor = new WX.Editor(<?= json_for_html($boot) ?>);
<?php $do = in_array($_GET['do'] ?? '', ['scrape','pivot','importfile'], true) ? $_GET['do'] : ''; if ($do): ?>setTimeout(function(){window.editor.cmd(<?= json_for_html($do) ?>)},600);<?php endif; ?></script>
</body></html>
