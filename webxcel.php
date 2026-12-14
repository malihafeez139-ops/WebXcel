<?php require __DIR__ . '/includes/bootstrap.php'; header('Location: ' . (uid() ? 'dashboard.php' : 'login.php')); exit;
