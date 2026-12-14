<?php
/*
 * Web Technology Project - Apps dashboard
 * Nayi app add karni ho to neeche $apps list mein ek aur item jor dein.
 *   name  : app ka naam
 *   desc  : chhota sa taaruf
 *   url   : app ka link (is site par ho to "/folder/" ya "file.php", warna poora https:// link)
 *   color : card ka rang (hex)
 *   icon  : 'sheet', 'doc', ya 'app' (koi bhi aur)
 */
$apps = [
    [
        'name'  => 'WebXcel',
        'desc'  => 'Spreadsheets in the browser: formulas, sheets and data.',
        'url'   => 'webxcel.php',
        'color' => '#1f9d55',
        'icon'  => 'sheet',
    ],
    [
        'name'  => 'WordOra',
        'desc'  => 'Write documents with a Word-style ribbon, tables and exports.',
        'url'   => '/wordora/',
        'color' => '#2b6cd4',
        'icon'  => 'doc',
    ],
];

function icon_svg($type) {
    switch ($type) {
        case 'sheet':
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>';
        case 'doc':
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6M9 9h2"/></svg>';
        default:
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';
    }
}
function e($s) { return htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); }
?><!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>WebXcel – Online Spreadsheets &amp; Apps Dashboard | Web Technology Project</title>
<meta name="description" content="WebXcel: free online spreadsheets in your browser with formulas, templates and charts. Open WebXcel and WordOra (online documents) from one apps dashboard by Web Technology Project.">
<meta name="keywords" content="WebXcel, Web Xcel, webxcel online, online spreadsheet, excel online, WordOra, Web Technology Project">
<meta name="robots" content="index, follow">
<meta name="application-name" content="WebXcel">
<link rel="canonical" href="https://webxcel.runasp.net/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="WebXcel">
<meta property="og:title" content="WebXcel – Online Spreadsheets &amp; Apps Dashboard">
<meta property="og:description" content="Free online spreadsheets (WebXcel) and documents (WordOra) in one apps dashboard.">
<meta property="og:url" content="https://webxcel.runasp.net/">
<meta name="twitter:card" content="summary">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","@id":"https://webxcel.runasp.net/#website","name":"WebXcel","alternateName":["Web Xcel","WebXcel Apps","Web Technology Project"],"url":"https://webxcel.runasp.net/"},{"@type":"SoftwareApplication","name":"WebXcel","applicationCategory":"BusinessApplication","operatingSystem":"Web browser","url":"https://webxcel.runasp.net/webxcel.php","description":"Online spreadsheets with formulas, templates and charts.","offers":{"@type":"Offer","price":"0","priceCurrency":"USD"}},{"@type":"SoftwareApplication","name":"WordOra","applicationCategory":"BusinessApplication","operatingSystem":"Web browser","url":"https://webxcel.runasp.net/wordora/","description":"Online document editor with a Word-style ribbon, tables and exports.","offers":{"@type":"Offer","price":"0","priceCurrency":"USD"}}]}</script>
<meta name="theme-color" content="#0d1424">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><rect width='24' height='24' rx='6' fill='%233b82f6'/><path d='M7 7h4v4H7zM13 7h4v4h-4zM7 13h4v4H7zM13 13h4v4h-4z' fill='white'/></svg>">
<style>
  :root{
    --bg:#0b1120; --panel:#121a2e; --panel2:#17213a; --line:#24304d;
    --text:#e7ecf6; --muted:#8c99b5; --accent:#3b82f6;
  }
  body.light{
    --bg:#f3f5fa; --panel:#ffffff; --panel2:#f7f9fc; --line:#e2e7f0;
    --text:#152033; --muted:#5d6a82;
  }
  *{box-sizing:border-box}
  html,body{margin:0;min-height:100%}
  body{
    font-family:"Segoe UI",system-ui,-apple-system,Roboto,"Helvetica Neue",Arial,sans-serif;
    background:var(--bg); color:var(--text);
    background-image:radial-gradient(1200px 500px at 10% -10%, rgba(59,130,246,.16), transparent 60%),
                     radial-gradient(900px 400px at 100% 0%, rgba(31,157,85,.12), transparent 60%);
    background-attachment:fixed; transition:background-color .2s,color .2s;
  }
  header{
    display:flex;align-items:center;justify-content:space-between;gap:16px;
    max-width:1100px;margin:0 auto;padding:22px 24px;
  }
  .brand{display:flex;align-items:center;gap:12px;font-weight:700;letter-spacing:.2px}
  .logo{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;
        background:linear-gradient(135deg,#3b82f6,#1f9d55);color:#fff;font-size:15px;font-weight:800}
  .brand small{display:block;font-weight:500;color:var(--muted);font-size:12px;margin-top:1px}
  .tools{display:flex;align-items:center;gap:10px}
  .icon-btn{width:38px;height:38px;border-radius:10px;border:1px solid var(--line);background:var(--panel);
            color:var(--text);display:grid;place-items:center;cursor:pointer}
  .icon-btn svg{width:18px;height:18px}
  main{max-width:1100px;margin:0 auto;padding:8px 24px 60px}
  .hero .greet{margin:18px 0 0;font-weight:600;color:var(--muted)}
  .hero h1{font-size:30px;margin:4px 0 6px;font-weight:700}
  .hero p{margin:0;color:var(--muted)}
  .bar{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:28px 0 18px;flex-wrap:wrap}
  .search{flex:1;max-width:380px;display:flex;align-items:center;gap:10px;padding:0 14px;height:44px;
          border:1px solid var(--line);border-radius:12px;background:var(--panel)}
  .search svg{width:18px;height:18px;color:var(--muted);flex:none}
  .search input{flex:1;border:0;outline:0;background:transparent;color:var(--text);font-size:15px}
  .count{color:var(--muted);font-size:14px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:18px}
  .card{
    position:relative;display:flex;flex-direction:column;gap:16px;padding:22px;border-radius:16px;
    background:var(--panel);border:1px solid var(--line);text-decoration:none;color:inherit;
    transition:transform .15s ease, border-color .15s ease, box-shadow .15s ease;
  }
  .card:hover,.card:focus-visible{transform:translateY(-3px);border-color:var(--c);
    box-shadow:0 14px 34px -14px var(--c);outline:none}
  .app-icon{width:56px;height:56px;border-radius:15px;display:grid;place-items:center;color:#fff;
            background:linear-gradient(145deg,var(--c),color-mix(in srgb,var(--c) 60%,#000))}
  .app-icon svg{width:28px;height:28px}
  .card h2{margin:0;font-size:19px}
  .card p{margin:4px 0 0;color:var(--muted);font-size:14px;line-height:1.5}
  .open{margin-top:auto;display:flex;align-items:center;justify-content:space-between;
        padding-top:14px;border-top:1px solid var(--line);font-size:14px;font-weight:600;color:var(--c)}
  .open svg{width:18px;height:18px;transition:transform .15s}
  .card:hover .open svg{transform:translateX(3px)}
  .empty{display:none;padding:40px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:16px}
  footer{max-width:1100px;margin:0 auto;padding:0 24px 30px;color:var(--muted);font-size:13px}
  @media (max-width:560px){.hero h1{font-size:24px}.search{max-width:none}}
</style>
</head>
<body>
<header>
  <div class="brand">
    <div class="logo">WT</div>
    <div>Web Technology Project<small>Apps</small></div>
  </div>
  <div class="tools">
    <button class="icon-btn" id="theme" title="Light / dark" aria-label="Switch light or dark theme">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
    </button>
  </div>
</header>

<main>
  <section class="hero">
    <p class="greet" id="greet">Welcome</p>
    <h1>WebXcel &amp; WordOra</h1>
    <p>Web Technology Project apps: online spreadsheets with WebXcel and documents with WordOra. Choose an app to open it.</p>
  </section>

  <div class="bar">
    <label class="search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="q" type="search" placeholder="Search apps" autocomplete="off">
    </label>
    <span class="count" id="count"><?= count($apps) ?> apps</span>
  </div>

  <div class="grid" id="grid">
  <?php foreach ($apps as $app): ?>
    <a class="card" href="<?= e($app['url']) ?>" style="--c:<?= e($app['color']) ?>" data-name="<?= e(strtolower($app['name'] . ' ' . $app['desc'])) ?>">
      <div class="app-icon"><?= icon_svg($app['icon'] ?? 'app') ?></div>
      <div>
        <h2><?= e($app['name']) ?></h2>
        <p><?= e($app['desc']) ?></p>
      </div>
      <div class="open">Open <?= e($app['name']) ?>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
      </div>
    </a>
  <?php endforeach; ?>
  </div>
  <div class="empty" id="empty">No app matches your search.</div>
</main>

<footer>&copy; <?= date('Y') ?> Web Technology Project</footer>

<script>
  (function () {
    var h = new Date().getHours();
    document.getElementById('greet').textContent =
      h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';

    var body = document.body, key = 'rt-apps-theme';
    try { if (localStorage.getItem(key) === 'light') body.classList.add('light'); } catch (e) {}
    document.getElementById('theme').onclick = function () {
      body.classList.toggle('light');
      try { localStorage.setItem(key, body.classList.contains('light') ? 'light' : 'dark'); } catch (e) {}
    };

    var q = document.getElementById('q'), cards = document.querySelectorAll('.card'),
        count = document.getElementById('count'), empty = document.getElementById('empty');
    q.addEventListener('input', function () {
      var t = q.value.trim().toLowerCase(), n = 0;
      cards.forEach(function (c) {
        var show = !t || c.dataset.name.indexOf(t) > -1;
        c.style.display = show ? '' : 'none'; if (show) n++;
      });
      count.textContent = n + (n === 1 ? ' app' : ' apps');
      empty.style.display = n ? 'none' : 'block';
    });
  })();
</script>
</body>
</html>
