/* ═══════════════════════════════════════════════════════════════════════════
   "IT'S YOUR MOVE AT THE PARK" — a quiet, site-wide nudge (2026-07-25, Nate:
   "'It's your move at the park' is awesome. Let's smartly incorporate that.").

   When a signed-in operative has an ACTIVE Park Tables game that's waiting on
   THEIR move, we light a small dot on the hamburger (always visible) and on
   the drawer's "Play Chess" link, and add "It's your move" under its title — so a
   move left waiting pulls you back from anywhere, without opening anything.

   Smart about cost: this is the ONE thing site-wide that touches the tables, so it
   stays cheap — one lightweight query (the Creator's line adds his open challenges,
   and finding out who he is costs one read per session), mirroring PJCCMatch.myTables directly on
   PJCC.db() (no need to load pjcc-match.js everywhere), cached per session for 90s
   so navigating page-to-page doesn't re-hit Supabase. Signed-out visitors never
   query at all (the overwhelming majority — zero cost for them). Private by default:
   it only ever changes the signed-in operative's own nav.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (!window.PJCC) return;
  var CACHE_KEY = 'pjcc.pt.mymove', TTL = 90 * 1000, CREATOR_KEY = 'pjcc.pt.creator';

  function link(){ return document.querySelector('#site-nav a[href*="park-tables"]'); }

  function paint(n, c){
    c = c || 0;
    var tog = document.getElementById('nav-toggle'), a = link(), on = n > 0 || c > 0;
    if (tog) tog.classList.toggle('has-move', on);
    if (a){
      a.classList.toggle('dl-move', on);
      // ⚠ the row has no subtitle of its own since 12-09: the line is made here and taken away here
      var txt = a.querySelector('.dl-txt'), small = txt && txt.querySelector('small');
      // ⚠ ONE line at the rail's width: none longer than "It's your move · 12 tables" (test:style)
      var line = n > 0 && c > 0 ? 'Your move · ' + c + (c > 1 ? ' challenges' : ' challenge')
               : n > 0 ? "It's your move" + (n > 1 ? ' · ' + n + ' tables' : '')
               : c > 0 ? c + (c > 1 ? ' challenges waiting' : ' challenge waiting') : '';
      if (line && txt){
        if (!small) { small = document.createElement('small'); txt.appendChild(small); }
        small.textContent = line;
      } else if (small) small.parentNode.removeChild(small);
    }
  }

  // Whose move is it? The FEN's active-color field ('w'/'b') vs which seat I hold.
  function isMyMove(m, uid){
    if (m.status !== 'active' || !m.fen) return false;
    return (m.fen.split(' ')[1] === 'w') === (m.white === uid);
  }

  function check(force){
    var u = PJCC.currentUser && PJCC.currentUser();
    if (!u || !PJCC.db) { paint(0); return; }
    var uid = u.id, d = PJCC.db();
    if (!d) return;
    if (!force){
      try {
        var c = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
        if (c && c.uid === uid && (Date.now() - c.t) < TTL) { paint(c.n, c.c); return; }
      } catch (e) {}
    }
    var moves = d.from('matches').select('white,black,status,fen')
      .or('white.eq.' + uid + ',black.eq.' + uid)
      .eq('status', 'active').limit(30)
      .then(function (r){
        if (r.error) return null;
        var rows = r.data || [], n = 0;
        for (var i = 0; i < rows.length; i++) if (isMyMove(rows[i], uid)) n++;
        return n;
      });
    Promise.all([moves, challenges(d, uid)]).then(function (v){
      if (v[0] === null) return;                   // table missing / offline → leave nav as-is
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ uid: uid, n: v[0], c: v[1], t: Date.now() })); } catch (e) {}
      paint(v[0], v[1]);
    }, function (){});
  }

  /* ⭐ his 12-09: "Am I going to get notified somehow that someone challenges me?" Only the Creator's line
     counts the Challenge McPuppy tables waiting on him. */
  function challenges(d, uid){
    return creatorOf(d).then(function (cid){
      if (!cid || cid !== uid) return 0;
      return d.from('matches').select('white').eq('vs_creator', true).eq('status', 'open').limit(50)
        .then(function (r){
          var c = 0, rows = (!r.error && r.data) || [];
          for (var i = 0; i < rows.length; i++) if (rows[i].white !== uid) c++;   // ⚠ a table he opened against himself is no challenge
          return c;
        }, function (){ return 0; });
    });
  }
  // ⚠ cached only after a read that WORKED: a blip cached as "no Creator" would hide his challenges all session
  function creatorOf(d){
    try { var k = sessionStorage.getItem(CREATOR_KEY); if (k) return Promise.resolve(k); } catch (e) {}
    return d.from('match_config').select('creator_id').maybeSingle().then(function (r){
      var id = r && !r.error && r.data && r.data.creator_id;
      if (id) try { sessionStorage.setItem(CREATOR_KEY, id); } catch (e) {}
      return id || null;
    }, function (){ return null; });
  }

  function boot(){ check(false); }
  if (PJCC.ready && PJCC.ready.then) PJCC.ready.then(boot); else boot();
  // Sign-in/out (or a session Supabase restores a beat late) → refresh immediately.
  if (PJCC.onChange) PJCC.onChange(function(){ check(true); });
})();
