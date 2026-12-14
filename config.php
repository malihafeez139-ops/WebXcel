<?php
// WebXcel configuration. Real values come from a .env file next to this one
// (copy .env.example to .env). Never commit .env.
$env = [];
$envFile = __DIR__ . '/.env';
if (is_file($envFile)) {
    foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || strpos($line, '=') === false) continue;
        [$k, $v] = array_map('trim', explode('=', $line, 2));
        $env[$k] = trim($v, "\"'");
    }
}
$e = fn($k, $d = '') => $env[$k] ?? (getenv($k) !== false ? getenv($k) : $d);

return [
    'db_host' => $e('DB_HOST', '127.0.0.1'),
    'db_name' => $e('DB_NAME', 'excel118'),
    'db_user' => $e('DB_USER', 'root'),
    'db_pass' => $e('DB_PASS', ''),
    'admin_email'    => $e('ADMIN_EMAIL', 'admin@webxcel.com'),
    'admin_password' => $e('ADMIN_PASSWORD', 'Admin@123'),   // change it after the first login
    'max_workbook_bytes' => 8 * 1024 * 1024,
    'scrape' => [
        'timeout'        => 12,
        'max_bytes'      => 2 * 1024 * 1024,
        'rate_per_min'   => (int)$e('SCRAPE_RATE_PER_MINUTE', 20),
        'cache_seconds'  => 300,
        'respect_robots' => true,
        'max_rows'       => 5000,
        'user_agent'     => 'Mozilla/5.0 (compatible; WebXcelBot/1.1; +student-project) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        'ssl_verify'     => true,
        'ca_bundle'      => $e('SCRAPE_CA_BUNDLE', ''),
    ],
];
