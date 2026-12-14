<?php
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/head.php';
$u = current_user();
if (!$u) { header('Location: login.php'); exit; }
if (!$u['is_admin']) { http_response_code(403); page_head('Admin only'); echo '<body style="font-family:Inter,sans-serif;display:grid;place-items:center;height:100vh;text-align:center"><div><h1>Administrators only</h1><p>You do not have access to this page.</p><a href="dashboard.php">Back to dashboard</a></div></body></html>'; exit; }
page_head('WebXcel – Admin');
?>
<body>
<div class="adm" id="app"></div>
<script src="assets/js/icons.js"></script><script src="assets/js/ui.js"></script><script src="assets/js/admin.js"></script>
<script>WX.csrf=<?= json_for_html(csrf()) ?>;WX.admin(<?= json_for_html(['id'=>(int)$u['id'],'name'=>$u['name']]) ?>);</script>
</body></html>
