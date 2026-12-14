<?php
/** Shared <head>: usage  page_head('Title') */
function page_head(string $title): void { ?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#217346">
<title><?= h($title) ?></title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23217346'/%3E%3Cpath d='M9 9l14 14M23 9L9 23' stroke='white' stroke-width='3.4' stroke-linecap='round'/%3E%3C/svg%3E">
<link rel="stylesheet" href="assets/css/app.css?v=<?= @filemtime(__DIR__ . '/../assets/css/app.css') ?>">
<script>try{var p=JSON.parse(localStorage.getItem('wx_prefs')||'{}');var m=p.mode||'light';if(m==='auto')m=matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light';document.documentElement.dataset.mode=m;}catch(e){}</script>
</head>
<?php }
