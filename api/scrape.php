<?php
/**
 * WebXcel web-scraping module.
 *
 * Safety design (important - a server-side fetcher is a classic SSRF target):
 *  - only http/https on ports 80/443/8080/8443
 *  - DNS is resolved by us, every address must be public (no private/reserved/loopback)
 *  - the connection is pinned to the validated IP (CURLOPT_RESOLVE) to stop DNS rebinding
 *  - redirects are followed manually, re-validating every hop (max 3)
 *  - robots.txt is honoured (User-agent: * and our own bot name)
 *  - per-user rate limit, size limit, time limit, result cache
 */
require __DIR__ . '/../includes/bootstrap.php';

$u = need_login();
check_csrf();
need_premium();
$in = body();
global $CFG;
$C = $CFG['scrape'];
$pdo = db();
$a = $_GET['action'] ?? 'run';

if ($a === 'history') {
    $q = $pdo->prepare('SELECT url, mode, selector_text, status, rows_count, created_at FROM scrape_log WHERE user_id = ? ORDER BY id DESC LIMIT 25');
    $q->execute([$u]);
    out(['items' => $q->fetchAll()]);
}

class ScrapeError extends Exception {}

function safe_fetch(string $url, array $C, int $maxHops = 3): array {
    for ($i = 0; $i <= $maxHops; $i++) {
        $p = parse_url($url);
        if (!$p || !in_array($p['scheme'] ?? '', ['http', 'https'], true) || empty($p['host'])) {
            throw new ScrapeError('Only http:// and https:// addresses are allowed');
        }
        $port = $p['port'] ?? (($p['scheme'] === 'https') ? 443 : 80);
        if (!in_array($port, [80, 443, 8080, 8443], true)) throw new ScrapeError('That port is not allowed');
        $host = $p['host'];
        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (gethostbynamel($host) ?: []);
        if (!$ips) throw new ScrapeError('Could not find that website');
        foreach ($ips as $ip) {
            if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                throw new ScrapeError('Private or internal addresses cannot be scraped');
            }
        }
        $buf = '';
        if (!function_exists('curl_init')) throw new ScrapeError('PHP cURL extension is off. In XAMPP open php.ini and enable ;extension=curl, then restart Apache');
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RESOLVE        => ["$host:$port:{$ips[0]}"],
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_TIMEOUT        => $C['timeout'],
            CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_USERAGENT      => $C['user_agent'],
            CURLOPT_ENCODING       => '',   // accept gzip/deflate/br like a normal browser
            CURLOPT_PROTOCOLS      => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_HTTPHEADER     => ['Accept: text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5', 'Accept-Language: en-US,en;q=0.9'],
            CURLOPT_WRITEFUNCTION  => function ($c, $d) use (&$buf, $C) {
                $buf .= $d;
                return strlen($buf) > $C['max_bytes'] ? 0 : strlen($d);
            },
        ]);
        // TLS: Windows/XAMPP often has no CA bundle configured -> "SSL certificate problem". Auto-detect one.
        $ca = $C['ca_bundle'] ?? '';
        if (!$ca) foreach (['C:/xampp/apache/bin/curl-ca-bundle.crt', 'C:/xampp/php/extras/ssl/cacert.pem', 'C:/wamp64/bin/php/cacert.pem', __DIR__ . '/../cacert.pem', '/etc/ssl/certs/ca-certificates.crt', '/etc/pki/tls/certs/ca-bundle.crt'] as $f) { if (is_file($f)) { $ca = $f; break; } }
        if ($ca && !ini_get('curl.cainfo')) curl_setopt($ch, CURLOPT_CAINFO, $ca);
        if (!empty($C['ssl_verify']) === false) { curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false); curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 0); }
        curl_exec($ch);
        $cerr = curl_error($ch);
        $code  = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $loc   = curl_getinfo($ch, CURLINFO_REDIRECT_URL);
        $ctype = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
        $err   = curl_errno($ch);
        curl_close($ch);
        if (in_array($code, [301, 302, 303, 307, 308], true) && $loc) { $url = $loc; continue; }
        if ($code === 0 && !strlen($buf)) {
            if (in_array($err, [60, 77, 58, 83], true)) throw new ScrapeError("SSL certificate problem: PHP has no CA bundle. Download https://curl.se/ca/cacert.pem, save it as C:\\xampp\\php\\extras\\ssl\\cacert.pem (or set 'ca_bundle' in config.php) and retry.");
            if ($err === 28) throw new ScrapeError('The website took too long to answer (timeout)');
            if ($err === 6) throw new ScrapeError('Could not find that website');
            throw new ScrapeError('The website did not respond' . ($err ? " (curl $err: $cerr)" : ''));
        }
        return [$code, $buf, $ctype, $url];
    }
    throw new ScrapeError('Too many redirects');
}

function robots_allows(string $url, array $C): bool {
    if (!$C['respect_robots']) return true;
    $p = parse_url($url);
    $path = ($p['path'] ?? '/') . (isset($p['query']) ? '?' . $p['query'] : '');
    try {
        [$code, $txt] = safe_fetch($p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '') . '/robots.txt', $C, 2);
    } catch (Throwable $e) { return true; }
    if ($code !== 200) return true;
    $applies = false; $rules = [];
    foreach (preg_split('/\r?\n/', $txt) as $line) {
        $line = trim(preg_replace('/#.*/', '', $line));
        if ($line === '' || !str_contains($line, ':')) continue;
        [$k, $v] = array_map('trim', explode(':', $line, 2));
        $k = strtolower($k);
        if ($k === 'user-agent') { $applies = ($v === '*' || stripos($v, 'webxcel') !== false); }
        elseif ($applies && $k === 'disallow' && $v !== '') $rules[] = $v;
        elseif ($applies && $k === 'allow' && $v !== '') $rules[] = '!' . $v;
    }
    $best = null; $len = -1;
    foreach ($rules as $r) {
        $allow = $r[0] === '!'; $pat = $allow ? substr($r, 1) : $r;
        if (str_starts_with($path, rtrim($pat, '*')) && strlen($pat) > $len) { $len = strlen($pat); $best = $allow; }
    }
    return $best !== false;
}

/** CSS -> XPath: tag, #id, .class, [attr], [attr=v], [attr^=v], [attr$=v], [attr*=v], [attr~=v],
 *  :first-child, :last-child, :nth-child(n), descendant ' ', child '>' and comma lists "a, b" */
function css2xpath(string $css): string {
    $groups = array_filter(array_map('trim', explode(',', $css)), 'strlen');
    if (!$groups) throw new ScrapeError('Enter a CSS selector');
    return implode(' | ', array_map('css2xpath_one', $groups));
}
function xq(string $v): string { return str_contains($v, "'") ? 'concat(\'' . str_replace("'", "',\"'\",'", $v) . '\')' : "'$v'"; }
function css2xpath_one(string $css): string {
    $parts = preg_split('/\s*(>)\s*|\s+(?![^\[]*\])/', trim($css), -1, PREG_SPLIT_DELIM_CAPTURE | PREG_SPLIT_NO_EMPTY);
    $x = ''; $axis = '//';
    foreach ($parts as $p) {
        if ($p === '>') { $axis = '/'; continue; }
        if (!preg_match('/^([a-zA-Z0-9*_-]*)((?:[#.][\w-]+|\[[\w:-]+(?:[\^$*~|]?=(?:"[^"]*"|\'[^\']*\'|[^\]]*))?\]|:(?:first-child|last-child|nth-child\(\d+\)))*)$/', $p, $m)) {
            throw new ScrapeError('Unsupported selector part "' . $p . '". Use tag, .class, #id, [attr=value], :nth-child(n), spaces, > and commas');
        }
        $tag = $m[1] !== '' ? strtolower($m[1]) : '*'; $cond = []; $pos = '';
        preg_match_all('/([#.])([\w-]+)|\[([\w:-]+)(?:([\^$*~|]?)=("[^"]*"|\'[^\']*\'|[^\]]*))?\]|:(first-child|last-child|nth-child)(?:\((\d+)\))?/', $m[2], $mm, PREG_SET_ORDER);
        foreach ($mm as $t) {
            if (($t[1] ?? '') === '#')      $cond[] = '@id=' . xq($t[2]);
            elseif (($t[1] ?? '') === '.')  $cond[] = "contains(concat(' ',normalize-space(@class),' '),' {$t[2]} ')";
            elseif (!empty($t[6])) {
                if ($t[6] === 'first-child') $pos = '[not(preceding-sibling::*)]';
                elseif ($t[6] === 'last-child') $pos = '[not(following-sibling::*)]';
                else $pos = '[count(preceding-sibling::*)=' . max(0, (int)$t[7] - 1) . ']';
            } else {
                $att = $t[3];
                if (!preg_match('/^[\w:-]+$/', $att)) throw new ScrapeError('Unsupported attribute');
                if (!isset($t[5]) || $t[5] === '') { $cond[] = "@$att"; continue; }
                $v = trim($t[5]); if (strlen($v) > 1 && ($v[0] === '"' || $v[0] === "'")) $v = substr($v, 1, -1);
                $op = $t[4] ?? '';
                $q = xq($v);
                $cond[] = match ($op) {
                    '^' => "starts-with(@$att,$q)",
                    '$' => "substring(@$att,string-length(@$att)-string-length($q)+1)=$q",
                    '*' => "contains(@$att,$q)",
                    '~' => "contains(concat(' ',normalize-space(@$att),' '),concat(' ',$q,' '))",
                    '|' => "(@$att=$q or starts-with(@$att,concat($q,'-')))",
                    default => "@$att=$q",
                };
            }
        }
        $x .= $axis . $tag . ($cond ? '[' . implode(' and ', $cond) . ']' : '') . $pos;
        $axis = '//';
    }
    return $x;
}

function clean(string $s): string { return trim(preg_replace('/\s+/u', ' ', $s)); }

function absolute(string $href, string $base): string {
    $href = trim(html_entity_decode($href, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    if ($href === '' || preg_match('/^(javascript|mailto|tel|data|#)/i', $href)) return $href;
    if (preg_match('#^[a-z][a-z0-9+.\-]*:#i', $href)) return $href;          // already absolute (http:, https:, ftp: ...)
    $b = parse_url($base);
    if (!$b || empty($b['scheme']) || empty($b['host'])) return $href;
    $origin = $b['scheme'] . '://' . $b['host'] . (isset($b['port']) ? ':' . $b['port'] : '');
    if (str_starts_with($href, '//')) return $b['scheme'] . ':' . $href;
    $bpath = $b['path'] ?? '/';
    if ($href[0] === '?') return $origin . $bpath . $href;
    if ($href[0] === '/') { $path = $href; }
    else {
        // directory of the base path - done with string ops (PHP dirname() returns "\" on Windows servers)
        $dir = substr($bpath, 0, strrpos($bpath, '/') + 1);
        $path = ($dir === '' ? '/' : $dir) . $href;
    }
    // split off query/fragment, then remove dot segments
    $tail = '';
    if (preg_match('/^([^?#]*)(.*)$/s', $path, $m)) { $path = $m[1]; $tail = $m[2]; }
    $out = [];
    foreach (explode('/', $path) as $i => $seg) {
        if ($seg === '..') { if (count($out) > 1) array_pop($out); }
        elseif ($seg !== '.') $out[] = $seg;
    }
    $path = implode('/', $out);
    if ($path === '' || $path[0] !== '/') $path = '/' . $path;
    if (preg_match('#/\.\.?$#', $href)) $path = rtrim($path, '/') . '/';
    return $origin . $path . $tail;
}

/** Best real image URL for an <img>/<source>: handles lazy-loading attributes and srcset. */
function img_src(DOMElement $n): string {
    $cands = [];
    foreach (['data-src', 'data-lazy-src', 'data-original', 'data-url', 'data-hi-res-src', 'data-lazy'] as $a) if ($n->hasAttribute($a)) $cands[] = $n->getAttribute($a);
    foreach (['srcset', 'data-srcset', 'data-lazy-srcset'] as $a) {
        if (!$n->hasAttribute($a)) continue;
        $best = ''; $bw = -1;
        foreach (preg_split('/,\s+(?=\S)/', trim($n->getAttribute($a))) as $part) {
            $bits = preg_split('/\s+/', trim($part));
            if (empty($bits[0])) continue;
            $w = 1; if (isset($bits[1]) && preg_match('/^([\d.]+)[wx]$/', $bits[1], $mm)) $w = (float)$mm[1];
            if ($w > $bw) { $bw = $w; $best = $bits[0]; }
        }
        if ($best !== '') $cands[] = $best;
    }
    $cands[] = $n->getAttribute('src');
    foreach ($cands as $c) {
        $c = trim($c);
        if ($c === '' || str_starts_with($c, 'data:')) continue;
        if (is_placeholder_img($c)) continue;          // lazy-loading stand-ins, tracking pixels
        return $c;
    }
    return '';
}

function is_placeholder_img(string $u): bool {
    return (bool)preg_match('/(placeholder|spacer|blank|transparent|lazy[-_]?load|loading|pixel|1x1|grey-?bg)[^\/]*\.(gif|png|svg|jpe?g|webp)(\?|$)/i', $u);
}

function table_rows(DOMElement $t, int $cap): array {
    $rows = [];
    foreach ($t->getElementsByTagName('tr') as $tr) {
        // skip rows that belong to a nested table
        $anc = $tr->parentNode; while ($anc && $anc !== $t && $anc->nodeName !== 'table') $anc = $anc->parentNode;
        if ($anc !== $t) continue;
        $row = [];
        foreach ($tr->childNodes as $cell) {
            if (!in_array($cell->nodeName, ['td', 'th'], true)) continue;
            $span = max(1, min(20, (int)$cell->getAttribute('colspan')));
            $txt = clean($cell->textContent);
            for ($k = 0; $k < $span; $k++) $row[] = $k === 0 ? $txt : '';
        }
        if ($row) $rows[] = $row;
        if (count($rows) >= $cap) break;
    }
    return $rows;
}

function flatten_json($v, string $prefix = ''): array {
    $out = [];
    if (is_array($v)) foreach ($v as $k => $x) {
        $key = $prefix === '' ? (string)$k : "$prefix.$k";
        if (is_array($x)) $out = array_merge($out, flatten_json($x, $key));
        else $out[] = [$key, is_bool($x) ? ($x ? 'TRUE' : 'FALSE') : (string)$x];
    }
    return $out;
}

function find_list($v) {
    if (is_array($v) && array_is_list($v) && $v && is_array($v[0])) return $v;
    if (is_array($v)) foreach ($v as $x) { $r = find_list($x); if ($r) return $r; }
    return null;
}

try {
    $url  = trim((string)($in['url'] ?? ''));
    $mode = (string)($in['mode'] ?? 'tables');
    $sel  = trim((string)($in['selector'] ?? ''));
    if (!in_array($mode, ['tables', 'selector', 'links', 'headings', 'text', 'images', 'meta', 'json'], true)) throw new ScrapeError('Unknown scrape mode');
    if ($url === '' || strlen($url) > 500) throw new ScrapeError('Enter a web address to scrape');
    if (!preg_match('#^https?://#i', $url)) $url = 'https://' . $url;
    if ($mode === 'selector' && $sel === '') throw new ScrapeError('Enter a CSS selector such as  table.data  or  .price');

    // rate limit
    $q = $pdo->prepare('SELECT COUNT(*) FROM scrape_log WHERE user_id = ? AND created_at > (NOW() - INTERVAL 1 MINUTE)');
    $q->execute([$u]);
    if ((int)$q->fetchColumn() >= $C['rate_per_min']) throw new ScrapeError('Slow down - too many scrapes this minute');

    $key = hash('sha256', $mode . '|' . $sel . '|' . $url);
    $c = $pdo->prepare('SELECT payload FROM scrape_cache WHERE cache_key = ? AND fetched_at > (NOW() - INTERVAL ? SECOND)');
    $c->execute([$key, $C['cache_seconds']]);
    if (!empty($in['fresh']) === false && ($hit = $c->fetchColumn())) {
        $res = json_decode($hit, true);
        $res['cached'] = true;
        out($res);
    }

    if (!robots_allows($url, $C)) throw new ScrapeError('This site\'s robots.txt does not allow automated access to that page');

    [$code, $html, $ctype, $final] = safe_fetch($url, $C);
    if ($code === 403 || $code === 401) throw new ScrapeError("This website blocks automated tools (HTTP $code). Try another page or site, or use its official API / RSS feed if it has one.");
    if ($code === 429) throw new ScrapeError('This website is rate-limiting requests (HTTP 429). Wait a few minutes and try again.');
    if ($code === 404) throw new ScrapeError('Page not found (HTTP 404). Check the address.');
    if ($code >= 400) throw new ScrapeError("The website answered with HTTP $code");

    $cap = $C['max_rows'];
    $res = ['ok' => true, 'url' => $final, 'status' => $code, 'mode' => $mode, 'fetched' => date('Y-m-d H:i:s')];

    if ($mode === 'json') {
        $j = json_decode($html, true);
        if ($j === null) throw new ScrapeError('That address did not return valid JSON');
        $list = find_list($j);
        if ($list) {
            $heads = [];
            foreach (array_slice($list, 0, 500) as $o) foreach (array_keys($o) as $k) if (!in_array($k, $heads, true) && !is_array($o[$k])) $heads[] = (string)$k;
            $rows = [$heads];
            foreach (array_slice($list, 0, $cap) as $o) {
                $r = [];
                foreach ($heads as $k) { $x = $o[$k] ?? ''; $r[] = is_bool($x) ? ($x ? 'TRUE' : 'FALSE') : (is_array($x) ? '' : (string)$x); }
                $rows[] = $r;
            }
        } else {
            $rows = array_merge([['key', 'value']], array_slice(flatten_json($j), 0, $cap));
        }
        $res['rows'] = $rows;
    } else {
        libxml_use_internal_errors(true);
        $doc = new DOMDocument();
        $cs = '';
        if (preg_match('/charset=([\w\-]+)/i', $ctype, $mm)) $cs = $mm[1];
        elseif (preg_match('/<meta[^>]+charset=["\']?([\w\-]+)/i', substr($html, 0, 4096), $mm)) $cs = $mm[1];
        if ($cs && !preg_match('/^utf-?8$/i', $cs) && function_exists('mb_convert_encoding')) { $conv = @mb_convert_encoding($html, 'UTF-8', $cs); if ($conv !== false && $conv !== '') $html = $conv; }
        $doc->loadHTML('<?xml encoding="UTF-8">' . $html, LIBXML_NOWARNING | LIBXML_NOERROR | LIBXML_COMPACT);
        $xp = new DOMXPath($doc);
        $tEl = $doc->getElementsByTagName('title')->item(0);
        $res['title'] = $tEl ? clean($tEl->textContent) : '';
        $baseEl = $xp->query('//base[@href]')->item(0);
        $pageBase = $baseEl ? absolute($baseEl->getAttribute('href'), $final) : $final;

        switch ($mode) {
            case 'tables':
                $tables = [];
                foreach ($doc->getElementsByTagName('table') as $i => $t) {
                    $rows = table_rows($t, $cap);
                    if (count($rows) < 2 || max(array_map('count', $rows)) < 2) continue;
                    $cap_el = $t->getElementsByTagName('caption')->item(0);
                    $tables[] = ['index' => count($tables), 'caption' => $cap_el ? clean($cap_el->textContent) : '', 'rows' => $rows];
                    if (count($tables) >= 25) break;
                }
                if (!$tables) throw new ScrapeError('No data tables were found on that page. Try the CSS selector mode.');
                $res['tables'] = $tables;
                break;

            case 'selector':
                $nodes = $xp->query(css2xpath($sel));
                if (!$nodes || !$nodes->length) throw new ScrapeError('Nothing matched that selector');
                $rows = [];
                $first = $nodes->item(0);
                if ($first->nodeName === 'table') {
                    $rows = table_rows($first, $cap);
                } else {
                    $rows[] = ['text', 'link', 'image'];
                    foreach ($nodes as $n) {
                        $href = $n->nodeName === 'a' ? $n->getAttribute('href') : '';
                        if (!$href) { $a1 = $n->getElementsByTagName('a')->item(0); if ($a1) $href = $a1->getAttribute('href'); }
                        $img = $n->nodeName === 'img' ? img_src($n) : '';
                        if (!$img) { $i1 = $n->getElementsByTagName('img')->item(0); if ($i1) $img = img_src($i1); }
                        $rows[] = [clean($n->textContent), absolute($href, $pageBase), absolute($img, $pageBase)];
                        if (count($rows) > $cap) break;
                    }
                }
                $res['rows'] = $rows;
                break;

            case 'links':
                $rows = [['text', 'url']]; $seen = [];
                foreach ($xp->query('//a[@href]') as $n) {
                    $h = absolute($n->getAttribute('href'), $pageBase);
                    $h = preg_replace('/#.*$/', '', $h);
                    if ($h === '' || isset($seen[$h]) || !preg_match('#^https?://#i', $h)) continue;
                    $seen[$h] = 1;
                    $t = clean($n->textContent);
                    if ($t === '') $t = clean($n->getAttribute('aria-label') ?: $n->getAttribute('title'));
                    if ($t === '') { $im = $n->getElementsByTagName('img')->item(0); if ($im) $t = clean($im->getAttribute('alt')); }
                    $rows[] = [$t, $h];
                    if (count($rows) > $cap) break;
                }
                if (count($rows) < 2) throw new ScrapeError('No links were found on that page (it may build its links with JavaScript).');
                $res['rows'] = $rows;
                break;

            case 'headings':
                $rows = [['level', 'heading']];
                foreach ($xp->query('//h1|//h2|//h3|//h4|//h5|//h6') as $n) {
                    $t = clean($n->textContent);
                    if ($t !== '') $rows[] = [strtoupper($n->nodeName), $t];
                    if (count($rows) > $cap) break;
                }
                if (count($rows) < 2) throw new ScrapeError('No headings (h1-h6) were found on that page.');
                $res['rows'] = $rows;
                break;

            case 'text':
                $rows = [['paragraph']]; $seenT = [];
                $q = '//p|//li|//blockquote|//dd|//figcaption|//td|//article//span|//div[not(.//div|.//p|.//li|.//table|.//ul|.//ol|.//section|.//article)]|//span[not(ancestor::p) and not(ancestor::li) and not(.//span)]';
                foreach ($xp->query($q) as $n) {
                    if ($n->parentNode && in_array(strtolower($n->parentNode->nodeName), ['script', 'style', 'noscript', 'nav', 'footer', 'header'], true)) continue;
                    $skip = false; for ($a = $n->parentNode; $a && $a->nodeType === XML_ELEMENT_NODE; $a = $a->parentNode) { if (in_array(strtolower($a->nodeName), ['script', 'style', 'noscript', 'template'], true)) { $skip = true; break; } }
                    if ($skip) continue;
                    $t = clean($n->textContent);
                    if (mb_strlen($t) < 25 || isset($seenT[$t])) continue;
                    // drop blocks that only repeat a longer block we already took
                    $seenT[$t] = 1;
                    $rows[] = [mb_substr($t, 0, 1000)];
                    if (count($rows) > $cap) break;
                }
                if (count($rows) < 2) throw new ScrapeError('No readable text blocks were found on that page (it may load its text with JavaScript).');
                $res['rows'] = $rows;
                break;

            case 'images':
                $rows = [['alt text', 'image url']]; $seenI = [];
                foreach ($xp->query('//img|//picture/source[@srcset]|//noscript') as $n) {
                    if ($n->nodeName === 'noscript') {   // many sites put the real <img> inside <noscript>
                        if (!preg_match_all('/<img[^>]+src=["\']([^"\']+)["\'][^>]*>/i', $n->textContent . $doc->saveHTML($n), $mm2, PREG_SET_ORDER)) continue;
                        foreach ($mm2 as $g) { $s1 = absolute($g[1], $pageBase); if (preg_match('#^https?://#i', $s1) && !isset($seenI[$s1]) && !is_placeholder_img($s1)) { $seenI[$s1] = 1; $alt = preg_match('/alt=["\']([^"\']*)/i', $g[0], $am) ? $am[1] : ''; $rows[] = [clean(html_entity_decode($alt)), $s1]; } }
                        continue;
                    }
                    $s0 = img_src($n);
                    if ($s0 === '') continue;
                    $s1 = absolute($s0, $pageBase);
                    if (!preg_match('#^https?://#i', $s1) || isset($seenI[$s1])) continue;
                    $seenI[$s1] = 1;
                    $alt = $n->nodeName === 'img' ? $n->getAttribute('alt') : '';
                    if ($alt === '' && $n->nodeName === 'source') { $im = $n->parentNode ? $n->parentNode->getElementsByTagName('img')->item(0) : null; if ($im) $alt = $im->getAttribute('alt'); }
                    $rows[] = [clean($alt), $s1];
                    if (count($rows) > $cap) break;
                }
                if (count($rows) < 2) {
                    foreach ($xp->query('//meta[@property="og:image" or @name="twitter:image"]') as $n) { $s1 = absolute($n->getAttribute('content'), $pageBase); if (preg_match('#^https?://#i', $s1) && !isset($seenI[$s1])) { $seenI[$s1] = 1; $rows[] = ['(page preview image)', $s1]; } }
                }
                if (count($rows) < 2) throw new ScrapeError('No images were found on that page (it may load them with JavaScript).');
                $res['rows'] = $rows;
                break;

            case 'meta':
                $rows = [['property', 'content'], ['title', $res['title']]];
                foreach ($doc->getElementsByTagName('meta') as $n) {
                    $k = $n->getAttribute('name') ?: $n->getAttribute('property');
                    if ($k !== '' && $n->getAttribute('content') !== '') $rows[] = [$k, clean($n->getAttribute('content'))];
                }
                $canon = $xp->query('//link[@rel="canonical"][@href]')->item(0);
                if ($canon) $rows[] = ['canonical', absolute($canon->getAttribute('href'), $pageBase)];
                $lang = $doc->documentElement ? $doc->documentElement->getAttribute('lang') : '';
                if ($lang !== '') $rows[] = ['language', $lang];
                $res['rows'] = $rows;
                break;
        }
    }

    $count = isset($res['tables']) ? array_sum(array_map(fn($t) => count($t['rows']), $res['tables'])) : count($res['rows'] ?? []);
    $pdo->prepare('REPLACE INTO scrape_cache (cache_key, payload) VALUES (?, ?)')->execute([$key, json_encode($res, JSON_INVALID_UTF8_SUBSTITUTE)]);
    $pdo->prepare('INSERT INTO scrape_log (user_id, url, mode, selector_text, status, rows_count) VALUES (?,?,?,?,?,?)')
        ->execute([$u, mb_substr($url, 0, 500), $mode, mb_substr($sel, 0, 200), 'ok', $count]);
    out($res);

} catch (ScrapeError $e) {
    $pdo->prepare('INSERT INTO scrape_log (user_id, url, mode, selector_text, status, rows_count) VALUES (?,?,?,?,?,0)')
        ->execute([$u, mb_substr((string)($in['url'] ?? ''), 0, 500), substr((string)($in['mode'] ?? ''), 0, 20), mb_substr((string)($in['selector'] ?? ''), 0, 200), 'blocked']);
    out(['error' => $e->getMessage()], 422);
} catch (Throwable $e) {
    out(['error' => 'Scrape failed: ' . $e->getMessage()], 500);
}
