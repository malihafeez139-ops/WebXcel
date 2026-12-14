<?php
require __DIR__ . '/../includes/bootstrap.php';

$a  = $_GET['action'] ?? '';
$in = body();
check_csrf();
$u  = uid();
$public = ['get', 'poll', 'sync'];
if (!in_array($a, $public, true) && !$u) out(['error' => 'Please sign in'], 401);

/** Resolve workbook id + role from either a share token or the session. */
function target(array $in, ?int $u): array {
    if (!empty($in['token'])) {
        $q = db()->prepare('SELECT id FROM workbooks WHERE link_token = ? AND link_role IS NOT NULL AND trashed = 0');
        $q->execute([(string)$in['token']]);
        $r = $q->fetch();
        if (!$r) out(['error' => 'This link is not valid any more'], 404);
        return [(int)$r['id'], 'viewer'];
    }
    $bid  = (int)($in['id'] ?? 0);
    $role = role_of($bid, $u);
    if (!$role) out(['error' => 'You do not have access to this spreadsheet'], 403);
    return [$bid, $role];
}


/* ================= real-time co-editing (cell-level operations) ================= */
function ensure_ops_table(): void {
    $flag = __DIR__ . '/../.wx_ops_v1';
    if (is_file($flag)) return;
    db()->exec("CREATE TABLE IF NOT EXISTS wb_ops (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        workbook_id INT NOT NULL,
        client_id VARCHAR(40) NOT NULL,
        user_id INT NULL,
        ops MEDIUMTEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX (workbook_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    @file_put_contents($flag, date('c'));
}

/** find or add a style object in the workbook style table, return its index */
function wb_intern(object $d, $st): int {
    if (!$st) return 0;
    $st = (array)$st; ksort($st);
    $clean = array_filter($st, fn($v) => $v !== null && $v !== '' && $v !== false);
    if (!$clean) return 0;
    $j = json_encode($clean);
    if (!isset($d->styles) || !is_array($d->styles)) $d->styles = [new stdClass()];
    foreach ($d->styles as $i => $s) { $a = (array)$s; ksort($a); if (json_encode($a) === $j) return $i; }
    $d->styles[] = (object)$clean;
    return count($d->styles) - 1;
}

/** apply client operations to a decoded (object) workbook */
function wb_apply(object $d, array $ops): object {
    foreach ($ops as $op) {
        $op = (object)$op; $t = $op->t ?? '';
        if ($t === 'full' && isset($op->data) && is_object($op->data)) { $d = $op->data; continue; }
        if ($t === 'book') { if (isset($op->names)) $d->names = $op->names; if (isset($op->props)) $d->props = $op->props; continue; }
        $si = (int)($op->si ?? -1);
        if (!isset($d->sheets[$si]) || !is_object($d->sheets[$si])) continue;
        $sh = $d->sheets[$si];
        if ($t === 'sheet' && isset($op->meta)) {
            foreach ((array)$op->meta as $k => $v) if ($k !== 'cells') $sh->$k = $v;
        } elseif ($t === 'cells' && isset($op->set)) {
            if (!isset($sh->cells) || !is_object($sh->cells)) $sh->cells = (object)(array)($sh->cells ?? []);
            foreach ((array)$op->set as $k => $c) {
                if (!preg_match('/^\d+,\d+$/', (string)$k)) continue;
                if ($c === null) { unset($sh->cells->$k); continue; }
                $c = (object)$c; $o = new stdClass();
                if (property_exists($c, 'v') && $c->v !== null) $o->v = $c->v;
                if (!empty($c->st)) { $si2 = wb_intern($d, $c->st); if ($si2) $o->s = $si2; }
                if (!property_exists($o, 'v') && !property_exists($o, 's')) unset($sh->cells->$k); else $sh->cells->$k = $o;
            }
        }
    }
    return $d;
}

/** ops written by other clients after $seen (used to protect a full save from overwriting them) */
function ops_after(int $bid, int $seen, string $cid): array {
    $q = db()->prepare('SELECT ops FROM wb_ops WHERE workbook_id = ? AND id > ? AND client_id <> ? ORDER BY id');
    $q->execute([$bid, $seen, $cid]);
    $all = [];
    foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $j) { $o = json_decode($j); if (is_array($o)) $all = array_merge($all, $o); }
    return $all;
}

function need_edit(string $role): void {
    if (!in_array($role, ['owner', 'editor'], true)) out(['error' => 'View-only access'], 403);
}

function blank_data(): array {
    return ['v' => 1, 'sheets' => [['name' => 'Sheet1', 'cells' => new stdClass()]], 'names' => new stdClass()];
}

function preview(string $json): array {
    $d = json_decode($json, true);
    $cells = $d['sheets'][0]['cells'] ?? [];
    $rows = array_fill(0, 6, array_fill(0, 6, ''));
    foreach ($cells as $k => $c) {
        [$r, $col] = array_map('intval', explode(',', $k));
        if ($r < 6 && $col < 6) $rows[$r][$col] = mb_substr((string)($c['v'] ?? ''), 0, 9);
    }
    return ['rows' => $rows, 'sheets' => count($d['sheets'] ?? [])];
}

function log_act(int $bid, ?int $u, string $act, string $detail = ''): void {
    $q = db()->prepare('INSERT INTO activity (workbook_id, user_id, action, detail) VALUES (?,?,?,?)');
    $q->execute([$bid, $u, $act, mb_substr($detail, 0, 250)]);
}

$pdo = db();
global $CFG;

switch ($a) {

    case 'list': {
        $f = $in['filter'] ?? 'my';
        $sel = 'SELECT w.id, w.title, w.updated_at, w.starred, w.trashed, w.owner_id, w.link_token, u.name owner_name, w.data,
                (SELECT COUNT(*) FROM shares s WHERE s.workbook_id = w.id) shares
                FROM workbooks w JOIN users u ON u.id = w.owner_id WHERE ';
        $shared = 'w.id IN (SELECT workbook_id FROM shares WHERE user_id = :u)';
        switch ($f) {
            case 'shared':  $sql = $sel . $shared . ' AND w.trashed = 0 ORDER BY w.updated_at DESC'; break;
            case 'starred': $sql = $sel . 'w.owner_id = :u AND w.starred = 1 AND w.trashed = 0 ORDER BY w.updated_at DESC'; break;
            case 'trash':   $sql = $sel . 'w.owner_id = :u AND w.trashed = 1 ORDER BY w.updated_at DESC'; break;
            case 'recent':  $sql = $sel . '(w.owner_id = :u OR ' . $shared . ') AND w.trashed = 0 ORDER BY w.updated_at DESC LIMIT 12'; break;
            default:        $sql = $sel . 'w.owner_id = :u AND w.trashed = 0 ORDER BY w.updated_at DESC';
        }
        $q = $pdo->prepare($sql . (stripos($sql, 'LIMIT') ? '' : ' LIMIT 100'));
        $q->execute([':u' => $u]);
        $rows = [];
        foreach ($q->fetchAll() as $r) {
            $p = preview($r['data']);
            unset($r['data']);
            $r['preview'] = $p['rows'];
            $r['sheets'] = $p['sheets'];
            $r['mine'] = (int)$r['owner_id'] === $u;
            $rows[] = $r;
        }
        $s = $pdo->prepare('SELECT COALESCE(SUM(LENGTH(data)),0) b, COUNT(*) n FROM workbooks WHERE owner_id = ?');
        $s->execute([$u]);
        $st = $s->fetch();
        out(['books' => $rows, 'storage' => (int)$st['b'], 'count' => (int)$st['n']]);
    }

    case 'create': {
        $data = isset($in['data']) && is_array($in['data']) ? $in['data'] : blank_data();
        $json = json_encode($data);
        if (strlen($json) > $CFG['max_workbook_bytes']) out(['error' => 'Template too large'], 413);
        $title = trim((string)($in['title'] ?? '')) ?: 'Untitled spreadsheet';
        $q = $pdo->prepare('INSERT INTO workbooks (owner_id, title, data, updated_by) VALUES (?,?,?,?)');
        $q->execute([$u, mb_substr($title, 0, 160), $json, $u]);
        $id = (int)$pdo->lastInsertId();
        log_act($id, $u, 'create', $title);
        out(['id' => $id]);
    }

    case 'get': {
        [$bid, $role] = target($in, $u);
        $q = $pdo->prepare('SELECT id, title, data, rev, starred FROM workbooks WHERE id = ? AND trashed = 0');
        $q->execute([$bid]);
        $w = $q->fetch();
        if (!$w) out(['error' => 'Spreadsheet not found'], 404);
        out(['id' => (int)$w['id'], 'title' => $w['title'], 'rev' => (int)$w['rev'], 'role' => $role, 'data' => json_decode($w['data'], true)]);
    }

    case 'save': {
        [$bid, $role] = target($in, $u);
        need_edit($role);
        if (!isset($in['data']) || !is_array($in['data'])) out(['error' => 'No data'], 422);
        $json = json_encode($in['data']);
        $cid = preg_replace('/[^a-z0-9]/i', '', (string)($in['cid'] ?? ''));
        if ($cid !== '' && isset($in['seen']) && (int)$in['seen'] >= 0) {
            try {
                ensure_ops_table();
                $newer = ops_after($bid, (int)$in['seen'], $cid);
                if ($newer) { $obj = json_decode($json); if (is_object($obj)) $json = json_encode(wb_apply($obj, $newer)); }
            } catch (Throwable $e) { }
        }
        if (strlen($json) > $CFG['max_workbook_bytes']) out(['error' => 'Workbook is too large to save (8 MB limit)'], 413);
        $title = mb_substr(trim((string)($in['title'] ?? 'Untitled spreadsheet')) ?: 'Untitled spreadsheet', 0, 160);
        $q = $pdo->prepare('UPDATE workbooks SET title = ?, data = ?, rev = rev + 1, updated_by = ? WHERE id = ?');
        $q->execute([$title, $json, $u, $bid]);
        $rev = (int)$pdo->query('SELECT rev FROM workbooks WHERE id = ' . $bid)->fetchColumn();
        $label = trim((string)($in['label'] ?? ''));
        if ($label !== '' || $rev % 10 === 0) {
            $v = $pdo->prepare('INSERT INTO versions (workbook_id, rev, label, snapshot, created_by) VALUES (?,?,?,?,?)');
            $v->execute([$bid, $rev, $label !== '' ? mb_substr($label, 0, 120) : null, $json, $u]);
            $pdo->prepare('DELETE FROM versions WHERE workbook_id = ? AND id NOT IN (SELECT id FROM (SELECT id FROM versions WHERE workbook_id = ? ORDER BY id DESC LIMIT 40) t)')->execute([$bid, $bid]);
        }
        if ($label !== '') log_act($bid, $u, 'version', $label);
        out(['ok' => true, 'rev' => $rev]);
    }

    case 'poll': {
        [$bid, $role] = target($in, $u);
        if ($u) {
            $p = $pdo->prepare('REPLACE INTO presence (workbook_id, user_id, sheet, r, c, seen_at) VALUES (?,?,?,?,?,NOW())');
            $p->execute([$bid, $u, (int)($in['sheet'] ?? 0), (int)($in['r'] ?? 0), (int)($in['c'] ?? 0)]);
        }
        $q = $pdo->prepare('SELECT rev, updated_by FROM workbooks WHERE id = ?');
        $q->execute([$bid]);
        $w = $q->fetch();
        $res = ['rev' => (int)$w['rev'], 'presence' => []];
        if ((int)$w['rev'] > (int)($in['rev'] ?? 0) && (int)$w['updated_by'] !== (int)$u) {
            $d = $pdo->prepare('SELECT data FROM workbooks WHERE id = ?');
            $d->execute([$bid]);
            $res['data'] = json_decode($d->fetchColumn(), true);
            $n = $pdo->prepare('SELECT name FROM users WHERE id = ?');
            $n->execute([$w['updated_by']]);
            $res['by'] = $n->fetchColumn() ?: 'Someone';
        }
        $pr = $pdo->prepare('SELECT p.user_id, u.name, p.sheet, p.r, p.c FROM presence p JOIN users u ON u.id = p.user_id
                             WHERE p.workbook_id = ? AND p.user_id <> ? AND p.seen_at > (NOW() - INTERVAL 12 SECOND)');
        $pr->execute([$bid, (int)$u]);
        $res['presence'] = $pr->fetchAll();
        out($res);
    }


    case 'sync': {
        [$bid, $role] = target($in, $u);
        ensure_ops_table();
        $cid   = substr(preg_replace('/[^a-z0-9]/i', '', (string)($in['cid'] ?? '')), 0, 40);
        $since = (int)($in['since'] ?? -1);
        $res   = ['presence' => []];
        if ($cid === '') out(['error' => 'Missing client id'], 422);
        $ops = $in['ops'] ?? null;
        if (is_array($ops) && $ops) {
            need_edit($role);
            $opsJson = json_encode($ops);
            if (strlen($opsJson) > $CFG['max_workbook_bytes']) out(['error' => 'Change is too large to sync'], 413);
            $pdo->beginTransaction();
            try {
                $q = $pdo->prepare('SELECT data FROM workbooks WHERE id = ? FOR UPDATE');
                $q->execute([$bid]);
                $d = json_decode((string)$q->fetchColumn());
                if (!is_object($d)) $d = json_decode(json_encode(blank_data()));
                $d = wb_apply($d, json_decode($opsJson));
                $json = json_encode($d);
                if (strlen($json) > $CFG['max_workbook_bytes']) { $pdo->rollBack(); out(['error' => 'Workbook is too large to save (8 MB limit)'], 413); }
                $pdo->prepare('UPDATE workbooks SET data = ?, rev = rev + 1, updated_by = ? WHERE id = ?')->execute([$json, $u, $bid]);
                $pdo->prepare('INSERT INTO wb_ops (workbook_id, client_id, user_id, ops) VALUES (?,?,?,?)')->execute([$bid, $cid, $u, $opsJson]);
                $res['pushed'] = (int)$pdo->lastInsertId();
                $pdo->commit();
            } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); out(['error' => 'Sync failed: ' . $e->getMessage()], 500); }
        }
        if ($since < 0) {
            $res['last'] = (int)$pdo->query('SELECT COALESCE(MAX(id),0) FROM wb_ops WHERE workbook_id = ' . (int)$bid)->fetchColumn();
            $res['ops'] = [];
        } else {
            $q = $pdo->prepare('SELECT o.id, o.client_id, o.ops, u.name FROM wb_ops o LEFT JOIN users u ON u.id = o.user_id WHERE o.workbook_id = ? AND o.id > ? ORDER BY o.id LIMIT 300');
            $q->execute([$bid, $since]);
            $list = []; $last = $since;
            foreach ($q->fetchAll() as $row) {
                $last = max($last, (int)$row['id']);
                if ($row['client_id'] === $cid) continue;
                $list[] = ['id' => (int)$row['id'], 'by' => $row['name'] ?: 'Someone', 'ops' => json_decode($row['ops'], true)];
            }
            $res['ops'] = $list; $res['last'] = $last;
        }
        if ($u) {
            $p = $pdo->prepare('REPLACE INTO presence (workbook_id, user_id, sheet, r, c, seen_at) VALUES (?,?,?,?,?,NOW())');
            $p->execute([$bid, $u, (int)($in['sheet'] ?? 0), (int)($in['r'] ?? 0), (int)($in['c'] ?? 0)]);
        }
        $pr = $pdo->prepare('SELECT p.user_id, u.name, p.sheet, p.r, p.c FROM presence p JOIN users u ON u.id = p.user_id
                             WHERE p.workbook_id = ? AND p.user_id <> ? AND p.seen_at > (NOW() - INTERVAL 12 SECOND)');
        $pr->execute([$bid, (int)$u]);
        $res['presence'] = $pr->fetchAll();
        if (random_int(1, 200) === 1) $pdo->exec('DELETE FROM wb_ops WHERE created_at < (NOW() - INTERVAL 2 DAY)');
        out($res);
    }

    case 'star':
    case 'trash':
    case 'restore': {
        $bid = (int)($in['id'] ?? 0);
        if (role_of($bid, $u) !== 'owner') out(['error' => 'Only the owner can do that'], 403);
        if ($a === 'star')    $pdo->prepare('UPDATE workbooks SET starred = 1 - starred WHERE id = ?')->execute([$bid]);
        if ($a === 'trash')   $pdo->prepare('UPDATE workbooks SET trashed = 1 WHERE id = ?')->execute([$bid]);
        if ($a === 'restore') $pdo->prepare('UPDATE workbooks SET trashed = 0 WHERE id = ?')->execute([$bid]);
        out(['ok' => true]);
    }

    case 'delete': {
        $bid = (int)($in['id'] ?? 0);
        if (role_of($bid, $u) !== 'owner') out(['error' => 'Only the owner can do that'], 403);
        $pdo->prepare('DELETE FROM workbooks WHERE id = ?')->execute([$bid]);
        out(['ok' => true]);
    }

    case 'rename': {
        $bid = (int)($in['id'] ?? 0);
        if (role_of($bid, $u) !== 'owner') out(['error' => 'Only the owner can rename'], 403);
        $t = mb_substr(trim((string)($in['title'] ?? '')) ?: 'Untitled spreadsheet', 0, 160);
        $pdo->prepare('UPDATE workbooks SET title = ? WHERE id = ?')->execute([$t, $bid]);
        out(['ok' => true]);
    }
    case 'duplicate': {
        [$bid, $role] = target($in, $u);
        $q = $pdo->prepare('SELECT title, data FROM workbooks WHERE id = ?');
        $q->execute([$bid]);
        $w = $q->fetch();
        $pdo->prepare('INSERT INTO workbooks (owner_id, title, data, updated_by) VALUES (?,?,?,?)')
            ->execute([$u, mb_substr(trim((string)($in['title'] ?? '')) ?: 'Copy of ' . $w['title'], 0, 160), $w['data'], $u]);
        out(['id' => (int)$pdo->lastInsertId()]);
    }

    case 'versions': {
        need_premium();
        [$bid, $role] = target($in, $u);
        $q = $pdo->prepare('SELECT v.id, v.rev, v.label, v.created_at, u.name FROM versions v LEFT JOIN users u ON u.id = v.created_by WHERE v.workbook_id = ? ORDER BY v.id DESC LIMIT 40');
        $q->execute([$bid]);
        out(['versions' => $q->fetchAll()]);
    }

    case 'version_get': {
        need_premium();
        [$bid, $role] = target($in, $u);
        $q = $pdo->prepare('SELECT snapshot FROM versions WHERE id = ? AND workbook_id = ?');
        $q->execute([(int)($in['version'] ?? 0), $bid]);
        $s = $q->fetchColumn();
        if (!$s) out(['error' => 'Version not found'], 404);
        out(['data' => json_decode($s, true)]);
    }

    case 'share_list': {
        [$bid, $role] = target($in, $u);
        $q = $pdo->prepare('SELECT u.id, u.name, u.email, s.role FROM shares s JOIN users u ON u.id = s.user_id WHERE s.workbook_id = ?');
        $q->execute([$bid]);
        $o = $pdo->prepare('SELECT u.name, u.email, w.link_token, w.link_role FROM workbooks w JOIN users u ON u.id = w.owner_id WHERE w.id = ?');
        $o->execute([$bid]);
        out(['people' => $q->fetchAll(), 'owner' => $o->fetch(), 'role' => $role]);
    }

    case 'share_add': {
        need_premium();
        $bid = (int)($in['id'] ?? 0);
        if (role_of($bid, $u) !== 'owner') out(['error' => 'Only the owner can share'], 403);
        $email = strtolower(trim((string)($in['email'] ?? '')));
        $r = ($in['role'] ?? 'viewer') === 'editor' ? 'editor' : 'viewer';
        $q = $pdo->prepare('SELECT id FROM users WHERE email = ? AND is_guest = 0');
        $q->execute([$email]);
        $t = $q->fetchColumn();
        if (!$t) out(['error' => 'No WebXcel account uses that e-mail yet'], 404);
        if ((int)$t === $u) out(['error' => 'You already own this spreadsheet'], 422);
        $pdo->prepare('REPLACE INTO shares (workbook_id, user_id, role) VALUES (?,?,?)')->execute([$bid, $t, $r]);
        log_act($bid, $u, 'share', "$email as $r");
        out(['ok' => true]);
    }

    case 'share_remove': {
        $bid = (int)($in['id'] ?? 0);
        if (role_of($bid, $u) !== 'owner') out(['error' => 'Only the owner can do that'], 403);
        $pdo->prepare('DELETE FROM shares WHERE workbook_id = ? AND user_id = ?')->execute([$bid, (int)($in['user'] ?? 0)]);
        out(['ok' => true]);
    }

    case 'link': {
        need_premium();
        $bid = (int)($in['id'] ?? 0);
        if (role_of($bid, $u) !== 'owner') out(['error' => 'Only the owner can do that'], 403);
        if (!empty($in['enable'])) {
            $q = $pdo->prepare('SELECT link_token FROM workbooks WHERE id = ?');
            $q->execute([$bid]);
            $tok = $q->fetchColumn() ?: bin2hex(random_bytes(16));
            $pdo->prepare("UPDATE workbooks SET link_token = ?, link_role = 'viewer' WHERE id = ?")->execute([$tok, $bid]);
            out(['token' => $tok]);
        }
        $pdo->prepare('UPDATE workbooks SET link_role = NULL WHERE id = ?')->execute([$bid]);
        out(['token' => null]);
    }

    case 'activity': {
        need_premium();
        [$bid, $role] = target($in, $u);
        $q = $pdo->prepare('SELECT a.action, a.detail, a.created_at, u.name FROM activity a LEFT JOIN users u ON u.id = a.user_id WHERE a.workbook_id = ? ORDER BY a.id DESC LIMIT 30');
        $q->execute([$bid]);
        out(['items' => $q->fetchAll()]);
    }

    default:
        out(['error' => 'Unknown action'], 404);
}
