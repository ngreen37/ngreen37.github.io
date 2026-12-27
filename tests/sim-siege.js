#!/usr/bin/env node
/*! tests/sim-siege.js — HOW HARD IS SIEGE ON CHESS CITY, MEASURED
 * A bot plays every front through update() and prints wins, hearts left and the King's fight in seconds. A
 * MEASUREMENT, not a gate. The bot builds where a defender covers the most road, upgrades by damage per gold, saves
 * for a better buy, and fires the Royal Decree into a crowd; it never calls a wave early.
 *   npm run sim:siege -- [runs per front]      CAMP=fresh|vet|max (the camp upgrades bought; default: all three)
 *   BAN=bishop,queen leaves those defenders out of the bot's buys
 * 2026-12-27, his "make it harder": before, a fresh camp won all four fronts ~flawless and held Journey Road at 3x health;
 *   after, it holds fronts 1-3 with ~1.5/1.5/1.3x to spare and breaks at Chess City Gates' wave 12; a vet camp holds it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { findChrome } = require('./harness');
const FILE = process.env.SIEGE_FILE || path.join(__dirname, '..', 'assets', 'games', 'pjcc_tower_defense.html');
const RUNS = +(process.argv[2] || 10);
const CAMPS = {
  fresh: { gold0: 0, heart0: 0, power: 0, thrift: 0, decree: 0, louie: 0 },
  vet: { gold0: 2, heart0: 1, power: 2, thrift: 1, decree: 1, louie: 1 },
  max: { gold0: 4, heart0: 3, power: 5, thrift: 4, decree: 3, louie: 1 },
};
const MARKER = 'requestAnimationFrame(loop);';
const HOOK = 'window.__td = { MAPS: MAPS, TOWERS: TOWERS, META: META, CELL: CELL, COLS: COLS, ROWS: ROWS, key: key, cellCenter: cellCenter,'
  + ' startMap: startMap, update: update, placeTower: placeTower, towerCost: towerCost, towerStats: towerStats,'
  + ' towersUnlocked: towersUnlocked, fireDecree: fireDecree, gridSpotOk: gridSpotOk, freeSpotOk: freeSpotOk,'
  + ' G: function () { return G; }, paths: function () { return PATHS; } };';

(async () => {
  const src = fs.readFileSync(FILE, 'utf8');
  const at = src.lastIndexOf(MARKER);
  if (at < 0) throw new Error('marker not found');
  const tmp = path.join(os.tmpdir(), 'pjcc_sim_siege_' + Date.now() + '.html');
  fs.writeFileSync(tmp, src.slice(0, at) + HOOK + '\n' + src.slice(at));
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: 'new', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
    await page.goto('file:///' + tmp.replace(/\\/g, '/'), { waitUntil: 'load' });
    const camps = process.env.CAMP ? [process.env.CAMP] : Object.keys(CAMPS);
    for (const camp of camps) {
      console.log('\n── camp: ' + camp + '  ' + JSON.stringify(CAMPS[camp]));
      for (let m = 0; m < 4; m++) {
        const r = await page.evaluate(playFront, m, RUNS, CAMPS[camp], (process.env.BAN || '').split(','));
        const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : '—');
        console.log(('  ' + r.name).padEnd(28) + ' wins ' + String(r.wins).padStart(2) + '/' + RUNS
          + '  hearts left ' + String(med(r.left)).padStart(3) + ' of ' + r.hearts
          + '  first leak w' + med(r.firstLeak) + '  lost at w' + med(r.lostAt)
          + '  King alive ' + (r.king.length ? med(r.king).toFixed(0) + 's' : '—')
          + '  King leaked ' + r.kingLeaks + '  built ' + Object.keys(r.built).map((k) => k + ' ' + r.built[k]).join(', '));
      }
    }
  } finally {
    await browser.close();
    try { fs.unlinkSync(tmp); } catch (e) {}
  }
})();

/* runs in the page */
function playFront(mapIdx, runs, up, ban) {
  const T = window.__td;
  const out = { name: T.MAPS[mapIdx].name, wins: 0, left: [], firstLeak: [], lostAt: [], king: [], kingLeaks: 0, built: {}, hearts: 0 };
  for (let run = 0; run < runs; run++) {
    let a = (run * 7919 + mapIdx * 104729 + 1) >>> 0;
    const rnd = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    Math.random = rnd;
    T.META.coins = 0;
    T.META.up = Object.assign({}, up);
    T.META.beaten = {};
    for (let b = 1; b <= mapIdx; b++) T.META.beaten[b] = true;
    T.startMap(mapIdx, false);
    const G = T.G();
    out.hearts = G.lives;
    // the road, sampled every 4 px, a list per path
    const samples = T.paths().map((P) => {
      const pts = [];
      for (let i = 0; i < P.length - 1; i++) {
        const p = P[i], q = P[i + 1], n = Math.max(1, Math.round(Math.hypot(q.x - p.x, q.y - p.y) / 4));
        for (let k = 0; k < n; k++) pts.push({ x: p.x + (q.x - p.x) * k / n, y: p.y + (q.y - p.y) * k / n });
      }
      return pts;
    });
    const seen = new Map();
    const cov = (x, y, r) => {
      const id = x + ',' + y + ',' + Math.round(r);
      if (seen.has(id)) return seen.get(id);
      let s = 0;
      for (const pts of samples) { let n = 0; for (const p of pts) if ((p.x - x) ** 2 + (p.y - y) ** 2 <= r * r) n++; s += n * 4; }
      seen.set(id, s / samples.length);
      return s / samples.length;
    };
    const used = new Set();
    const worth = (tw) => {
      const s = T.towerStats(tw), base = T.TOWERS[tw.kind];
      let v = (s.dmg / s.rate) * (s.splash > 0 ? 1 + s.splash / 45 : 1) * cov(tw.x, tw.y, s.range);
      if (base.slows) v *= 2.5;
      return v;
    };
    const unlocked = T.towersUnlocked();
    const kinds = Object.keys(T.TOWERS).filter((k) => unlocked[k] && ban.indexOf(k) < 0);
    const spots = [];
    for (let c = 0; c < T.COLS; c++) for (let r = 0; r < T.ROWS; r++) spots.push({ c, r, x: c * T.CELL + T.CELL / 2, y: r * T.CELL + T.CELL / 2 });
    function bestAction() {
      const acts = [];
      for (const kind of kinds) {
        const cost = T.towerCost(kind), free = T.TOWERS[kind].free, cands = [];
        for (const sp of spots) {
          if (used.has(sp.c + ',' + sp.r)) continue;
          if (free ? !T.freeSpotOk(sp.x, sp.y) : !T.gridSpotOk(sp.c, sp.r)) continue;
          cands.push({ sp, v: worth({ kind, lvl: 1, x: sp.x, y: sp.y }) / cost });
        }
        cands.sort((p, q) => q.v - p.v);
        const pick = cands[Math.min(cands.length - 1, Math.floor(rnd() * 3))];
        if (pick) acts.push({ type: 'build', kind, cost, sp: pick.sp, v: pick.v });
      }
      for (const tw of G.towers) {
        if (tw.lvl >= 3) continue;
        const cost = Math.round(T.TOWERS[tw.kind].cost * 0.85 * tw.lvl * G.costMult);
        const now = worth(tw);
        tw.lvl++; const next = worth(tw); tw.lvl--;
        acts.push({ type: 'up', tw, cost, v: (next - now) / cost });
      }
      acts.sort((p, q) => q.v - p.v);
      const top = acts[0];
      if (!top) return null;
      if (top.cost <= G.gold) return top;
      // saves for the better buy only while the road is empty and something already stands on it
      const can = acts.find((x) => x.cost <= G.gold), urgent = G.foes.length > 0 || G.towers.length < 2;
      return can && can.v >= top.v * (urgent ? 0.25 : 0.7) ? can : null;
    }
    const DT = 1 / 30;
    let t = 0, next = 0, firstLeak = 0, lives = G.lives;
    const kingSeen = new Map();
    while (!G.over && t < 2400) {
      if (t >= next) {
        next = t + 0.4 + rnd() * 0.8;
        for (let k = 0; k < 4; k++) {
          const act = bestAction();
          if (!act) break;
          if (act.type === 'build') {
            T.placeTower(act.kind, T.TOWERS[act.kind].free ? null : act.sp.c, T.TOWERS[act.kind].free ? null : act.sp.r, act.sp.x, act.sp.y);
            used.add(act.sp.c + ',' + act.sp.r);
            out.built[act.kind] = (out.built[act.kind] || 0) + 1;
          } else { G.gold -= act.cost; act.tw.lvl++; act.tw.invested += act.cost; }
        }
        const near = G.foes.some((f) => f.seg >= f.path.length - 2 && f.t > 0.5);
        if (G.decree >= G.decreeMax && (G.foes.length >= 10 || G.foes.some((f) => f.boss) || near)) T.fireDecree();
      }
      T.update(DT);
      t += DT;
      for (const f of G.foes) if (f.boss && !kingSeen.has(f)) kingSeen.set(f, t);
      for (const [f, t0] of kingSeen) {
        if (f.done) continue;
        if (f.hp <= 0) { out.king.push(t - t0); f.done = true; } else if (G.foes.indexOf(f) < 0) { out.kingLeaks++; f.done = true; }
      }
      if (G.lives < lives && !firstLeak) firstLeak = G.wave + 1;
      lives = G.lives;
    }
    if (G.won) { out.wins++; out.left.push(G.lives); } else out.lostAt.push(G.wave + 1);
    out.firstLeak.push(firstLeak || 99);
  }
  return out;
}
