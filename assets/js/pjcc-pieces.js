/* =============================================================================
 * PJCC Pieces — one shared chess-piece look used across the canvas games
 * (Tabiya, Fork in the Road, Sand Mine Depths). A flat, high-contrast
 * "carved" piece: a bold outlined glyph with a soft drop shadow — far more
 * recognizable than a glossy disc, and themeable via a palette override.
 *
 *   PJCCPieces.draw(ctx, cx, cy, size, type, color, opts)
 *     size  = glyph height in px (≈ tile * 0.85 reads well)
 *     type  = 'K','Q','R','B','N','P'
 *     color = 'w' | 'b'
 *     opts  = { wFill, wEdge, bFill, bEdge, ring }  (all optional)
 * ========================================================================== */
(function () {
  var SOLID = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
  // Default palette: ivory pieces with a dark carve, ebony pieces with a light carve.
  var DEF = { wFill: '#f7edd4', wEdge: '#4a3618', bFill: '#241a3c', bEdge: '#efe4ff' };

  function draw(ctx, cx, cy, size, type, color, opts) {
    opts = opts || {};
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
     Returns true once it is his picture. ⚠ It is asked for by the first board drawn, not by every page with pieces. */
  var LT = '#b78241', DK = '#5c371d', me = document.currentScript;
  var ART = (me && me.src ? me.src.replace(/js\/pjcc-pieces\.js.*$/, '') : '/assets/') + 'images/board/squares.webp';
  var art = null, up = false, waiting = [];
  function board(ctx, x, y, size, opts) {
    opts = opts || {};
    var lt = opts.lt || LT, dk = opts.dk || DK, same = lt.toLowerCase() === LT, t = size / 8;
    if (!art) {
      art = new Image();
      art.onload = function () { up = true; waiting.splice(0).forEach(function (f) { try { f(); } catch (e) {} }); };
      art.src = ART;
    }
    if (!up && opts.again && waiting.length < 64) waiting.push(opts.again);
    if (!up || !same) for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) {
      ctx.fillStyle = (r + f) % 2 === 0 ? lt : dk;
      ctx.fillRect(x + f * t, y + r * t, t, t);
    }
    if (!up) return false;
    ctx.save();
    if (!same) { ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.6; }
    ctx.drawImage(art, x, y, size, size);
    ctx.restore();
    return true;
  }

  window.PJCCPieces = { draw: draw, board: board, LT: LT, DK: DK, SOLID: SOLID };
})();
