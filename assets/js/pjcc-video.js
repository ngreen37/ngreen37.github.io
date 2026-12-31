/* pjcc-video.js — his YouTube videos on the site (his 12-03): the shelves ([data-video-shelf]), the player, the
   front door's Watch door ([data-video-door]), "watch" links ([data-video-game]) and #watch / #watch-8 / #watch-<id> links.
   One list: assets/data/videos.json (npm run videos). ⛑ Nothing is asked of YouTube until a visitor taps play. */
(function () {
  var me = document.currentScript;
  var SRC = (me && me.getAttribute('data-src')) || '/assets/data/videos.json';
  var BASE = SRC.replace(/\/assets\/data\/videos\.json.*$/, '');
  var NEW_DAYS = 3;
  var CARD = { short: 'vid-card', long: 'vid-card vid-card--long' };
  var FRAME = { short: 'vid-frame vid-frame--short', long: 'vid-frame vid-frame--long' };
  var data = null, box = null, list = [], at = 0, opener = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clock(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function ready(v) { return v && v.id && v.poster; }
  function inSeries(key) {
    return (data.videos || []).filter(function (v) { return ready(v) && (key === '*' || (key === '-' ? !v.series : v.series === key)); });
  }
  function fresh(v) {
    var t = Date.parse(v.date + 'T12:00:00');
    return t && Date.now() - t < NEW_DAYS * 864e5;
  }
  function watchUrl(v) { return 'https://www.youtube.com/' + (v.kind === 'short' ? 'shorts/' + v.id : 'watch?v=' + v.id); }
  /* what a card and the player call a video: the front door's trim (his 12-15 "go ahead on the trim"); a game's own
     video keeps its label and note, its shelf already named for the match */
  function shown(v) {
    if (v.game) return [v.label, v.note || ''];
    var t = parts(v);
    return [t[0], t[1] || v.note || ''];
  }
  function named(v) { var t = shown(v); return t[0] + (t[1] ? ', ' + t[1] : '') + (v.secs ? ', ' + v.secs + ' seconds' : ''); }

  /* ── a shelf: posters in a row that a thumb swipes and a mouse steps through ───────── */
  function card(v, i) {
    var t = shown(v);
    return '<li><button type="button" class="' + CARD[v.kind] + '" data-i="' + i + '" aria-label="Play ' + esc(named(v)) + '">'
      + '<img src="' + esc(BASE + v.poster) + '" alt="" loading="lazy" decoding="async" width="' + (v.kind === 'short' ? '360" height="640' : '640" height="360') + '">'
      + '<span class="vid-go" aria-hidden="true"></span>'
      + (fresh(v) ? '<span class="vid-new" aria-hidden="true">New</span>' : '')
      + (v.secs ? '<span class="vid-len" aria-hidden="true">' + clock(v.secs) + '</span>' : '')
      + '<span class="vid-label" aria-hidden="true"><b>' + esc(t[0]) + '</b>' + (t[1] ? '<small>' + esc(t[1]) + '</small>' : '') + '</span>'
      + '</button></li>';
  }
  function shelf(host) {
    if (host.hasAttribute('data-done')) return;
    host.setAttribute('data-done', '');
    var vids = inSeries(host.getAttribute('data-video-shelf'));
    if (!vids.length) { host.hidden = true; return; }
    host.innerHTML = '<div class="vid-rail"><ol class="vid-shelf">' + vids.map(card).join('') + '</ol>'
      + '<button type="button" class="vid-step vid-step--back" aria-label="Earlier videos" data-step="-1"></button>'
      + '<button type="button" class="vid-step" aria-label="More videos" data-step="1"></button></div>';
    var ol = host.querySelector('.vid-shelf');
    function ends() {
      var left = ol.scrollLeft, room = ol.scrollWidth - ol.clientWidth;
      host.querySelector('[data-step="-1"]').disabled = left < 8;
      host.querySelector('[data-step="1"]').disabled = left > room - 8;
      host.classList.toggle('vid-host--more', room > 8);
    }
    ol.addEventListener('scroll', ends, { passive: true });
    window.addEventListener('resize', ends);
    ends();
    host.addEventListener('click', function (e) {
      var step = e.target.closest('[data-step]');
      if (step) { ol.scrollBy({ left: +step.getAttribute('data-step') * ol.clientWidth * 0.8, behavior: 'smooth' }); return; }
      var b = e.target.closest('.vid-card');
      if (b) open(vids, +b.getAttribute('data-i'), b);
    });
  }

  /* /watch/: a shelf per series and one of the videos in none (More Videos), the shelf with the newest video first: his
     12-03 "every video, newest first". ⚠ More Videos is sorted too: kept last, it sat under a finished match (12-29) */
  function shelves(host) {
    var all = (data.series || []).map(function (s) { return { s: s, v: inSeries(s.key) }; })
      .concat([{ s: { key: '-', title: 'More Videos' }, v: inSeries('-') }]).filter(function (x) { return x.v.length; });
    all.sort(function (a, b) { return (b.v[0].date || '').localeCompare(a.v[0].date || ''); });
    host.innerHTML = all.map(function (x) {
      return '<section class="wc-card vid-series"><h2>' + esc(x.s.title) + '</h2>'
        + (x.s.about || x.s.page ? '<p class="wc-quiet">' + esc(x.s.about || '')
          + (x.s.page ? ' <a href="' + esc(BASE + x.s.page) + '">' + esc(x.s.page_label || 'More') + '</a>' : '') + '</p>' : '')
        + '<div class="vid-host" data-video-shelf="' + esc(x.s.key) + '"></div></section>';
    }).join('');
  }

  /* ── the player: one video at a time, the rest of its shelf a tap away ──────────────── */
  function build() {
    box = document.createElement('div');
    box.className = 'vid-box';
    box.hidden = true;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Video');
    box.innerHTML = '<div class="vid-back" data-close></div><div class="vid-stage"><div class="vid-frame"></div><p class="vid-cap"></p></div>'
      + '<button type="button" class="vid-x" data-close aria-label="Close"></button>'
      + '<button type="button" class="vid-nav vid-nav--back" data-go="-1" aria-label="Previous video"></button>'
      + '<button type="button" class="vid-nav" data-go="1" aria-label="Next video"></button>';
    document.body.appendChild(box);
    box.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) close();
      var go = e.target.closest('[data-go]');
      if (go) show(at + +go.getAttribute('data-go'));
    });
    document.addEventListener('keydown', function (e) {
      if (box.hidden) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') show(at - 1);
      else if (e.key === 'ArrowRight') show(at + 1);
      else if (e.key === 'Tab') trap(e);
    });
  }
  function trap(e) {
    var f = Array.prototype.filter.call(box.querySelectorAll('button, a[href], iframe'), function (x) { return !x.disabled && x.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function show(i) {
    if (i < 0 || i >= list.length) return;
    at = i;
    var v = list[i];
    var t = shown(v);
    var frame = box.querySelector('.vid-frame');
    frame.className = FRAME[v.kind];
    frame.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(v.id) + '?autoplay=1&playsinline=1&rel=0"'
      + ' title="' + esc(t[0]) + '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>';
    box.querySelector('.vid-cap').innerHTML = '<b>' + esc(t[0]) + '</b>' + (t[1] ? ' · ' + esc(t[1]) : '')
      + ' · <a href="' + esc(watchUrl(v)) + '" target="_blank" rel="noopener">Open on YouTube</a>';
    box.querySelector('[data-go="-1"]').disabled = i === 0;
    box.querySelector('[data-go="1"]').disabled = i === list.length - 1;
  }
  function open(vids, i, from) {
    if (!box) build();
    list = vids;
    opener = from || null;
    box.hidden = false;
    document.documentElement.classList.add('vid-open');
    show(i);
    box.querySelector('.vid-x').focus();
  }
  function close() {
    box.hidden = true;
    box.querySelector('.vid-frame').innerHTML = '';                 // ⚠ the iframe goes, or it keeps playing unseen
    document.documentElement.classList.remove('vid-open');
    if (/^#watch/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);   // ⚠ or a reload reopens it
    if (opener && opener.focus) opener.focus();
  }

  /* ── a World Championship game by number ─────────────────────────────────────────── */
  function wc(game) {
    var vids = inSeries('wc2026');
    for (var i = 0; i < vids.length; i++) if (vids[i].game === game) return { vids: vids, i: i };
    return null;
  }
  function mark(root) {
    if (!data) return;
    Array.prototype.forEach.call((root || document).querySelectorAll('[data-video-game]'), function (el) {
      el.hidden = !wc(+el.getAttribute('data-video-game'));
    });
  }
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-video-game]');
    if (!el || !data) return;
    var w = wc(+el.getAttribute('data-video-game'));
    if (!w) return;
    e.preventDefault();
    open(w.vids, w.i, el);
  });

  /* ── a newest-video door: a poster card, or one line of title on the front door (his 12-14); a tap plays it on /watch/
     (#watch-<id>, his 12-12). A series key in place of "*" = that series' newest game, on its page (#watch-8). ─── */
  function parts(v) {
    if (v.game) return [v.label, ((data.series || []).filter(function (s) { return s.key === v.series; })[0] || {}).title || ''];
    // his YouTube title less the channel's name and the hashtags: "ChessWild Find the Move - … #chess" → Find the Move / …
    // (and "… - ChessWild Breakdown" at the end)
    var t = String(v.label || v.title || '').replace(/[\s-]*(#\w+\s*)+$/, '').replace(/\s+-\s+ChessWild\b.*$/i, '')
      .replace(/^ChessWild\b[\s:-]*/i, '');
    var i = t.indexOf(' - ');
    return i > 0 ? [t.slice(0, i), t.slice(i + 3)] : [t, ''];
  }
  function door(a) {
    var key = a.getAttribute('data-video-door');
    var v = inSeries(key).filter(function (x) { return key === '*' || x.game; })[0];
    if (!v) return;
    var t = parts(v);
    a.setAttribute('href', a.getAttribute('href').replace(/#.*$/, '') + '#watch-' + (key === '*' ? v.id : v.game));
    var line = a.querySelector('[data-video-door-line]');            // the title screen's Watch door (his 12-14): one line, no poster
    if (line) { line.textContent = 'New: ' + t[0]; return; }
    a.innerHTML = '<img src="' + esc(BASE + v.poster) + '" alt="" width="' + (v.kind === 'short' ? '360" height="640' : '640" height="360') + '" decoding="async">'
      + '<span class="vid-go" aria-hidden="true"></span><span class="vid-new" aria-hidden="true">Newest</span>'
      + '<span class="vid-label" aria-hidden="true"><b>' + esc(t[0]) + '</b>' + (t[1] ? '<small>' + esc(t[1]) + '</small>' : '') + '</span>';
    a.setAttribute('aria-label', 'Newest video: ' + t[0] + (t[1] ? ', ' + t[1] : ''));
  }
  function byId(id) {
    var v = (data.videos || []).filter(function (x) { return ready(x) && x.id === id; })[0];
    var vids = v ? inSeries(v.series || '-') : [];
    return v ? { vids: vids, i: vids.indexOf(v) } : null;
  }

  function arrived() {
    var m = /^#watch(?:-(\d{1,3}|[\w-]{11}))?$/.exec(location.hash);      // ⚠ a game's number, or an 11-character YouTube id
    if (!m) return;
    var w = !m[1] ? null : m[1].length > 3 ? byId(m[1]) : wc(+m[1]);
    var host = document.querySelector('[data-video-shelf]');
    if (!w && host) { var vids = inSeries(host.getAttribute('data-video-shelf')); if (vids.length) w = { vids: vids, i: 0 }; }
    if (w) open(w.vids, w.i, null);
  }

  var hosts = document.querySelectorAll('[data-video-shelf], [data-video-shelves], [data-video-door], [data-video-game]');
  window.PJCCVideo = { mark: mark };
  if (!hosts.length && !/^#watch/.test(location.hash)) return;
  fetch(SRC).then(function (r) { return r.json(); }).then(function (d) {
    data = d;
    Array.prototype.forEach.call(document.querySelectorAll('[data-video-shelves]'), shelves);
    Array.prototype.forEach.call(document.querySelectorAll('[data-video-shelf]'), shelf);
    Array.prototype.forEach.call(document.querySelectorAll('[data-video-door]'), door);
    mark(document);
    arrived();
  }).catch(function () {                         // no list: the page stands as it was, without the shelves' held height
    Array.prototype.forEach.call(document.querySelectorAll('[data-video-shelves], [data-video-shelf]'), function (h) { h.hidden = true; });
  });
})();
