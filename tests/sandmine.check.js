// Regression check for Sand Mine Depths (assets/games/pjcc_sandmine.html).
// Locks in:
//   - Princess always starts on row 0, and the view draws row 0 at the BOTTOM (his 12-09 flip): a tap
//     is read as the square drawn under it, both board loops agree with center(), and a pawn's
//     chevron points up the screen, the way it marches.
//   - Early floors (1–2) gather the pawns just ahead of her (rows 1–2).
//   - Threatened squares are computed (drives the clearer red telegraph).
//   - SPACE arms/disarms the shovel.
//   - v3.0 points: captures pay piece value (+ streak) in points AND camp gold,
//     clearing a floor pays +10 + a speed bonus, and THE HARD WAY (8+ hops,
//     no shovel) pays +25 on top. The Weekly Race is gone.
//   run:  npm run test:sandmine
const path = require('path');
const fs = require('fs');
const { withGame, report } = require('./harness');

const GAME = path.join(__dirname, '..', 'assets', 'games', 'pjcc_sandmine.html');
const MARKER = 'requestAnimationFrame(loop);'; // last occurrence = bottom kick, after all defs
const HOOK = `
// Under file:// the absolute /assets/js/pjcc-pieces.js can't load, which would make
// the render loop throw on the first frame. We assert on game STATE, not pixels, so a
// no-op piece renderer keeps the loop alive without changing any logic under test.
if (typeof window.PJCCPieces === 'undefined') { window.PJCCPieces = { draw: function(){} }; }
window.__t = {
  g: function(){ return S ? {
    floor:S.floor, depth:S.depth, phase:S.phase, dead:S.dead,
    princess:{x:S.princess.x, y:S.princess.y},
    enemies:S.enemies.map(function(e){ return {t:e.t, x:e.x, y:e.y}; }),
    threats:S.threats.size, shovels:S.shovels, shovelArmed:S.shovelArmed,
    score:S.score, goldRun:S.goldRun, combo:S.combo, hp:S.hp,
    floorHops:S.floorHops, floorShovel:S.floorShovel
  } : null; },
  regenFloor: function(f){ if(S){ S.floor = f; newFloor(); } },
  giveShovel: function(){ if(S){ S.shovels++; updateShovelBtn(); } },
  // Place a single capturable piece on one of Princess's legal knight moves and
  // return the target + the pre-capture score/gold/combo. The shaft, loose gold
  // and relics are moved out of the way so ONLY the capture pays out.
  setupCapture: function(t){
    var mv = knightMoves(S.princess.x, S.princess.y);
    if(!mv.length) return null;
    var c = mv[0];
    S.gold = []; S.relics = [];
    if (S.shaft.x === c.x && S.shaft.y === c.y) S.shaft = { x: (c.x + 1) % COLS, y: c.y === ROWS - 1 ? ROWS - 2 : ROWS - 1 };
    S.enemies = [{ t: t || 'R', x: c.x, y: c.y }];
    computeThreats();
    return { x:c.x, y:c.y, score:S.score, gold:S.goldRun, combo:S.combo };
  },
  // Put the exit shaft on one of Princess's legal knight moves and stage the
  // per-floor scoring state (hops so far, shovel use, how long ago the floor
  // started in ms), so one hop triggers descend() with known inputs.
  setupDescend: function(o){
    var mv = knightMoves(S.princess.x, S.princess.y);
    if(!mv.length) return null;
    var c = mv[0];
    S.enemies = []; S.gold = []; S.relics = [];
    S.shaft = { x: c.x, y: c.y };
    S.floorHops = o.hops || 0; S.floorShovel = !!o.shovel;
    S.floorStart = Date.now() - (o.ago || 60000);
    computeThreats();
    return { x:c.x, y:c.y, score:S.score, floor:S.floor };
  },
  hop: function(x,y){ tryHop({ x:x, y:y }); }
};`;

(async () => {
  const { results, errors } = await withGame(GAME, MARKER, HOOK, async (page, ok, sleep) => {
    const G = () => page.evaluate(() => window.__t.g());

    await page.waitForSelector('#canvas');

    // v3.0: the Weekly Race is gone — no race button, no race mode.
    const raceBtn = await page.evaluate(() => document.getElementById('race-btn'));
    ok(raceBtn === null, 'the Weekly Race button is gone from the menu');

    await page.click('#start-btn');
    await sleep(400);

    let s = await G();
    ok(s && s.floor === 1, 'a run starts on floor 1  [floor=' + (s && s.floor) + ']');
    ok(s && s.princess.y === 0, 'Princess starts on row 0  [y=' + (s && s.princess.y) + ']');
    ok(s && s.floorHops === 0 && s.floorShovel === false, 'per-floor scoring trackers start clean');

    // Floor 1 is all pawns — they must gather just ahead of Princess (rows 1–2).
    // Regenerate the floor many times (normal mode uses Math.random) so the band
    // constraint is exercised, not just one lucky layout.
    let allPawnsNear = true, sawEnemies = false, botStat = { min: 99, max: 0 };
    for (let i = 0; i < 16; i++) {
      await page.evaluate(() => window.__t.regenFloor(1));
      const f = await G();
      f.enemies.forEach(e => {
        sawEnemies = true;
        if (e.t !== 'P') allPawnsNear = false;      // floor 1 pool is pawns only
        if (e.y > 2 || e.y < 1) allPawnsNear = false;
        botStat.min = Math.min(botStat.min, e.y);
        botStat.max = Math.max(botStat.max, e.y);
      });
    }
    ok(sawEnemies, 'floor 1 spawns enemies to test against');
    ok(allPawnsNear, 'floor 1 pawns all start in rows 1–2, just ahead of her  [y-range ' + botStat.min + '–' + botStat.max + ']');

    // Princess re-enters on row 0 on every floor she reaches.
    let princessAlwaysRow0 = true;
    for (const fl of [1, 3, 5, 7, 9]) {
      await page.evaluate(f => window.__t.regenFloor(f), fl);
      const f = await G();
      if (f.princess.y !== 0) princessAlwaysRow0 = false;
    }
    ok(princessAlwaysRow0, 'Princess always re-enters on row 0 on deeper floors too');

    // Threats are computed so the clearer red telegraph has something to draw.
    await page.evaluate(() => window.__t.regenFloor(1));
    s = await G();
    ok(s.threats > 0, 'threatened squares are computed for the danger telegraph  [threats=' + s.threats + ']');

    // SPACE arms/disarms the shovel.
    await page.evaluate(() => window.__t.giveShovel());
    await page.focus('#canvas');
    await page.keyboard.press('Space'); await sleep(80);
    const armed = await G();
    ok(armed.shovelArmed === true, 'SPACE arms the shovel  [armed=' + armed.shovelArmed + ']');
    await page.keyboard.press('Space'); await sleep(80);
    const disarmed = await G();
    ok(disarmed.shovelArmed === false, 'SPACE again disarms the shovel  [armed=' + disarmed.shovelArmed + ']');

    // Capture reward — piece value in points AND camp gold, streak stacks a bonus.
    await page.evaluate(() => window.__t.regenFloor(1));
    const cap1 = await page.evaluate(() => window.__t.setupCapture('R'));   // a rook = 8 base
    await page.evaluate(c => window.__t.hop(c.x, c.y), cap1);
    await sleep(700);
    const a1 = await G();
    ok(a1.combo === 1 && a1.score === cap1.score + 8,
       'capturing a rook pays its value (+8 points) and opens a ×1 streak  [' + cap1.score + '->' + a1.score + ', combo=' + a1.combo + ']');
    ok(a1.goldRun === cap1.gold + 8,
       'the same capture banks +8 camp gold  [' + cap1.gold + '->' + a1.goldRun + ']');

    const cap2 = await page.evaluate(() => window.__t.setupCapture('R'));
    await page.evaluate(c => window.__t.hop(c.x, c.y), cap2);
    await sleep(700);
    const a2 = await G();
    ok(a2.combo === 2 && a2.score === cap2.score + 10,
       'a second capture chains the streak: ×2, +10 (8 base + 2 bonus)  [' + cap2.score + '->' + a2.score + ', combo=' + a2.combo + ']');

    // Descend scoring — hard way: the hop onto the shaft is the 8th, no shovel,
    // clock long expired (no speed bonus) → exactly +10 descent +25 hard way.
    const d1 = await page.evaluate(() => window.__t.setupDescend({ hops: 7, shovel: false, ago: 60000 }));
    await page.evaluate(c => window.__t.hop(c.x, c.y), d1);
    await sleep(500);
    const b1 = await G();
    ok(b1.floor === d1.floor + 1, 'hopping onto the exit ▲ takes her to the next floor  [' + d1.floor + '->' + b1.floor + ']');
    ok(b1.score === d1.score + 35,
       'THE HARD WAY: 8 hops + no shovel pays +10 descent +25 bonus  [' + d1.score + '->' + b1.score + ']');

    // Shovel use on the floor disqualifies the hard way — descent points only.
    const d2 = await page.evaluate(() => window.__t.setupDescend({ hops: 9, shovel: true, ago: 60000 }));
    await page.evaluate(c => window.__t.hop(c.x, c.y), d2);
    await sleep(500);
    const b2 = await G();
    ok(b2.score === d2.score + 10,
       'using the shovel forfeits the hard-way bonus (+10 only)  [' + d2.score + '->' + b2.score + ']');

    // Speed bonus — a floor cleared ~3s in pays +10 + (20 - elapsed) points.
    const d3 = await page.evaluate(() => window.__t.setupDescend({ hops: 0, shovel: false, ago: 3000 }));
    await page.evaluate(c => window.__t.hop(c.x, c.y), d3);
    await sleep(500);
    const b3 = await G();
    const gain3 = b3.score - d3.score;
    ok(gain3 >= 24 && gain3 <= 27,
       'a fast floor pays the speed bonus (~+16 on top of +10)  [gained ' + gain3 + ']');

    // ⭐ A REAL DESCENT, AS THE GAME HAS IT (his 11-03 "do numbers eight and nine and ten"): the drop is only drawn,
    // a press ends it, the floor's clock starts when she lands; a piece's shadow, by its pixels; the cave-in; and the
    // device's Reduce Motion, with no drop.
    const lay = (p, sh, en, holes) => page.evaluate((p, sh, en, holes) => {
      S.princess = { x: p[0], y: p[1] }; S.shaft = { x: sh[0], y: sh[1] };
      S.enemies = en.map((e) => ({ t: e[0], x: e[1], y: e[2] })); S.holes = new Set(holes.map((h) => h[0] + ',' + h[1]));
      S.gold = []; S.relics = []; S.floorStart = Date.now(); computeThreats(); S.trapped = false; updateTrapped();
    }, p, sh, en, holes);
    await sleep(800);
    await lay([4, 5], [5, 7], [], []);
    const fl0 = (await G()).floor;
    await page.evaluate(() => window.__t.hop(5, 7));
    await sleep(480);
    const mid = await page.evaluate(() => ({ falling: !!fall, floor: S.floor }));
    ok(mid.falling && mid.floor === fl0 + 1, 'the exit takes her up to the next floor, drawn as she goes, with that floor in play at once  [' + JSON.stringify(mid) + ']');
    await sleep(700);
    const down = await page.evaluate(() => ({ falling: !!fall, ran: (Date.now() - S.floorStart) / 1000 }));
    ok(!down.falling && down.ran < 0.75, '…and the floor\'s clock starts when she is down  [' + JSON.stringify(down) + ']');
    await lay([4, 5], [5, 7], [], []);
    await page.evaluate(() => window.__t.hop(5, 7));
    await sleep(380);
    const pressed = await page.evaluate(() => {
      const was = !!fall, r = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 10, clientY: r.top + 10 }));
      return { was, now: !!fall, hops: S.floorHops };
    });
    ok(pressed.was && !pressed.now && pressed.hops === 0, 'a press in the drop ends it, and hops nowhere  [' + JSON.stringify(pressed) + ']');
    await lay([3, 3], [7, 7], [['P', 3, 5]], []);
    await sleep(250);
    const lums = await page.evaluate(() => {
      const k = canvas.width / W, lum = (x, y) => {
        const d = ctx.getImageData(Math.round(x * k) - 2, Math.round(y * k) - 2, 5, 5).data;
        let t = 0;
        for (let i = 0; i < d.length; i += 4) t += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        return t / (d.length / 4);
      };
      const a = center(3, 6), b = center(6, 3);
      return [lum(a.x, a.y), lum(b.x, b.y)];
    });
    ok(lums[0] < lums[1] * 0.9, 'the sand behind a pawn lies in its shadow, darker than open sand as far from her torch  [' + lums.map((v) => v.toFixed(1)).join(' < ') + ']');
    // ⭐ THE VIEW IS FLIPPED (his 12-09: "flip the view ... so the Knight is moving up instead of down"): row 0 is drawn at
    // the bottom, a tap is read as the square drawn under it, and both board loops (the live floor, and the floors the drop
    // draws) put a pit where center() says. Drawn and sampled in one evaluate, so no frame paints between.
    await lay([4, 3], [7, 7], [], [[1, 0]]);
    const view = await page.evaluate(() => {
      const r = canvas.getBoundingClientRect(), k = canvas.width / W, bad = [];
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const c = center(x, y), back = cellFromXY(r.left + c.x * r.width / W, r.top + c.y * r.height / H);
        if (!back || back.x !== x || back.y !== y) bad.push(x + ',' + y + '>' + (back ? back.x + ',' + back.y : 'none'));
      }
      const lum = (p) => {
        const d = ctx.getImageData(Math.round(p.x * k) - 2, Math.round(p.y * k) - 2, 5, 5).data;
        let t = 0;
        for (let i = 0; i < d.length; i += 4) t += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        return t / (d.length / 4);
      };
      const pit = center(1, 0), sand = center(1, ROWS - 1);
      render();
      const live = [lum(pit), lum(sand)];
      ctx.clearRect(0, 0, W, H);
      drawFloor({ holes: S.holes, enemies: [], gold: [], relics: [], shaft: S.shaft }, 0);
      const drop = [lum(pit), lum(sand)];
      return { foot: Math.abs(center(0, 0).y - (BY + ROWS * TILE - TILE / 2)) < 0.01, head: Math.abs(center(0, ROWS - 1).y - (BY + TILE / 2)) < 0.01, bad, live, drop };
    });
    ok(view.foot && view.head, 'row 0, where she comes in, is drawn at the bottom, and the last row at the top');
    ok(view.bad.length === 0, 'a tap on any square is read as the square drawn under it  [' + view.bad.slice(0, 4).join(' ') + ']');
    ok(view.live[0] < view.live[1] * 0.5, 'a pit on row 0 is drawn at the bottom, where center() puts it  [' + view.live.map((v) => v.toFixed(1)).join(' < ') + ']');
    ok(view.drop[0] < view.drop[1] * 0.5, '…and the same on the floors the drop draws  [' + view.drop.map((v) => v.toFixed(1)).join(' < ') + ']');
    // ⭐ THE DROP PANS UP (his 12-27: "have sand mines pan the opposite direction when moving to next level"), caught halfway
    const pan = await page.evaluate(() => {
      const keep = { fall, p: S.princess }, was = window.drawFloor, dys = [], sh = { x: 5, y: ROWS - 1 };
      window.drawFloor = function (fl, dy) { dys.push(dy); return was.apply(this, arguments); };
      S.princess = { x: 2, y: 0 };
      fall = { t: 0.5, old: { holes: new Set(), enemies: [], gold: [], relics: [], shaft: sh, rocks }, depth: S.depth };
      let at = null;
      try { at = drawFall(); } finally { window.drawFloor = was; fall = keep.fall; }
      const ex = center(sh.x, sh.y), land = center(S.princess.x, S.princess.y);
      S.princess = keep.p;
      return { dys, rose: at.y - dys[0] < ex.y, under: at.y - dys[1] > land.y };
    });
    ok(pan.dys.length === 2 && pan.dys[0] > 0 && pan.dys[1] < 0 && pan.rose && pan.under,
       'the drop pans up: the floor she leaves sinks away, the next comes down from above, and she rises out of the exit to meet it  [' + JSON.stringify(pan) + ']');
    const heading = await page.evaluate(() => {
      const pts = [], m = ctx.moveTo, l = ctx.lineTo;
      ctx.moveTo = function (x, y) { pts.push([x, y]); return m.apply(this, arguments); };
      ctx.lineTo = function (x, y) { pts.push([x, y]); return l.apply(this, arguments); };
      drawPawnHeading(100, 200, false, false);
      const free = pts.splice(0);
      drawPawnHeading(100, 200, false, true);
      const pinned = pts.splice(0);
      ctx.moveTo = m; ctx.lineTo = l;
      return { free, pinned };
    });
    ok(heading.free.length >= 3 && heading.free.every((p) => p[1] < 200) && heading.free[1][1] < heading.free[0][1],
       'a pawn\'s chevron points up the screen, the way it marches  [' + JSON.stringify(heading.free.slice(0, 3)) + ']');
    ok(heading.pinned.length >= 2 && heading.pinned[0][1] < 200 && heading.pinned[1][1] === heading.pinned[0][1],
       '…and a pinned pawn\'s stop bar sits above it, between it and her  [' + JSON.stringify(heading.pinned.slice(0, 2)) + ']');
    await lay([1, 0], [7, 7], [], [[0, 2], [3, 1], [0, 1], [0, 3], [1, 4], [3, 0], [3, 4], [4, 1], [4, 3]]);
    const hp0 = (await G()).hp;
    await page.evaluate(() => window.__t.hop(2, 2));
    await sleep(300);
    const cave = await page.evaluate(() => ({ holes: S.holes.size, hp: S.hp, toast: toast.text, dust: dust.length }));
    ok(hp0 >= 2 && cave.holes === 0 && cave.hp === hp0 - 1 && cave.toast.includes('caves in') && cave.dust > 20,
       'nowhere left to hop: the sand caves in, pouring back into every pit  [' + JSON.stringify(cave) + ']');
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await lay([4, 5], [5, 7], [], []);
    await page.evaluate(() => window.__t.hop(5, 7));
    await sleep(300);
    const still = await page.evaluate(() => ({ falling: !!fall, floor: S.floor, dead: S.dead }));
    ok(!still.falling && !still.dead, 'with the device\'s Reduce Motion there is no drop  [' + JSON.stringify(still) + ']');

    /* ⭐ A DOG AT HER SIDE (his 11-05, dog idea #6, as the game has it) */
    const turns = await page.evaluate(() => {
      const b = document.getElementById('partner-btn'), seen = [b.textContent];
      for (let i = 0; i < 3; i++) { b.click(); seen.push(b.textContent); }
      return seen;
    });
    ok(turns.join(' | ') === 'Alone | With Milo | With Argus | Alone', 'the dog at her side turns Alone, Milo, Argus and back  [' + turns.join(' | ') + ']');
    await page.evaluate(() => { partner = 'milo'; newGame(); });
    await lay([1, 0], [7, 7], [], []);
    const sc0 = await page.evaluate(() => { S.gold = [{ x: 2, y: 2 }, { x: 3, y: 3 }, { x: 6, y: 6 }]; const sc = S.score; window.__t.hop(2, 2); return sc; });
    await sleep(480);
    const fetched = await page.evaluate((sc) => ({ got: S.score - sc, left: S.gold.map((g) => g.x + ',' + g.y).join(' ') }), sc0);
    ok(fetched.got === 6 && fetched.left === '6,6', 'with Milo at her side, the gold beside where she lands comes too  [' + JSON.stringify(fetched) + ']');
    const sent = await page.evaluate(() => {
      const calls = [], had = window.PJCC;
      window.PJCC = { saveScore: (slug) => calls.push(slug) };
      gameOver();
      window.PJCC = had;
      const kept = JSON.parse(localStorage.getItem('pjcc.sandmine.perkbests.v1') || '{}');
      return { calls, fetch: kept.fetch || null };
    });
    ok(sent.calls.length === 0 && sent.fetch && sent.fetch.score >= 6, 'a run with a dog keeps its own best and sends no ranked score  [' + JSON.stringify(sent) + ']');
    const ring = await page.evaluate(() => {
      partner = 'argus'; newGame();
      const sc = center(S.shaft.x, S.shaft.y), arcs = [], was = ctx.arc;
      ctx.arc = function (x, y, r) { arcs.push([x, y, r]); return was.apply(this, arguments); };
      drawTorch(null);
      ctx.arc = was;
      partner = ''; savePartner('');
      return arcs.some((a) => Math.abs(a[0] - sc.x) < 0.5 && Math.abs(a[1] - sc.y) < 0.5 && Math.abs(a[2] - TILE * 0.55) < 0.01);
    });
    ok(ring, 'with Argus at her side, the way down is ringed through the dark');
    /* ⭐ AND LUFT, ONCE THE TOWN HAS BROUGHT HIM HOME (his 12-27, #4: a dachshund's shovel every floor) */
    /* ⚠ UNDER file:// THE ACCOUNT SCRIPT NEVER LOADS: its town reader is stood in for, the town's save 1 with him home */
    const luft = await page.evaluate(() => {
      const had = window.PJCC;
      window.PJCC = Object.assign({}, had || {}, { townState: () => ({ dogs: { found: ['stray_square'] } }) });
      partner = ''; showPartner();
      const b = document.getElementById('partner-btn'), seen = [b.textContent];
      for (let i = 0; i < 4; i++) { b.click(); seen.push(b.textContent); }
      partner = 'stray_square'; newGame();
      const perk = S.partnerPerk, s1 = S.shovels;
      S.floor++; S.depth += 10; newFloor();
      const s2 = S.shovels;
      window.PJCC = had;
      const gone = partnerOf('stray_square');
      newGame();
      const after = S.partnerPerk;
      partner = ''; savePartner('');
      return { seen: seen.join(' | '), perk, s1, s2, gone, after };
    });
    ok(luft.seen === 'Alone | With Milo | With Argus | With Luft | Alone' && luft.perk === 'shovel' && luft.s2 === luft.s1 + 1,
      'once the town has brought Luft home, he is a partner and brings a shovel every floor  [' + JSON.stringify(luft) + ']');
    ok(luft.gone === null && luft.after === '',
      '…and a save without him home runs Alone, never a missing dog  [' + JSON.stringify(luft) + ']');

    /* ⭐ HIS 12-27 LIST: the exit ▲, the King who holds it, a fork, a pawn's queen, a tour, the side room, the hourglass, his words */
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.evaluate(() => { partner = ''; newGame(); });
    const put = (o) => page.evaluate((o) => {
      S.princess = { x: o.p[0], y: o.p[1] }; S.shaft = { x: o.sh[0], y: o.sh[1] };
      S.enemies = (o.en || []).map((e) => ({ t: e[0], x: e[1], y: e[2] })); S.holes = new Set((o.holes || []).map((h) => h[0] + ',' + h[1]));
      S.gold = []; S.relics = o.relics || []; S.tour = o.tour || null; S.side = o.side || null; S.sealed = !!o.sealed; S.promote = [];
      S.hp = o.hp || 3; S.hourglasses = o.hg || 0; S.undo = null; S.reachFloors = 0; S.phase = 'await'; fall = null;
      S.floorStart = Date.now(); computeThreats(); S.trapped = false; updateTrapped(); updateShovelBtn();
      return { score: S.score, gold: S.goldRun };
    }, o);
    const hopTo = async (x, y) => {
      await page.evaluate((x, y) => tryHop({ x, y }), x, y);
      await page.waitForFunction(() => S.dead || (S.phase === 'await' && !anim && !enemyAnims), { timeout: 4000 });
    };
    const spoken = (fn) => page.evaluate((src) => {
      const said = [], was = ctx.fillText;
      ctx.fillText = function (t) { said.push(String(t)); return was.apply(this, arguments); };
      try { (0, eval)(src)(); } finally { ctx.fillText = was; }
      return said;
    }, '(' + fn + ')');
    const mark = [await spoken(() => drawShaft({ x: 3, y: 7 }, false)), await spoken(() => drawShaft({ x: 3, y: 7 }, true))];
    ok(mark[0].includes('▲') && !mark[1].includes('▲'), 'the exit is marked ▲, the way she goes, and a sealed one is locked instead  [' + JSON.stringify(mark) + ']');

    const kings = await page.evaluate(() => {
      const o = { before: 0, on12: 0, beside: 0, sealed: 0, runs: 40 };
      for (let i = 0; i < o.runs; i++){ S.floor = 11; newFloor(); if (S.enemies.some((e) => e.t === 'K') || sealed()) o.before++; }
      for (let i = 0; i < o.runs; i++){
        S.floor = 12; newFloor();
        const k = S.enemies.filter((e) => e.t === 'K');
        if (k.length === 1) o.on12++;
        if (k.length === 1 && Math.max(Math.abs(k[0].x - S.shaft.x), Math.abs(k[0].y - S.shaft.y)) === 1) o.beside++;
        if (sealed()) o.sealed++;
      }
      S.floor = 1; newFloor();
      return o;
    });
    ok(kings.before === 0 && kings.on12 === kings.runs && kings.beside === kings.runs && kings.sealed === kings.runs,
       'from floor 12 a King stands beside the exit and seals it, and on no floor before  [' + JSON.stringify(kings) + ']');
    await put({ p: [3, 5], sh: [4, 7], en: [['K', 5, 7]], sealed: true });
    const shut = await page.evaluate(() => ({ legal: knightMoves(3, 5).some((m) => m.x === 4 && m.y === 7), floor: S.floor }));
    const ribbon = await spoken(() => drawTrapWarn());
    await hopTo(4, 7);
    const shut2 = await page.evaluate(() => ({ floor: S.floor, at: S.princess }));
    ok(!shut.legal && shut2.floor === shut.floor && shut2.at.x === 3 && shut2.at.y === 5 && ribbon.includes('The exit is sealed — give the King check'),
       'while the King holds it, the exit is no landing, and the ribbon says what opens it  [' + JSON.stringify([shut, shut2, ribbon]) + ']');
    const c0 = await put({ p: [3, 3], sh: [4, 7], en: [['K', 4, 6]], sealed: true });
    await hopTo(5, 4);
    const chk = await page.evaluate(() => ({ sealed: sealed(), king: S.enemies.find((e) => e.t === 'K'), score: S.score, toast: toast.text,
      open: knightMoves(3, 5).some((m) => m.x === 4 && m.y === 7) }));
    ok(chk.score === c0.score + 5 && !chk.sealed && chk.open && chk.toast === 'CHECK! The exit opens' && chk.king && chk.king.x === 3 && chk.king.y === 6,
       'a hop that gives the King check opens the exit (+5), and the King steps off to the free square nearest it she does not attack  [' + JSON.stringify(chk) + ']');
    const m0 = await put({ p: [3, 4], sh: [7, 7], en: [['K', 6, 7]], holes: [[5, 7], [5, 6], [6, 6]], sealed: true });
    await hopTo(5, 5);
    const mate = await page.evaluate(() => ({ score: S.score, kings: S.enemies.filter((e) => e.t === 'K').length, sealed: sealed(), toast: toast.text }));
    ok(mate.score === m0.score + 30 && mate.kings === 0 && !mate.sealed && mate.toast === 'CHECKMATE — the King falls',
       'checkmate: in check with nowhere to step she does not attack, the King falls (+25, on the check\'s +5)  [' + JSON.stringify(mate) + ']');
    await put({ p: [1, 0], sh: [4, 7], en: [['K', 3, 2]], sealed: true });
    await hopTo(2, 2);
    const strike = await page.evaluate(() => ({ hp: S.hp, king: S.enemies.find((e) => e.t === 'K') }));
    ok(strike.hp === 2 && strike.king && strike.king.x === 3 && strike.king.y === 2, 'the King strikes her beside it, and holds its square  [' + JSON.stringify(strike) + ']');

    const fk = [];
    for (const en of [[['R', 7, 5], ['B', 6, 2]], [['R', 7, 5], ['B', 6, 2], ['P', 3, 5]], [['R', 7, 5]]]) {
      const b0 = await put({ p: [3, 3], sh: [0, 7], en });
      await hopTo(5, 4);
      fk.push(await page.evaluate((b0) => (S.score - b0.score) + '/' + (S.goldRun - b0.gold), b0));
    }
    ok(fk.join(' ') === '5/0 10/0 0/0', 'a fork: a landing that attacks two pieces pays +5, three +10, one nothing, in points and not gold  [' + fk.join(' ') + ']');

    await put({ p: [0, 0], sh: [6, 6], en: [['P', 2, 7], ['P', 5, 7], ['P', 7, 7]] });
    await hopTo(1, 2);
    const queens = await page.evaluate(() => {
      const was = S.promote.join(), left = S.enemies.length;
      S.floor = 2; newFloor();
      const q = S.enemies.filter((e) => e.t === 'Q').map((e) => [e.x, e.y]);
      S.floor = 1; newFloor();
      return { was, left, q };
    });
    ok(queens.left === 0 && queens.was === '2,5' && queens.q.length === 2 && queens.q[0][0] === 2 && queens.q[1][0] === 5 && queens.q.every((q) => q[1] >= 6),
       'pawns that march off the top wait on the next floor as queens, in their files by the exit, two a floor at most  [' + JSON.stringify(queens) + ']');

    const tours = await page.evaluate(() => {
      const o = { early: 0, tours: 0, bad: 0 }, kn = (a, b) => Math.abs(a.x - b.x) * Math.abs(a.y - b.y) === 2;
      for (let i = 0; i < 200; i++){ S.floor = 2; newFloor(); if (S.tour) o.early++; }
      for (let i = 0; i < 300; i++){
        S.floor = 3 + (i % 6); newFloor();
        if (!S.tour) continue;
        o.tours++;
        const q = S.tour.sq, on = (p, r) => p.x === r.x && p.y === r.y;
        if (q.length !== 5 || q.some((p, j) => p.y < 1 || (j && !kn(q[j - 1], p)) || on(p, S.shaft) || on(p, S.princess) || q.findIndex((r) => on(p, r)) !== j
            || S.enemies.some((e) => on(p, e)) || S.gold.some((g) => on(p, g)) || S.relics.some((r) => on(p, r)))) o.bad++;
      }
      S.floor = 1; newFloor();
      return o;
    });
    ok(tours.early === 0 && tours.tours > 10 && tours.bad === 0,
       'a tour room comes from floor 3 on: five squares a knight\'s path apart, clear of the exit, her, every piece and the gold  [' + JSON.stringify(tours) + ']');
    await page.evaluate(() => { window.__relics = []; window.__applyRelic = window.applyRelic; window.applyRelic = (t) => window.__relics.push(t); });
    await put({ p: [1, 0], sh: [7, 7], tour: { sq: [{ x: 2, y: 2 }, { x: 4, y: 3 }, { x: 3, y: 5 }, { x: 5, y: 6 }, { x: 7, y: 5 }], lit: [] } });
    const lit = [];
    for (const [x, y] of [[2, 2], [4, 3], [3, 5], [5, 6], [7, 5]]) { await hopTo(x, y); lit.push(await page.evaluate(() => S.tour.lit.length + ':' + window.__relics.length)); }
    ok(lit.join(' ') === '1:0 2:0 3:0 4:0 5:1', 'a tour: each square lights as she lands on it, and the fifth gives a relic  [' + lit.join(' ') + ']');

    const sides = await page.evaluate(() => {
      const o = { other: 0, at80: 0, good: 0 };
      for (let i = 0; i < 40; i++){ S.depth = 70 + 20 * (i % 2); S.floor = S.depth / 10; newFloor(); if (S.side) o.other++; }
      for (let i = 0; i < 60; i++){
        S.depth = 80; S.floor = 8; newFloor();
        if (!S.side) continue;
        o.at80++;
        const s = S.side, last = s.prints[s.prints.length - 1];
        if (s.x === 0 && s.y >= 2 && s.y <= 5 && !s.open && s.prints[0].x === S.princess.x && s.prints[0].y === 1
            && Math.max(Math.abs(last.x - s.x), Math.abs(last.y - s.y)) === 1 && !S.enemies.some((e) => e.x === s.x && e.y === s.y)
            && !(S.tour && S.tour.sq.some((p) => p.x === s.x && p.y === s.y))) o.good++;
      }
      S.depth = 10; S.floor = 1; newFloor();
      return o;
    });
    ok(sides.other === 0 && sides.at80 === 60 && sides.good === 60, 'the 80m floor, and no other, has boot prints from her to a shut door in the west wall (the gauge is down the east)  [' + JSON.stringify(sides) + ']');
    const d0 = await put({ p: [2, 1], sh: [7, 7], side: { x: 0, y: 2, open: false, prints: [{ x: 1, y: 1 }] } });
    await page.evaluate(() => { window.__relics = []; });
    await hopTo(0, 2);
    const door = await page.evaluate((d0) => ({ open: S.side.open, relics: window.__relics.length, score: S.score - d0.score, gold: S.goldRun - d0.gold }), d0);
    await page.evaluate(() => { window.applyRelic = window.__applyRelic; });
    ok(door.open && door.relics === 1 && door.score === 15 && door.gold === 15, 'she lands on its door: the side room opens, with +15 gold and a relic  [' + JSON.stringify(door) + ']');
    await put({ p: [2, 1], sh: [7, 7], side: { x: 0, y: 2, open: false, prints: [{ x: 1, y: 1 }] } });
    await page.evaluate(() => { floaters = []; });
    await hopTo(0, 2);
    const stack = await page.evaluate(() => {
      const ys = floaters.filter((f) => f.txt === 'SIDE ROOM' || f.txt === '⛏ +15' || f.txt.startsWith('✦')).map((f) => f.y).sort((a, b) => a - b);
      const two = []; floaters = []; floater('A', { x: 100, y: 200 }); floater('B', { x: 100, y: 200 }); floater('C', { x: 150, y: 200 });
      floaters.forEach((f) => two.push(f.y)); floaters = [];
      return { ys, two };
    });
    ok(stack.ys.length === 3 && stack.ys[1] - stack.ys[0] >= 16 && stack.ys[2] - stack.ys[1] >= 16 && stack.two.join() === '190,172,190',
       'floaters born on one square in one tick stack, the next square\'s not: the side room\'s name, its +15 and its relic apart  [' + JSON.stringify(stack) + ']');

    const words = await page.evaluate(() => {
      const out = [], was = ctx.fillText, keep = fall;
      const said = [];
      ctx.fillText = function (t) { said.push(String(t)); return was.apply(this, arguments); };
      try {
        for (const d of [40, 50, 90, 120]){
          said.length = 0;
          fall = { t: 0.5, old: { holes: new Set(), enemies: [], gold: [], relics: [], shaft: { x: 3, y: 7 }, rocks }, depth: d };
          render();
          out.push(d + ':' + (CARVED.find((c) => said.includes(c.t)) || { t: '-' }).t + ':' + fallSecs());
        }
      } finally { ctx.fillText = was; fall = keep; }
      const a = fallPath(0.35, true), b = fallPath(0.65, true);
      return { out, held: a.cam === b.cam && a.her === b.her };
    });
    ok(words.out.join(' | ') === "40:X was here:1.6 | 50:-:0.65 | 90:Beware!:1.6 | 120:The enemy's gate is down:1.6" && words.held,
       'his words in the rock: the drop into 40m, 90m and 120m holds beside them, and no other  [' + words.out.join(' | ') + ']');

    await put({ p: [1, 0], sh: [7, 7], relics: [{ x: 2, y: 2, type: 'hourglass' }] });
    await hopTo(2, 2);
    const found = await page.evaluate(() => { const b = document.getElementById('undo-btn'); return { n: S.hourglasses, used: useHourglass(false), shown: !b.classList.contains('hidden'), off: b.disabled }; });
    ok(found.n === 1 && !found.used && found.shown && found.off, 'the hourglass: found, it cannot undo the hop that found it  [' + JSON.stringify(found) + ']');
    const pre = await page.evaluate(() => ({ p: S.princess.x + ',' + S.princess.y, holes: [...S.holes].sort().join(' '), score: S.score }));
    await hopTo(4, 3);
    await page.focus('#canvas'); await page.keyboard.press('KeyU'); await sleep(80);
    const back = await page.evaluate(() => ({ p: S.princess.x + ',' + S.princess.y, holes: [...S.holes].sort().join(' '), score: S.score, n: S.hourglasses,
      shown: !document.getElementById('undo-btn').classList.contains('hidden') }));
    ok(back.p === pre.p && back.holes === pre.holes && back.score === pre.score && back.n === 0 && !back.shown,
       '…and U undoes her next hop, the pit she left filled in again, and it is spent  [' + JSON.stringify([pre, back]) + ']');
    await put({ p: [1, 0], sh: [7, 7], en: [['R', 2, 7]], hp: 1, hg: 1 });
    await hopTo(2, 2);
    const saved = await page.evaluate(() => ({ dead: S.dead, hp: S.hp, p: S.princess.x + ',' + S.princess.y, n: S.hourglasses, en: S.enemies.map((e) => e.t + e.x + e.y).join() }));
    ok(!saved.dead && saved.hp === 1 && saved.p === '1,0' && saved.n === 0 && saved.en === 'R27',
       'a hop that would end her turns the hourglass by itself: she is back, and so is the rook  [' + JSON.stringify(saved) + ']');
    await put({ p: [1, 0], sh: [7, 7], en: [['R', 2, 7]], hp: 1 });
    await hopTo(2, 2);
    ok(await page.evaluate(() => S.dead), '…and with none, the same hop ends the run');

    // ⚠ THE TOOLS ARE OFF THE BOARD (his 12-27: "move the shovel button"): in every frame the wrapper gives the page, 🪏 and ⏳ stand
    // under the canvas at 44 px, the canvas and its row inside the frame, and a tool coming moves nothing. The heights are the
    // wrapper's own; a frame's width is the cabinet's (the page's 28 a side, the bezel's 14, the border's 2: measured live).
    const wrap = fs.readFileSync(path.join(__dirname, '..', 'games', 'sand-mine-depths', 'index.html'), 'utf8');
    const frameH = { desk: +(/^\.sand-frame iframe \{ height: (\d+)px; \}/m.exec(wrap) || [])[1],
      phone: +(/max-width: 640px\) \{ \.sand-frame iframe \{ height: (\d+)px; \}/.exec(wrap) || [])[1] };
    const frames = [320, 390, 430, 620, 1280].map((vw) => ({ vw, w: Math.min(560, vw - 56) - 32, h: (vw <= 640 ? frameH.phone : frameH.desk) - 4 }));
    await page.evaluate(() => begin());
    await sleep(300);
    const offBad = [], offSeen = [];
    for (const f of frames) {
      await page.setViewport({ width: f.w, height: f.h });
      await sleep(80);
      const m = await page.evaluate(() => {
        const box = (el) => { const b = el.getBoundingClientRect(); return getComputedStyle(el).display === 'none' ? null : { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
        const lay = (sh, hg) => {
          S.princess = { x: 0, y: 0 }; S.shaft = { x: 7, y: 7 }; S.enemies = []; S.gold = []; S.relics = []; S.tour = null; S.side = null; S.sealed = false;
          S.holes = new Set(sh ? ['1,2', '2,1'] : []); S.shovels = sh; S.hourglasses = hg; S.undo = hg ? {} : null; S.trapped = false; S.phase = 'await';
          computeThreats(); updateTrapped(); updateShovelBtn();
        };
        lay(0, 0); const bare = box(canvas);
        lay(2, 1);
        return { bare, c: box(canvas), tools: [box(document.getElementById('shovel-btn')), box(document.getElementById('undo-btn'))], trapped: S.trapped, vh: innerHeight };
      });
      const at = f.w + '×' + f.h, c = m.c;
      if (!m.trapped) offBad.push(at + ' not walled off');
      if (c.t < -0.5 || c.b > m.vh + 0.5) offBad.push(at + ' board ' + Math.round(c.t) + '–' + Math.round(c.b) + ' outside the frame');
      if (Math.abs(m.bare.t - c.t) > 0.5) offBad.push(at + ' the board moved ' + Math.round(c.t - m.bare.t) + ' px when the tools came');
      if (f.vw > 640 && c.r - c.l < f.w - 0.5) offBad.push(at + ' the desktop board shrank to ' + Math.round(c.r - c.l));
      m.tools.forEach((b, i) => {
        const n = i ? '⏳' : '🪏';
        if (!b) return offBad.push(at + ' ' + n + ' hidden');
        if (b.t < c.b - 0.5) offBad.push(at + ' ' + n + ' on the board (' + Math.round(b.t) + ' < ' + Math.round(c.b) + ')');
        if (b.b - b.t < 43.5) offBad.push(at + ' ' + n + ' ' + Math.round(b.b - b.t) + ' px tall');
        if (b.b > m.vh + 0.5) offBad.push(at + ' ' + n + ' below the frame');
      });
      offSeen.push(at + ' board ' + Math.round(c.t) + '–' + Math.round(c.b) + ' tools ' + Math.round(m.tools[0] ? m.tools[0].t : -1) + '–' + Math.round(m.tools[0] ? m.tools[0].b : -1));
    }
    await page.setViewport({ width: 480, height: 820 });
    ok(frameH.desk > 0 && frameH.phone > 0 && offBad.length === 0,
       'the 🪏 and ⏳ stand under the board in every frame the wrapper gives it, 44 px tall, the board where it was without them  [' +
       (offBad.length ? offBad.join(' · ') : offSeen.join(' · ')) + ']');
  });

  process.exit(report('Sand Mine Depths v3.0', results, errors) ? 0 : 1);
})();
