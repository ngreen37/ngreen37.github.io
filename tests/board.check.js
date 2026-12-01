/* board.check.js — his board is on every board (his 12-01: "let's make sure my board is being used universally ... Put
   chessboard5 into the gauntlet and everywhere else"). Run: npm run test:board
   One save (Chessboard5.blend), one generator (npm run gen:board), and everything that shows a chess board is made from it:
   the rooms in 3D, the flat boards in the pages and on the canvases, Checker Town's tables, the videos.
   ⚠ A BOARD OF ANYBODY'S MAKING BUT HIS IS THE FAILURE: the old woods may not come back anywhere, no other chess site's colors
   may be in ours, and a checkered drawing on neither list of section 8 fails (seven boards were missed by looking, 12-01). */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const TOWN = process.env.CHECKERTOWN_PROJECT || 'C:/Users/Nate/Documents/checker-town';
const VIDEO = process.env.CHESSWILD_BOARD || 'C:/Users/Nate/Documents/chesswild-board';
const MIRROR = path.join(ROOT, 'private/docs/godot/tournament_board');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m + (x ? '   ' + x : '')); } };
const bytes = (f) => (fs.existsSync(f) ? fs.readFileSync(f) : null);
const text = (f) => { const b = bytes(path.isAbsolute(f) ? f : path.join(ROOT, f)); return b ? b.toString('utf8').replace(/\r\n/g, '\n') : ''; };
const same = (a, b) => { const x = bytes(a), y = bytes(b); return !!x && !!y && x.equals(y); };
const site = (f) => path.join(ROOT, f);

console.log('=== HIS BOARD, EVERYWHERE ===');
const CANON = text('_sass/_pjcc-22-chess-canon.scss');
const root0 = CANON.slice(CANON.indexOf(':root {'), CANON.indexOf('}', CANON.indexOf(':root {')));
const tok = (n) => ((new RegExp('--' + n + ':\\s*(#[0-9a-fA-F]{6})').exec(root0) || [])[1] || '').toLowerCase();
const LT = tok('chess-lt'), DK = tok('chess-dk'), FRAME = tok('chess-frame');
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/* ── 1 · one save, one generator, the same board in every place ── */
const GEN = text('tests/gen-board.js'), PY = text('tests/blender-board.py');
ok(/^const APPROVED = 'Chessboard5';/m.test(GEN), 'the save is the one he named, and only he changes it');
ok(/turn = 90 if value\(a1\) > value\(b1\) else 0/.test(PY), 'a1 is a dark square whichever way he models it');
const squares = site('assets/images/board/squares.webp'), model = site('assets/models/board3d/board.glb');
ok(!!bytes(squares) && !!bytes(model), 'the site has his board, flat and in 3D');
const town = fs.existsSync(path.join(TOWN, 'project.godot')), video = fs.existsSync(path.join(VIDEO, 'project.godot')), mirror = fs.existsSync(path.join(MIRROR, 'main.gd'));
if (town) ok(same(squares, path.join(TOWN, 'board3d/squares.webp')), 'Checker Town\'s flat board is the site\'s picture, byte for byte');
if (town && mirror) ok(same(path.join(TOWN, 'board3d/board.glb'), path.join(MIRROR, 'board3d/board.glb')), '…and its 3D board the videos\' model, byte for byte');
if (video && mirror) ok(['board3d/board.glb', 'board3d/wood/top.jpg', 'board3d/wood/edge.jpg', 'board/board.png'].every((f) => same(path.join(VIDEO, f), path.join(MIRROR, f))),
  'the videos\' board and the private mirror\'s are the same files');
const glb = (f) => { const b = bytes(f); return b ? JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString()) : { meshes: [], materials: [], accessors: [] }; };
const span = (j) => [0, 1, 2].map((i) => { const v = j.meshes.flatMap((m) => m.primitives.map((q) => j.accessors[q.attributes.POSITION])); return [Math.min(...v.map((a) => a.min[i])), Math.max(...v.map((a) => a.max[i]))]; });
const web = glb(model), sp = span(web);
ok(web.materials.map((m) => m.name).sort().join() === 'BoardEdge,BoardTop' && web.materials.every((m) => m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture)
   && (web.images || []).length === 2 && web.images.every((i) => i.mimeType === 'image/webp'), 'the site\'s model carries his wood inside it', JSON.stringify(web.materials.map((m) => m.name)));
ok(Math.abs(sp[0][0] + sp[0][1]) < 0.01 && Math.abs(sp[2][1] - sp[0][1]) < 0.01 && sp[0][1] > 4.3 && Math.abs(sp[1][1]) < 0.01, 'one square is one unit, the playing side at 0', JSON.stringify(sp));
if (town) {
  const t = span(glb(path.join(TOWN, 'board3d/board.glb')));
  ok(t.every((r, i) => r.every((v, k) => Math.abs(v - sp[i][k]) < 0.001)), '…the same board as the game\'s', JSON.stringify(t));
}
ok(bytes(model) && bytes(model).length < 90000 && bytes(squares) && bytes(squares).length < 90000, 'and it is light: a page gets it whole in under 180 KB', [model, squares].map((f) => bytes(f) && bytes(f).length).join(' + '));

/* ── 2 · its colors are its own ── */
// the boards every other chess site is known by: their browns, their greens, their blues
const THEIRS = /f0d9b5|b58863|eeeed2|769656|ebecd0|739552|779556|dee3e6|8ca2ad|ffce9e|d18b47/i;
if (bytes(squares)) {
  const N = 256, c = N / 8, at = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'board-')), 's.raw');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', squares, '-vf', `scale=1024:1024,format=rgb24,scale=${N}:${N}:flags=neighbor`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', at]);
  const px = fs.readFileSync(at), sum = [[0, 0, 0], [0, 0, 0]], n = [0, 0];
  fs.rmSync(path.dirname(at), { recursive: true, force: true });
  const one = (f, r) => { const s = [0, 0, 0]; let k = 0; for (let y = r * c + c / 4; y < r * c + c * 3 / 4; y++) for (let x = f * c + c / 4; x < f * c + c * 3 / 4; x++) { for (let i = 0; i < 3; i++) s[i] += px[(y * N + x) * 3 + i]; k++; } return s.map((v) => v / k); };
  const all = [];
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const v = one(f, r), k = (r + f) % 2; all.push([k, v]); n[k]++; for (let i = 0; i < 3; i++) sum[k][i] += v[i]; }
  const lt = sum[0].map((v) => v / n[0]), dk = sum[1].map((v) => v / n[1]), lum = (v) => v[0] + v[1] + v[2];
  ok(all.every(([k, v]) => (lum(v) > (lum(lt) + lum(dk)) / 2) === (k === 0)), 'the picture is a chess board: a8 and h1 light, a1 and h8 dark, 64 squares');
  const off = (a, h) => Math.max(...a.map((v, i) => Math.abs(v - rgb(h)[i])));
  ok(LT && DK && off(lt, LT) <= 4 && off(dk, DK) <= 4, '⭐ --chess-lt and --chess-dk are the woods of the picture', `${LT} ${lt.map(Math.round)}  ${DK} ${dk.map(Math.round)}`);
}
const lens = text('assets/js/pjcc-board3d.js'), art = text('assets/js/pjcc-pieces.js');
const copies = [
  ['pjcc-board3d.js', lens, `var WOOD = '${LT}';`], ['pjcc-board3d.js', lens, `'--chess-dk', '${DK}')`], ['pjcc-board3d.js', lens, `'--chess-frame', '${FRAME}')`],
  ['pjcc-pieces.js', art, `var LT = '${LT}', DK = '${DK}'`], ['pjcc-game-review.js', text('assets/js/pjcc-game-review.js'), `'--chess-lt', '${LT}'), DK = v('--chess-dk', '${DK}')`],
  ['pjcc-analysis.js', text('assets/js/pjcc-analysis.js'), `'--chess-lt', '${LT}'), DK = v('--chess-dk', '${DK}')`],
  ['pjcc-banner.js', text('assets/js/pjcc-banner.js'), `var LIGHT = '${LT}';\n  var DARK = '${DK}';\n  var FRAME = '${FRAME}';`],
  ['pjcc_gauntlet.html', text('assets/games/pjcc_gauntlet.html'), `var LIGHT = '${LT}', DARK = '${DK}', FRAME = '${FRAME}';`],
  ['pjcc_fork.html', text('assets/games/pjcc_fork.html'), `light: '${LT}', dark: '${DK}', frame: '${FRAME}'`], ['pjcc_pirc.html', text('assets/games/pjcc_pirc.html'), `light: '${LT}', dark: '${DK}'`],
  ['pjcc_duel.html', text('assets/games/pjcc_duel.html'), `--chess-lt: ${LT};\n    --chess-dk: ${DK};\n    --chess-frame: ${FRAME};`],
  ['pjcc_marchland.html', text('assets/games/pjcc_marchland.html'), `--chess-lt: ${LT};\n    --chess-dk: ${DK};\n    --chess-frame: ${FRAME};`],
  ['pjcc_blindfold.html', text('assets/games/pjcc_blindfold.html'), `--chess-lt: ${LT}; --chess-dk: ${DK};`],
];
const bare = (h) => h.slice(1);
if (town) copies.push(['chess_table.gd', text(path.join(TOWN, 'ui/chess_table.gd')), `const LT := Color("${bare(LT)}")`], ['chess_table.gd', text(path.join(TOWN, 'ui/chess_table.gd')), `const DK := Color("${bare(DK)}")`],
  ['chess_table.gd', text(path.join(TOWN, 'ui/chess_table.gd')), `const FRAME := Color("${bare(FRAME)}")`]);
if (mirror) ['col_light: Color = Color("' + bare(LT), 'col_dark: Color = Color("' + bare(DK), 'col_frame: Color = Color("' + bare(FRAME)].forEach((s) => copies.push(['board_view.gd', text(path.join(MIRROR, 'board_view.gd')), s]));
const stray = copies.filter(([, s, want]) => !s.includes(want)).map(([f, , want]) => f + ' lacks ' + want.replace(/\s+/g, ' '));
ok(stray.length === 0, '⭐ and every copy of them is the same three colors', stray.join(' · '));

/* ── 3 · the pages: the picture behind the squares, which have no color of their own ── */
const PIC = 'url(/assets/images/board/squares.webp) center / 100% 100% no-repeat';
ok(root0.includes('--chess-board: ' + PIC) && /repeating-conic-gradient\(var\(--chess-dk\) 0 25%, var\(--chess-lt\) 0 50%\) 0 0 \/ 25% 25%/.test(root0), 'the canon carries his picture, over checks that stand in while it loads');
const rule = (/\n([^\n]*::before[^{]*)\{\s*content: ''; position: absolute; inset: 0; background: var\(--chess-board\); filter: var\(--chess-cast\);[^}]*\}/.exec(CANON) || ['', ''])[1];
const PAGES = [['games/park-tables/index.html', '.pt-sq.lt', '.pt-sq.dk', '.pt-board::before'], ['academy-bootcamp.md', '.bc-sq.lt', '.bc-sq.dk', '.bc-board::before'],
  ['academy-opening-trainer.html', '.ot-sq.lt', '.ot-sq.dk', '.ot-board::before'], ['index.md', '.mcb-sq', '.mcb-sq.d', '.mcb-grid::before'],
  ['games/free-play/index.html', '.fp-c.lt', '.fp-c.dk', '.fp-board::before'],
  ['rating/index.html', '.rq-sq', '.rq-sq.d', '.rq-grid::before'], ['rating/game.html', '.rg-sq', '.rg-sq.d', '.rg-grid::before'], ['_sass/_pjcc-32-wc.scss', '.wc-sq.lt', '.wc-sq.dk', '.wc-board::before']];
const body = (src, sel) => { const at = src.indexOf('\n' + sel + ' {'); return at < 0 ? '' : src.slice(at, src.indexOf('}', at)); };
for (const [f, lt, dk, board] of PAGES) {
  const s = text(f);
  ok(rule.split(',').map((x) => x.trim()).includes(board) && [lt, dk].every((sel) => /background-color: transparent;/.test(body(s, sel)) && !/var\(--chess-(?:lt|dk|grain)/.test(body(s, sel))),
    f + ': his board is behind its squares, and they are clear', [lt, dk].map((sel) => body(s, sel).replace(/\s+/g, ' ').slice(0, 90)).join(' · '));
}
ok(/transition: filter 1\.2s ease/.test(CANON.slice(CANON.indexOf('.pt-board::before'), CANON.indexOf('.pt-board::before') + 420)) && /html\.eclipse-total \{[^}]*--chess-cast: grayscale/.test(CANON)
   && /\.pt-in-lab \.pt-board \{[^}]*--chess-cast: grayscale/.test(text('games/park-tables/index.html')), 'a total eclipse and the analysis board change its light, and it is still his wood');
for (const f of ['assets/games/pjcc_duel.html', 'assets/games/pjcc_marchland.html']) ok(text(f).includes('--chess-board: ' + PIC) && /\.sqs::before \{ content: ''; position: absolute; inset: 0; background: var\(--chess-board\); pointer-events: none; \}/.test(text(f)) && /\n  \.sq \{ position: relative;/.test(text(f)), f + ': it stands alone, and stands on his board');
for (const f of ['assets/games/pjcc_duel.html', 'assets/games/pjcc_marchland.html']) ok(/\n  \.pc \{[^}]*paint-order: stroke fill/.test(text(f)), '⚠ ' + f + ': a piece is its own color, not its outline\'s (the Duel\'s two sides were swapped, 12-01)');
const own = (b) => new RegExp(b + "::before \\{ content: ''; position: absolute; inset: 0; background: " + (PIC + ',\n      repeating-conic-gradient(' + DK + ' 0 25%, ' + LT + ' 0 50%) 0 0 / 25% 25%').replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '; pointer-events: none; \\}');
const CL = text('assets/games/pjcc_clearance.html'), PR = text('assets/games/pjcc_pirc.html');
ok(own('#diagram').test(CL) && /#diagram \{ position: relative;/.test(CL) && /\n  \.dsq \{ position: relative;/.test(CL) && /\.dsq\.light, \.dsq\.dark \{ background: transparent; \}/.test(CL) && /dsq\(r, c, DGLYPH\[ch\.toLowerCase\(\)\] \|\| '', ch <= 'Z'\)/.test(CL) && /&#xFE0E;<\/span>/.test(CL),
  'the Clearance exam\'s diagrams are on it, both sides drawn solid');
ok(own('\\.nm-board').test(PR) && /\n  \.nm-board \{ position: relative;/.test(PR) && /\.nm-board \.cell \{ position: relative;/.test(PR) && /\.nm-board \.cell\.lt, \.nm-board \.cell\.dk \{ background: transparent; \}/.test(PR) && /String\.fromCharCode\(0xFE0E\)/.test(PR), 'and the Pirc\'s name quiz');
const BF = text('assets/games/pjcc_blindfold.html');
ok(BF.includes('--chess-board: ' + PIC) && /#board::before, #me-board::before \{ content: ''; position: absolute; inset: 0 0 18px 18px; background: var\(--chess-board\);/.test(BF) && !/\.(?:me-)?sq\.(?:light|dark) ?\{ ?background: ?var\(--(?:light|dark)\)/.test(BF),
  'Blindfold: both its boards are his');

/* ── 4 · the canvases ── */
ok(/window\.PJCCPieces = \{ draw: draw, board: board,/.test(art) && /images\/board\/squares\.webp/.test(art) && /if \(!up \|\| !same\) for/.test(art), 'one painter draws it on a canvas, and checks stand in until it has come');
const CANVAS = [['assets/games/pjcc_gauntlet.html', /PJCCPieces\.board\(ctx, BX, BY, BOARD, \{ lt:LIGHT, dk:DARK \}\);/], ['assets/games/pjcc_fork.html', /PJCCPieces\.board\(ctx, BX, BY, BOARD, \{ lt: C\.light, dk: C\.dark \}\);/],
  ['assets/games/pjcc_pirc.html', /PJCCPieces\.board\(ctx, BX, BY, BOARD, \{ lt: C\.light, dk: C\.dark \}\);/], ['assets/js/pjcc-game-review.js', /PJCCPieces\.board\(ctx, 0, 0, REVIEW_PX, \{ lt: LT, dk: DK, again: /],
  ['assets/js/pjcc-analysis.js', /PJCCPieces\.board\(ctx, 0, 0, size, \{ lt: LT, dk: DK, again: /], ['assets/js/pjcc-banner.js', /P\.board\(g, pad, pad, cell \* 8, \{ again: /]];
for (const [f, re] of CANVAS) ok(re.test(text(f)), f + ': his board, through the one painter');
ok(!/SET\.(?:light|dark|frame)\b|woods:/.test(text('assets/games/pjcc_gauntlet.html')) && !/woods:/.test(text('assets/games/pjcc_pirc.html')), '⭐ the Gauntlet is on it on every floor, and no room hands the 3D board woods of its own');

const DU = text('assets/games/pjcc_princess_dungeon.html');
ok(DU.includes(`{ name: 'Checker Town', light: '${LT}', dark: '${DK}', edge: '${FRAME}', his: true }`) && /if \(bm\.his\) \{[^\n]*\n\s*ctx\.save\(\);\n\s*ctx\.beginPath\(\); ctx\.rect\(BX, BY, BOARD, BOARD\); ctx\.clip\(\);\n\s*PJCCPieces\.board\(ctx, BX, BY, TILE \* 8, \{ lt: bm\.light, dk: bm\.dark \}\);/.test(DU) && /if \(!bm\.his\) \{/.test(DU),
  'Princess Dungeon\'s first floors are his board');

/* ── 5 · the rooms in 3D ── */
ok(/new T\.GLTFLoader\(\)\.load\(BOARD, function \(g\) \{ ok\(\['board', g\.scene\]\); \}, undefined, function \(\) \{ ok\(\['board', null\]\); \}\);/.test(lens)
   && /if \(this\.M\.board\) this\.wear\(G, lt\); else this\.drawn\(G, lt, dk, fr\);/.test(lens) && /var BOARD = BASE \+ 'models\/board3d\/board\.glb';/.test(lens), 'the rooms\' 3D board is his model, and a page it did not reach still plays');
const lit = (s, re) => +((re.exec(s) || [])[1]);
ok(lit(GEN, /^const LIT = ([\d.]+);/m) > 1 && lit(GEN, /^const LIT = ([\d.]+);/m) === lit(lens, /var LIT = ([\d.]+);/), 'lit as the flat picture is');
if (town) {
  const b3 = text(path.join(TOWN, 'ui/board3d.gd')), n = (k) => +((new RegExp('const ' + k + ' := ([\\d.]+)').exec(b3) || [])[1]);
  ok(/if not _wear\(\):\n\t\t_drawn\(lt, dk, frame\)/.test(b3) && /m\.albedo_texture = load\(HIS \+ which \+ "\.webp"\)/.test(b3), 'Checker Town\'s 3D board is his model in his wood');
  ok(Math.abs(n('HALF') - sp[0][1]) < 0.001 && Math.abs(n('DEEP') + sp[1][0]) < 0.001, '…measured as it is', `${n('HALF')} ${n('DEEP')} against ${sp[0][1].toFixed(3)} ${(-sp[1][0]).toFixed(3)}`);
  const paints = { 'chess_table.gd': /BoardArt\.paint\(_stage, _board\)/, 'drill_table.gd': /BoardArt\.paint\(_art, _board\)/, 'campaign_table.gd': /BoardArt\.paint\(_art, _mate_box\)[\s\S]*BoardArt\.paint\(_art, _preview\)/ };
  const unpainted = Object.keys(paints).filter((f) => !paints[f].test(text(path.join(TOWN, 'ui', f))));
  ok(unpainted.length === 0, '…and every flat board at its tables is his picture', unpainted.join(' '));
  const others = fs.readdirSync(path.join(TOWN, 'ui')).filter((f) => f.endsWith('.gd') && /\b(?:ChessTable\.)?LT if\b/.test(text(path.join(TOWN, 'ui', f))) && !(f in paints));
  ok(others.length === 0, '…no table draws squares of its own', others.join(' '));
  const ba = text(path.join(TOWN, 'art/board_art.gd'));
  ok(ba.includes('const LT := Color("' + bare(LT) + '")') && ba.includes('const DK := Color("' + bare(DK) + '")') && ba.includes('const FRAME := Color("' + bare(FRAME) + '")') && /static func paint\(ci: CanvasItem, r: Rect2, key: bool = true\) -> bool:/.test(ba),
    'Checker Town has one place his board is drawn from above');
  // the rooms: the big ones are his picture, the ones too small for it are in its woods
  const rooms = { 'rooms/hall.gd': /if not BoardArt\.paint\(self, Rect2\(-half, -half, half \* 2\.0, half \* 2\.0\), false\):/, 'rooms/board_view.gd': /if not BoardArt\.paint\(_art, _board\):/, 'rooms/photo.gd': /Vector2\(0, 1\)\]\), BoardArt\.tex\(\)\)/,
    'games/chessboard.gd': /if not BoardArt\.paint\(self, BOARD, false\):/, 'games/crossing.gd': /if _sea or not BoardArt\.paint\(self, BOARD, false\):/, 'rooms/park.gd': /const LIGHT := BoardArt\.LT/, 'town/parts/table_grove.gd': /const LIGHT := BoardArt\.LT/,
    'town/town.gd': /_draw_board\(SQUARE_BOARD, 30\.0, BoardArt\.LT, BoardArt\.DK, BoardArt\.FRAME, true\)[\s\S]*_draw_board\(DUNGEON_BOARD, DUNGEON_CELL, BoardArt\.LT, BoardArt\.DK, CRATER_RIM, true\)[\s\S]*if his and BoardArt\.paint\(self, Rect2\(center - Vector2\(half, half\), Vector2\(half, half\) \* 2\.0\), false\):\n\t\treturn/,
    'town/parts/puzzle_champ.gd': /BoardArt\.LT if \(r \+ c\) % 2 == 0 else BoardArt\.DK/, 'rooms/maxwell_home.gd': /const BOARD_LT := BoardArt\.LT/, 'rooms/home.gd': /BoardArt\.LT if \(r \+ f\) % 2 == 0 else BoardArt\.DK/ };
  const bare_ = Object.keys(rooms).filter((f) => !rooms[f].test(text(path.join(TOWN, f))));
  ok(bare_.length === 0, '⭐ the Assembly, Chess City, the crossing, the board at home, the park tables: every board in the town is his', bare_.join(' '));
  // every checkered drawing in the game: his, or a world of its own and why
  const gd = (d, out) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.') || e.name === 'tests') continue; const f = path.join(d, e.name); if (e.isDirectory()) gd(f, out); else if (e.name.endsWith('.gd')) out.push(f); } return out; };
  const oldT = gd(TOWN, []).filter((f) => /"e9d3a4"|"9c5f33"|"4a3320"/i.test(text(f))).map((f) => path.relative(TOWN, f));
  ok(oldT.length === 0, '…and the old woods are gone from the game', oldT.join(' '));
  const HIS_T = ['art/board_art.gd', 'games/chessboard.gd', 'games/crossing.gd', 'rooms/board_view.gd', 'rooms/hall.gd', 'rooms/home.gd', 'rooms/maxwell_home.gd', 'rooms/park.gd', 'rooms/photo.gd',
    'town/parts/puzzle_champ.gd', 'town/parts/table_grove.gd', 'town/town.gd', 'ui/board3d.gd', 'ui/campaign_table.gd', 'ui/chess_table.gd', 'ui/drill_table.gd'];
  const OWN_T = { 'games/campaign/campaign_rules.gd': 'rules, nothing drawn', 'games/dream.gd': 'the dream', 'games/mine.gd': 'the shaft\'s floor', 'games/sea_board.gd': 'the sea', 'people/knight.gd': 'a saddle cloth', 'rooms/academy.gd': 'a floor',
    'rooms/parked/arcade.gd': 'a floor', 'rooms/secret.gd': 'stone', 'ui/mine_table.gd': 'sand', 'ui/notation_table.gd': 'lanes' };
  const newT = gd(TOWN, []).map((f) => path.relative(TOWN, f).replace(/\\/g, '/')).filter((f) => /\([^;,\n]{0,24}\+[^;,\n]{0,24}\)\s*%\s*2\b/.test(text(path.join(TOWN, f))) && !HIS_T.includes(f) && !OWN_T[f]);
  ok(newT.length === 0, '⭐ and no board in it is nobody\'s: each is his, or a world of its own with a reason', newT.join(' '));
  const theirsT = gd(TOWN, []).filter((f) => THEIRS.test(text(f))).map((f) => path.relative(TOWN, f));
  ok(theirsT.length === 0, '…nor in another site\'s colors', theirsT.join(' '));
}

/* ── 6 · the videos ── */
if (mirror) {
  const bv = text(path.join(MIRROR, 'board_view.gd')), tb = text(path.join(MIRROR, 'tilt_board.gd'));
  ok(/if _wood == null and ResourceLoader\.exists\(board_art\):\n\t\t_wood = load\(board_art\) as Texture2D/.test(bv) && /draw_texture_rect\(_wood, /.test(bv) && /^var _wood: Texture2D/m.test(bv),
    '⚠ the square and wide cuts keep hold of his picture: loaded and let go, it was drawn as a white square (12-01)');
  ok(/if _his_board\(\):\n\t\t_letters\(\)\n\t\treturn/.test(tb), 'the tilted cut stands on his model');
}

/* ── 7 · nothing of the old board is left, and a phone with no signal has the new one ── */
const OLD = /#e9d3a4|#9c5f33|chess-grain/i, kept = ['assets/js/pjcc-profile.js'];     // (a frame in the shop is named Maple & Walnut)
const walk = (d, out) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'private' || e.name === '_site' || e.name === 'tests' || e.name === 'vendor') continue;
  const f = path.join(d, e.name); if (e.isDirectory()) walk(f, out); else if (/\.(?:html|md|js|scss|css)$/.test(e.name)) out.push(f); } return out; };
const old = walk(ROOT, []).map((f) => path.relative(ROOT, f).replace(/\\/g, '/')).filter((f) => !kept.includes(f) && !/^docs\//.test(f) && OLD.test(text(f)));
ok(old.length === 0, '⭐ the old woods are gone from every page and script', old.join(' '));

/* ── 8 · every checkered drawing on the site: his, or a world of its own and why ── */
const HIS = ['academy-bootcamp.md', 'academy-opening-trainer.html', 'index.md', 'rating/game.html', 'games/free-play/index.html', 'games/park-tables/index.html', 'assets/games/pjcc_blindfold.html',
  'assets/games/pjcc_clearance.html', 'assets/games/pjcc_duel.html', 'assets/games/pjcc_fork.html', 'assets/games/pjcc_marchland.html', 'assets/games/pjcc_pirc.html', 'assets/games/pjcc_princess_dungeon.html',
  'assets/js/pjcc-analysis.js', 'assets/js/pjcc-banner.js', 'assets/js/pjcc-board3d.js', 'assets/js/pjcc-chess.js', 'assets/js/pjcc-game-review.js', 'assets/js/pjcc-pieces.js', 'assets/js/pjcc-wc.js'];
const OWN = { 'assets/games/notation_run.html': 'lanes', 'assets/games/pjcc_battle_room.html': 'shut 2026-07-14, no page', 'assets/games/pjcc_chess_city.html': 'stone', 'assets/games/pjcc_sandmine.html': 'sand', 'share-card.md': 'a faint band' };
const files = walk(ROOT, []).map((f) => path.relative(ROOT, f).replace(/\\/g, '/')).filter((f) => !/^docs\//.test(f) && !/^assets\/games\/checker-town\//.test(f));
const unlisted = files.filter((f) => /\+[^;,\n]{0,24}\)\s*(?:%\s*2\b|&\s*1\b)/.test(text(f)) && !HIS.includes(f) && !OWN[f]);
ok(unlisted.length === 0, '⭐ no board on the site is nobody\'s: each is his, or a world of its own with a reason', unlisted.join(' '));
const theirs = files.filter((f) => THEIRS.test(text(f)));
ok(theirs.length === 0, '⭐ and none is in another chess site\'s colors (Princess Dungeon\'s was, until 12-01)', theirs.join(' '));
ok(/const PRECACHE = \[[\s\S]*?'\/assets\/images\/board\/squares\.webp'[\s\S]*?\];/.test(text('sw.js')), 'the installed app has his board with no signal');

console.log('  ' + pass + ' passed, ' + fail + ' failed');
console.log('RESULT: ' + (fail ? 'FAIL' : 'PASS') + ' (' + (pass + fail) + ' checks)');
process.exit(fail ? 1 : 0);
