#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════════════════
   gen-broadcast.js  —  npm run wc

   Game day, in one command. His scope (2026-09-21): a finished clip within an HOUR of the
   game ending.

       npm run wc -- <any lichess broadcast URL of the match>     first time: remembers the match
       npm run wc                                                  the latest finished game
       npm run wc -- --game 7                                      a particular game
       npm run wc -- --render                                      …and record both clips
       npm run wc -- --rehearse [--render]                         every game, timed
       npm run wc -- --pgn file.pgn                                offline: a saved PGN instead
       npm run wc -- --point                                       light the pieces the desk names, before Round 3
       npm run wc -- --all                                         every new feature, whatever game it is rolled out on (to judge one by)
       npm run wc -- --sounds                                      every sound made so far, not only the ones rolled out
       npm run wc -- --flat                                        the flat board in the vertical cut (from Game 7 it is tilted; --tilt: earlier)
       npm run wc -- --render --layouts vertical                    render only these cuts (comma list; default all three)
       npm run wc -- --video                                       only the video: /wc/ and the leaderboard are left alone
       npm run wc -- --site                                        chesswild.com/wc's match data, and results to the leaderboard
       npm run wc -- --finale [--games 1-6]                        the whole match: every game's deciding moment, one after the other
       npm run wc -- --dive --game 12 [--video --post 2026-12-11]  a deep dive on one moment, off the game folder's dive.txt
       npm run wc -- --moment --game 12 --video                    only the Find the Move, made again (dated tomorrow in To Post)
       npm run wc -- --bench "<Bench League week folder>" [--video --post 2026-12-21]   the week's pick, called by the booth
       npm run wc -- --booth "<Booth - W vs B - day.pgn>"            a game off the Park Tables' For the Booth → Booth/<day> W vs B/
       npm run wc -- --booth "<that folder>" [--video --post …]     …once its desk.txt has lines: called by the booth

   Fetch → grade → the board's data/game.json → (with --render) Godot records the square, the
   vertical (a YouTube Short) and the wide (16:9, a regular video) cut, ffmpeg stitches them, and
   a voice file in the folder is laid under each.
   ══════════════════════════════════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const G = require('./gen-godot-game.js');
const WCS = require('./wc-site.js');
const M = require('./wc-moments.js');
const SND = require('./wc-sound.js');

const ROOT = path.join(__dirname, '..');
const BOARD = process.env.BOARD_PROJECT || path.join(os.homedir(), 'Documents', 'chesswild-board');
const MATCH_FILE = path.join(ROOT, 'private', 'docs', 'godot', 'tournament_board', 'match.json');
const GODOT = process.env.GODOT || path.join(os.homedir(), 'Desktop', 'Godot', 'Godot_v4.7-stable_win64_console.exe');
// ⭐ HIS 12-07 "make a WCC folder, then further organize shorts from longs": Shorts/ and Longs/ hold what he posts (each video
// beside its YouTube text and thumbnail), Game Files/ what the machine reads back (his lines, the moments)
const VIDEOS = process.env.WC_OUT || path.join(os.homedir(), 'Videos', 'ChessWild', 'WCC');
const FILES = 'Game Files';
// ⭐ THE BOOTH (his 12-12 picks #8 and #3): a game a player sent from the Park Tables, or a challenge they said yes to
const BOOTH = process.env.WC_BOOTH || path.join(os.homedir(), 'Videos', 'ChessWild', 'Booth');
const ENGINE_MS = 1000;            // the eval bar only — see `marks` in gen-godot-game.js
const STRONG_MS = 500;             // …Stockfish 19's, whose grades may pick the moments (gen-godot-game.js gradeStrong)
const FPS = 30;
// ⭐ HIS 11-26: "when we mention a specific piece, let's highlight it on the board" — first for Round 4, then the same
// day "let's use the highlighted piece for the final version of round three". The board lights the piece a line names
// from this game on; --point shows it early (a preview).
const POINT_FROM = 3;
// ⭐ HIS 11-30: the tilted board, with the opening on the big moment, find the move, show why and the bow (board main.gd,
// tilt_board.gd), in the vertical cut from this game on. --flat: the flat board, as before; --tilt: this look, earlier.
const TILT_FROM = 7;
// ⭐ SLOW-ROLLED (his 11-30: "we're going to spend the break making this better and better, then we will slow-roll all of
// these updates"): the first game each new thing is in. match.json's "roll" ({ "sound": 7, "bow": 0 }, 0 for never) is
// HIS order and goes over these. --all: everything, to judge it by. He took this order 12-01 ("keep your recommendations"):
// two a game, because from 4-2 the match can end at Game 10. His 12-01 picks #6 #7 #5 ride with them (my placing, his to move):
// the opening's name, a long think felt, the loop. His 12-03 pick for the room "Remix this scene" left: the captured pieces.
const ROLL = { tilt: TILT_FROM, sound: 8, find: 8, plate: 8, open: 9, why: 9, think: 9, bow: 10, moment: 10, loop: 10, taken: 10,
  thought: 11, records: 11, checks: 11 };          // his 12-03 #6 #8 #10: my placing, his to move
// ⭐ AND THE SOUNDS ONE BY ONE (his 12-01: "REALLY slow-roll those"). ⭐ HIS PIECES FIRST, his own recordings (12-03: "The pieces
// sound great ... Then go"); the pen he started with is out ("way too much"). ⚠ The rest are in none until he says: match.json
// "sounds" ({ "bolt": 9 }, 0 for never), or --sounds to hear them all.
const FIRST = ['knock', 'capture', 'castle'];
const HEARD = { press: 'the pen on the clock', knock: 'a piece set down', castle: 'castling', capture: 'a capture', tick: 'the seconds', bolt: 'White\'s lightning',
  thunder: 'Black\'s lightning', ghost: 'the see-through pieces', option: 'the choices', told: 'the answer', open: 'the opening', hit: 'the big move', title: 'the title',
  why: 'the why', bow: 'the bow', score: 'the score' };
function rolled(o, match, n) {
  const at = Object.assign({}, ROLL, match.roll || {}), on = {}, more = match.sounds || {}, all = Object.keys(SND.MAKE);
  Object.keys(ROLL).forEach((k) => { on[k] = !!o.all || (!!at[k] && n >= at[k]); });
  if (o.tilt) on.tilt = true;
  if (o.flat) on.tilt = false;
  const sounds = o.sounds ? all : !on.sound ? [] : all.filter((k) => (k in more ? !!more[k] && (!!o.all || n >= more[k]) : FIRST.includes(k)));
  on.sound = sounds.length > 0;
  return { on: on, at: at, sounds: sounds };
}

const LAYOUTS = ['square', 'vertical', 'wide'];
function args(a = process.argv.slice(2)) {
  const o = { url: null, game: null, render: false, rehearse: false, pgn: null, out: null, point: false, layouts: null };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--game') o.game = +a[++i];
    else if (a[i] === '--render') o.render = true;
    else if (a[i] === '--video') o.render = o.video = true;
    else if (a[i] === '--point') o.point = true;
    else if (a[i] === '--tilt') o.tilt = true;
    else if (a[i] === '--flat') o.flat = true;
    else if (a[i] === '--all') o.all = true;
    else if (a[i] === '--sounds') o.sounds = true;
    else if (a[i] === '--site') o.site = true;
    else if (a[i] === '--rehearse') o.rehearse = true;
    else if (a[i] === '--pgn') o.pgn = a[++i];
    else if (a[i] === '--out') o.out = a[++i];
    else if (a[i] === '--layouts') o.layouts = String(a[++i] || '').split(',').map((s) => s.trim());
    else if (a[i] === '--finale') o.finale = true;
    else if (a[i] === '--dive') o.dive = true;
    else if (a[i] === '--moment') o.moment = true;
    else if (a[i] === '--bench') o.bench = a[++i];
    else if (a[i] === '--booth') o.booth = a[++i];
    else if (a[i] === '--post') o.post = a[++i];
    else if (a[i] === '--games') o.games = gamesIn(a[++i]);
    else if (/^https?:\/\//.test(a[i]) || /^[A-Za-z0-9]{8}$/.test(a[i])) o.url = a[i];
  }
  // ⚠ main.gd draws a layout it does not know as the square one, so a typo would render the wrong cut under its own name
  const odd = (o.layouts || []).filter((l) => !LAYOUTS.includes(l));
  if (odd.length) throw new Error('--layouts takes ' + LAYOUTS.join(', ') + ' (not "' + odd.join('", "') + '")');
  if (o.post !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(o.post))) throw new Error('--post takes the day it posts, 2026-12-11 (not "' + o.post + '")');
  return o;
}

/* "--games 1-6" or "--games 1,3,5": which games the finale takes. */
function gamesIn(s) {
  const out = [];
  String(s || '').split(',').forEach((part) => {
    const r = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (!r) throw new Error('--games takes "1-6" or "1,3,5" (not "' + s + '")');
    for (let n = +r[1]; n <= +(r[2] || r[1]); n++) out.push(n);
  });
  return out;
}

function readMatch() {
  try { return JSON.parse(fs.readFileSync(MATCH_FILE, 'utf8')); } catch (e) { return {}; }
}

async function get(url, kind) {
  const r = await fetch(url, { headers: { Accept: kind === 'json' ? 'application/json' : 'application/x-chess-pgn' } });
  if (!r.ok) throw new Error(url + ' answered ' + r.status);
  return kind === 'json' ? r.json() : r.text();
}

/* A broadcast URL names a ROUND (…/<roundId>[/<gameId>]); the whole match is its TOUR. */
async function tourFrom(ref) {
  if (/^[A-Za-z0-9]{8}$/.test(ref)) return ref;
  const ids = ref.split(/[/?#]/).filter((s) => /^[A-Za-z0-9]{8}$/.test(s));
  for (const id of ids) {
    try { const j = await get('https://lichess.org/api/broadcast/-/-/' + id, 'json'); if (j && j.tour) return j.tour.id; } catch (e) {}
  }
  throw new Error('no Lichess broadcast round found in ' + ref);
}

function splitGames(pgn) {
  return pgn.split(/\r?\n(?=\[Event )/).filter((s) => /\S/.test(s));
}

function tag(pgn, t) {
  const m = new RegExp('\\[' + t + ' "([^"]*)"\\]').exec(pgn);
  return m ? m[1] : '';
}

const POINTS = { '1-0': [1, 0], '0-1': [0, 1], '1/2-1/2': [0.5, 0.5] };

/* ⚠ THE GAME'S NUMBER IS THE ROUND'S, BEFORE ANY BOARD: 2026's broadcast tags them "1.1", "2.1" (2024's "1", "2"), and read
   as a number Game 7 was "7.1", so --game 7 found nothing (found in the 11-22 test run) */
function gameNo(pgn) { return parseInt(tag(pgn, 'Round'), 10) || 0; }

/* ⭐ THE SCORE COMES OFF THE GAMES THEMSELVES, never typed in: sum every finished game before
   this one, by player name. */
function scoreBefore(games, n) {
  const s = {};
  games.forEach((g) => {
    const r = gameNo(g);
    const p = POINTS[tag(g, 'Result')];
    if (!p || !(r < n)) return;
    s[tag(g, 'White')] = (s[tag(g, 'White')] || 0) + p[0];
    s[tag(g, 'Black')] = (s[tag(g, 'Black')] || 0) + p[1];
  });
  return s;
}

/* ⭐ MATCH RECORDS (his 12-03, #8): what this game did first, or most, against the match's earlier games, each on its move,
   facts only. At most three, none on the last two moves: the result takes the screen there. */
function records(game, earlier) {
  if (!earlier.length) return [];
  const ms = game.moves, n = ms.length, all = earlier.reduce((a, g) => a.concat(g.moves), []), out = [];
  const add = (ply, text, rank) => { if (ply > 0 && ply < n - 1) out.push({ ply, text, rank }); };
  const firstOf = (test, text, rank) => { const i = ms.findIndex(test); if (i >= 0 && !all.some(test)) add(i + 1, text, rank); };
  if (ms[0] && earlier.every((g) => !g.moves[0] || g.moves[0].san !== ms[0].san)) add(1, 'First 1. ' + ms[0].san + ' of the match', 1);
  const think = ms.reduce((b, m, i) => (m.spent != null && m.spent > b.s ? { s: m.spent, i } : b), { s: 0, i: -1 });
  if (think.s >= 600 && all.every((m) => m.spent == null || m.spent < think.s)) {
    add(think.i + 1, 'Longest think of the match: ' + Math.round(think.s / 60) + ' minutes', 2);
  }
  const low = ms.reduce((b, m, i) => (m.clock != null && m.clock < b.c ? { c: m.clock, i } : b), { c: Infinity, i: -1 });
  if (low.c < 600 && all.every((m) => m.clock == null || m.clock > low.c)) {
    add(low.i + 1, 'Lowest clock of the match: ' + (low.c < 60 ? low.c + ' seconds' : Math.floor(low.c / 60) + ':' + String(low.c % 60).padStart(2, '0')), 3);
  }
  const longest = Math.max(...earlier.map((g) => g.moves.length));
  if (n > longest) add(longest + 1, 'Longest game of the match', 4);
  firstOf((m) => /^O-O-O/.test(m.san), 'First queenside castling of the match', 5);
  firstOf((m) => !!m.capture && m.capture.sq !== m.to, 'First en passant of the match', 6);
  firstOf((m) => !!m.promo, 'First promotion of the match', 7);
  const on = {};
  return out.sort((a, b) => a.rank - b.rank).filter((r) => !on[r.ply] && (on[r.ply] = true)).slice(0, 3)
    .sort((a, b) => a.ply - b.ply).map((r) => ({ ply: r.ply, text: r.text }));
}

/* Each finished game's PGN by its number (2026 tags Game 3 as round "3.1"). */
function finishedByNumber(games) {
  const out = {};
  games.filter((g) => POINTS[tag(g, 'Result')]).forEach((g) => { out[gameNo(g)] = g; });
  return out;
}

function pick(games, n) {
  if (n) {
    const g = games.find((x) => gameNo(x) === n);
    if (!g) throw new Error('no game ' + n + ' in the broadcast yet');
    return g;
  }
  const done = games.filter((x) => POINTS[tag(x, 'Result')]);
  if (!done.length) throw new Error('no finished game in the broadcast yet');
  return done.sort((a, b) => gameNo(a) - gameNo(b))[done.length - 1];
}

function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

async function prepare(games, pgn, match, log) {
  const t0 = Date.now();
  const n = gameNo(pgn);
  let game = G.convert(pgn);
  if (!game.graded_by && M.engine()) {
    log('  Lichess has not analyzed this game yet: Stockfish 19 does, about a minute');
    game = await G.gradeStrong(game, M.engine(), STRONG_MS, (i, t) => { if (i % 30 === 0) log('    … ' + i + ' / ' + t); });
  } else if (!game.graded_by) {
    game = await G.gradeWithEngine(game, ENGINE_MS, (i, t) => { if (i % 20 === 0) log('    … ' + i + ' / ' + t); });
    if (!game.marks) {
      log('  ⚠ the broadcast has no engine evals for this game yet. Local Stockfish drove the eval bar, and no move'
        + ' plays in slow motion for its grade. Run again once Lichess has analyzed the game.');
    }
  }
  const before = scoreBefore(games, n);
  const p = POINTS[game.result] || [0, 0];
  const w = before[game.white] || 0, b = before[game.black] || 0;
  game.match = {
    title: match.title || 'The World Championship',   // ⚠ never the PGN's Event: it carries the sponsor's name
    game: n,
    games: match.games || 14,
    before: [w, b],
    after: [w + p[0], b + p[1]],
  };
  return { game, seconds: (Date.now() - t0) / 1000 };
}

function writeGame(game) {
  const out = path.join(BOARD, 'data', 'game.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(game, null, 1), 'utf8');
  return out;
}

function half(x) { return Math.floor(x) + (x % 1 ? '½' : ''); }

/* ⚠ GODOT MUST RUN WINDOWED — a headless Godot renders nothing. The window size does not matter:
   the board renders at its layout size and the recorder saves the viewport, not the window. */
/* ⭐ THE TILTED CUT goes straight into ffmpeg as it is drawn (its wood makes a PNG of a frame cost five times the render),
   on Godot's better renderer: soft shadows, and the dark where a piece meets the board. */
function record(layout, dir, log, tilt, cut, more) {
  const t0 = Date.now();
  fs.mkdirSync(dir, { recursive: true });
  const at = dir.replace(/\\/g, '/');
  const r = spawnSync(GODOT, ['--path', BOARD].concat(tilt ? ['--rendering-method', 'forward_plus'] : ['--rendering-method', 'gl_compatibility'],
    ['--resolution', { vertical: '540x960', wide: '960x540' }[layout] || '720x720',
      '--', '--capture', '--layout=' + layout, '--out=' + at], tilt ? ['--mp4=' + at + '/video.mp4'].concat(cut ? ['--cut=' + cut] : []) : [], more || []),
    { encoding: 'utf8', timeout: 30 * 60 * 1000 });
  const said = (r.stdout || '') + (r.stderr || '');
  const wrote = /wrote (\d+) frames/.exec(said);
  if (!wrote) { log(said.split('\n').slice(-25).join('\n')); throw new Error('the ' + layout + ' recording did not finish'); }
  return { frames: +wrote[1], seconds: (Date.now() - t0) / 1000 };
}

function stitch(dir, mp4, voice) {
  const t0 = Date.now();
  const a = ['-y', '-framerate', String(FPS), '-i', path.join(dir, 'f%05d.png')];
  /* ⚠ PADDED, THEN CUT TO THE VIDEO: a short voice-over must not chop the clip (measured — -shortest
     alone cut an 80s clip to 31s under a 30s take). A long one ends when the clip does. */
  if (voice) a.push('-i', voice, '-map', '0:v', '-map', '1:a', '-af', 'apad', '-c:a', 'aac', '-shortest');
  a.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', mp4);
  execFileSync('ffmpeg', a, { stdio: 'ignore' });
  return (Date.now() - t0) / 1000;
}

/* The tilted cut is already a video: its sound is laid beside it, and nothing is encoded twice. ⚠ PADDED, as in stitch. */
function joinSound(dir, mp4, wav) {
  const t0 = Date.now();
  execFileSync('ffmpeg', ['-y', '-i', path.join(dir, 'video.mp4')].concat(wav ? ['-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', 'apad', '-c:a', 'aac',
    '-b:a', '192k', '-shortest'] : ['-c:v', 'copy'], ['-movflags', '+faststart', mp4]), { stdio: 'ignore' });
  return (Date.now() - t0) / 1000;
}

/* ⭐ HOW LONG IT WILL BE, before the minutes it takes to record (his 12-01: under 75 seconds if possible). The board
   answers with no window (main.gd plan_words). */
function planned(log, layouts, more) {
  const r = spawnSync(GODOT, ['--headless', '--path', BOARD, '--', '--layout=vertical', '--plan'].concat(more || []), { encoding: 'utf8', timeout: 120000 });
  const said = /^PLAN (\{.*\})\s*$/m.exec(r.stdout || '');
  if (!said) return log('  (the board did not say how long it will be)');
  const p = JSON.parse(said[1]);
  log('  planned: ' + p.secs + ' s · the opening ' + p.opening + ' · moves ' + (p.fast + p.brisk + p.slow).toFixed(1) + ' (' + p.moves.rapid + ' in rapid fire, '
    + p.moves.slow + ' slow) · find ' + p.find + ' · why ' + p.why + (p.lines ? ' · the ways out ' + p.lines : '') + ' · the end ' + p.end + (p.tray >= 0 ? ' · the captured pieces up ' + p.tray + ' s' : ''));
  // ⛑ a line of his that would never be seen stops the render: the hook's first version skipped his opening line (12-01)
  if (p.unsaid.length) throw new Error('these lines would never be on screen:\n    ' + p.unsaid.join('\n    '));
  // ⛑ …and so do the captured pieces (his 12-03): a board at rest that comes down over TiltPaint.TRAY_Y hides them all video
  if (p.tray === 0) throw new Error('the captured pieces would never be on screen: the board at rest reaches down over them (TiltPaint.TRAY_Y)');
  p.short.forEach((s) => log('  ⚠ not up long enough to read: ' + s));
  if (p.secs > 75) log('  ⚠ OVER 75 SECONDS. Everything is already at its fastest: take out or shorten a line or two (each is about 3 s).');
  return p;
}

/* What this recording sounds like (wc-sound.js), his voice laid over it: sound.wav beside its frames, or null. */
function soundOf(dir, voice, log, only) {
  const json = path.join(dir, 'sounds.json');
  if (!fs.existsSync(json)) return voice;
  const out = path.join(dir, 'sound.wav'), s = SND.make(json, out, voice, log, only);
  log('  sound: ' + s.events + ' of them over ' + s.secs.toFixed(1) + 's' + (only ? ' (' + only.map((k) => HEARD[k] || k).join(', ') + ')' : '') + (voice ? ', his voice over them' : ''));
  return out;
}

function voiceIn(dir) {
  for (const ext of ['wav', 'm4a', 'mp3']) {
    const f = path.join(dir, 'voice.' + ext);
    if (fs.existsSync(f)) return f;
  }
  return null;
}

/* ⭐ HIS OWN LINES FOR THIS VIDEO (his 11-25), in desk.txt beside the voice file, one to a line:
       new: The knight is now on our board, and the bishop looks better.
       9. Bxe5: Re-takes with the bishop? Does Gukesh have a plan?
       9... Bd7: Jacob: Sindarov is blitzing out his moves with confidence.
   "new:" is what changed on our board since the last video (his running theme). ⭐ A commentator's name after the
   colon says who speaks (his 11-26); a line naming nobody goes to whoever did not speak last (booth.gd _voice).
   ⚠⚠ A LINE NAMES ITS MOVE, AND IT MUST BE THE GAME'S MOVE, or nothing renders: one ply off, a line questions the
   wrong player. ⚠ The ticker's [BOX]es went with the move above the board: a leftover one stops the render rather
   than show on screen as words.
   ⭐ HIS OWN CUES (his 11-26), each over "from 19. f3 to 21. c3" or one move "19. f3", the moves the game's:
       light a2 from 19. f3 to 21. c3      the stuck rook, lit ("highlight the stuck rook at move 19 ...")
       shake from 23. Nf3 to 25. Qd2       the board rattles (Sindarov shakes his foot)
       slow 31. Rxe6                       slow motion: a moment he calls great
       fast from 7. Bd2 to 10... f6        rapid fire, a quarter second a move (a move he also calls slow is not)
   on as the first move starts, off as the move after the last does.
       flat 2... g6                        the pieces are 2D from this move on
   ⭐ THE TILTED CUT'S MOMENTS (his 11-30), picked by wc-moments.js where he says nothing; "none" leaves one out:
       open 23. Qg4: Nine minutes left. | This move decides it.     the first words, and the ones as the move lands
       find 23... Na4                      the board stops before it: "Find Black's Best Move", three to choose from, or yours:
       find 23... Na4: Na4, Nxa3, Qa4      checked: one of them Stockfish's best and the others worse, or nothing renders
       why 23... Na4                       after it, a line in see-through pieces (the engine's), or his own:
       why 25... Qxc4: Kxb2 d3+ Kc1 dxe2   checked legal and winning, or nothing renders
       end: Garrett: That's Game 4 in the books.     a closing line after the last move, before the end card
       hook: He never castled                         the thumbnail's big words, and the title's (else the result)
   ⭐ FROM THE WORKSHOP (his 12-01, #4): the new piece turns on its square behind the title, "Made by McPuppy" under it:
       workshop K                          K Q R B N or P: the one nearest the camera at the start
   ⭐ A DEEP DIVE'S dive.txt (his 12-08) is the same, "open" its blunder and "find" the answer, and each way out after it:
       if 27. Kc1 hxg4 28. fxg4 f5: Too late. f5 opens the board anyway.     checked legal and lost, or nothing renders
       if 33... Rxb2 34. bxa6 Rb8 35. a7: …                                 later, where the choice was real: all from one move */
const SHOP = 'KQRBNP';
const VOICES = ['Garrett', 'Jacob'];   // booth.gd's VOICES: the board gate holds the two equal
const FIELD = ['Dominic'];             // booth.gd's FIELD: on the field, speaks only when named (his 11-28)
function deskIn(dir, game, log, file) {
  const name = file || 'desk.txt', f = path.join(dir, name);
  if (!fs.existsSync(f)) { log('  (no ' + name + ' — his lines for this video go in ' + f + ')'); return {}; }
  const out = { lines: [] }, bad = [], taken = {};
  const voiced = (t) => {
    const all = VOICES.concat(FIELD);
    const m = new RegExp('^(' + all.join('|') + ')\\s*:\\s*(.+)$', 'i').exec(t);
    return m ? { who: all.find((v) => v.toLowerCase() === m[1].toLowerCase()), text: m[2].trim() } : { text: t };
  };
  const plain = (san) => String(san).replace(/0/g, 'O').replace(/[+#!?]+$/, '');
  const plyOf = (n, dots, san, at) => {
    const ply = (+n - 1) * 2 + (dots === '.' ? 1 : 2), mv = game.moves[ply - 1];
    if (mv && plain(mv.san) === plain(san)) return ply;
    bad.push(at + n + dots + ' ' + san + ', but the game has ' + (mv ? n + dots + ' ' + mv.san : 'no such move'));
    return 0;
  };
  fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((raw, i) => {
    const s = raw.trim(), at = 'line ' + (i + 1) + ': ';
    if (!s || s[0] === '#') return;
    const hook = /^hook\s*:\s*(.+)$/i.exec(s);    // his words for the thumbnail and the title (wc-site.js hookOf)
    if (hook) { out.hook = hook[1].trim(); return; }
    const shop = /^workshop\s+(\S+)$/i.exec(s);
    if (shop) {
      if (shop[1].length === 1 && SHOP.includes(shop[1].toUpperCase())) out.workshop = shop[1].toUpperCase();
      else bad.push(at + 'workshop takes one piece, ' + SHOP.split('').join(' ') + ' — ' + s);
      return;
    }
    const way = /^(if|not|yes)\s+(\d+)\s*(\.\.\.|\.)\s*([^:]+?)\s*:\s*(.+)$/i.exec(s);      // a deep dive's way out, a wrong choice's line (nots), the right one's
    if (way && way[1].toLowerCase() === 'yes') {
      if (out.yes) bad.push(at + 'one "yes" line: the right one is played out once — ' + s);
      else out.yes = { ply: (+way[2] - 1) * 2 + (way[3] === '.' ? 1 : 2), sans: way[4].replace(/\d+\.+/g, ' ').trim().split(/\s+/), text: way[5].trim(), at: at };
      return;
    }
    if (way) {
      (out[way[1].toLowerCase() === 'if' ? 'ifs' : 'nots'] = out[way[1].toLowerCase() === 'if' ? 'ifs' : 'nots'] || [])
        .push({ ply: (+way[2] - 1) * 2 + (way[3] === '.' ? 1 : 2), sans: way[4].replace(/\d+\.+/g, ' ').trim().split(/\s+/), text: way[5].trim(), at: at });
      return;
    }
    const mom = /^(open|find|why)\s+(?:none|(\d+)\s*(\.\.\.|\.)\s*([^\s:]+)\s*(?::\s*(.+))?)$/i.exec(s);
    if (mom) {
      const k = mom[1].toLowerCase();
      out[k] = mom[2] ? plyOf(mom[2], mom[3], mom[4], at) : 0;
      if (mom[5] && k === 'open') out.openLines = mom[5].split('|').map((x) => x.trim()).filter(Boolean).slice(0, 2);
      if (mom[5] && k === 'why') out.whyMoves = mom[5].replace(/\d+\.+/g, ' ').trim().split(/\s+/);
      if (mom[5] && k === 'find') out.findMoves = mom[5].split(/[,\s]+/).map((x) => x.trim()).filter(Boolean).slice(0, 3);
      return;
    }
    const flat = /^flat\s+(\d+)\s*(\.\.\.|\.)\s*(\S+)$/i.exec(s);   // his 11-30: the pieces are 2D from this move on
    if (flat) { out.flat = plyOf(flat[1], flat[2], flat[3], at); return; }
    const cue = /^(light\s+([a-h][1-8])|shake|slow|fast)\s+(.+)$/i.exec(s);   // fast: his 11-30, the opening in rapid fire
    if (cue) {
      const two = /^from\s+(\d+)\s*(\.\.\.|\.)\s*(\S+)\s+to\s+(\d+)\s*(\.\.\.|\.)\s*(\S+)$/i.exec(cue[3].trim());
      const one = /^(\d+)\s*(\.\.\.|\.)\s*(\S+)$/.exec(cue[3].trim());
      if (!two && !one) { bad.push(at + 'say its moves as "from 19. f3 to 21. c3", or one move as "19. f3" — ' + s); return; }
      const a = two ? plyOf(two[1], two[2], two[3], at) : plyOf(one[1], one[2], one[3], at);
      const b = two ? plyOf(two[4], two[5], two[6], at) : a;
      if (a && b && b < a) bad.push(at + 'it would end before it starts');
      else if (a && b) {
        const kind = cue[1].split(/\s+/)[0].toLowerCase();
        const list = (out[kind + 's'] = out[kind + 's'] || []);
        list.push(kind === 'light' ? { sq: cue[2].toLowerCase(), from: a, to: b } : { from: a, to: b });
      }
      return;
    }
    let m = /^(new|end)\s*:\s*(.+)$/i.exec(s), say;
    if (m && m[1].toLowerCase() === 'end') {
      const closing = voiced(m[2].trim());
      if (/^\[[^\]]*\]/.test(closing.text)) { bad.push(at + 'the [BOX]es are gone (11-26): name who says it instead, "' + VOICES[0] + ': …"'); return; }
      (out.end = out.end || []).push(closing);
      return;
    }
    if (m) say = voiced(m[2].trim());
    else {
      m = /^(\d+)\s*(\.\.\.|\.)\s*([^\s:]+)\s*:\s*(.+)$/.exec(s);
      if (!m) { bad.push(at + 'not "new: …", "9. Bxe5: …", "end: …", "light a2 …", "shake …", "slow …", "fast …", "flat …", "open …", "find …", "why …", "if …" or "workshop K" — ' + s); return; }
      const ply = (+m[1] - 1) * 2 + (m[2] === '.' ? 1 : 2), mv = game.moves[ply - 1];
      if (!mv || plain(mv.san) !== plain(m[3])) {
        bad.push(at + m[1] + m[2] + ' ' + m[3] + ', but the game has ' + (mv ? m[1] + m[2] + ' ' + mv.san : 'no such move'));
        return;
      }
      if (taken[ply]) { bad.push(at + 'a second line on ' + m[1] + m[2] + ' ' + mv.san); return; }
      taken[ply] = true;
      say = Object.assign({ ply }, voiced(m[4].trim()));
    }
    if (/^\[[^\]]*\]/.test(say.text)) { bad.push(at + 'the [BOX]es are gone (11-26): name who says it instead, "' + VOICES[0] + ': …"'); return; }
    if (say.ply) out.lines.push(say); else out.new = say.who ? { text: say.text, who: say.who } : { text: say.text };
  });
  if (bad.length) throw new Error(name + ' (' + f + ') has ' + bad.length + ' line(s) that would land wrong:\n    ' + bad.join('\n    '));
  const cues = ['lights', 'shakes', 'slows', 'fasts'].filter((k) => out[k]).map((k) => out[k].length + ' ' + k.slice(0, -1));
  log('  ' + name + ': ' + (out.new ? 'what is new on our board, and ' : '') + out.lines.length + ' line(s) of his, each on its move'
    + (out.end ? ', ' + out.end.length + ' closing' : '') + (cues.length ? '; ' + cues.join(', ') : '')
    + (out.workshop ? '; the ' + { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' }[out.workshop] + ' turns behind the title' : ''));
  return out;
}

/* Where a game's files live: desk.txt, voice.wav, moments.json and the frames ("Game 11 - Sindarov vs Gukesh").
   Its finished cuts go to Shorts/ and Longs/ (fileCuts). */
function folderOf(game, n, o) {
  return path.join((o && o.out) || VIDEOS, FILES, titleOf(game, n));
}
function titleOf(game, n) {
  return ('Game ' + n + ' - ' + game.white_short + ' vs ' + game.black_short).replace(/[<>:"/\\|?*]/g, '');
}

/* ⭐ EACH POST IN ONE PLACE (his 12-07): a finished cut leaves the game's folder for Shorts/ (vertical, square, the 15-second
   moment) or Longs/ (wide), named for the game, its thumbnail and YouTube text beside it under the same name. A cut made
   again replaces the one there. */
function fileCuts(game, n, dir, base, log, post) {
  const name = titleOf(game, n), had = (f) => fs.existsSync(path.join(dir, f));
  // `day`: the post's place in To Post, days after today (one post a day: the moment the day after its game)
  const posts = [
    { cut: 'vertical', to: 'Shorts', as: name, thumb: 'thumb-vertical.png', day: 0 },
    { cut: 'moment', to: 'Shorts', as: 'Game ' + n + ' - Find the Move', day: 1 },
    { cut: 'square', to: 'Shorts', as: name + ' (square)', thumb: 'thumb-square.png' },
    { cut: 'wide', to: 'Longs', as: name, thumb: had('thumbnail.png') ? 'thumbnail.png' : 'thumb-wide.png' },
  ].filter((p) => had('game-' + n + '-' + p.cut + '.mp4'));
  const text = had('youtube.txt') ? fs.readFileSync(path.join(dir, 'youtube.txt')) : null;
  const own = had('youtube-find.txt') ? fs.readFileSync(path.join(dir, 'youtube-find.txt')) : null;      // wc-site.js findText
  for (const p of posts) {
    const at = path.join(base, p.to), files = [[p.as + '.mp4', 'game-' + n + '-' + p.cut + '.mp4']];
    fs.mkdirSync(at, { recursive: true });
    fs.renameSync(path.join(dir, files[0][1]), path.join(at, files[0][0]));
    if (p.thumb && had(p.thumb)) { fs.renameSync(path.join(dir, p.thumb), path.join(at, p.as + '.png')); files.push([p.as + '.png']); }
    const t = (p.cut === 'moment' && own) || text;
    if (t) { fs.writeFileSync(path.join(at, p.as + '.txt'), t); files.push([p.as + '.txt']); }
    log('  → ' + p.to + '/' + p.as + '.mp4');
    if (post && p.day !== undefined) outbox(files.map((f) => path.join(at, f[0])), post, p.day, log);
  }
  if (posts.length) for (const f of ['youtube.txt', 'youtube-find.txt']) if (had(f)) fs.unlinkSync(path.join(dir, f));
}

/* ⭐ HIS 12-07 OUTBOX, OneDrive/ChessWild/To Post: each new post copied in under its post date ("2026-12-08 Game 12 - …"), so
   the folder reads as his calendar; he deletes it once uploaded (the master stays in WCC/). The day is his to change. ⚠ Never
   from a preview or a test (WC_OUT set) unless WC_TO_POST says where. */
const TO_POST = process.env.WC_TO_POST || (process.env.WC_OUT ? '' : path.join(os.homedir(), 'OneDrive', 'ChessWild', 'To Post'));
function outbox(files, post, day, log) {
  const d = new Date(Date.now() + (typeof day === 'number' ? day : 0) * 864e5), pad = (x) => String(x).padStart(2, '0');
  const date = typeof day === 'string' ? day : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());      // ⚠ his day, not UTC's; a date: that day
  fs.mkdirSync(post, { recursive: true });
  for (const f of files) fs.copyFileSync(f, path.join(post, date + ' ' + path.basename(f)));
  log('  → To Post/' + date + ' ' + path.basename(files[0]));
}

/* ⭐ THE MOMENTS ARE PICKED ONCE: the engine is timed, so a second look can name other choices, and a video
   made again for one word would not be the one he saw. Picked again when the game, its grades or his cues change. */
async function moments(game, cue, dir, log) {
  const f = path.join(dir, 'moments.json');
  const asked = JSON.stringify([game.moves.map((x) => [x.san, x.eval, x.cls]), game.result, cue.find, cue.findMoves, cue.why, cue.whyMoves]);
  let had = null;
  try { had = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {}
  if (had && had.asked === asked) {
    await M.pick(game, Object.assign({}, cue, { find: 0, why: 0 }), () => {}, null);      // the opening, which asks no engine
    for (const k of ['find', 'why']) if (had[k]) game[k] = had[k];
    if (game.find && game.find.options) log('  ' + M.findWords(game.find) + '   (as before)');
    if (game.why) log('  ' + M.whyWords(game.why) + '   (as before)');
    return;
  }
  await M.pick(game, cue, log);
  if (!M.engine()) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ asked: asked, find: game.find, why: game.why }));
}

async function one(games, pgn, match, o, log) {
  const t0 = Date.now();
  const { game, seconds } = await prepare(games, pgn, match, log);
  const m = game.match;
  const dir = folderOf(game, m.game, o);
  game.desk = deskIn(dir, game, log);
  game.point = !!(o.point || m.game >= POINT_FROM);
  if (game.point) log('  the board lights the pieces the desk names' + (m.game < POINT_FROM ? ' (--point: early, a preview)' : ''));
  // ⭐ HIS 11-26 #3: the closing sends people to chesswild.com/wc, to predict the next game (booth.gd SIGN_OFF reads match.next)
  m.next = WCS.nextGame(m);
  const roll = rolled(o, match, m.game), tilt = roll.on.tilt && (o.moment || (o.layouts || LAYOUTS).includes('vertical'));
  if (tilt) {
    game.look = 'tilt';
    game.key = M.keyPly(game);
    game.show = { open: roll.on.open, find: roll.on.find, why: roll.on.why, bow: roll.on.bow, plate: roll.on.plate, think: roll.on.think, loop: roll.on.loop, taken: roll.on.taken,
      thought: roll.on.thought, records: roll.on.records, checks: roll.on.checks };
    if (roll.on.records) {
      game.records = records(game, Object.values(finishedByNumber(games)).filter((g) => gameNo(g) < m.game).map((g) => G.convert(g)));
      game.records.forEach((r) => log('  record: ' + r.text + ' (ply ' + r.ply + ')'));
    }
    const name = { tilt: 'the tilted board', sound: 'sound (' + (roll.sounds.length ? roll.sounds : FIRST).map((k) => HEARD[k] || k).join(', ') + ')', open: 'opening on the big moment', find: 'find the best move', why: 'show why', bow: 'the bow', moment: 'the second Short',
      plate: 'the opening\'s name', think: 'a long think, felt', loop: 'the loop', taken: 'the captured pieces', thought: 'a long think\'s minutes', records: 'match records', checks: 'a king in check, lit' };
    const has = Object.keys(ROLL).filter((k) => roll.on[k]), later = Object.keys(ROLL).filter((k) => !roll.on[k]);
    log('  this video has ' + has.map((k) => name[k] + (roll.at[k] === m.game ? ' (NEW)' : '')).join(', ')
      + (later.length ? ' · not yet: ' + later.map((k) => name[k] + (roll.at[k] ? ' (Game ' + roll.at[k] + ')' : '')).join(', ') : ''));
    const d = game.desk, cue = {};
    ['open', 'find', 'why', 'openLines', 'findMoves', 'whyMoves'].forEach((k) => { if (d[k] !== undefined) cue[k] = d[k]; });
    await moments(game, cue, dir, log);
    if ((d.nots || []).length && game.find && game.find.options) await nots(game, d.nots, log);
    else if (roll.on.moment && game.find && game.find.options) {      // his 12-09 "yes": every Find the Move explains them
      const fen = require('../assets/js/pjcc-chess.js').toFEN(M.states(game)[game.find.ply - 1]);
      log('  ⚠ the Find the Move explains no wrong choice: desk.txt has no "not" lines. Each one\'s line: node tests/wc-tries.js "' + fen + '" 8000 '
        + game.find.options.filter((x) => !x.best).map((x) => x.san).join(' '));
    }
    if (d.yes && game.find) await yes(game, d.yes, log);
    else if (roll.on.moment && game.find) {      // his 12-09: "play out the correct scenario, as well, at the end"
      const C = require('../assets/js/pjcc-chess.js'), S0 = M.states(game)[game.find.ply - 1], fen = C.toFEN(C.makeMove(S0, M.bySan(S0, game.find.answer.san)));
      log('  ⚠ the Find the Move plays out no right answer: desk.txt has no "yes" line. Its line, after ' + game.find.answer.san + ': node tests/wc-tries.js "' + fen + '" 8000 null');
    }
    if (game.find) game.find.later = inTheGame(game);
  }
  const file = writeGame(game);
  if (tilt) planned(log, o.layouts);
  log('  Game ' + m.game + ': ' + game.white_short + ' – ' + game.black_short + '  ' + game.result
    + '   (score before ' + half(m.before[0]) + '–' + half(m.before[1]) + ', after ' + half(m.after[0]) + '–' + half(m.after[1]) + ')');
  log('  ' + game.moves.length + ' plies · graded by ' + game.graded_by + ' · biggest swing at ply ' + game.swing_ply
    + ' · ' + seconds.toFixed(1) + 's');
  log('  → ' + file);
  const times = { prepare: seconds };
  if (o.render) {
    const voice = voiceIn(dir);
    for (const layout of o.moment ? [] : o.layouts || LAYOUTS) {
      const into = path.join(dir, layout), mp4 = path.join(dir, 'game-' + m.game + '-' + layout + '.mp4'), leaned = tilt && layout === 'vertical';
      const r = record(layout, into, log, leaned);
      times[layout] = r.seconds;
      times[layout + '_frames'] = r.frames;
      const wav = roll.on.sound ? soundOf(into, voice, log, roll.sounds) : voice;   // ⚠ every cut: the flat ones write their sounds down too
      times[layout + '_mp4'] = leaned ? joinSound(into, mp4, wav) : stitch(into, mp4, wav);
      log('  ' + layout + ': ' + r.frames + ' frames (' + (r.frames / FPS).toFixed(1) + 's of video) in '
        + r.seconds.toFixed(0) + 's, stitched in ' + times[layout + '_mp4'].toFixed(0) + 's');
    }
    // ⭐ #8, the second Short: just the move that decided it, in about fifteen seconds
    // ⭐ or the move his desk names (12-10, Game 13: a draw held by only moves has no graded mistake to key on)
    if (tilt && roll.on.moment && game.open && (M.keyPly(game) || (game.desk.find && game.find))) {
      const into = path.join(dir, 'moment'), r = record('vertical', into, log, true, 'moment');
      joinSound(into, path.join(dir, 'game-' + m.game + '-moment.mp4'), roll.on.sound ? soundOf(into, null, log, roll.sounds) : null);
      log('  the moment: ' + (r.frames / FPS).toFixed(1) + 's of video in ' + r.seconds.toFixed(0) + 's');
      if (r.frames / FPS > FIND_MOST) log('  ⚠ the Find the Move runs ' + (r.frames / FPS).toFixed(1) + ' s: his 12-09 "under 40 seconds". Shorter lines in desk.txt ("not", "yes") bring it in');
    }
    log('  → ' + dir + (voice ? '   (voice: ' + path.basename(voice) + ')' : '   (no voice file — drop voice.wav in the folder and run again)'));
  }
  // ⭐ HIS 11-26 #1 #2 #5: the match on chesswild.com/wc, the result for the predictions leaderboard, and the video's
  // title, description, pinned comment and thumbnail.
  if (POINTS[game.result] && !o.pgn && match.tour) {
    // ⚠ "STICK TO JUST VIDEO CREATION" (his 11-30): --video publishes nothing. Until then every render settled the
    // predictions and rewrote the match data, asked for or not.
    if (o.video) log('  --video: chesswild.com/wc and the leaderboard are as they were. For those: npm run wc -- --site');
    else {
      await WCS.refresh(match, (await get('https://lichess.org/api/broadcast/' + match.tour, 'json')).rounds || [], finishedByNumber(games), log, G);
      await WCS.settle(match, m.game, WCS.resultKey(game), log);
    }
    if (o.render) {
      WCS.youtube(game, dir, (times.wide_frames || times.vertical_frames || times.square_frames || 0) / FPS);
      await WCS.thumbnail(game, dir, log);
    }
  }
  if (o.render) fileCuts(game, m.game, dir, o.out || VIDEOS, log, TO_POST);
  times.total = (Date.now() - t0) / 1000;
  return times;
}

/* ⭐ THE BIG MOVE IS HEARD IN THE WHOLE MATCH (his 12-07 "option A"): a part's only landing is `hit`, a stand-in never rolled
   out, so 11 parts came out silent (-70 LUFS). It becomes his knock, clank or castling for that move, loud, written the
   way main.gd `_landed` writes a landing (the WC board is never flipped). */
function heardHit(dir, game) {
  const f = path.join(dir, 'sounds.json'), m = game.open && game.moves[game.open.ply - 1];
  if (!m || !fs.existsSync(f)) return;
  const s = JSON.parse(fs.readFileSync(f, 'utf8'));
  s.events = s.events.map((e) => e.kind !== 'hit' ? e : {
    t: e.t, kind: m.capture ? 'capture' : m.rook ? 'castle' : 'knock', fast: false, slow: true, check: !!m.check, mate: !!m.mate,
    side: m.side || 'w', x: ('abcdefgh'.indexOf(String(m.to || 'e')[0]) - 3.5) / 3.5, book: false, spent: m.spent == null ? -1 : m.spent,
    turn: !!game.marks && ['blunder', 'mistake'].includes(m.cls) });
  fs.writeFileSync(f, JSON.stringify(s, null, 1));
}

/* ⭐ THE WHOLE MATCH (his 12-01, #10: "let's set up number 10"): every finished game's deciding moment on the tilted board,
   one after the other (its opening words, the move, the bow, the score), the first under the match's title and the last
   under the final score. ⚠ No game's own video is touched: no predictions, no said.json (main.gd --finale), and
   the moment is asked again here rather than written into a game's folder. */
async function finale(games, match, o, log) {
  const done = Object.values(finishedByNumber(games)).sort((a, b) => gameNo(a) - gameNo(b))
    .filter((g) => !o.games || o.games.includes(gameNo(g)));
  if (!done.length) throw new Error('no finished game' + (o.games ? ' among ' + o.games.join(', ') : '') + ' in the broadcast');
  const out = path.join(o.out || VIDEOS, FILES, 'Every Game');
  const first = gameNo(done[0]), last = gameNo(done[done.length - 1]);
  const roll = rolled(o, match, last);
  const parts = [];
  let frames = 0, ended = false;
  for (const pgn of done) {
    const { game } = await prepare(games, pgn, match, log);
    const n = game.match.game;
    try { game.desk = deskIn(folderOf(game, n, o), game, () => {}); } catch (e) {
      game.desk = {};
      log('  Game ' + n + ': its desk.txt does not read, so none of its lines (' + e.message.split('\n')[0] + ')');
    }
    game.point = n >= POINT_FROM;
    game.look = 'tilt';
    game.key = M.keyPly(game);
    // ⭐ the last part signs off like a game video, "Predict Game 13 at chesswild.com/wc." (his 12-07); none once the match is over
    game.match.next = n === last ? WCS.nextGame(game.match) : 0;
    const cue = { find: 0, why: 0 };
    ['open', 'openLines'].forEach((k) => { if (game.desk[k] !== undefined) cue[k] = game.desk[k]; });
    await M.pick(game, cue, () => {}, null);
    if (!game.open) { log('  Game ' + n + ': no one move decided it, left out'); continue; }
    writeGame(game);
    const into = path.join(out, 'game-' + n), mp4 = path.join(out, 'game-' + n + '.mp4');
    // ⚠ 'last' = FINAL SCORE: only when no game is left (his 12-07 rest-day "match so far" ends on MATCH SCORE)
    const over = n === last && !WCS.nextGame(game.match);
    ended = ended || over;
    const which = [parts.length === 0 ? 'first' : '', over ? 'last' : ''].filter(Boolean).join('+') || 'on';
    const r = record('vertical', into, log, true, 'moment', ['--finale=' + which]);
    heardHit(into, game);
    joinSound(into, mp4, roll.on.sound ? soundOf(into, null, log, roll.sounds) : null);
    parts.push(mp4);
    frames += r.frames;
    log('  Game ' + n + ': ' + (r.frames / FPS).toFixed(1) + 's, in ' + r.seconds.toFixed(0) + 's');
  }
  if (!parts.length) throw new Error('not one game had a deciding moment');
  const list = path.join(out, 'parts.txt');
  fs.writeFileSync(list, parts.map((p) => "file '" + p.replace(/\\/g, '/').replace(/'/g, "'\\''") + "'").join('\n'));
  // ⭐ a Short is 3 minutes at most (YouTube's): past that the whole match is a long
  const to = path.join(o.out || VIDEOS, frames / FPS > 180 ? 'Longs' : 'Shorts');
  const mp4 = path.join(to, (ended ? 'Every Game' : 'Every Game So Far') + ' (Games ' + first + '-' + last + ').mp4');
  fs.mkdirSync(to, { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', mp4]);
  log('  the whole match: ' + parts.length + ' game(s), ' + (frames / FPS).toFixed(1) + 's → ' + mp4);
  if (TO_POST) outbox([mp4], TO_POST, 0, log);
  return mp4;
}

/* A line's end in centipawns for `side`. ⚠ A mate is read off the board: Stockfish gives no line there, and Game 13's
   wrong choice "48. Kf1 Qh1#" scored 0, a draw, and was refused (12-11). */
async function lineEnd(eng, T, side) {
  const C = require('../assets/js/pjcc-chess.js');
  if (!C.legalMoves(T).length) return C.inCheck(T, T.turn) ? (T.turn === side ? -10000 : 10000) : 0;
  const r = await eng.look(C.toFEN(T), 3000, 1);
  return r[0] ? (T.turn === side ? r[0].cp : -r[0].cp) : 0;
}

/* ⭐ WHY NOT THE OTHERS (his 12-09: "first explain why the first two DON'T work"): each wrong choice's line, from desk.txt
   ("not 26... Bxf3 27. Rxf3: A bishop for one pawn."), played in the Find the Move before the right one is lit (main.gd).
   ⛑ It starts with a wrong choice, every move is legal, and Stockfish has it at least 1.50 worse for the side to move than
   the right one, or nothing renders. */
async function nots(game, list, log) {
  const C = require('../assets/js/pjcc-chess.js'), eng = M.engine(), f = game.find, S = M.states(game)[f.ply - 1];
  if (!eng) throw new Error('a wrong choice\'s line is checked with Stockfish, and there is none at ' + M.EXE);
  const plain = (san) => String(san).replace(/[+#!?]+$/, '');
  const view = (T) => lineEnd(eng, T, f.side);
  const best = await view(C.makeMove(S, M.bySan(S, f.answer.san)));
  f.nots = [];
  for (const w of list) {
    const i = f.options.findIndex((o) => !o.best && plain(o.san) === plain(w.sans[0]));
    if (w.ply !== f.ply || i < 0) throw new Error(w.at + 'a wrong choice\'s line starts with one of them: ' + f.options.filter((o) => !o.best).map((o) => o.san).join(' or '));
    let T = S;
    const moves = [];
    for (const s of w.sans) {
      const mv = M.bySan(T, s);
      if (!mv) throw new Error(w.at + s + ' is not legal there (' + C.toFEN(T) + ')');
      moves.push(M.drawn(T, mv));
      T = C.makeMove(T, mv);
    }
    const end = await view(T);
    if (best - end < 150) throw new Error(w.at + 'Stockfish has ' + w.sans.join(' ') + ' only ' + ((best - end) / 100).toFixed(2) + ' worse than ' + f.answer.san);
    f.nots.push({ option: i, moves: moves, sans: M.written(moves, f.ply - 1), text: w.text });
    log('  not ' + M.written(moves, f.ply - 1).join(' ') + ': "' + w.text + '" (' + ((best - end) / 100).toFixed(2) + ' worse than ' + f.answer.san + ')');
  }
}

/* ⭐ THE RIGHT ONE, PLAYED OUT (his 12-09: "play out the correct scenario, as well, at the end ... The current video doesn't
   really explain why this is a good move"): desk.txt "yes 26... Be5 27. c3 hxg4 28. fxg4 f5: why it works". ⛑ Checked like a wrong
   choice's: it starts with the answer, every move is legal, and Stockfish has its end within YES_NEAR of the answer's own. Further
   ahead, the other side went wrong in it; further behind, the line gives the answer away. Either way it explains nothing. */
const YES_NEAR = 120;
const FIND_MOST = 40;      // seconds: his 12-09 "Let's try and keep it under 40 seconds if we can, total"
async function yes(game, w, log) {
  const C = require('../assets/js/pjcc-chess.js'), eng = M.engine(), f = game.find, S = M.states(game)[f.ply - 1];
  if (!eng) throw new Error('the right one\'s line is checked with Stockfish, and there is none at ' + M.EXE);
  const plain = (san) => String(san).replace(/[+#!?]+$/, '');
  const view = (T) => lineEnd(eng, T, f.side);
  if (w.ply !== f.ply || plain(w.sans[0]) !== plain(f.answer.san)) throw new Error(w.at + 'the right one\'s line starts with it: ' + M.written([f.answer], f.ply - 1)[0]);
  let T = S;
  const moves = [];
  for (const s of w.sans) {
    const mv = M.bySan(T, s);
    if (!mv) throw new Error(w.at + s + ' is not legal there (' + C.toFEN(T) + ')');
    moves.push(M.drawn(T, mv));
    T = C.makeMove(T, mv);
  }
  const best = await view(C.makeMove(S, M.bySan(S, f.answer.san))), end = await view(T);
  if (Math.abs(end - best) > YES_NEAR) throw new Error(w.at + 'Stockfish has ' + w.sans.join(' ') + ' ' + ((end - best) / 100).toFixed(2) + ' from ' + f.answer.san + ' itself: '
    + (end > best ? 'the other side goes wrong in it' : 'it gives the answer away'));
  f.yes = { moves: moves, sans: M.written(moves, f.ply - 1), text: w.text };
  log('  yes ' + f.yes.sans.join(' ') + ': "' + w.text + '" (' + ((end - best) / 100).toFixed(2) + ' from ' + f.answer.san + ')');
}

/* ⭐ IN THE GAME (his 12-09: "and then give the result of what happened in that game"): what was played on the move, and how the
   game ended, from the moves and the result alone. ⚠ "won", never "resigned": the PGN does not say a loss was not on time. */
const COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
function inTheGame(game) {
  const f = game.find, m = game.moves[f.ply - 1], name = (side) => side === 'w' ? game.white_short : game.black_short;
  const n = Math.ceil(game.moves.length / 2) - Math.ceil(f.ply / 2);
  const when = n > 0 ? ' ' + (COUNT[n] || n) + (n === 1 ? ' move' : ' moves') + ' later' : '';
  const said = name(m.side) + ' played ' + m.san + (f.mode === 'should' ? ' instead' : '');
  const won = { '1-0': 'w', '0-1': 'b' }[game.result];
  if (won) return said + (won === m.side ? ', and won' + when + '.' : '. ' + name(won) + ' won' + when + '.');
  if (game.result === '1/2-1/2') return said + '. The game was drawn' + when + '.';
  return said + '.';
}

/* ⭐ A DEEP DIVE (his 12-08: "deep dive videos into the biggest blunders and greatest moves of the tournament. One situation per
   short"), in his shape: what is at stake, the blunder with the eval bar swinging, find the best move, the answer, each way out
   and why none works ("multiple lines as applicable"), and what it led to: the rest of the game. Its words are the game folder's
   dive.txt (deskIn). ⚠ The recap's files are not touched: its own dive/ folder, no said.json, no thumbnail (main.gd --cut=dive). */
async function dive(games, pgn, match, o, log) {
  const { game } = await prepare(games, pgn, match, log);
  const n = game.match.game, dir = folderOf(game, n, o), d = deskIn(dir, game, log, 'dive.txt');
  if (!d.open || !d.find) throw new Error('dive.txt names its blunder ("open 26. Kd2: … | …") and the move that answers it ("find 26... Be5")');
  if (d.find !== d.open + 1) throw new Error('the move to find answers the blunder, so it is the very next move');
  if (!(d.ifs || []).length) throw new Error('dive.txt has no way out to show ("if 27. Kc1 hxg4 28. fxg4 f5: what it comes to")');
  const eng = M.engine();
  if (!eng) throw new Error('a deep dive checks every way out with Stockfish, and there is none at ' + M.EXE);
  game.desk = d;
  game.look = 'tilt';
  game.key = d.open;
  game.point = n >= POINT_FROM;
  game.match.next = 0;           // it posts after the match: nothing to predict
  await M.pick(game, { open: d.open, openLines: d.openLines, find: d.find, findMoves: d.findMoves, why: 0 }, log, eng);
  if (!game.find || !game.find.options) throw new Error('no three choices for ' + game.moves[d.find - 1].san);
  // ⚠ Game 5's answer, 32. Qxd2, left one move (32... Rxd2): its ways out start on move 33, the game played up to there (12-11)
  // ⚠ Game 9's answer was the only hold: its ways out are the other choices, on the answer's own move
  const st = M.states(game), from = d.ifs[0].ply;
  if (from < d.find || from > game.moves.length) throw new Error(d.ifs[0].at + 'a way out starts on ' + game.moves[d.find - 1].san + '\'s move or later, and before the game ends');
  game.dive = { from: d.open - 1, after: from - 1, lines: [] };
  for (const w of d.ifs) {
    if (w.ply !== from) throw new Error(w.at + 'every way out starts on the same move as the first one: they branch from one position');
    const L = await M.hisLine(st[from - 1], from - 1, w.sans, game, eng);      // ⛑ legal, and lost at its end for the side that tried it
    game.dive.lines.push({ head: 'IF ' + L.sans[0], moves: L.moves, sans: L.sans, text: w.text });
    log('  way out: ' + L.sans.join(' ') + '   "' + w.text + '"');
  }
  game.show = { open: true, find: true, why: false, bow: true, plate: false, think: false, loop: false, taken: true, thought: false, records: false, checks: true };
  writeGame(game);
  planned(log, ['vertical'], ['--cut=dive']);
  if (!o.render) return;
  // ⚠ made after the match: its sound is the match's as it ended, not its game's (Game 5's rendered silent, 12-11)
  const roll = rolled(o, match, Math.max(n, ...Object.keys(finishedByNumber(games)).map(Number)));
  const into = path.join(dir, 'dive'), r = record('vertical', into, log, true, 'dive');
  const at = path.join(o.out || VIDEOS, 'Shorts'), mp4 = path.join(at, 'Game ' + n + ' - Deep Dive.mp4');
  fs.mkdirSync(at, { recursive: true });
  joinSound(into, mp4, roll.on.sound ? soundOf(into, null, log, roll.sounds) : null);
  log('  the deep dive: ' + (r.frames / FPS).toFixed(1) + 's of video in ' + r.seconds.toFixed(0) + 's → ' + mp4);
  if (TO_POST && o.post) outbox([mp4], TO_POST, o.post, log);
}

/* ⭐ THE BENCH LEAGUE'S PICK, CALLED BY THE BOOTH (his 12-11: "8 - yes, go for it (Dom v Jay)"): the week's first game
   (tests/bench-league.js writes the pick first) on the tilted board, its words the week folder's desk.txt. ⚠ NO MATCH: the
   board draws the two names and the result (tilt_paint.gd's own path for a game outside one), no score, no prediction,
   nothing on the site, no said.json. */
/* _data/regulars.yml by key: { name, elo, open } */
function regulars() {
  const out = {};
  let at = null;
  for (const l of fs.readFileSync(path.join(ROOT, '_data', 'regulars.yml'), 'utf8').split(/\r?\n/)) {
    const k = /^-\s+key:\s*(\S+)/.exec(l), n = /^\s+name:\s*['"]?(.+?)['"]?\s*$/.exec(l);
    const e = /^\s+elo:\s*(\d+)/.exec(l), op = /^\s+open:\s*(true|false)/.exec(l);
    if (k) out[at = k[1]] = { open: false };
    else if (at && n) out[at].name = n[1];
    else if (at && e) out[at].elo = +e[1];
    else if (at && op) out[at].open = op[1] === 'true';
  }
  return out;
}
const fileSafe = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '').replace(/[. ]+$/, '').trim() || '?';

/* npm run wc -- --booth "<Booth - W vs B - day.pgn>": the file the lobby's Make a Short saves → Booth/<day> W vs B/ (game.pgn,
   desk.txt with its header and no lines, and the YouTube text's draft). Publishes nothing.
   ⚠ A LOCKED SEAT IS REFUSED: a public Short of one shows the seat before a player has unlocked it (the room never offers one;
   this is the door the video goes out of). ⚠ An existing game.pgn is never written over: his lines sit beside it. */
function boothFile(file, log, root) {
  const pgn = splitGames(fs.readFileSync(file, 'utf8'))[0] || '';
  const kind = tag(pgn, 'Booth'), seat = tag(pgn, 'Seat'), regs = regulars();
  if (kind !== 'sent' && kind !== 'challenge') throw new Error(path.basename(file) + ' is not from the booth: Make a Short in the Park Tables lobby saves one');
  if (kind === 'sent' && !(regs[seat] && regs[seat].open)) throw new Error('"' + seat + '" is not an open seat, and its games stay off the channel');
  // the names in full in what he reads; short (the video's own) in the file names
  const Wn = tag(pgn, 'White'), Bn = tag(pgn, 'Black'), W = fileSafe(G.shortName(Wn)), B = fileSafe(G.shortName(Bn));
  const day = (tag(pgn, 'Date').match(/^(\d{4})\.(\d{2})\.(\d{2})$/) || []).slice(1).join('-') || new Date().toISOString().slice(0, 10);
  const dir = path.join(root || BOOTH, fileSafe(day + ' ' + W + ' vs ' + B));
  if (fs.existsSync(path.join(dir, 'game.pgn'))) throw new Error('already filed: ' + dir);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'game.pgn'), pgn.trim() + '\n');
  const at = kind === 'sent' ? VOICES.concat(FIELD).filter((v) => v === regs[seat].name) : [];
  const speak = VOICES.filter((v) => !at.includes(v)), solo = speak.length === 1;
  const plies = (G.convert(pgn).moves || []).length, how = tag(pgn, 'Termination');
  const said = tag(pgn, 'Result') + (how ? ', ' + how : '') + ', ' + Math.ceil(plies / 2) + ' moves';
  fs.writeFileSync(path.join(dir, 'desk.txt'), [
    '# THE BOOTH: ' + Wn + ' – ' + Bn + ', ' + said + '. ' + (kind === 'sent' ? 'Sent by ' + tag(pgn, 'Sender') + '.' : Wn + '’s challenge; they said yes to a video.'),
    '#   The lines are his. ' + (at.length ? at.join(' and ') + ' is AT the board, so only ' + speak.join(' and ') + (solo ? ' speaks.' : ' speak.')
      : speak.join(' and ') + ' call it; ' + FIELD.join(' and ') + ' speaks only when named.'),
    '#   npm run wc -- --booth "' + dir + '" --video --post YYYY-MM-DD', ''].join('\n'));
  const voices = speak.concat(at);
  fs.writeFileSync(path.join(dir, 'Booth - ' + W + ' vs ' + B + '.txt'), [
    'TITLE (the Short)', Wn + ' vs ' + Bn + ' at the Park Tables, called by the booth', '',
    'DESCRIPTION',
    (kind === 'sent' ? tag(pgn, 'Sender') + ' sent this game from ChessWild\'s Park Tables. ' : 'A challenge at ChessWild\'s Park Tables. ') +
      Wn + ' had White against ' + Bn + ': ' + said + '. ' + speak.join(' and ') + (solo ? ' calls it.' : ' call it.'), '',
    'Play the regulars free: https://chesswild.com/games/park-tables/',
    'Play chess free: https://chesswild.com', ...WCS.playLines(voices), '',
    'Pieces modeled in Blender for ChessWild.', '', '#chess #ChessWild', '',
    'PINNED COMMENT', 'Send yours: finish a game against a regular at chesswild.com/games/park-tables/ and tap Send it to the booth.', ''].join('\n'));
  log('  filed ' + Wn + ' vs ' + Bn + ' (' + said + ') → ' + dir);
  log('  next: his lines in desk.txt, then npm run wc -- --booth "' + dir + '" --video --post YYYY-MM-DD');
  return dir;
}

async function bench(o, log) {
  const dir = path.resolve(o.bench || o.booth);
  const file = ['games.pgn', 'game.pgn'].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f));
  if (!file) throw new Error('no games.pgn or game.pgn in ' + dir);
  const pgn = splitGames(fs.readFileSync(file, 'utf8'))[0];
  const eng = M.engine();
  if (!eng) throw new Error('the pick is graded by Stockfish, and there is none at ' + M.EXE);
  const elo = (t) => (tag(pgn, t) ? ' (' + tag(pgn, t) + ')' : '');
  log('  ' + tag(pgn, 'White') + elo('WhiteElo') + ' – ' + tag(pgn, 'Black') + elo('BlackElo') + ' ' + tag(pgn, 'Result')
    + ': Stockfish 19 grades it, about a minute');
  const game = await G.gradeStrong(G.convert(pgn), eng, STRONG_MS, () => {});
  const roll = rolled(o, readMatch(), 99);            // the board as the match ended
  game.desk = deskIn(dir, game, log);
  game.look = 'tilt';
  game.key = M.keyPly(game);
  game.point = true;
  game.show = { open: true, find: true, why: true, bow: true, plate: true, think: false, loop: true, taken: true, thought: false, records: false, checks: true };
  const d = game.desk, cue = {};
  ['open', 'find', 'why', 'openLines', 'findMoves', 'whyMoves'].forEach((k) => { if (d[k] !== undefined) cue[k] = d[k]; });
  await moments(game, cue, dir, log);
  writeGame(game);
  planned(log, ['vertical']);
  if (!o.render) return;
  const into = path.join(dir, 'vertical'), r = record('vertical', into, log, true);
  const mp4 = path.join(dir, (o.booth ? 'Booth - ' : 'Bench League - ' + path.basename(dir) + ' - ') +
    fileSafe(game.white_short) + ' vs ' + fileSafe(game.black_short) + '.mp4');
  joinSound(into, mp4, soundOf(into, null, log, roll.sounds));
  log('  the pick: ' + (r.frames / FPS).toFixed(1) + 's of video in ' + r.seconds.toFixed(0) + 's → ' + mp4);
  // ⭐ To Post pairs each video with its YouTube text, by name
  const text = mp4.replace(/\.mp4$/, '.txt');
  if (TO_POST && o.post) outbox([mp4].concat(fs.existsSync(text) ? [text] : []), TO_POST, o.post, log);
}

async function main() {
  const o = args();
  const match = readMatch();
  const log = (s) => console.log(s);
  if (o.booth && fs.statSync(o.booth).isFile()) {
    boothFile(o.booth, log);
    log('RESULT: DONE');
    return;
  }
  if (o.bench || o.booth) {
    await bench(o, log);
    log('RESULT: DONE');
    return;
  }
  let pgn;
  if (o.pgn) pgn = fs.readFileSync(o.pgn, 'utf8');
  else {
    const tour = o.url ? await tourFrom(o.url) : match.tour;
    if (!tour) { console.log('usage: npm run wc -- <lichess broadcast URL of the match>   (only the first time)'); process.exit(1); }
    if (tour !== match.tour) {
      match.tour = tour;
      fs.mkdirSync(path.dirname(MATCH_FILE), { recursive: true });
      fs.writeFileSync(MATCH_FILE, JSON.stringify(match, null, 1));
      log('  remembered the match: lichess.org broadcast ' + tour);
    }
    pgn = await get('https://lichess.org/api/broadcast/' + tour + '.pgn', 'pgn');
  }
  const games = splitGames(pgn);
  log('=== ' + (tag(games[0] || '', 'Event') || 'the match') + ' — ' + games.length + ' game(s) in the broadcast ===');

  // ⭐ npm run wc -- --site: chesswild.com/wc's data for every finished game, and every
  // finished result to the predictions leaderboard. Game day does this for its own game after the render.
  if (o.site) {
    const data = await WCS.refresh(match, (await get('https://lichess.org/api/broadcast/' + match.tour, 'json')).rounds || [],
      finishedByNumber(games), log, G);
    for (const g of data.games.filter((x) => x.result)) await WCS.settle(match, g.game, g.result, log);
    log('RESULT: DONE');
    return;
  }
  if (o.finale) {
    await finale(games, match, o, log);
    log('RESULT: DONE');
    return;
  }
  if (o.dive) {
    await dive(games, pick(games, o.game), match, o, log);
    log('RESULT: DONE');
    return;
  }
  if (!o.rehearse) {
    const t = await one(games, pick(games, o.game), match, o, log);
    log('RESULT: DONE in ' + (t.total / 60).toFixed(1) + ' min');
    return;
  }
  const rows = [];
  for (const g of games.filter((x) => POINTS[tag(x, 'Result')])) {
    log('');
    rows.push({ n: tag(g, 'Round'), t: await one(games, g, match, o, log) });
  }
  log('\n=== REHEARSAL: minutes per game, fetch to finished clips ===');
  rows.forEach((r) => log('  game ' + r.n.padStart(2) + '   ' + (r.t.total / 60).toFixed(1) + ' min'));
  const worst = Math.max(...rows.map((r) => r.t.total)) / 60;
  log('RESULT: ' + (worst <= 60 ? 'PASS' : 'OVER') + ' — the slowest game took ' + worst.toFixed(1) + ' min of the 60');
}

/* ⚠ EXIT BY HAND: a Stockfish that graded a game keeps the process alive after the last line. */
if (require.main === module) main().then(() => { M.done(); process.exit(0); }, (e) => { M.done(); console.error('FAILED — ' + e.message); process.exit(1); });
module.exports = { splitGames, scoreBefore, pick, tag, tourFrom, slug, gameNo, deskIn, VOICES, FIELD, args, LAYOUTS, one,
  inTheGame: inTheGame, YES_NEAR: YES_NEAR, FIND_MOST: FIND_MOST, lineEnd: lineEnd,
  main, TILT_FROM, ROLL, FIRST, rolled, planned, joinSound, finale, dive, bench, gamesIn, SHOP, records, heardHit, fileCuts, titleOf, folderOf,
  boothFile, regulars };
