/* =============================================================================
 * PJCC Pieces — the one painter of a board on a canvas: HIS SIX PIECES (Blender; his 12-01 "let's use my pieces") and
 * HIS BOARD (Chessboard5). A board made of page elements wears the same two pictures through CSS (_pjcc-33-men.scss).
 *
 *   PJCCPieces.draw(ctx, cx, cy, size, type, color, opts)
 *     cx, cy = the middle of its square          size = 0.8125 of the square it stands on
 *     type   = 'K','Q','R','B','N','P'           color = 'w' | 'b'
 *     opts.wEdge, opts.bEdge = the thin outline's color, for a room that has one of its own
 *   PJCCPieces.ready(fn, thumb) = fn when they have come, for a board that is not painted every frame (thumb: a small
 *     one, under 60 device pixels a square). Not called if they are here.
 *
 * ⚠ DOWN, NEVER STUCK. Nothing is drawn until they have come (a letter and then a piece is a flicker); if the picture
 * fails, or takes three seconds, the letters are drawn instead, and his pieces the moment they do come.
 * ========================================================================== */
(function () {
  var SOLID = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
  // Default palette of the letters: ivory pieces with a dark carve, ebony pieces with a light carve.
  var DEF = { wFill: '#f7edd4', wEdge: '#4a3618', bFill: '#241a3c', bEdge: '#efe4ff' };
  var me = document.currentScript;
  var IMG = (me && me.src ? me.src.replace(/js\/pjcc-pieces\.js.*$/, '') : '/assets/') + 'images/';

  /* A picture: asked for once, by the first board drawn and not by every page with pieces. state: 0 coming, 1 here, -1 no. */
  function pic(src) {
    var p = { img: new Image(), state: 0, wait: [] };
    function tell(s) { p.state = s; p.wait.slice().forEach(function (f) { try { f(); } catch (e) {} }); if (s === 1) p.wait = []; }
    p.img.onload = function () { tell(1); };
    p.img.onerror = function () { tell(-1); };
    p.img.src = src;
    if (root.setTimeout) root.setTimeout(function () { if (!p.state) tell(-1); }, 3000);
    return p;
  }
  var root = typeof window !== 'undefined' ? window : this;

  /* ── HIS PIECES. One sheet, six across and White over Black, made by `npm run gen:pieces2d` from the renders of the saves
     he approved. A cell is the square a piece stands on. raw.webp is the same without the outline, for a room whose outline
     is its own color (the Gauntlet's climbs to gold); it is asked for by those rooms only. */
  var ORDER = 'PNBRQK', CELL = 200, TINY = 72, FIT = 0.8125;
  var EDGE = { w: '#1c1226', b: '#f2e9ff' };
  var CANON = { '#2f2440': 1, '#241c2b': 1, '#f2e9ff': 1, '#f7f1ff': 1 };     // the site's own two outlines, and the eclipse's
  var flat = null, tiny = null, raw = null, own = {};
  function men() { return flat || (flat = pic(IMG + 'pieces/flat.webp')); }
  // ⚠ A THUMBNAIL'S OWN SHEET, its outline twice as wide: the big one shrunk under 60 device pixels a square has none left
  function small() { return tiny || (tiny = pic(IMG + 'pieces/small.webp')); }

  /* The thin outline and the shadow, round the n×n picture at (sx, sy). ⚠ No ctx.filter: Safari has none. */
  function rim(img, sx, sy, n, edge, r) {
    var cv = document.createElement('canvas'), sil = document.createElement('canvas'), x, s, i, a;
    cv.width = cv.height = sil.width = sil.height = n;
    x = cv.getContext('2d'); s = sil.getContext('2d');
    s.drawImage(img, sx, sy, n, n, 0, 0, n, n);
    s.globalCompositeOperation = 'source-in'; s.fillStyle = edge; s.fillRect(0, 0, n, n);
    x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = n * 0.05; x.shadowOffsetY = n * 0.03; x.drawImage(sil, 0, 0); x.restore();
    [[r, 0.45], [r * 0.62, 1]].forEach(function (p) {
      x.globalAlpha = p[1];
      for (i = 0; i < 24; i++) { a = i / 24 * Math.PI * 2; x.drawImage(sil, Math.cos(a) * p[0] * n, Math.sin(a) * p[0] * n); }
    });
    x.globalAlpha = 1;
    x.drawImage(img, sx, sy, n, n, 0, 0, n, n);
    return cv;
  }
  function edged(col, row, edge) {
    if (!raw) raw = pic(IMG + 'pieces/raw.webp');
    if (raw.state !== 1) return null;
    var k = row + ORDER.charAt(col) + edge;
    return own[k] || (own[k] = rim(raw.img, col * CELL, row * CELL, CELL, edge, row ? 0.0135 : 0.0125));
  }

  function draw(ctx, cx, cy, size, type, color, opts) {
    opts = opts || {};
    var col = ORDER.indexOf(type), row = color === 'w' ? 0 : 1, m = men(), S = size / FIT;
    if (m.state < 0 || col < 0) return letter(ctx, cx, cy, size, type, color, opts);
    if (!m.state) return;
    var e = row ? opts.bEdge : opts.wEdge, cut = e && !CANON[String(e).toLowerCase()] ? edged(col, row, e) : null;
    ctx.save();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    var t = !cut && ctx.getTransform && S * ctx.getTransform().a <= 60 ? small() : null;
    if (cut) ctx.drawImage(cut, cx - S / 2, cy - S / 2, S, S);
    else if (t && t.state === 1) ctx.drawImage(t.img, col * TINY, row * TINY, TINY, TINY, cx - S / 2, cy - S / 2, S, S);
    else ctx.drawImage(m.img, col * CELL, row * CELL, CELL, CELL, cx - S / 2, cy - S / 2, S, S);
    ctx.restore();
  }
  function ready(fn, thumb) {
    [men(), thumb ? small() : null].forEach(function (m) { if (m && m.state !== 1 && m.wait.length < 64) m.wait.push(fn); });
  }

  function letter(ctx, cx, cy, size, type, color, opts) {
    var g = SOLID[type] || '?';
    var fill = color === 'w' ? (opts.wFill || DEF.wFill) : (opts.bFill || DEF.bFill);
    var edge = color === 'w' ? (opts.wEdge || DEF.wEdge) : (opts.bEdge || DEF.bEdge);
    var y = cy + size * 0.02;           // optical centering for these glyphs

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // grounded shadow under the piece
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + size * 0.40, size * 0.33, size * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '900 ' + Math.round(size) + 'px "Segoe UI Symbol","Apple Symbols","Noto Sans Symbols2",serif';

    // soft cast shadow of the glyph itself
    ctx.fillStyle = 'rgba(0,0,0,0.40)';
    ctx.fillText(g, cx + size * 0.035, y + size * 0.06);

    // carved body: thick contrasting outline, then the fill
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = Math.max(2.5, size * 0.085);
    ctx.strokeStyle = edge;
    ctx.strokeText(g, cx, y);
    ctx.fillStyle = fill;
    ctx.fillText(g, cx, y);

    ctx.restore();
  }

  /* ⭐ HIS OWN BOARD (Chessboard5, his 12-01: "let's make sure my board is being used universally"), for every board drawn
     on a canvas: the 64 squares in his wood, the same picture the pages lay under theirs (--chess-board).

       PJCCPieces.board(ctx, x, y, size, opts)
         opts.lt, opts.dk   the two woods' colors as the page has them now: they are there until the picture has loaded,
                            and an event that changes them (a total eclipse) is drawn in them, with his grain over it
         opts.again         called once when it loads, for a board that is not painted every frame
     Returns true once it is his picture. */
  var LT = '#b78241', DK = '#5c371d', art = null;
  function board(ctx, x, y, size, opts) {
    opts = opts || {};
    if (!art) art = pic(IMG + 'board/squares.webp');
    var lt = opts.lt || LT, dk = opts.dk || DK, same = lt.toLowerCase() === LT, t = size / 8, up = art.state === 1;
    if (!up && opts.again && art.wait.length < 64) art.wait.push(opts.again);
    if (!up || !same) for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) {
      ctx.fillStyle = (r + f) % 2 === 0 ? lt : dk;
      ctx.fillRect(x + f * t, y + r * t, t, t);
    }
    if (!up) return false;
    ctx.save();
    if (!same) { ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.6; }
    ctx.drawImage(art.img, x, y, size, size);
    ctx.restore();
    return true;
  }

  root.PJCCPieces = { draw: draw, board: board, ready: ready, rim: rim, LT: LT, DK: DK, SOLID: SOLID, ORDER: ORDER, CELL: CELL, TINY: TINY, FIT: FIT, EDGE: EDGE };
})();
