/* men.check.js — his six pieces are on every flat board (his 12-01 "let's use my pieces"). Run: npm run test:men
   One set of renders (gen:pieces, from the saves he approved), one sheet (gen:pieces2d), and whatever draws a chess board
   from above draws that sheet: the canvases through PJCCPieces, the boards of page elements through `.cm`.
   ⚠ A PIECE THAT IS A LETTER OUT OF SOMEBODY'S FONT IS THE FAILURE. A chess symbol may be in a file only if the file is on one
   of the lists of section 5: under his pieces as the fallback, or an icon, a word or an arcade game's own creature.
   1 · the sheet   2 · the rule and the painter   3 · the boards of page elements   4 · the canvases   5 · everything else
   6 · run in a browser, with the sheet and without it */
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const sass = require('sass');
const puppeteer = require('puppeteer-core');
const { findChrome } = require('./harness');

const ROOT = path.join(__dirname, '..');
const TOWN = process.env.CHECKERTOWN_PROJECT || 'C:/Users/Nate/Documents/checker-town';
const VIDEO = process.env.CHESSWILD_BOARD || 'C:/Users/Nate/Documents/chesswild-board';
const MIRROR = path.join(ROOT, 'private/docs/godot/tournament_board');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m + (x ? '   ' + x : '')); } };
const bytes = (f) => (fs.existsSync(f) ? fs.readFileSync(f) : null);
const text = (f) => { const b = bytes(path.join(ROOT, f)); return b ? b.toString('utf8').replace(/\r\n/g, '\n') : ''; };
const ART = (f) => path.join(ROOT, 'assets/images/pieces', f);

console.log('=== HIS PIECES, ON EVERY FLAT BOARD ===');

/* ── 1 · the sheet: his renders, whole in their squares ── */
const size = (f) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', ART(f)], { encoding: 'utf8' }).trim();
const there = ['flat.webp', 'small.webp', 'raw.webp', 'from.json'].every((f) => bytes(ART(f)));
ok(there && size('flat.webp') === '1200,400' && size('raw.webp') === '1200,400' && size('small.webp') === '432,144', 'three sheets, six across and two down');
ok(there && bytes(ART('flat.webp')).length < 90000 && bytes(ART('small.webp')).length < 30000 && bytes(ART('raw.webp')).length < 60000, 'and they are light: a page gets all twelve in under 90 KB');
const from = there ? JSON.parse(bytes(ART('from.json'))) : { renders: {} };
const sha = (f) => { const b = bytes(f); return b ? crypto.createHash('sha1').update(b).digest('hex') : ''; };
const CODES = 'wb'.split('').flatMap((c) => 'PNBRQK'.split('').map((t) => c + t));
if (fs.existsSync(path.join(TOWN, 'pieces'))) {
  const old = CODES.filter((k) => from.renders[k] !== sha(path.join(TOWN, 'pieces', k + '.png')));
  ok(old.length === 0, '⭐ made from the renders the game draws, byte for byte (npm run gen:pieces2d)', old.join(' '));
}
if (fs.existsSync(path.join(VIDEO, 'pieces'))) {
  const old = CODES.filter((k) => from.renders[k] !== sha(path.join(VIDEO, 'pieces', k + '.png')));
  ok(old.length === 0, '…and the videos', old.join(' '));
}
const rgba = (f, w, h) => execFileSync('ffmpeg', ['-v', 'error', '-i', ART(f), '-vf', 'format=rgba', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 });
for (const [f, n] of [['flat.webp', 200], ['small.webp', 72]]) {
  const d = there ? rgba(f) : Buffer.alloc(0), tall = {}, cutOff = [], light = {}, line = {};
  for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) {
    let top = n, bot = -1, edge = 0, s = 0, k = 0, ring = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = ((r * n + y) * n * 6 + c * n + x) * 4, a = d[i + 3];
      if (a > 200) { top = Math.min(top, y); bot = Math.max(bot, y); s += d[i] + d[i + 1] + d[i + 2]; k++; }
      if (a > 60 && (y === 0 || x === 0 || x === n - 1)) edge++;
      // the outline: pale round Black's, dark round White's, and neither of them on the pieces themselves
      if (a > 150 && (r ? d[i + 2] > 190 && d[i + 2] - d[i + 1] > 6 : d[i] < 80 && d[i + 2] - d[i] > 2)) ring++;
    }
    const code = 'wb'[r] + 'PNBRQK'[c];
    tall[code] = bot - top;
    line[code] = ring;
    light[code] = s / Math.max(1, k) / 3;
    if (edge > 0 || bot < n * 0.9) cutOff.push(code + ' ' + top + '-' + bot + (edge ? ' on the edge' : ''));
  }
  ok(cutOff.length === 0, '⭐ ' + f + ': every piece is whole in its square and stands at the bottom of it', cutOff.join(' · '));
  ok('wb'.split('').every((s) => tall[s + 'P'] < tall[s + 'R'] && tall[s + 'R'] < tall[s + 'N'] && tall[s + 'N'] <= tall[s + 'B'] + n * 0.02 && tall[s + 'B'] <= tall[s + 'Q'] + n * 0.02 && tall[s + 'Q'] < tall[s + 'K'] + n * 0.01),
    '…at the canon heights: pawn, rook, knight, bishop, queen, king', JSON.stringify(tall));
  ok('PNBRQK'.split('').every((t) => light['w' + t] > light['b' + t] + 50), '…White\'s ivory over Black\'s ebony', JSON.stringify(light));
  ok(CODES.every((k) => line[k] > n), '…each with its thin outline', JSON.stringify(line));
}
for (const dir of [VIDEO, MIRROR]) if (fs.existsSync(path.join(dir, 'pieces2d'))) {
  const one = CODES.map((k) => bytes(path.join(dir, 'pieces2d', k + '.png')));
  ok(one.every((b) => b && b.readUInt32BE(16) === 200 && b.readUInt32BE(20) === 200), 'the board project\'s flat set is cut from it: ' + path.basename(dir));
}
if (fs.existsSync(path.join(VIDEO, 'pieces2d')) && fs.existsSync(path.join(MIRROR, 'pieces2d'))) ok(CODES.every((k) => sha(path.join(VIDEO, 'pieces2d', k + '.png')) === sha(path.join(MIRROR, 'pieces2d', k + '.png'))), '…and the mirror has the same one');
if (fs.existsSync(path.join(TOWN, 'project.godot'))) {
  const t = from.town || {}, bad = 'PNBRQK'.split('').filter((k) => { const b = bytes(path.join(TOWN, 'pieces2d', k + '.png')); return !b || b.readUInt32BE(16) !== 200 || b.readUInt32BE(20) !== 200 || sha(path.join(TOWN, 'pieces2d', k + '.png')) !== t[k]
    || !/compress\/mode=1[\s\S]*mipmaps\/generate=true/.test(String(bytes(path.join(TOWN, 'pieces2d', k + '.png.import')) || '')); });
  ok(bad.length === 0, 'Checker Town has the outlines of this same sheet, light and with mipmaps (Godot: --import)', bad.join(' '));
}
const GEN = text('tests/gen-pieces2d.js');
ok(/^const K = 1\.09, TOP = -0\.0880;/m.test(GEN) && from.k === 1.09 && from.top === -0.088, 'as big as they go with the king whole in his square');
ok(/"gen:pieces": "node tests\/gen-pieces\.js && node tests\/gen-pieces2d\.js"/.test(text('package.json')), 'a new render of his makes the sheet again');

/* Checker Town's flat boards: the site's size and the site's outline (his 12-01, "Match it to the site?": "yes") */
if (fs.existsSync(path.join(TOWN, 'project.godot'))) {
  const gd = (f) => (String(bytes(path.join(TOWN, f)) || '')).replace(/\r\n/g, '\n').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  const PA = gd('art/piece_art.gd'), site = text('assets/js/pjcc-pieces.js'), edge = /var EDGE = \{ w: '#(\w{6})', b: '#(\w{6})' \}/.exec(site) || [];
  ok(/const FLAT_K := 1\.09\b/.test(PA) && /const FLAT_TOP := -0\.088\b/.test(PA) && edge.length === 3 && PA.includes('const EDGE_W := Color("' + edge[1] + '")') && PA.includes('const EDGE_B := Color("' + edge[2] + '")')
     && /static var FLAT_FOOT: float = FLAT_TOP \+ FLAT_K \* FLOOR - 0\.5/.test(PA), 'Checker Town draws a flat piece at the site\'s size, in the site\'s two outlines', JSON.stringify(edge.slice(1)));
  ok(/ci\.draw_texture_rect\(under, Rect2\(corner, Vector2\(cell, cell\)\), false, Color\(line, alpha\)\)\s*ci\.draw_texture_rect\(raw, Rect2\(corner \+ Vector2\(\(1\.0 - FLAT_K\) \* 0\.5, FLAT_TOP\) \* cell, Vector2\(cell, cell\) \* FLAT_K\),/.test(PA),
    '…his render over the site\'s shadow and outline, colored by the side');
  const FLAT = {
    'ui/chess_table.gd': [/PieceArt\.draw_flat\(ci, p\.to_lower\(\), at, _cell, white\)/, /PieceArt\.draw_flat\(ci, p\.to_lower\(\), Vector2\(0\.0, -lift\), _cell, white\)/, /PieceArt\.want_mipmaps\(_stage\)/],
    'ui/drill_table.gd': [/PieceArt\.draw_flat\(_art, p\.to_lower\(\), at_, _cell, white\)/, /PieceArt\.want_mipmaps\(_art\)/],
    'ui/battle_table.gd': [/PieceArt\.draw_flat\(_art, t, box\.get_center\(\)/],
    'ui/campaign_table.gd': [/PieceArt\.draw_flat\(_art, pc\.to_lower\(\), _mate_box\.position[^\n]*, cell, white\)/, /PieceArt\.draw_flat\(_art, pc\.to_lower\(\), at, cell \* sc, white, a\)/, /PieceArt\.want_mipmaps\(_art\)/],
    'ui/mine_table.gd': [/PieceArt\.draw_flat\(_art, kind\.to_lower\(\), at, cell, white, fill\.a, edge\)/, /PieceArt\.want_mipmaps\(_art\)/],
    'games/chessboard.gd': [/PieceArt\.draw_flat\(self, str\(game\._men\[sq\]\), PortalBoard\.center\(sq\), PortalBoard\.CELL, false\)/],
    'rooms/board_view.gd': [/PieceArt\.draw_flat\(_art, code, at, _cell, white\)/, /PieceArt\.draw_flat\(_art, code, Vector2\.ZERO, _cell, white\)/, /PieceArt\.want_mipmaps\(_art\)/],
  };
  const off = Object.keys(FLAT).filter((f) => FLAT[f].some((re) => !re.test(gd(f))) || /PieceArt\.draw_piece\([^\n]*(?:_cell|\bcell) \*/.test(gd(f)) || /ChessArt\.draw_piece\(_art/.test(gd(f)));
  ok(off.length === 0, '⭐ …on every flat board in the game: the tables, Bootcamp, the Campaign\'s roll and hand and mate, the Sand Mine, the nightmare\'s men, your board at home', off.join(' '));
}

/* ── 2 · the one rule, and the one painter ── */
const PART = text('_sass/_pjcc-33-men.scss'), PJ = text('assets/js/pjcc-pieces.js');
ok(/@import 'pjcc-33-men';/.test(text('assets/css/style.scss')) && /^---\n[\s\S]*?\n---\n@import "pjcc-33-men";/.test(text('assets/css/men.scss')), 'the site\'s stylesheet and the game pages\' have the same rule');
const CSS = sass.compileString(PART).css.replace(/\s+/g, ' ');
ok(/:root \{ --chess-men: url\(\/assets\/images\/pieces\/flat\.webp\); \}/.test(CSS) && /html:not\(\.no-men\) \.cm \{[^}]*font-size: 0 !important;[^}]*color: transparent !important;[^}]*background-image: var\(--chess-men\) !important;[^}]*background-size: 600% 200%;[^}]*background-position: calc\(var\(--m, 0\) \* 20%\) calc\(var\(--s, 0\) \* 100%\);/.test(CSS)
   && /html:not\(\.no-men\) \.cm::before \{ content: none; \}/.test(CSS), 'it lays the sheet over the square and hides the letter, and gives the letter back when the sheet never came');
ok(/flat = pic\(IMG \+ 'pieces\/flat\.webp'\)/.test(PJ) && /tiny = pic\(IMG \+ 'pieces\/small\.webp'\)/.test(PJ) && /raw = pic\(IMG \+ 'pieces\/raw\.webp'\)/.test(PJ), 'the painter draws the same sheets');
ok(/if \(m\.state < 0 \|\| col < 0\) return letter\(/.test(PJ) && /if \(!m\.state\) return;/.test(PJ) && /S \* ctx\.getTransform\(\)\.a <= 60 \? small\(\) : null/.test(PJ) && /p\.img\.onerror = function \(\) \{ tell\(-1\); \};/.test(PJ) && /if \(!p\.state\) tell\(-1\); \}, 3000\)/.test(PJ), '⚠ down, never stuck: nothing until they come, letters if they never do');
ok(!/ctx\.filter|\bx\.filter/.test(PJ.replace(/\/\*[\s\S]*?\*\//g, '')), '⚠ and no canvas filter: Safari has none');

/* ── 3 · the boards of page elements: `cm` and the piece, on every one ── */
const NOMEN = "(function () { if (typeof Image === 'undefined') return; var i = new Image(); i.onerror = function () { document.documentElement.classList.add('no-men'); }; i.src = '/assets/images/pieces/flat.webp'; })();";
const DOM = {
  'index.md': [/<b class="mcb-p cm ' \+ \(white \? 'w' : 'b'\)[\s\S]{0,80}?' data-pc="' \+ ch \+ '"'/],
  'rating/index.html': [/<b class="rq-p cm ' \+ \(white \? 'w' : 'b'\)[\s\S]{0,80}?' data-pc="' \+ ch \+ '"'/],
  'games/fork-in-the-road/index.html': [/<b class="wk-p cm ' \+ \(white \? 'w' : 'b'\)[\s\S]{0,80}?' data-pc="' \+ ch \+ '"'/],
  'rating/game.html': [/<i class="rg-p cm ' \+ \(white \? 'w' : 'b'\) \+ '" data-pc="' \+ p \+ '">'/, /"><i class="cm" data-pc="' \+ p\.toUpperCase\(\) \+ '">'/, /\.rg-p \{ position: absolute; inset: 0;/],
  'assets/games/pjcc_duel.html': [/<b class="pc cm ' \+ \(white \? 'w' : 'b'\) \+ '" data-pc="' \+ p \+ '"/],
  'assets/games/pjcc_marchland.html': [/function pieceEl\([\s\S]{0,120}?el\.className = 'pc cm '[^\n]*\n\s*el\.setAttribute\('data-pc', pc\);/, /function makeMan\([\s\S]{0,140}?el\.className = 'pc cm '[^\n]*\n\s*el\.setAttribute\('data-pc', pc\);/,
    /if \(el\.textContent !== g\) \{ el\.textContent = g; el\.setAttribute\('data-pc', pc\); \}/, /el\.className = 'pc cm ' \+ \(\(pc >= 'A' && pc <= 'Z'\) \? 'w' : 'b'\) \+ \(i === B\.sel \? ' lift' : ''\);/,
    /var g = '<i class="cm" data-pc="' \+ \(side === 'w' \? t\.toUpperCase\(\) : t\) \+ '">'/, /mh \+= '<b class="pc cm ' [^\n]*" data-pc="' \+ pc \+ '"/, /\.warmate, #pmen, \.hand \{ --chess-men: url\(\/assets\/images\/pieces\/small\.webp\); \}/],
  'assets/games/pjcc_blindfold.html': [/function place\(sq, p\)\{[^\n]*<span class="pc cm '\+side\+'" data-pc="'\+p\+'">/, /meSq\[nm\]\.innerHTML='<span class="pc cm '[^\n]*data-pc="'\+p\+'">'[\s\S]*meSq\[nm\]\.innerHTML='<span class="pc cm '[^\n]*data-pc="'\+p\+'">'/,
    /id="me-promo" hidden>Promote to <button data-p="Q" aria-label="Queen"><i class="cm" data-pc="Q">/, /\.sq \.pc, \.me-sq \.pc \{ position: absolute; inset: 0;/],
  'assets/games/pjcc_clearance.html': [/<span class="cm ' \+ \(pc <= 'Z' \? 'wp' : 'bp'\) \+ '" data-pc="' \+ pc \+ '">/, /#diagram \{ --chess-men: url\(\/assets\/images\/pieces\/small\.webp\); \}/, /\.dsq span \{ position: absolute; inset: 0;/],
  'assets/games/pjcc_pirc.html': [/<i class="cm ' \+ \(p\.c === 'w' \? 'wp' : 'bp'\) \+ '" data-pc="' \+ \(p\.c === 'w' \? p\.t : p\.t\.toLowerCase\(\)\) \+ '">/, /\.nm-board \{ --chess-men: url\(\/assets\/images\/pieces\/small\.webp\); \}/],
  'games/park-tables/index.html': [/class="pt-promo-b" data-p="' \+ p \+ '" aria-label="' \+ nm \+ '"><i class="cm" data-pc="' \+ \(white \? p\.toUpperCase\(\) : p\) \+ '">'/, /<image href="\/assets\/images\/pieces\/small\.webp" x="' \+ \(-72 \* COL\[g\]\)/],
  'assets/games/pjcc_gauntlet.html': [/b\.innerHTML = '<i class="cm" data-pc="' \+ letter \+ '">'/],
  'academy-opening-trainer.html': [/<span class="cm" data-pc="' \+ p\[0\] \+ '" aria-hidden="true">/],
};
for (const f of Object.keys(DOM)) { const s = text(f), miss = DOM[f].filter((re) => !re.test(s)); ok(miss.length === 0, f + ': every piece on it is his', miss.map((r) => String(r).slice(0, 70)).join('  |  ')); }
const own = ['index.md', 'rating/index.html', 'games/fork-in-the-road/index.html', 'rating/game.html','assets/games/pjcc_duel.html', 'assets/games/pjcc_marchland.html', 'assets/games/pjcc_blindfold.html', 'assets/games/pjcc_clearance.html', 'assets/games/pjcc_pirc.html'];
const mute = own.filter((f) => text(f).split(NOMEN).length !== 2);
ok(mute.length === 0, '⚠ and each of them shows its letters if the sheet never comes', mute.join(' '));
const bare = Object.keys(DOM).filter((f) => f.startsWith('assets/games/') && !text(f).includes('<link rel="stylesheet" href="/assets/css/men.css">'));
ok(bare.length === 0, 'the game pages load the rule', bare.join(' '));

/* ── 4 · the canvases: one size, and painted again when his pieces come after the board ── */
const CANVAS = {
  'games/park-tables/index.html': [/PJCCPieces\.draw\(ctx, mid, mid, PC_PX \* 0\.8125/, /PJCCPieces\.ready\(function \(\) \{ paintPieces\(\); \}\)/],
  'academy-bootcamp.md': [/PJCCPieces\.draw\(ctx, mid, mid, PC_PX \* 0\.8125/, /PJCCPieces\.ready\(function \(\) \{ if \(current\) render\(\); \}\)/],
  'academy-opening-trainer.html': [/PJCCPieces\.draw\(ctx, mid, mid, PC_PX \* 0\.8125/, /PJCCPieces\.ready\(paintPieces\)/],
  'games/free-play/index.html': [/PJCCPieces\.draw\(cv\.getContext\('2d'\), 80, 80, 130,/, /PJCCPieces\.ready\(draw\)/],
  'assets/js/pjcc-game-review.js': [/PJCCPieces\.draw\([^\n]*tile \* PJCCPieces\.FIT/, /PJCCPieces\.ready\(again, true\)/],
  'assets/js/pjcc-analysis.js': [/PJCCPieces\.draw\([^\n]*t \* PJCCPieces\.FIT/, /PJCCPieces\.ready\(again, true\)/],
  'assets/js/pjcc-banner.js': [/P\.draw\(g, cx, cy, cell \* P\.FIT/, /P\.ready\(again, true\)/],
  'assets/games/pjcc_gauntlet.html': [/PJCCPieces\.draw\(ctx, c\.x, c\.y, TILE\*PJCCPieces\.FIT, p\.toUpperCase\(\), C\.colorOf\(p\), SET\.pal\)/],
  'assets/games/pjcc_fork.html': [/PJCCPieces\.draw\([^\n]*TILE \* PJCCPieces\.FIT \* scale, p\.t, p\.c\)/],
  'assets/games/pjcc_pirc.html': [/PJCCPieces\.draw\([^\n]*TILE \* PJCCPieces\.FIT \* scale, p\.t, p\.c\)/],
  'assets/games/pjcc_princess_dungeon.html': [/PJCCPieces\.draw\(/], 'assets/games/pjcc_sandmine.html': [/PJCCPieces\.draw\(/],
};
for (const f of Object.keys(CANVAS)) { const s = text(f), miss = CANVAS[f].filter((re) => !re.test(s)); ok(miss.length === 0, f + ': its canvas draws them', miss.map((r) => String(r).slice(0, 70)).join('  |  ')); }
ok(/var SET_TOP = \{[^}]*wEdge:'#3d2a10'[^}]*bEdge:'#ffe6a6' \};/.test(text('assets/games/pjcc_gauntlet.html')) && /pal = \{ wFill:s\.wFill, wEdge:s\.wEdge, bFill:s\.bFill, bEdge:s\.bEdge \}/.test(text('assets/games/pjcc_gauntlet.html')),
  '⭐ the Gauntlet still climbs (his 07-27): the outline goes to gold by the top floor');
ok(/'\/assets\/images\/pieces\/flat\.webp',/.test(text('sw.js')) && /'\/assets\/css\/men\.css', '\/assets\/images\/pieces\/raw\.webp',/.test(text('sw.js')), 'the installed app has them with no signal');

/* ── 5 · a chess symbol anywhere else is an icon, a word, or an arcade game's own creature ── */
const UNDER = ['index.md', 'rating/game.html', 'academy-bootcamp.md', 'academy-opening-trainer.html', 'games/park-tables/index.html', 'games/free-play/index.html', 'assets/js/pjcc-pieces.js',
  'assets/js/pjcc-analysis.js', 'assets/js/pjcc-game-review.js'].concat('blindfold clearance duel fork gauntlet marchland pirc'.split(' ').map((g) => 'assets/games/pjcc_' + g + '.html'));
const CREATURES = ['sky_run', 'tower_defense', 'chess_city', 'space_run'].map((g) => 'assets/games/pjcc_' + g + '.html');
const ICONS = ['assets/games/pjcc_princess_dungeon.html', 'assets/games/pjcc_battle_room.html', 'assets/games/pjcc_sandmine.html', 'assets/games/notation_run.html', 'assets/js/pjcc-gauntlet-door.js', 'assets/js/pjcc-flair.js',
  'assets/js/pjcc-auston.js', 'assets/js/pjcc-profile.js', 'assets/js/pjcc-games-data.js', 'assets/js/pjcc-face-art.js', 'assets/js/pwa-register.js', 'assets/js/pjcc-nav.js', 'assets/js/pjcc-eggs.js', 'chess-lessons.md', 'projects.md',
  'fan-art.md', 'academy.md', 'games.md', 'constellation.md', 'the-gambit/index.html', 'style.md', 'goods.md', 'educators.md', 'dossier.md', 'share-card.md', '_config.yml', 'locations.md', 'leaderboards.md', '500.html'];
const DIRS = ['_layouts/', '_data/', '_includes/', '_sass/', '_locations/', '_evolutions/', '_characters/', '_pjcc/', '_posts/', 'docs/'];
const walk = (d, out) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.') || ['node_modules', 'private', '_site', 'tests', 'vendor', 'backups'].includes(e.name)) continue;
  const f = path.join(d, e.name); if (e.isDirectory()) walk(f, out); else if (/\.(?:html|md|js|scss|css|yml)$/.test(e.name)) out.push(f); } return out; };
const SYMBOL = /[\u2654-\u265F]|&#(?:98(?:1[2-9]|2[0-3])|x265[4-9a-fA-F]);|\\u265[4-9a-fA-F]/;
const loose = walk(ROOT, []).map((f) => path.relative(ROOT, f).replace(/\\/g, '/')).filter((f) => !/^assets\/games\/checker-town\//.test(f) && SYMBOL.test(text(f))
  && !UNDER.includes(f) && !CREATURES.includes(f) && !ICONS.includes(f) && !DIRS.some((d) => f.startsWith(d)));
ok(loose.length === 0, '⭐ no chess symbol is in a file nobody has listed: a new board would be drawn in them', loose.join(' '));

/* ── 6 · run in a browser: with the sheet, and with it missing ── */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.json': 'application/json' };
const PAGE = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/assets/css/men.css"><style>.s{position:relative;width:60px;height:60px;display:inline-block}</style><body>
${'PNBRQKpnbrqk'.split('').map((p) => '<b class="s cm" data-pc="' + p + '">' + '♟' + '</b>').join('')}<canvas id="c" width="960" height="160"></canvas><canvas id="t" width="360" height="60"></canvas><canvas id="g" width="120" height="120"></canvas>
<script src="/assets/js/pjcc-pieces.js"></script><script>${NOMEN}
window.N = 0; function paint() { var x = c.getContext('2d'), y = t.getContext('2d'), z = g.getContext('2d'); x.clearRect(0, 0, 960, 160); y.clearRect(0, 0, 360, 60); z.clearRect(0, 0, 120, 120);
 'PNBRQK'.split('').forEach(function (p, i) { ['w', 'b'].forEach(function (k, r) { PJCCPieces.draw(x, i * 80 + 40, r * 80 + 40, 80 * PJCCPieces.FIT, p, k); PJCCPieces.draw(y, i * 30 + 15, r * 30 + 15, 30 * PJCCPieces.FIT, p, k); }); });
 PJCCPieces.draw(z, 60, 60, 120 * PJCCPieces.FIT, 'K', 'b', { bEdge: '#ffcc00' }); }
PJCCPieces.ready(function () { window.N++; paint(); }, true); setInterval(paint, 150); paint(); window.FIRST = [].some.call(c.getContext('2d').getImageData(0, 0, 960, 160).data, function (v) { return v; });
</script></body>`;
(async () => {
  let gone = false;
  const srv = http.createServer((q, r) => {
    const u = q.url.split('?')[0];
    if (u === '/') { r.writeHead(200, { 'Content-Type': MIME['.html'] }); return r.end(PAGE); }
    if (gone && /images\/pieces\//.test(u)) { r.writeHead(404); return r.end(); }
    if (u === '/assets/css/men.css') { r.writeHead(200, { 'Content-Type': MIME['.css'] }); return r.end(sass.compileString(PART).css); }
    fs.readFile(path.join(ROOT, u), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(u)] || 'application/octet-stream' }); r.end(b); });
  }).listen(0);
  const base = 'http://localhost:' + srv.address().port + '/';
  const br = await puppeteer.launch({ executablePath: findChrome(), headless: 'new', args: ['--no-sandbox'] });
  const look = async () => {
    const pg = await br.newPage();
    await pg.goto(base, { waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 900));
    const v = await pg.evaluate(() => {
      const ivory = (d, i) => d[i + 3] > 200 && d[i] > 165 && d[i + 1] > 160 && d[i + 2] < 225 && d[i] - d[i + 2] > 14;
      const ebony = (d, i) => d[i + 3] > 200 && Math.max(d[i], d[i + 1], d[i + 2]) < 78 && d[i] >= d[i + 2] - 2;
      const count = (cv, x, y, w, h, f) => { const d = cv.getContext('2d').getImageData(x, y, w, h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (f(d, i)) n++; return n; };
      const c = document.getElementById('c'), t = document.getElementById('t'), g = document.getElementById('g'), cm = [...document.querySelectorAll('.cm')].map((e) => { const s = getComputedStyle(e); return { pc: e.dataset.pc, bg: /pieces\/flat\.webp/.test(s.backgroundImage), at: s.backgroundPosition, size: s.backgroundSize, px: s.fontSize, color: s.color }; });
      const big = [0, 1, 2, 3, 4, 5].map((i) => [count(c, i * 80, 0, 80, 80, ivory), count(c, i * 80, 80, 80, 80, ebony)]), small = [0, 1, 2, 3, 4, 5].map((i) => [count(t, i * 30, 0, 30, 30, ivory), count(t, i * 30, 30, 30, 30, ebony)]);
      const gold = count(g, 0, 0, 120, 120, (d, i) => d[i + 3] > 200 && d[i] > 200 && d[i + 1] > 150 && d[i + 2] < 90);
      const purple = count(c, 0, 80, 480, 80, (d, i) => d[i + 3] > 200 && Math.abs(d[i] - 0x24) < 8 && Math.abs(d[i + 1] - 0x1a) < 8 && Math.abs(d[i + 2] - 0x3c) < 8);
      return { cm, big, small, gold, purple, n: window.N, first: window.FIRST, no: document.documentElement.classList.contains('no-men') };
    });
    await pg.close();
    return v;
  };
  let v = await look();
  const want = (p) => ('PNBRQK'.indexOf(p.toUpperCase()) * 20) + '% ' + (p === p.toUpperCase() ? '0%' : '100%');
  const off = v.cm.filter((e) => !e.bg || e.at !== want(e.pc) || e.size !== '600% 200%' || e.px !== '0px' || e.color !== 'rgba(0, 0, 0, 0)');
  ok(v.cm.length === 12 && off.length === 0 && !v.no, '⭐ in a browser: each of the twelve wears its own cell, its letter hidden', JSON.stringify(off[0] || ''));
  ok(v.big.every((p) => p[0] > 450 && p[1] > 450), '⭐ the painter draws all twelve, ivory and ebony', JSON.stringify(v.big));
  ok(v.small.every((p) => p[0] > 45 && p[1] > 45), '…and at a thumbnail\'s size', JSON.stringify(v.small));
  ok(v.gold > 120, '…and a room\'s own outline round one of them (the Gauntlet\'s top floor)', String(v.gold));
  ok(v.n >= 1 && v.first === false && v.purple === 0, 'nothing is drawn before they come, and the board is painted again when they have', JSON.stringify([v.n, v.first, v.purple]));
  gone = true;
  v = await look();
  ok(v.no && v.cm.every((e) => !e.bg && parseFloat(e.px) > 8 && e.color !== 'rgba(0, 0, 0, 0)'), '⚠ the sheet missing: the letters of a board of page elements are back', JSON.stringify(v.cm[0]));
  ok(v.purple > 300 && v.n >= 1, '⚠ …and a canvas draws the letters it always drew', JSON.stringify([v.purple, v.n]));
  await br.close();
  srv.close();
  console.log('  ' + pass + ' passed, ' + fail + ' failed');
  console.log('RESULT: ' + (fail ? 'FAIL' : 'PASS') + ' (' + (pass + fail) + ' checks)');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED — ' + e.message); process.exit(1); });
