---
noindex: true
sitemap: false
layout: page
title: Share Card Maker
permalink: /share-card/
brand: mcpuppy
---

<div class="sc-head">
  <p class="sc-eyebrow">◈ Utility — social preview image</p>
  <h1>Share Card Maker</h1>
  <p class="sc-sub">Draws the 1200×630 image that shows when someone shares a link to the site (the Open-Graph card). Click <b>Download</b> for an exact-size JPG, drop it in <code>/assets/images/</code>, and point <code>_config.yml</code> <code>image:</code> at it.</p>
  <p class="sc-note">Open this <b>on the live site</b> (chesswild.com) so the board and pieces load and the export isn't blocked.</p>
</div>

<div class="sc-stage">
  <canvas id="sc-canvas" width="1200" height="630"></canvas>
</div>
<div class="sc-tools">
  <button class="sc-btn" id="sc-dl" type="button">⬇ Download chesswild-share-card.jpg</button>
  <span class="sc-dim">1200 × 630</span>
</div>

<style>
  .sc-head { max-width: 760px; }
  .sc-eyebrow { font-family: 'Share Tech Mono', 'Share Tech Mono Fallback', monospace; font-size: 0.72rem; letter-spacing: 0.2em; text-transform: uppercase; color: #9a8fc0; }
  .sc-head h1 { color: #fff; font-size: 2rem; margin: 0.2rem 0 0.5rem; }
  .sc-sub { color: #cdbcf2; line-height: 1.6; }
  .sc-sub code, .sc-note code { background: rgba(0,0,0,0.3); padding: 1px 6px; border-radius: 4px; color: #9fe8ff; }
  .sc-note { color: #ffc9a0; font-size: 0.88rem; }
  .sc-stage { max-width: 720px; margin: 1rem 0; }
  #sc-canvas { width: 100%; height: auto; border: 2px solid #F5C518; border-radius: var(--r-sm); display: block; }
  .sc-tools { display: flex; align-items: center; gap: 14px; }
  .sc-btn { background: #F5C518; color: #1a0f3d; font-weight: 800; font-size: 1rem; border: none;
    border-radius: 999px; padding: 11px 24px; cursor: pointer; font-family: inherit; }
  .sc-btn:hover { background: #ffd740; }
  .sc-dim { color: #9a8fc0; font-family: 'Share Tech Mono', 'Share Tech Mono Fallback', monospace; font-size: 0.82rem; }
</style>

<script src="{{ '/assets/js/pjcc-pieces.js' | relative_url }}"></script>
<script>
(function () {
  // ⚠ assets/images/chesswild-share-card.jpg IS this drawing, exported: change one, re-export the other (his 12-08, "switch all five")
  var cv = document.getElementById('sc-canvas');
  var ctx = cv.getContext('2d');
  var W = 1200, H = 630;
  var INK = '#ffffff', WILD = '#ffa07a';   // the wordmark's two inks (_includes/wordmark.html)
  function track(em, px) { if ('letterSpacing' in ctx) ctx.letterSpacing = (em * px).toFixed(2) + 'px'; }

  function draw() {
    var g = ctx.createLinearGradient(0, 0, 0, H);   // the front door's night sky
    g.addColorStop(0, '#231b40'); g.addColorStop(1, '#0f0c1a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // HIS board and HIS pieces (pjcc-pieces.js), set up to play
    var B = 440, bx = W - B - 72, by = (H - B) / 2, q = B / 8, back = 'RNBQKBNR';
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 48; ctx.shadowOffsetY = 16;
    ctx.fillStyle = '#000'; ctx.fillRect(bx, by, B, B); ctx.restore();
    PJCCPieces.board(ctx, bx, by, B, { again: draw });
    for (var f = 0; f < 8; f++) [[0, back[f], 'b'], [1, 'P', 'b'], [6, 'P', 'w'], [7, back[f], 'w']].forEach(function (s) {
      PJCCPieces.draw(ctx, bx + q * f + q / 2, by + q * s[0] + q / 2, q * PJCCPieces.FIT, s[1], s[2]);
    });

    // the wordmark, as wide as the left side allows
    var x = 72, room = bx - x - 52, S = 110, w;
    function widths(px) {
      ctx.font = '800 ' + px + 'px Poppins'; track(-0.025, px); var a = ctx.measureText('Chess').width;
      track(0.01, px); var b = 0.03 * px + ctx.measureText('Wild').width;
      ctx.font = '600 ' + 0.48 * px + 'px Poppins'; track(0, px); return [a, b, ctx.measureText('.com').width];
    }
    while ((w = widths(S))[0] + w[1] + w[2] > room) S -= 2;
    var y = 292;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = '800 ' + S + 'px Poppins';
    ctx.fillStyle = INK; track(-0.025, S); ctx.fillText('Chess', x, y);
    ctx.fillStyle = WILD; track(0.01, S); ctx.fillText('Wild', x + w[0] + 0.03 * S, y);
    ctx.font = '600 ' + 0.48 * S + 'px Poppins';
    ctx.fillStyle = INK; track(0, S); ctx.fillText('.com', x + w[0] + w[1], y);

    var T = 36; ctx.font = '600 ' + T + 'px Poppins';
    while (ctx.measureText('Free chess for everyone').width > room) ctx.font = '600 ' + (T -= 1) + 'px Poppins';
    ctx.fillStyle = '#ece7f6'; ctx.fillText('Free chess for everyone', x, y + 74);
    ctx.fillStyle = '#a79fc6'; ctx.font = '500 24px Inter'; ctx.fillText('From McPuppy Studios', x, by + B - 6);
  }

  var fonts = ['800 110px Poppins', '600 36px Poppins', '500 24px Inter'];
  Promise.all(fonts.map(function (f) { return document.fonts.load(f); })).catch(function () {}).then(function () {
    draw();
    PJCCPieces.ready(draw);
  });

  var dl = document.getElementById('sc-dl');
  if (dl) dl.addEventListener('click', function () {
    try {
      cv.toBlob(function (blob) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = 'chesswild-share-card.jpg'; a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      }, 'image/jpeg', 0.9);
    } catch (e) { alert('Export blocked — open this on the live site, where the board and pieces are the same origin.'); }
  });
})();
</script>
