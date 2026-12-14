<?php
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/head.php';
$u = current_user();
if (!$u) { header('Location: login.php'); exit; }
page_head('WebXcel – My spreadsheets');
?>
<body>
<style>/* Navbar: theme, admin & account buttons on the top right */ .dash-top .icon-btn{margin-left:auto}</style>
<div class="dash" id="app"></div>
<input type="file" id="imp" accept=".csv,.tsv,.xlsx,.xls,.json" hidden>
<script src="assets/js/icons.js"></script><script src="assets/js/ui.js"></script>
<script src="assets/js/engine.js"></script><script src="assets/js/model.js"></script><script src="assets/js/templates.js"></script>
<script src="assets/js/plan.js"></script><script src="assets/js/dashboard.js"></script>
<script>WX.csrf=<?= json_for_html(csrf()) ?>;WX.dashboard(<?= json_for_html(['id'=>(int)$u['id'],'name'=>$u['name'],'email'=>$u['email'],'guest'=>(int)$u['is_guest'],'premium'=>(int)$u['premium'],'is_admin'=>(int)$u['is_admin']]) ?>);</script>
</body></html>
