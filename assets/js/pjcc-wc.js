/* pjcc-wc.js — chesswild.com/wc/: the World Championship. Predict the next game, the best predictors, and every game's result.
   His 11-26, from the growth list: "let's do #1" — predict each game with a free account.
   · The match is assets/data/<event>.json, written by the clip machine each game day (tests/wc-site.js).
   · Predictions are Supabase's predict_* (docs/wc-predictions-setup.md). Until that SQL runs the panel is ABSENT:
     probed once, never drawn half-working.
   ⚠ window.PJCC loads AFTER this page's content: wait for it, never add a second copy of pjcc-profile.js.
   ⚠ The profile bar boots only if PJCC exists when it runs, so it is loaded from here, once PJCC does. */
(function () {
  'use strict';
  var root = document.getElementById('wc');
  if (!root) return;
  var DATA = null, EVENT = 'wc2026', SPLIT = null, MINE = {}, OPEN = false, BUSY = false;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nameOf(key) { var p = (DATA.players || []).filter(function (x) { return x.key === key; })[0]; return p ? p.name : key; }
  function half(x) { var w = Math.floor(x); return (w === 0 && x % 1 ? '' : String(w)) + (x % 1 ? '½' : ''); }
  function when(iso) {
    try { return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
    catch (e) { return iso; }
  }
  function started(g) { return g.starts && Date.parse(g.starts) <= Date.now(); }

  /* ── the match ──────────────────────────────────────────────────────────────────── */
  function score() {
    var pts = {};
    (DATA.players || []).forEach(function (p) { pts[p.key] = 0; });
    DATA.games.forEach(function (g) {
      if (g.result === 'draw') { pts[g.white] += 0.5; pts[g.black] += 0.5; }
      else if (g.result && pts[g.result] != null) pts[g.result] += 1;
    });
    return pts;
  }
  function over() {
    var pts = score(), most = 0;
    for (var k in pts) if (pts[k] > most) most = pts[k];
    return most > DATA.games.length / 2 || DATA.games.every(function (g) { return g.result; });
  }
  function renderScore() {
    var pts = score(), ps = DATA.players || [];
    if (ps.length !== 2) return;
    $('wc-p1').textContent = ps[0].name;
    $('wc-p2').textContent = ps[1].name;
    $('wc-score').textContent = 'Match score ' + (half(pts[ps[0].key]) || '0') + ' – ' + (half(pts[ps[1].key]) || '0');
  }
  function renderGames() {
    var list = $('wc-game-list');
    list.innerHTML = DATA.games.map(function (g) {
      var line;
      if (g.result) {
        var r = g.result === 'draw' ? '½–½' : (g.result === g.white ? '1–0' : '0–1');
        line = '<span class="wc-g-who">' + esc(nameOf(g.white)) + ' – ' + esc(nameOf(g.black)) + '</span> <b class="wc-g-res">' + r + '</b>'
          + ' <a class="wc-g-watch" href="#watch-' + g.game + '" data-video-game="' + g.game + '" hidden>watch</a>';
      } else if (over()) line = '<span class="wc-g-when">not played</span>';
      else if (started(g)) line = '<b class="wc-g-live">being played now</b>';
      else line = '<span class="wc-g-when">' + esc(when(g.starts)) + '</span>';
      return '<li class="wc-g' + (g.result ? ' done' : '') + '"><span class="wc-g-n">Game ' + g.game + '</span> ' + line + '</li>';
    }).join('');
    if (window.PJCCVideo) PJCCVideo.mark(list);
  }

  /* ── predict the next game (docs/wc-predictions-setup.md) ──────────────────────── */
  function db() { return window.PJCC && PJCC.enabled !== false && PJCC.db ? PJCC.db() : null; }
  /* ⚠ a match won early (7½) leaves scheduled games that are never played: nothing left to predict */
  function next() { return over() ? null : DATA.games.filter(function (g) { return !started(g) && !g.result; })[0] || null; }
  function renderPredict() {
    var g = next(), box = $('wc-predict');
    if (!OPEN || !g) { box.hidden = true; return; }
    box.hidden = false;
    var me = window.PJCC && PJCC.currentUser && PJCC.currentUser(), prof = window.PJCC && PJCC.getProfile && PJCC.getProfile();
    var mine = MINE[g.game], ps = DATA.players || [];
    $('wc-predict-h').textContent = 'Predict Game ' + g.game;
    $('wc-when').textContent = 'Starts ' + when(g.starts) + ' your time. Picks lock at the first move.';
    var opts = [[ps[0].key, ps[0].name + ' wins'], ['draw', 'Draw'], [ps[1].key, ps[1].name + ' wins']];
    $('wc-picks').innerHTML = opts.map(function (o) {
      return '<button type="button" class="wc-pick" data-pick="' + o[0] + '" aria-pressed="' + (mine === o[0]) + '">' + esc(o[1]) + '</button>';
    }).join('');
    var counts = {}, total = 0;
    (SPLIT || []).filter(function (r) { return r.game === g.game; }).forEach(function (r) { counts[r.pick] = (counts[r.pick] || 0) + r.n; total += r.n; });
    $('wc-split').textContent = total ? total + (total === 1 ? ' pick' : ' picks') + ' so far: ' + opts.map(function (o) {
      return (o[0] === 'draw' ? 'Draw' : nameOf(o[0])) + ' ' + Math.round(100 * (counts[o[0]] || 0) / total) + '%';
    }).join(' · ') : '';
    $('wc-note').textContent = !me ? 'Make your pick with a free account: sign in just below.'
      : !(prof && prof.codename) ? 'Claim a codename just below, then make your pick.'
      : mine ? 'Your pick is in. You can change it until the first move.' : 'Pick a result.';
  }
  function loadSplit() {
    return db().rpc('predict_split', { ev: EVENT }).then(function (r) { if (r.error) throw r.error; SPLIT = r.data || []; });
  }
  function loadMine() {
    MINE = {};
    var me = PJCC.currentUser && PJCC.currentUser();
    if (!me) return Promise.resolve();
    return db().from('predict_picks').select('game,pick').eq('event', EVENT).then(function (r) {
      (r.data || []).forEach(function (row) { MINE[row.game] = row.pick; });
    });
  }
  /* ⚠ the board ships holding its place (data-pending): every way the page ends without it gives that place back */
  function releaseBoard() {
    var box = $('wc-leaders');
    if (box.hasAttribute('data-pending')) { box.removeAttribute('data-pending'); box.hidden = true; }
  }
  function loadBoard() {
    return db().rpc('predict_board', { ev: EVENT, top: 25 }).then(function (r) {
      var rows = (r.data || []).filter(function (x) { return x.called > 0; }), box = $('wc-leaders');
      $('wc-board-list').innerHTML = rows.map(function (x) {
        return '<li><span class="wc-b-name">' + esc(x.codename) + '</span> <span class="wc-b-n">' + x.right_calls + ' of ' + x.called + ' right</span></li>';
      }).join('');
      box.removeAttribute('data-pending');
      box.hidden = !rows.length;
    }, releaseBoard);
  }
  function choose(pick) {
    var g = next(), me = PJCC.currentUser && PJCC.currentUser(), prof = PJCC.getProfile && PJCC.getProfile();
    if (!g || BUSY) return;
    if (!me || !(prof && prof.codename)) {
      var f = $('pjcc-email') || $('pjcc-codename');
      if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); }
      return;
    }
    BUSY = true;
    db().from('predict_picks').upsert({ user_id: me.id, event: EVENT, game: g.game, pick: pick, at: new Date().toISOString() },
      { onConflict: 'user_id,event,game' }).then(function (r) {
      BUSY = false;
      if (r.error) { $('wc-note').textContent = Date.parse(g.starts) <= Date.now() ? 'Game ' + g.game + ' has started: picks are locked.' : 'That pick did not save. Try again in a moment.'; return; }
      MINE[g.game] = pick;
      return loadSplit().then(renderPredict);
    }, function () { BUSY = false; });
  }
  /* ⚠ PROBED ONCE A VISIT: a missing function stays missing, so a sign-in does not ask again (follows-setup's posture). */
  var probed = null;
  function route() {
    if (!db()) { OPEN = false; releaseBoard(); renderPredict(); return; }
    if (!probed) probed = loadSplit().then(function () { OPEN = true; }, function () { OPEN = false; });
    probed.then(function () {
      if (!OPEN) { releaseBoard(); return null; }
      return Promise.all([loadMine(), loadBoard(), loadSplit()]);
    }).then(renderPredict, renderPredict);
  }
  $('wc-picks').addEventListener('click', function (e) {
    var b = e.target.closest('.wc-pick');
    if (b) choose(b.getAttribute('data-pick'));
  });

  function whenPJCC(fn, none) {
    function go() { if (window.PJCC) fn(); else none(); }
    if (window.PJCC) { fn(); return; }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
    else setTimeout(go, 0);
  }

  fetch(root.getAttribute('data-src'), { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
    DATA = d;
    EVENT = d.event || EVENT;
    renderScore();
    renderGames();
    whenPJCC(function () {
      var bar = document.createElement('script');
      bar.src = root.getAttribute('data-bar');
      document.body.appendChild(bar);
      PJCC.ready.then(route);
      PJCC.onChange(route);
    }, releaseBoard);
  }, function () {
    $('wc-score').textContent = 'The match is not loading right now. Try again in a moment.';
    releaseBoard();
  });
})();
