#!/usr/bin/env node
/* site-trailer.js — CHESSWILD.COM IN TEN SECONDS, SPLICED INTO A SHORT (his 12-22: "Make me a 10 second trailer to add to the end
 * (right BEFORE the part with the end product and the four knocks. First few seconds are the website (home page, altar page,
 * Mcpuppy home), then a few seconds of notation blitz, Campaign, and then a few seconds of Checker Town. Then splice it all together").
 * Each page as a phone shows it (432x768 CSS at 2.5 = 1080x1920), played live on chesswild.com and recorded off Chrome's screen.
 * Run:  npm run trailer:site                        → Videos/ChessWild/Trailers/site-trailer-<day>.mp4, and a contact sheet to check
 *       npm run trailer:site -- --keep             the last takes again, cut only
 *       npm run trailer:site -- --take meditate    that take recorded again, the rest kept
 *       npm run trailer:site -- --into Princess --at 269   …and spliced into that Short at its frame 269 (before princess8 drops)
 *         → Drafts/Princess.mp4 + Episode Files/Princess/picture.mp4 for his voice-over; the board-only render kept as board.mp4
 * ⭐ --full (his 12-23: "let's make a full 30 second trailer.  Using some of the shorter trailer scenes, and add in some others (not
 *   campaign though).  Open it with an intro and close it with an outro - it's okay if it doesn't hit thirty seconds"): his board
 *   opens it (its board's hook over his set) and closes it (the set grows back on his four knocks, the outro), tests/history.js's render
 *   → Drafts/ChessWild Trailer.mp4 + .png + .txt, Episode Files/ChessWild Trailer/picture.mp4 (npm run voice -- talk "ChessWild Trailer")
 *       npm run trailer:site -- --full             every take and his board again   (--keep: cut again, his board too if its row's
 *         saves, args or pace changed · --take tables: one again)
 * ⭐ --checker (his 12-24: "Let's use the checker pieces to make another video - it can be short: less than 30 seconds.  Try to include
 *   edit mode of blender if possible (I re-saved the final version in edit mode as 1.5 - let's ignore today's date on that one, though),
 *   and we'll point out where the checker landed (the town-view of checker town. Then give me the home page preview and a couple other
 *   quick shots before dispaying the final product and four knocks as usual"): Checker_0 under the hook, his 1.5 in Edit Mode, the town
 *   with an arrow on his house, the front door, the altar, McPuppy, then Checker_2 falls and the knocks → Drafts/The Checker.mp4 …
 *   ⚠ Checker_1.5 is filmed, never put on the board: its date is the day he re-saved it
 * ⭐ --christmas (his 12-25: "do a short Merry Christmas from Chesswild Youtube short for me to put out, showing the background of the
 *   website"): MERRY CHRISTMAS|FROM CHESSWILD and a tree over his set, the front door's flakes, then the arcade, McPuppy, the altar
 *   and Watch held still, the set grows back on the knocks → Drafts/Merry Christmas from ChessWild …
 *   ⚠ every page as a phone shows it: filmed as a desktop, the card filled a third of the frame (his 12-25: "not have all that empty
 *   space at the bottom of each page. People can see the snow in the background")
 *   npm run trailer:site -- --christmas      ⚠ December only: a take on a page that is not snowing throws
 * ⭐ --sandmine (his 12-26: "a quick youtube short for today.  Can we do one on the Sand mine depths?  And then do quick shots similar
 *   to prior videos of the other pages (Main page, park tables mid-game, McPuppy Home Site) so I can voice over them - keep it under
 *   thirty seconds"): SAND MINE|DEPTHS over his set, its title screen, DESCEND, Princess down three floors, the front door, Garrett's
 *   table in its middlegame, McPuppy, the set grows back on the knocks → Drafts/Sand Mine Depths … (npm run voice -- talk "Sand Mine Depths")
 * ⭐ --blog (his 12-26: "make a short similar to the last one, but featuring the blog"): THE|BLOG over his set, the index down all its
 *   posts, the newest post read top to bottom, then the front door, Garrett's middlegame and McPuppy → Drafts/The Blog …
 *   text only since his 12-30 ("I also need a video for today - maybe we could do the blog one")
 * ⭐ --games (his 12-26: "Then make one featuring tower defense along with tabiya and Princess Dungeon"): SIEGE ON|CHESS CITY over his
 *   set, a siege defended and its next wave called, Kedar's Pirc played to its book, Princess down a floor and a relic taken
 *   → Drafts/Siege on Chess City …
 * ⭐ --challenge (his 12-28: "make a quick short, ending with the website clips, that begins with offering to challenge me if you sign
 *   up! Keep it short, show the spot where you can sign up, and make it text only (no voice-over)"): SIGN UP AND|CHALLENGE ME over his
 *   set, the Park Tables signed out down to its free-account box (spotlight(): the take's words and arrow, never the page's), the front
 *   door, Garrett's middlegame, McPuppy, the set grows back on the knocks → Drafts/Challenge Me …
 * ⭐ --puzzles (his 12-29: "I need a video for today - less than thirty seconds.  Something site related", then his pick "New one:
 *   Puzzles", text only): 1,000|PUZZLES over his set, the puzzle room's map, Continue, the position held under its own goal asked
 *   (asked(): the take's words, never the page's), played to SOLVED, the front door, Garrett's middlegame, McPuppy, the knocks
 *   → Drafts/Puzzles …
 * ⭐ --thanks (his 12-31: "let's make a thank you video - year in review - keep it extremely humble and grateful for minimal online
 *   support, of course, as we just started posting a month ago.  But the idea began 3/1/2026 and today is 12/31/2026.  Keep it under
 *   30 seconds for a short"; then "make it less begging, or groveling.  Keep it more subtle"): 2026|IN REVIEW over his set, the set
 *   gone under MARCH 1, 2026 · AN IDEA, his first post ringed under its own Day 14 line, a second of each room, Watch, McPuppy under
 *   THANKS FOR WATCHING, the set back on the knocks over "See you in 2027"
 *   → Drafts/Thank You for 2026 … text only: S.words, laid over the cut by short(), never the page
 * ⚠ --force-device-scale-factor: without it the screencast sends CSS pixels (432x768), whatever ratio the page emulates.
 * ⛑ No sound of its own: his pen click is 0 (wc-sound.js, his 12-02). */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const puppeteer = require('puppeteer-core');
const { findChrome } = require('./harness');

const SITE = 'https://chesswild.com';
const MAKING = path.join(os.homedir(), 'Videos', 'ChessWild', 'Making-of');
const OUT = path.join(os.homedir(), 'Videos', 'ChessWild', 'Trailers');
const WORK = path.join(os.tmpdir(), 'chesswild-site-trailer');
const TAKES = path.join(WORK, 'takes');
const FPS = 30;
// [take, first frame or [a mark, frames after it], frames]: 300 frames = 10 s
// ⛑ NO CAMPAIGN (his 12-22: "remove campaign completely from the trailer"): its time went to the meditation
const CUT = [['home', 6, 33], ['altar', 6, 33], ['mcpuppy', 6, 33], ['notation', 100, 42],
  ['meditate', ['black', -29], 26],    // Player X on the cushion, the beam (his 12-22: "the meditation scene")
  ['meditate', ['space', 2], 31],      // space: the fade's black between the two is cut
  ['checker', ['house', 0], 48],       // "Princess's bed is empty. Milo and Argus are by the door." to the door
  ['checker', ['town', 0], 54]];       // the half second the town takes to load is cut
// --full, 28–30 s with his board's two ends: the front door, its three doors in its order (Play Chess, Solve, Watch), then the 10 s cut's.
// Frames may be [a mark, frames after it] too: the puzzle runs from the map to its SOLVED, however many moves it takes
const FULL = [['home', 6, 45], ['tables', ['take', -75], 120], ['puzzles', ['go', -18], ['solved', 36]], ['watch', 6, 54],
  ['notation', 88, 60], ['altar', 6, 48], ['mcpuppy', 6, 45],
  ['meditate', ['black', -29], 26], ['meditate', ['space', 2], 40],
  ['checker', ['house', 0], 48], ['checker', ['town', 0], 66]];
const CHECKER = [['editmode', 0, 120], ['town', 0, 105], ['home', 6, 45], ['altar', 6, 39], ['mcpuppy', 6, 39]];
// ⚠ home ends with its glide: past it Chrome sends the front door's CSS flakes at ~4 frames a second (a 250 ms hold at 1.67 s)
const XMAS = [['home', 6, 44], ['snow-arcade', 6, 66], ['snow-mcpuppy', 6, 66], ['snow-altar', 6, 60], ['snow-watch', 6, 66]];
// half a second of the title screen before DESCEND, to the third drop landed (the tap on the exit + her hop, 0.2 s, + the drop, 0.65 s).
// McPuppy holds 2.1 s: his voice ran to 21.1 s and the knocks duck under him for 300 ms after (voice.js mix), knock 2 13 dB down
const SANDMINE = [['sandmine', ['descend', -15], ['exit3', 36]], ['home', 6, 45], ['tables-mid', ['midtake', -45], 105], ['mcpuppy', 6, 63]];
const BLOG = [['blog', 6, 180], ['blog-post', 6, 150], ['home', 6, 45], ['tables-mid', ['midtake', -45], 90], ['mcpuppy', 6, 45]];
// the siege's title card, then its road from the frame it shows (the map screen between them is cut) to the second wave's banner;
// Tabiya's library 0.4 s before its board paints; the dungeon to Princess on floor 2's stairs, the frame before its relic screen
// ⚠ held there for his voice (12-27, talk-1: his last word ends at 23.15 s): cut shorter and the first knock ducks under it
const GAMES = [['siege', 6, 18], ['siege', ['road', 0], ['wave2', 24]], ['tabiya', ['review', -12], 170], ['dungeon', ['enter', -15], ['relic', 88]]];
// the box held 2.2 s once its spotlight comes up
const CHALLENGE = [['signup', 6, ['box', 66]], ['home', 6, 45], ['tables-mid', ['midtake', -45], 90], ['mcpuppy', 6, 45]];
// the map 1 s before Continue, to 1.5 s past SOLVED!: its card names the motif and the rating it moved
const PUZZLES = [['puzzle-ask', ['ask-go', -30], ['ask-solved', 45]], ['home', 6, 45], ['tables-mid', ['midtake', -45], 90], ['mcpuppy', 6, 45]];
// his first post 4 s, a second of each room, Watch, McPuppy: S.words' [first, last] index these
const THANKS = [['blog-first', 18, 120], ['home', 6, 30], ['tables-mid', ['midtake', -12], 30], ['puzzles', ['go', 30], 30],
  ['checker', ['town', 6], 30], ['siege', ['road', 90], 30], ['sandmine', ['descend', 45], 30], ['watch', 6, 84], ['mcpuppy-long', 6, 105]];
// Each Short's board (tests/history.js) and where its picture is cut [up to a, from b], in seconds of the pace that pins history.gd's clock.
// ⚠ full: the hook holds `open` s, then the set unbuilds (cut there); King7 falls and turns (cut); the set grows back from `end` s,
// its KING and file labels gone 0.25 s after (the outro is kept from there). checker: Checker_0 stays until Checker_2 falls at drops[1]
const SHORTS = {
  full: { name: 'ChessWild Trailer', list: FULL, board: 'board', saves: ['King7'],
    args: ['--name', 'board', '--hook', 'MEET|CHESSWILD', '--sub', 'Free chess for everyone'],
    pace: { open: 1.8, drops: [2.6], end: 5.6 }, cut: (p) => [p.open, p.end + 0.25],
    title: 'Meet ChessWild: free chess for everyone #shorts', lines: () => ['Play the regulars at the Park Tables, solve puzzles, watch every video.',
      'Play chess free: https://chesswild.com', ...require('./wc-site').playLines(['Garrett'])] },
  checker: { name: 'The Checker', list: CHECKER, board: 'checker-board', saves: ['Checker_0', 'Checker_2'],
    args: ['--wide', '0.8', '--pitch', '40', '--dist', '14', '--hook', 'MEET|THE CHECKER'],
    pace: { open: 1.8, drops: [2.6, 4.6], end: 7.54 }, cut: (p) => [p.drops[1], p.drops[1]],
    title: 'I modeled a checker in Blender, and it became a house #shorts', lines: () => ['From its first save to its last, and in Edit Mode. Modeled by hand in Blender.',
      'Play chess free: https://chesswild.com'] },
  christmas: { name: 'Merry Christmas from ChessWild', list: XMAS, board: 'xmas-board', saves: ['King7'],
    args: ['--name', 'board', '--hook', 'MERRY CHRISTMAS|FROM CHESSWILD', '--sub', 'Free chess for everyone', '--tree', 'on'],
    pace: { open: 1.8, drops: [2.6], end: 5.6 }, cut: (p) => [p.open, p.end + 0.25],
    title: 'Merry Christmas from ChessWild #shorts', lines: () => ['It snows on chesswild.com all December.',
      'Play chess free: https://chesswild.com'] },
  sandmine: { name: 'Sand Mine Depths', list: SANDMINE, board: 'sandmine-board', saves: ['King7'],
    args: ['--name', 'board', '--hook', 'SAND MINE|DEPTHS', '--sub', 'Free chess for everyone'],
    pace: { open: 1.8, drops: [2.6], end: 5.6 }, cut: (p) => [p.open, p.end + 0.25],
    title: 'Sand Mine Depths: move like a knight, dig deep #shorts', lines: () => ['Princess is a knight: she only moves in L-shapes, and the sand caves in behind every hop.',
      'Play Sand Mine Depths: https://chesswild.com/games/sand-mine-depths/', 'Play chess free: https://chesswild.com', ...require('./wc-site').playLines(['Garrett'])] },
  // text only (his 12-30), timed as Challenge Me
  blog: { name: 'The Blog', list: BLOG, board: 'blog-board', saves: ['King7'],
    args: ['--name', 'board', '--hook', 'THE|BLOG', '--sub', 'Free chess for everyone'],
    pace: { open: 2.4, drops: [3.2], end: 6.2 }, cut: (p) => [p.open, p.end + 0.25],
    title: 'The Blog: thirty posts on building a free chess site #shorts', lines: () => ["Thirty posts so far: what I worked on, what's next, and what I was listening to.",
      'Read the blog: https://chesswild.com/blog/', 'Play chess free: https://chesswild.com', ...require('./wc-site').playLines(['Garrett'])] },
  games: { name: 'Siege on Chess City', list: GAMES, board: 'games-board', saves: ['King7'],
    args: ['--name', 'board', '--hook', 'SIEGE ON|CHESS CITY', '--sub', 'Free chess for everyone'],
    pace: { open: 1.8, drops: [2.6], end: 5.6 }, cut: (p) => [p.open, p.end + 0.25],
    title: 'Siege on Chess City, Tabiya and Princess Dungeon: three free chess games #shorts', lines: () => [
      'Siege on Chess City: a tower defense where every defender is a chess piece, and pieces side by side forge real chess bonds.',
      'Tabiya: learn real openings by playing the book moves against Kedar.',
      'Princess Dungeon: every enemy moves by its own chess rules. Dodge the red squares and reach the stairs.',
      'Play Siege on Chess City: https://chesswild.com/games/tower-defense/', 'Play Tabiya: https://chesswild.com/games/pirc-protocol/',
      'Play Princess Dungeon: https://chesswild.com/games/dungeon/', 'Play chess free: https://chesswild.com'] },
  // ⚠ the hook holds 2.4 s, not 1.8: with no voice-over, its five words are read, not heard
  challenge: { name: 'Challenge Me', list: CHALLENGE, board: 'challenge-board', saves: ['King7'],
    args: ['--name', 'board', '--hook', 'SIGN UP AND|CHALLENGE ME', '--sub', 'Free chess for everyone'],
    pace: { open: 2.4, drops: [3.2], end: 6.2 }, cut: (p) => [p.open, p.end + 0.25],
    title: 'Sign up free and challenge me to a game of chess #shorts', lines: () => [
      'A free account opens my own table at the Park Tables: sign in with your email, pick a handle, then tap Challenge McPuppy. I play back.',
      'Challenge me: https://chesswild.com/games/park-tables/', 'Play chess free: https://chesswild.com', ...require('./wc-site').playLines(['Garrett'])] },
  // text only, timed as Challenge Me
  puzzles: { name: 'Puzzles', list: PUZZLES, board: 'puzzles-board', saves: ['King7'],
    args: ['--name', 'board', '--hook', '1,000|PUZZLES', '--sub', 'Free chess for everyone'],
    pace: { open: 2.4, drops: [3.2], end: 6.2 }, cut: (p) => [p.open, p.end + 0.25],
    title: '1,000 free chess puzzles, from Checker Town to Chess City #shorts', lines: () => [
      'The road to Chess City is 1,000 puzzles you actually solve. Every puzzle is rated, and your rating moves with each one.',
      'Solve puzzles: https://chesswild.com/games/fork-in-the-road/', 'Play chess free: https://chesswild.com', ...require('./wc-site').playLines(['Garrett'])] },
  // text only. Past its hook the board runs on to its empty e1, cut before King7 falls. words: on = [first, last] of the list
  // (-1: the board before the site), lead = frames into the first, top = the plate's CSS px
  thanks: { name: 'Thank You for 2026', list: THANKS, board: 'thanks-board', saves: ['King7'],
    args: ['--name', 'board', '--hook', '2026|IN REVIEW', '--sub', 'Free chess for everyone', '--line', 'See you in 2027'],
    pace: { open: 2.4, drops: [5.6], end: 8.6 }, cut: (p) => [p.drops[0] - 0.1, p.end + 0.25],
    // big: a | breaks its line. ⚠ his 12-31 "less begging, or groveling": the first cut's JUST AN IDEA, IF YOU WATCHED EVEN ONE and a
    // THANK YOU at each end. The thanks once, casual
    words: [
      { on: [-1, -1], lead: 99, top: 120, small: 'MARCH 1, 2026', big: 'AN IDEA' },
      { on: [0, 0], top: 92, small: 'MARCH 14: MY FIRST BLOG POST', big: '“Will this ever see|the light of day?|Who knows!”', size: 30 },
      { on: [1, 6], top: 92, big: '10 MONTHS|OF BUILDING' },
      { on: [7, 7], top: 92, big: '1 MONTH|OF VIDEOS' },
      // ⚠ below McPuppy's dark Building in the Open card all through its glide: a dark plate half over it read as a box on a box
      { on: [8, 8], top: 468, big: 'THANKS FOR|WATCHING' }],
    title: '2026 in review: from one idea to a free chess site #shorts', lines: () => [
      'March 1, 2026: an idea. Ten months of building, one month of videos. Thanks for watching. See you in 2027.',
      'Play chess free: https://chesswild.com', ...require('./wc-site').playLines(['Garrett'])] },
};
const GAME = process.env.CHECKERTOWN_PROJECT || path.join(os.homedir(), 'Documents', 'checker-town');
const GODOT = process.env.GODOT || path.join(os.homedir(), 'Desktop', 'Godot', 'Godot_v4.7-stable_win64_console.exe');
const LAPTOP = process.env.LAPTOP_DIR || path.join(os.homedir(), 'Desktop', 'Blender_Laptop');
// Each mark's frame, found in its take's own picture: a scene change (ffmpeg's score over 0.2) or the middle of the
// game's brightness (YAVG). ⚠ A FADE TO BLACK SCORES NO SCENE CHANGE: the cushion's into space never passed 0.08.
// 'log': what the take marked as it played (record's mark()), in its frames
const MARK = {
  house: ['checker', 'scene', (s) => s[0].f],
  town: ['checker', 'scene', (s) => s.find((x) => x.f > s[0].f + 36).f],
  black: ['meditate', 'luma', (y) => y.findIndex((v) => v < 1)],
  space: ['meditate', 'luma', (y) => { const b = y.findIndex((v) => v < 1); return b < 0 ? -1 : y.findIndex((v, i) => i > b && v > 1); }],
  take: ['tables', 'log', (m) => (m.take || []).find((f) => f >= 75 && f <= 360) ?? 90],   // the first capture with room either side
  go: ['puzzles', 'log', (m) => m.go[0]],      // Continue the Journey, tapped
  solved: ['puzzles', 'log', (m) => m.solved[0]],
  'ask-go': ['puzzle-ask', 'log', (m) => m.go[0]],
  'ask-solved': ['puzzle-ask', 'log', (m) => m.solved[0]],
  descend: ['sandmine', 'log', (m) => m.descend[0]],
  exit3: ['sandmine', 'log', (m) => m.exit[2]],
  midtake: ['tables-mid', 'log', (m) => (m.take || []).find((f) => f >= 45 && f <= 150) ?? 45],   // 1.5 s before it, 2 s after
  road: ['siege', 'swap', (s, m) => s.find((x) => x.f >= m.road[0]).f],
  // the wave the take called as the first was cleared (wave 1 ran 148–170 frames at 2×); past 9 s of the road the cut ends there instead
  wave2: ['siege', 'log', (m) => (m.wave[1] && m.wave[1] - m.road[0] <= 270 ? m.wave[1] : m.road[0] + 246)],
  review: ['tabiya', 'swap', (s, m) => s.find((x) => x.f >= m.review[0]).f],
  enter: ['dungeon', 'log', (m) => m.enter[0]],
  relic: ['dungeon', 'log', (m) => m.relic[0]],
  box: ['signup', 'log', (m) => m.box[0]],
};
const ff = (file, vf) => spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vf', vf, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 << 20 }).stderr || '';
const changes = (th) => (file) => [...ff(file, `select='gt(scene,${th})',metadata=print:key=lavfi.scene_score`).matchAll(/pts_time:([\d.]+)[\s\S]*?scene_score=([\d.]+)/g)]
  .map((m) => ({ f: Math.round(+m[1] * FPS), score: +m[2] }));
const MEASURE = {
  scene: changes(0.2),
  // a game's screen swapped inside the page's frame scores 0.09–0.18 (12-26): its frame, not its tap's (Tabiya's 3D board paints ~1 s late)
  swap: changes(0.06),
  luma: (file) => [...ff(file, 'crop=800:1000:140:500,signalstats,metadata=print:key=lavfi.signalstats.YAVG').matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1]),
  log: (file) => { try { return JSON.parse(fs.readFileSync(file.replace(/\.mp4$/, '.marks.json'), 'utf8')); } catch (e) { return {}; } },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opt = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
const frames = (f) => +execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();

/** secs of the page off Chrome's screen → takes/<name>.mp4 at 30 fps, act(mark) playing it meanwhile; mark(k, wall secs) →
 *  takes/<name>.marks.json, { k: [its frames] } */
async function record(page, secs, name, act) {
  const dir = path.join(TAKES, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(dir + '.marks.json', { force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.createCDPSession();
  const got = [], marks = [];
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    const f = path.join(dir, String(got.length).padStart(5, '0') + '.jpg');
    fs.writeFileSync(f, Buffer.from(data, 'base64'));
    got.push({ f: f.replace(/\\/g, '/'), ts: metadata.timestamp, at: Date.now() / 1000 });
    try { await cdp.send('Page.screencastFrameAck', { sessionId }); } catch (e) {}
  });
  const vp = page.viewport();
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1,
    maxWidth: Math.round(vp.width * vp.deviceScaleFactor), maxHeight: Math.round(vp.height * vp.deviceScaleFactor) });
  let failed = null;
  const acting = act ? act((k, t = Date.now() / 1000) => marks.push([k, t])).catch((e) => { failed = e; }) : null;
  await sleep(secs * 1000);
  await acting;
  await cdp.send('Page.stopScreencast');
  await sleep(300);
  await cdp.detach();
  if (failed) throw failed;
  if (!got.length) throw new Error(`${name}: Chrome sent no frames`);
  // a frame lasts until the next one: Chrome sends one only when the page changes
  const end = got[0].ts + secs;
  fs.writeFileSync(dir + '.txt', got.map((g, i) => `file '${g.f}'\nduration ${((i + 1 < got.length ? got[i + 1].ts : end) - g.ts).toFixed(4)}`).join('\n') +
    `\nfile '${got[got.length - 1].f}'\n`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', dir + '.txt', '-vf', `fps=${FPS},format=yuv420p`,
    '-c:v', 'libx264', '-crf', '16', '-t', String(secs), dir + '.mp4']);
  const gap = Math.max(...got.slice(1).map((g, i) => g.ts - got[i].ts));
  console.log(`  ${name}: ${(got.length / secs).toFixed(0)} frames a second, the longest gap ${(gap * 1000).toFixed(0)} ms`);
  if (!marks.length) return;
  // ⚠ the page's clock and ours are one wall clock; the take's frame 0 is the first frame's arrival
  const log = {};
  for (const [k, t] of marks) (log[k] = log[k] || []).push(Math.round((t - got[0].at) * FPS));
  fs.writeFileSync(dir + '.marks.json', JSON.stringify(log));
  console.log(`  ${name} marked: ${Object.entries(log).map(([k, f]) => k + ' ' + f.join(',')).join(' · ')}`);
}
// ⚠ 'instant': the site's html is scroll-behavior: smooth, and a scrollTo a frame trails behind its own smoothing, stuttering
const glide = (page, px, secs) => page.evaluate((px, secs) => new Promise((done) => {
  const y0 = scrollY, t0 = performance.now(), ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const step = (now) => { const t = Math.min((now - t0) / (secs * 1000), 1); scrollTo({ top: y0 + px * ease(t), behavior: 'instant' }); if (t < 1) requestAnimationFrame(step); else done(); };
  requestAnimationFrame(step);
}), px, secs);
const hold = async (page, key, ms) => { await page.keyboard.down(key); await sleep(ms); await page.keyboard.up(key); };
// --christmas films the snow: the front door's is CSS flakes (index.md), every other page's the engine (pjcc-weather.js)
const snowing = async (page, name) => {
  if (opt.christmas && !(await page.evaluate(() => { const f = document.querySelector('.ts-flurry');
    return f ? getComputedStyle(f).display === 'block' : !!(window.PJCCTownWeather && PJCCTownWeather.running()); })))
    throw new Error(`${name}: it is not snowing on the page (the site snows in December)`);
};
const scrolled = (name, url, px, secs, settle, rec = 2.5) => async (page) => {
  await page.goto(SITE + url, { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(settle);
  await snowing(page, name);
  await record(page, rec, name, async () => { await sleep(200); await glide(page, px, secs); });
};
/** a snow- take: the page held still, the snow and the clouds what moves */
const held = (name, url) => async (page) => {
  await page.goto(SITE + url, { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(3000);
  await snowing(page, name);
  await record(page, 3, name);
};
/** the Checker Town trial loaded → a tap on Player X's card */
const trial = async (page) => {
  await page.goto(SITE + '/games/checker-house/', { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(800);
  await page.click('#ct-load');
  await sleep(15000);
  const r = await page.evaluate(() => { const b = document.querySelector('iframe').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  return () => page.touchscreen.tap(r.x + r.w * 0.27, r.y + r.h * 0.42);
};
/** Garrett's table (seat maxwell), White, Bullet 1+0: he shows the half second a person would think (pjcc-think-time.js) */
const sitDown = async (page) => {
  await page.goto(SITE + '/games/park-tables/', { waitUntil: 'networkidle2', timeout: 60000 });
  await sleep(2500);
  for (const s of ['[data-side="w"]', '[data-tc="b1"]', '[data-bot="maxwell"]']) { await page.click(s); await sleep(300); }
  await sleep(2500);
};
/** window.__took: when the board lost a man, either side's, in the page's seconds */
const watchTakes = (page) => page.evaluate(() => {
  const men = () => document.querySelectorAll('[data-bsq] canvas[data-p]').length;
  let was = men();
  window.__took = [];
  setInterval(() => { const n = men(); if (n && n < was) window.__took.push(Date.now() / 1000); if (n) was = n; }, 20);
});
/** my moves at his table until done(moves made), or until 8 s pass with none for me (the game is over): how many */
const play = async (page, done, mark) => {
  let n = 0, last = Date.now();
  while (!done(n) && Date.now() - last < 8000) {
    const m = await page.evaluate(myMove);
    if (!m) { await sleep(50); continue; }
    await sleep(250);
    await page.evaluate((i) => document.querySelector(`[data-bsq="${i}"]`).click(), m.from);
    await sleep(380);
    await page.evaluate((i) => document.querySelector(`[data-bsq="${i}"]`).click(), m.to);
    if (mark) mark('ply');
    n++;
    await sleep(400);
    last = Date.now();
  }
  return n;
};

/** Facing Garrett (seat maxwell), my move: the mate, else the capture that wins most (an even trade too: a capture is the shot), else
 *  the next of the Scotch (its d4 trades at once), else any move that hangs nothing, else the one that hangs least. null while it is his.
 *  ⚠ [data-bsq] is the engine's index, a8 = 0. A man is lost to his cheapest attacker, or to any when none of mine guards it.
 *  ⚠ Every man of mine is priced, not only the one moved: by move 12 his knight had raided to h1 for a rook (12-26) */
const myMove = () => {
  const sq = [...document.querySelectorAll('[data-bsq]')];
  if (sq.length !== 64 || sq[0].hasAttribute('tabindex')) return null;
  const C = window.PJCCChess, b = new Array(64).fill('');
  for (const el of sq) { const c = el.querySelector('canvas[data-p]'); if (c) b[+el.dataset.bsq] = c.dataset.p; }
  const S = { b, turn: 'w', cast: { K: false, Q: false, k: false, q: false }, ep: -1, half: 0, full: 1 };
  const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 }, v = (p) => V[p.toLowerCase()];
  const hangs = (s) => s.b.reduce((w, p, i) => {
    if (!p || p !== p.toUpperCase() || p === 'K') return w;
    const by = C.attackersOf(s.b, i, 'b').map((j) => v(s.b[j]));
    return !by.length ? w : Math.max(w, C.isAttacked(s.b, i, 'w') ? Math.max(0, v(p) - Math.min(...by)) : v(p));
  }, 0);
  const all = C.legalMoves(S).filter((m) => !m.promo).map((m) => {
    const s = C.makeMove(S, m);
    return { from: m.from, to: m.to, mate: C.isCheckmate(s), gain: (b[m.to] ? v(b[m.to]) : 0) - hangs(s) };
  });
  const won = all.filter((m) => b[m.to] && m.gain >= 0).sort((x, y) => y.gain - x.gain || v(b[y.to]) - v(b[x.to]))[0];
  const book = ['e2e4', 'g1f3', 'd2d4', 'f1c4', 'b1c3', 'c1e3', 'd1d2', 'h2h3', 'a2a3']
    .map((u) => all.find((m) => m.from === C.sqFromName(u.slice(0, 2)) && m.to === C.sqFromName(u.slice(2)) && m.gain >= 0)).find(Boolean);
  return all.find((m) => m.mate) || won || book || all.find((m) => m.gain >= 0) || all.sort((x, y) => y.gain - x.gain)[0] || null;
};
/** Princess's next hop in Sand Mine Depths, null while the board moves: four hops looked ahead on copies of S, the mine answering
 *  each by its own enemyChoose(); a hit −100, a capture 20 + its gold, the exit sooner the better, walled off from it −60.
 *  ⚠ S, fall, anim, enemyAnims, hold, knightMoves, enemyChoose, CAP_GOLD, ROWS, canvas, center, W, H are pjcc_sandmine.html's own:
 *  renamed there, this breaks. S is swapped for a copy only inside one call, so no frame ever draws it */
const minerMove = () => {
  if (!S || S.dead || S.phase !== 'await' || fall || anim || enemyAnims || hold > 0) return null;
  const real = S, K = (x, y) => x + ',' + y;
  const copy = (s) => ({ princess: { x: s.princess.x, y: s.princess.y }, holes: new Set(s.holes), shaft: s.shaft, reachFloors: s.reachFloors,
    enemies: s.enemies.map((e) => ({ t: e.t, x: e.x, y: e.y })), gold: s.gold.map((g) => ({ x: g.x, y: g.y })) });
  const hops = (s) => { S = s; try { return knightMoves(s.princess.x, s.princess.y); } finally { S = real; } };
  // resolveHop, enemyTurn and finishEnemyTurn, played on a copy
  const step = (s, m) => {
    const o = { hit: 0, took: 0, gold: 0, exit: false };
    s.holes.add(K(s.princess.x, s.princess.y));
    s.princess = { x: m.x, y: m.y };
    const foe = s.enemies.find((e) => e.x === m.x && e.y === m.y);
    if (foe) { s.enemies = s.enemies.filter((e) => e !== foe); o.took = CAP_GOLD[foe.t] || 5; }
    const gi = s.gold.findIndex((g) => g.x === m.x && g.y === m.y);
    if (gi >= 0) { s.gold.splice(gi, 1); o.gold = 3; }
    if (m.x === s.shaft.x && m.y === s.shaft.y) { o.exit = true; return o; }
    S = s;
    try {
      const reserved = new Set(), moves = [];
      s.enemies.forEach((e) => {
        if (e.t === 'P' && e.y + 1 >= ROWS) { e.dead = true; return; }
        const c = enemyChoose(e, reserved), attack = !!(c && c.x === s.princess.x && c.y === s.princess.y), to = c || { x: e.x, y: e.y };
        if (!attack) reserved.add(K(to.x, to.y));
        moves.push({ e, to, attack });
      });
      moves.forEach((mv) => { if (mv.e.dead) return; if (mv.attack) { o.hit++; mv.e.dead = true; } else { mv.e.x = mv.to.x; mv.e.y = mv.to.y; } });
      s.enemies = s.enemies.filter((e) => !e.dead);
      if (!knightMoves(s.princess.x, s.princess.y).length) { o.hit++; s.holes = new Set(); }   // the cave-in
    } finally { S = real; }
    return o;
  };
  // her hops to the exit over the sand, the pieces left out; Infinity = walled off
  const far = (s) => {
    const goal = K(s.shaft.x, s.shaft.y), seen = new Set([K(s.princess.x, s.princess.y)]);
    for (let ring = [s.princess], n = 1; ring.length && n <= 12; n++) {
      const next = [];
      for (const p of ring) for (const q of hops({ ...s, princess: p })) {
        const k = K(q.x, q.y);
        if (k === goal) return n;
        if (!seen.has(k)) { seen.add(k); next.push(q); }
      }
      ring = next;
    }
    return Infinity;
  };
  // the best hop from s, d hops looked ahead: { v, m, o }; no hop at all = { v: -150 }
  const best = (s, d) => {
    let top = { v: -150 };
    for (const m of hops(s)) {
      const t = copy(s), o = step(t, m);
      let v = -100 * o.hit + (o.took ? 20 + o.took : 0) + o.gold;
      if (o.exit) v += 60 + 8 * d;
      else if (d > 1) v += 0.9 * best(t, d - 1).v;
      else { const n = far(t); v += n === Infinity ? -60 : -4 * n; }
      if (!top.m || v > top.v) top = { v, m, o };
    }
    return top;
  };
  const { m, o } = best(real, 4);
  if (!m) return null;
  const r = canvas.getBoundingClientRect(), c = center(m.x, m.y);
  return { at: { x: r.left + c.x * (r.width / W), y: r.top + c.y * (r.height / H) }, exit: o.exit, took: o.took > 0 };
};
/** the room's answer to its puzzle, each end a point on its canvas (cellFromXY backwards). ⚠ G, uci, canvas, BX, BY, TILE, W, H are
 *  pjcc_fork.html's own: renamed there, this breaks */
const answer = () => {
  const u = uci(G.p.line[G.step][0]), r = canvas.getBoundingClientRect(), w = G.orient === 'w';
  const at = (x, y) => ({ x: r.left + (BX + ((w ? x : 7 - x) + 0.5) * TILE) * (r.width / W), y: r.top + (BY + ((w ? y : 7 - y) + 0.5) * TILE) * (r.height / H) });
  return { a: at(u.fx, u.fy), b: at(u.tx, u.ty), step: G.step };
};
/** Princess's next step in Princess Dungeon, null while the room moves: three steps looked ahead, the room answering each as its
 *  enemyTurn() does (a piece takes her if it can, else closes in); a step that ANY of the room's coin-flip ties could punish is out.
 *  Captures +60, the stairs sooner the better. ⚠ The game is a closure: its rules are copied here, its state read off __dgTest,
 *  and gait = her relics (diag/orth range, the knight's leap), kept by the take */
const dungeonMove = (gait) => {
  const st = window.__dgTest && window.__dgTest.state();
  if (!st || st.mode !== 'play' || st.busy) return null;
  const N = 7, on = (r, c) => r >= 0 && r < N && c >= 0 && c < N;
  const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]], ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]], K8 = DIAG.concat(ORTH);
  const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const at = (L, r, c) => L.find((e) => e.r === r && e.c === c);
  // attacksOf: a pawn takes downward; she never blocks a ray
  const attacks = (L, e) => {
    const out = [];
    if (e.t === 'P') out.push([e.r + 1, e.c - 1], [e.r + 1, e.c + 1]);
    else if (e.t === 'N' || e.t === 'K') (e.t === 'N' ? KN : K8).forEach(([a, b]) => out.push([e.r + a, e.c + b]));
    else (e.t === 'B' ? DIAG : e.t === 'R' ? ORTH : K8).forEach(([a, b]) => {
      for (let r = e.r + a, c = e.c + b; on(r, c); r += a, c += b) { out.push([r, c]); if (at(L, r, c)) break; }
    });
    return out.filter(([r, c]) => on(r, c));
  };
  const reach = (L, h) => {
    const out = [], add = (r, c) => { if (!on(r, c)) return false; out.push([r, c]); return !at(L, r, c); };
    DIAG.forEach(([a, b]) => { for (let s = 1; s <= gait.diag; s++) if (!add(h.r + a * s, h.c + b * s)) break; });
    ORTH.forEach(([a, b]) => { for (let s = 1; s <= gait.orth; s++) if (!add(h.r + a * s, h.c + b * s)) break; });
    if (gait.knight) KN.forEach(([a, b]) => add(h.r + a, h.c + b));
    return out;
  };
  // the room's turn with her on h: every way its ties can fall (all = true), else the first
  const replies = (L0, h, all) => {
    let ways = [{ L: L0.map((e) => ({ ...e })), hit: false }];
    for (let i = 0; i < L0.length; i++) {
      const next = [];
      for (const w of ways) {
        if (w.hit) { next.push(w); continue; }
        const L = w.L, e = L[i], atk = attacks(L, e);
        const moves = e.t === 'P'
          ? [...(on(e.r + 1, e.c) && !at(L, e.r + 1, e.c) && !(h.r === e.r + 1 && h.c === e.c) ? [[e.r + 1, e.c]] : []), ...atk.filter(([r, c]) => r === h.r && c === h.c)]
          : atk.filter(([r, c]) => !at(L, r, c) || (r === h.r && c === h.c));
        if (!moves.length) { next.push(w); continue; }
        if (moves.some(([r, c]) => r === h.r && c === h.c)) { next.push({ L, hit: true }); continue; }
        const d = (m) => Math.max(Math.abs(m[0] - h.r), Math.abs(m[1] - h.c)), bd = Math.min(...moves.map(d));
        for (const m of (all ? moves.filter((x) => d(x) === bd) : [moves.find((x) => d(x) === bd)])) {
          const L2 = L.map((x) => ({ ...x }));
          L2[i].r = m[0]; L2[i].c = m[1];
          next.push({ L: L2, hit: false });
        }
      }
      ways = next.slice(0, 200);
    }
    return ways;
  };
  const step = (s, m, all) => {
    const h = m ? { r: m[0], c: m[1] } : s.h, v = m && at(s.L, h.r, h.c), L = v ? s.L.filter((e) => e !== v) : s.L;
    if (h.r === s.x.r && h.c === s.x.c) return { s: { L, h, x: s.x }, took: !!v, exit: true, hit: false };
    const w = replies(L, h, all);
    return { s: { L: w[0].L, h, x: s.x }, took: !!v, exit: false, hit: w.some((x) => x.hit) };
  };
  const best = (s, d, root) => {
    let top = null;
    for (const m of [...reach(s.L, s.h), null]) {   // null = tap herself: wait
      const o = step(s, m, root);
      let v = -1000 * o.hit + 60 * o.took - (m ? 0 : 8);
      if (o.exit) v += 500 + 20 * d;
      else if (!o.hit) v += d > 1 ? 0.95 * best(o.s, d - 1, false).v : -12 * Math.max(Math.abs(o.s.h.r - s.x.r), Math.abs(o.s.h.c - s.x.c));
      if (!top || v > top.v) top = { v, m, o };
    }
    return top;
  };
  const s = { L: st.enemies.map(([t, r, c]) => ({ t, r, c })), h: { r: st.hero[0], c: st.hero[1] }, x: { r: st.exit[0], c: st.exit[1] } };
  const { m, o } = best(s, 3, true);
  const [r, c] = m || st.hero, cv = document.getElementById('cv'), R = cv.getBoundingClientRect();
  const tile = Math.floor(cv.width / N), bx = Math.floor((cv.width - tile * N) / 2), k = R.width / cv.width;
  // HUD_H = 66: the board's top in the canvas
  return { at: { x: R.left + (bx + c * tile + tile / 2) * k, y: R.top + (66 + r * tile + tile / 2) * k }, took: o.took, exit: o.exit, hit: o.hit };
};
/** Tabiya's next book move for the side being trained, as the two points to tap (cellCenter: the tilted 3D board's too), null on
 *  Kedar's turn. sure = the game's own cellFromXY reads both points back as the squares. ⚠ G, anim, canvas, cellCenter, cellFromXY, W
 *  are pjcc_pirc.html's own */
const bookMove = () => {
  if (!G || G.phase !== 'await' || anim) return null;
  const p = G.line.plies[G.idx];
  if (!p || p.color !== G.orient) return null;
  const r = canvas.getBoundingClientRect(), k = r.width / W;
  const pt = (q) => { const c = cellCenter(q.x, q.y); return { x: r.left + c.x * k, y: r.top + c.y * k }; };
  const a = pt(p.from), b = pt(p.to), is = (q, sq) => { const c = cellFromXY(q.x, q.y); return !!c && c.x === sq.x && c.y === sq.y; };
  return { a, b, idx: G.idx, san: p.san, sure: is(a, p.from) && is(b, p.to) };
};
/** the Park Tables' free-account box pointed out, ON the take only: the page dimmed but for "Play a person" down to Send my code, a gold
 *  ring, the words and a bobbing arrow above it, faded in over 0.3 s. ⚠ Driven by rAF: a page moving only by compositor CSS gets ~4
 *  screencast frames a second. ⚠ On <html>, in the page's coordinates: the page does not scroll after */
const spotlight = () => {
  const r = (s) => document.querySelector(s).getBoundingClientRect();
  const g = r('.pt-gate'), h = r('.pt-gate-h'), b = r('#pt-send'), pad = 12, top = h.top + scrollY - pad;
  const el = (css, html) => {
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;pointer-events:none;z-index:2147483000;opacity:0;' + css;
    d.innerHTML = html || '';
    document.documentElement.appendChild(d);
    return d;
  };
  const ring = el(`left:${g.left + scrollX - pad}px;top:${top}px;width:${g.width + 2 * pad}px;height:${b.bottom - h.top + 2 * pad}px;` +
    'box-sizing:border-box;border:3px solid #f5c518;border-radius:18px;' +
    'box-shadow:0 0 0 300vmax rgba(6,5,14,.7),0 0 26px rgba(245,197,24,.55),inset 0 0 18px rgba(245,197,24,.22)');
  // ⚠ on a plate: over the dimmed page, the page's own text read through the small line (12-28)
  const words = el(`left:${scrollX}px;width:${innerWidth}px;top:${top - 150}px;text-align:center`,
    '<div style="display:inline-block;padding:10px 20px;border-radius:16px;background:rgba(8,7,18,.88);box-shadow:0 0 18px rgba(0,0,0,.6)">' +
    '<div style="font:800 38px/1.05 Poppins,sans-serif;color:#f5c518">SIGN UP FREE</div>' +
    '<div style="font:600 17px/1.3 Inter,sans-serif;color:#f4f1ff;margin-top:6px">then tap ♛ Challenge McPuppy</div></div>');
  const arrow = el(`left:${scrollX + innerWidth / 2 - 18}px;top:${top - 52}px;width:36px;height:45px`,
    '<svg width="36" height="45" viewBox="0 0 64 80" style="filter:drop-shadow(0 0 5px rgba(245,197,24,.85))">' +
    '<path d="M24 8H40V38H54L32 66L10 38H24Z" fill="#f5c518" stroke="#1a1a1a" stroke-width="4" stroke-linejoin="round"/></svg>');
  const t0 = performance.now();
  const step = (now) => {
    const t = (now - t0) / 1000;
    ring.style.opacity = words.style.opacity = arrow.style.opacity = Math.min(1, t / 0.3);
    arrow.style.top = (top - 52 + 5 * Math.sin(2 * Math.PI * 1.4 * t)) + 'px';
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};
/** the puzzle's own goal asked, ON the take only: "WHITE TO MOVE" over "CAN YOU / WIN THE QUEEN?" on a plate as wide as the room
 *  (left, width), its foot on the room's YOU PLAY badge (bottom), all in the viewport; faded in over 0.3 s, window.__askedOut()
 *  fades it over 0.25 s. ⚠ Solid, that wide and that low, it hides the Bench League bar and the room's top row: see-through or
 *  narrower, their words showed through and beside it, and the Menu button under it (12-29). ⚠ rAF-driven, as spotlight() */
const asked = ({ side, goal, bottom, left, width }) => {
  const bar = document.querySelector('.site-header'), top0 = (bar ? bar.getBoundingClientRect().bottom : 0) + 4;
  const d = document.createElement('div');
  d.style.cssText = `position:absolute;pointer-events:none;z-index:2147483000;opacity:0;left:${scrollX + left}px;width:${width}px;text-align:center`;
  d.innerHTML = '<div style="padding:10px 16px;border-radius:16px;background:#080712;box-shadow:0 0 18px rgba(0,0,0,.6)">' +
    `<div style="font:600 15px/1.2 Inter,sans-serif;letter-spacing:.08em;color:#f4f1ff">${side === 'w' ? 'WHITE' : 'BLACK'} TO MOVE</div>` +
    `<div style="font:800 30px/1.08 Poppins,sans-serif;color:#f5c518;margin-top:4px">CAN YOU<br>${goal.replace(/\.$/, '').toUpperCase()}?</div></div>`;
  document.documentElement.appendChild(d);
  d.style.top = scrollY + Math.max(top0, bottom - d.offsetHeight) + 'px';
  const t0 = performance.now();
  let out = 0;
  window.__askedOut = () => { out = performance.now(); };
  const step = (now) => {
    d.style.opacity = out ? Math.max(0, 1 - (now - out) / 250) : Math.min(1, (now - t0) / 300);
    if (!out || now - out < 300) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};
/** the last of sel pointed out ON the take: the page dimmed but for it, a gold ring, faded in over 0.3 s. spotlight()'s look with no
 *  words: S.words lay those over the cut. ⚠ rAF-driven, as spotlight() */
const ring = (sel) => {
  const r = [...document.querySelectorAll(sel)].pop().getBoundingClientRect(), pad = 8, d = document.createElement('div');
  d.style.cssText = `position:absolute;pointer-events:none;z-index:2147483000;opacity:0;left:${r.left + scrollX - pad}px;top:${r.top + scrollY - pad}px;` +
    `width:${r.width + 2 * pad}px;height:${r.height + 2 * pad}px;box-sizing:border-box;border:3px solid #f5c518;border-radius:14px;` +
    'box-shadow:0 0 0 300vmax rgba(6,5,14,.7),0 0 26px rgba(245,197,24,.55),inset 0 0 18px rgba(245,197,24,.22)';
  document.documentElement.appendChild(d);
  const t0 = performance.now();
  const step = (now) => { d.style.opacity = Math.min(1, (now - t0) / 300); if (now - t0 < 400) requestAnimationFrame(step); };
  requestAnimationFrame(step);
};
/** Solve: the room on its map, Continue, its puzzle played to the end. ask (s): the position holds that long first under asked().
 *  want: a goal the take must get (each visit deals its own puzzle), recorded again with the journey cleared, the fifth kept.
 *  ⚠ G.p's side and goal, canvas, H, #menu-btn and the badge's top (yy = 34) are pjcc_fork.html's own, as answer()'s */
const solve = (name, secs, ask, want) => async (page) => {
  for (let n = 1; ; n++) {
    await page.goto(SITE + '/games/fork-in-the-road/', { waitUntil: 'networkidle2', timeout: 60000 });
    // ⚠ font-display:swap: a weight first used mid-take paints its fallback first
    if (ask) await page.evaluate(() => Promise.all([document.fonts.load('800 30px Poppins'), document.fonts.load('600 15px Inter')]));
    await sleep(2000);
    const fr = page.frames().find((f) => f.url().includes('pjcc_fork'));
    const box = await page.evaluate(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; });
    const tap = (p) => page.touchscreen.tap(box.x + p.x, box.y + p.y);
    const phase = () => fr.evaluate(() => (G ? G.phase : ''));
    let goal = '';
    await record(page, secs, name, async (mark) => {
      await sleep(1000);
      await tap(await fr.evaluate(() => { const r = document.getElementById('journey-btn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
      mark('go');
      await sleep(650);
      for (let k = 0; k < 6; k++) {
        let ph = '';
        for (let w = 0; w < 120 && !['await', 'done'].includes(ph = await phase()); w++) await sleep(25);
        if (ph === 'done') return mark('solved');
        if (ph !== 'await') throw new Error(`${name}: the room is "${ph}", not a puzzle`);
        if (!k) {
          // the badge's top, or the Menu button's foot where a phone's fixed-px button reaches lower
          const q = await fr.evaluate(() => { const r = canvas.getBoundingClientRect(), mb = document.getElementById('menu-btn').getBoundingClientRect();
            return { side: G.p.side, goal: G.p.goal, bottom: Math.max(r.top + 34 * (r.height / H) - 2, mb.bottom + 2) }; });
          goal = q.goal;
          if (ask) {
            await page.evaluate(asked, { side: q.side, goal: q.goal, bottom: box.y + q.bottom, left: box.x, width: box.w });
            mark('ask');
            await sleep(ask * 1000);
            await page.evaluate(() => window.__askedOut());
          }
        }
        const m = await fr.evaluate(answer);
        await tap(m.a);
        await sleep(350);
        await tap(m.b);
        for (let w = 0; w < 80 && (await fr.evaluate((s) => G.step === s && G.phase === 'await', m.step)); w++) await sleep(25);
      }
      throw new Error(`${name}: not solved in six moves`);
    });
    if (!want || want.test(goal) || n === 5) return;
    console.log(`  ${name}: "${goal}" asked: recorded again`);
    await page.evaluate(() => localStorage.clear());
  }
};

const TAKE = {
  home: scrolled('home', '/', 60, 1.5, 3000),
  altar: scrolled('altar', '/the-gambit/', 160, 2.0, 2500),
  mcpuppy: scrolled('mcpuppy', '/projects/', 70, 1.5, 2500),
  'mcpuppy-long': scrolled('mcpuppy-long', '/projects/', 70, 3.0, 2500, 4),
  /** the blog's first post (the list's last) under ring(). ⚠ pjcc-reveal.js fades a row in only above 88% of the screen: the list's
   *  end goes to 62% and the fades are waited out */
  async 'blog-first'(page) {
    await page.goto(SITE + '/blog/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(2500);
    const y = await page.evaluate(() => Math.round([...document.querySelectorAll('.ep-list a.ep-card')].pop().getBoundingClientRect().top + scrollY - innerHeight * 0.62));
    await page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), y);
    await sleep(2000);
    if (!/^Ep\. 1 /.test(await page.evaluate(() => [...document.querySelectorAll('.ep-list a.ep-card .ep-title')].pop().textContent.trim())))
      throw new Error("blog-first: the list's last post is not Ep. 1");
    // its dim is whole by frame 14: the cut starts at 18
    await record(page, 5, 'blog-first', async () => { await sleep(150); await page.evaluate(ring, '.ep-list a.ep-card'); });
  },
  'snow-arcade': held('snow-arcade', '/games/'),
  'snow-mcpuppy': held('snow-mcpuppy', '/projects/'),
  'snow-altar': held('snow-altar', '/the-gambit/'),
  'snow-watch': held('snow-watch', '/watch/'),
  /** Watch: his shelves, down until the last (More Videos: his newest Shorts) is whole. ⚠ A poster loads as it nears the screen:
   *  one trip down and back first, or they pop in mid-glide */
  async watch(page) {
    await page.goto(SITE + '/watch/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(1500);
    const by = await page.evaluate(() => Math.max(0, [...document.querySelectorAll('.vid-series')].pop().getBoundingClientRect().bottom - innerHeight + 24));
    await page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), by);
    await sleep(1500);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await sleep(1200);
    await record(page, 3, 'watch', async () => { await sleep(200); await glide(page, by, 1.6); });
  },
  /** Play Chess: Garrett's table, White, Bullet 1+0 */
  async tables(page) {
    await sitDown(page);
    await record(page, 14, 'tables', async (mark) => {
      await watchTakes(page);
      const end = Date.now() + 12000;
      await sleep(500);
      await play(page, () => Date.now() >= end, mark);
      for (const t of await page.evaluate(() => window.__took)) mark('take', t);
    });
  },
  /** the same table in its middlegame (his 12-26: "park tables mid-game"): ten of my moves off camera, the next filmed */
  async 'tables-mid'(page) {
    await sitDown(page);
    if ((await play(page, (n) => n >= 10)) < 10) throw new Error('tables-mid: the game was over before its middlegame');
    await record(page, 7, 'tables-mid', async (mark) => {
      await watchTakes(page);
      const end = Date.now() + 6500;
      await play(page, () => Date.now() >= end, mark);
      for (const t of await page.evaluate(() => window.__took)) mark('take', t);
    });
  },
  /** the Park Tables signed out (his 12-28: "show the spot where you can sign up"): its title, down past the bench, the free-account box
   *  pointed out by spotlight(). ⚠ Signed in, the page draws the lobby instead: each take's fresh context is signed out */
  async signup(page) {
    await page.goto(SITE + '/games/park-tables/', { waitUntil: 'networkidle2', timeout: 60000 });
    for (let i = 0; i < 60 && !(await page.$('#pt-email')); i++) await sleep(250);
    if (!(await page.$('#pt-email'))) throw new Error('signup: the Park Tables drew no sign-up box');
    // ⚠ font-display:swap: a weight first used mid-take paints its fallback first
    await page.evaluate(() => Promise.all([document.fonts.load('800 38px Poppins'), document.fonts.load('600 17px Inter')]));
    await sleep(2500);
    const by = await page.evaluate(() => Math.round(document.querySelector('.pt-gate').getBoundingClientRect().top + scrollY - 250));
    await record(page, 4.8, 'signup', async (mark) => {
      await sleep(700);
      await glide(page, by, 1.2);
      mark('box');
      await page.evaluate(spotlight);
    });
  },
  /** Sand Mine Depths (his 12-26): its title screen, DESCEND, then Princess played by minerMove(). ⚠ The cut needs her third
   *  exit, and two captures before it or the points never show (one take cleared three floors in 9 s taking almost nothing): a take
   *  short of either is recorded again, the site's memory of the run cleared first (its title screen shows a best) */
  async sandmine(page) {
    for (let n = 1; ; n++) {
      await page.goto(SITE + '/games/sand-mine-depths/', { waitUntil: 'networkidle2', timeout: 60000 });
      await sleep(2500);
      const fr = page.frames().find((f) => f.url().includes('pjcc_sandmine'));
      const box = await page.evaluate(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return { x: r.x, y: r.y }; });
      const tap = (p) => page.touchscreen.tap(box.x + p.x, box.y + p.y);
      let exits = 0, took = 0;
      await record(page, 15, 'sandmine', async (mark) => {
        const end = Date.now() + 13200;   // her last tap by 13.5 s: the third exit + 36 frames inside the 15 s
        await sleep(700);
        await tap(await fr.evaluate(() => { const r = document.getElementById('start-btn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
        mark('descend');
        while (Date.now() < end) {
          const m = await fr.evaluate(minerMove);
          if (!m) { await sleep(30); continue; }
          await sleep(200);
          await tap(m.at);
          if (m.took) { mark('take'); if (exits < 3) took++; }
          if (m.exit) { exits++; mark('exit'); }
        }
      });
      if (exits >= 3 && took >= 2) return;
      if (n === 3) throw new Error(`sandmine: three takes, the last ${exits} floors and ${took} captures: the cut needs three and two`);
      console.log(`  sandmine: ${exits} floors, ${took} captures before the third: recorded again`);
      await page.evaluate(() => localStorage.clear());
    }
  },
  /** the blog's index held, then down to its last post. ⚠ A row fades in only once it is above 88% of the screen (pjcc-reveal.js's
   *  rootMargin): the glide stops with the list's end at 85%, or Ep. 1 never shows; at 4 s a third of the screen trailed empty */
  async blog(page) {
    await page.goto(SITE + '/blog/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(2500);
    const by = await page.evaluate(() => Math.max(0, document.querySelector('.ep-list').getBoundingClientRect().bottom + scrollY - innerHeight * 0.85));
    await record(page, 7, 'blog', async () => { await sleep(900); await glide(page, by, 5); });
  },
  /** the blog's newest post (the index's first), top to the end of its card: the site's footer under it stays out */
  async 'blog-post'(page) {
    await page.goto(SITE + '/blog/', { waitUntil: 'networkidle2', timeout: 60000 });
    const post = await page.evaluate(() => document.querySelector('.ep-list a').getAttribute('href'));
    await page.goto(SITE + post, { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(3000);
    const by = await page.evaluate(() => Math.max(0, document.querySelector('article.post').getBoundingClientRect().bottom + scrollY - innerHeight + 24));
    await record(page, 6, 'blog-post', async () => { await sleep(1000); await glide(page, by, 4); });
  },
  /** Siege on Chess City: its title, Play, The Journey Road; an Argus Outpost with Pawn Pickets beside it (Outpost, Pawn Chain), the
   *  wave called early at 2×, one more picket mid-wave, the next wave called as the last foe falls. ⚠ The game is a closure: every
   *  step is a tap, and a wave's end is read off the score (+100 at once; a kill is +10) */
  async siege(page) {
    await page.goto(SITE + '/games/tower-defense/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(2500);
    const fr = page.frames().find((f) => f.url().includes('pjcc_tower_defense'));
    const box = await page.evaluate(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return { x: r.x, y: r.y }; });
    const tap = (p) => page.touchscreen.tap(box.x + p.x, box.y + p.y);
    const mid = (sel) => fr.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, l: r.x, t: r.y }; }, sel);
    const score = () => fr.evaluate(() => +document.getElementById('s-score').textContent || 0);
    await record(page, 15, 'siege', async (mark) => {
      const end = Date.now() + 14500;
      await sleep(900);
      await tap(await mid('#m-play'));
      await sleep(700);
      await tap(await mid('#map-grid .map-card'));
      mark('road');
      await sleep(500);
      // a cell's middle on the 660x396 map of 44 px cells
      const cv = await mid('#cv'), cell = (c, r) => ({ x: cv.l + (c * 44 + 22) * cv.w / 660, y: cv.t + (r * 44 + 22) * cv.h / 396 });
      for (const [kind, c, r] of [['knight', 5, 3], ['pawn', 4, 3], [null, 4, 2]]) {
        if (kind) { await tap(await mid(`#rack [data-kind="${kind}"]`)); await sleep(250); }
        await tap(cell(c, r));
        await sleep(320);
      }
      await tap(await mid('#send-btn'));
      mark('wave');
      await sleep(350);
      await tap(await mid('#speed-btn'));
      await sleep(900);
      await tap(cell(6, 3));
      for (let was = await score(); Date.now() < end; await sleep(60)) {
        const s = await score();
        if (s - was >= 100) { await sleep(250); await tap(await mid('#send-btn')); mark('wave'); }
        was = s;
      }
    });
  },
  /** Tabiya: its library, START REVIEW (the Pirc, its first deck), Kedar's book played, a tap on each of Black's moves */
  async tabiya(page) {
    await page.goto(SITE + '/games/pirc-protocol/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(2500);
    const fr = page.frames().find((f) => f.url().includes('pjcc_pirc'));
    const box = await page.evaluate(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return { x: r.x, y: r.y }; });
    const tap = (p) => page.touchscreen.tap(box.x + p.x, box.y + p.y);
    let missed = 0;
    await record(page, 9, 'tabiya', async (mark) => {
      const end = Date.now() + 8500;
      await sleep(700);
      // ⚠ START REVIEW is below the fold of its own overlay
      await fr.evaluate(() => document.getElementById('review-btn').click());
      mark('review');
      while (Date.now() < end) {
        const m = await fr.evaluate(bookMove);
        if (!m) { await sleep(30); continue; }
        await sleep(350);
        if (m.sure) { await tap(m.a); await sleep(330); await tap(m.b); }
        else { missed++; await fr.evaluate(() => { G.selected = { ...G.line.plies[G.idx].from }; }); await sleep(330); await fr.evaluate(() => { G.selected = null; playerMove(G.line.plies[G.idx]); }); }
        mark('move');
        for (let w = 0; w < 40 && (await fr.evaluate((i) => G && G.idx === i && G.phase === 'await', m.idx)); w++) await sleep(25);
      }
    });
    const bad = await fr.evaluate(() => (G ? G.mistakes : -1));
    if (bad) throw new Error(`tabiya: ${bad} wrong moves on film`);
    if (missed) console.log(`  tabiya: ${missed} moves played without a tap (cellFromXY read another square)`);
  },
  /** Princess Dungeon: its title, Enter, Princess played by dungeonMove() up the first floor, a relic taken, the second floor begun.
   *  ⚠ A take with no capture on the floor, or a hit, is recorded again */
  async dungeon(page) {
    for (let n = 1; ; n++) {
      await page.goto(SITE + '/games/dungeon/', { waitUntil: 'networkidle2', timeout: 60000 });
      await sleep(2500);
      const fr = page.frames().find((f) => f.url().includes('pjcc_princess_dungeon'));
      const box = await page.evaluate(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return { x: r.x, y: r.y }; });
      const tap = (p) => page.touchscreen.tap(box.x + p.x, box.y + p.y);
      const gait = { diag: 1, orth: 1, knight: false };
      let floors = 0, took = 0, hp = 3;
      await record(page, 10, 'dungeon', async (mark) => {
        const end = Date.now() + 9500;
        await sleep(700);
        await tap(await fr.evaluate(() => { const r = document.getElementById('start-btn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
        mark('enter');
        while (Date.now() < end) {
          const st = await fr.evaluate(() => window.__dgTest.state());
          if (typeof st.hp === 'number') hp = Math.min(hp, st.hp);
          if (st.mode === 'over') break;
          if (st.mode === 'relic') {
            await sleep(900);
            // a move relic first: it shows Princess becoming a hybrid piece
            const rl = await fr.evaluate(() => {
              const bs = [...document.querySelectorAll('#relic-list .relic')], nm = (b) => b.querySelector('.rn').textContent;
              const b = ["Knight's Blink", 'Bishop Dash', 'Rook Rush'].map((n) => bs.find((x) => nm(x) === n)).find(Boolean) || bs[0];
              const r = b.getBoundingClientRect();
              return { name: nm(b), x: r.x + r.width / 2, y: r.y + r.height / 2 };
            });
            await tap(rl);
            mark('relic');
            if (rl.name === "Knight's Blink") gait.knight = true;
            if (rl.name === 'Bishop Dash') gait.diag++;
            if (rl.name === 'Rook Rush') gait.orth++;
            await sleep(400);
            continue;
          }
          const m = await fr.evaluate(dungeonMove, gait);
          if (!m) { await sleep(30); continue; }
          await sleep(260);
          await tap(m.at);
          if (m.took && !floors) took++;
          if (m.took) mark('take');
          if (m.exit) { floors++; mark('stairs'); }
          for (let w = 0; w < 30 && !(await fr.evaluate(() => window.__dgTest.state().busy)); w++) await sleep(10);
        }
      });
      if (floors >= 1 && took >= 1 && hp === 3) return;
      if (n === 3) throw new Error(`dungeon: three takes, the last ${floors} floors, ${took} captures on the first, ${3 - hp} hits: the cut needs 1, 1 and 0`);
      console.log(`  dungeon: ${floors} floors, ${took} captures on the first, ${3 - hp} hits: recorded again`);
    }
  },
  puzzles: solve('puzzles', 8, 0),
  // --puzzles: the position held 2.6 s under its question, so a phone can read it and look. The queen or a mate: "CAN YOU WIN
  // MATERIAL?" read flat beside "CAN YOU WIN THE QUEEN?" (12-29). ⚠ \b: "material" starts with "mate"
  'puzzle-ask': solve('puzzle-ask', 12, 2.6, /queen|\bmate\b/i),
  async notation(page) {
    await page.goto(SITE + '/games/notation-run/', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(1500);
    const fr = page.frames().find((f) => f.url().includes('notation_run'));
    await fr.evaluate(() => document.getElementById('intro-screen').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await sleep(400);
    // Pirc ("Princess's opening") at Fast, every call tapped on its beat
    await fr.evaluate(() => { document.querySelector('[data-mode="pirc"]').click(); document.querySelector('[data-diff="hard"]').click(); document.getElementById('start-btn').click(); });
    await fr.evaluate(() => setInterval(() => {
      if (!G || !G.running) return;
      for (const c of G.calls) if (c.status === 'pending' && nowSec() >= c.hitTime - 0.004) resolveAt(c.x, c.y);
    }, 4));
    await sleep(4500);
    await record(page, 5, 'notation');
  },
  async meditate(page) {
    const pickX = await trial(page);
    await pickX();
    await sleep(9000);   // the opening line ("Princess's bed is empty…") gone: its box covers the floor
    await record(page, 6, 'meditate', async () => {
      await sleep(200);
      // he starts at (0, 120) and walks 525 a second; the cushion is at (262, 4) (checker-town rooms/home.gd, core/tuning.tres)
      await hold(page, 'ArrowUp', 221);
      await hold(page, 'ArrowRight', 499);
      await sleep(150);
      await page.keyboard.press('Enter');   // Meditate
    });
  },
  async checker(page) {
    const pickX = await trial(page);
    await record(page, 8, 'checker', async () => {
      await sleep(300);
      await pickX();
      await sleep(2600);
      await hold(page, 'ArrowDown', 900);   // out the door
      await sleep(500);
      await hold(page, 'ArrowLeft', 1800);
    });
  },
  /** his 1.5 in Blender's Edit Mode, turned 40° in a Blender window (tests/blender-editmode.py) on a copy, padded to the phone's
   *  frame in Blender's own bar color. ⚠ The window clamps to 640x1001 */
  async editmode() {
    const dir = path.join(TAKES, 'editmode'), copy = path.join(WORK, 'Checker_1.5.blend');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(LAPTOP, 'Checker_Pieces', 'Checker_1.5.blend'), copy);
    const r = spawnSync(blender(), ['--factory-startup', '--window-geometry', '-1880', '0', '600', '1080', copy, '--python',
      path.join(__dirname, 'blender-editmode.py'), '--', dir, '120', '40', '35', '1.75'], { encoding: 'utf8', timeout: 240000 });
    const said = ((r.stdout || '') + (r.stderr || '')).split('\n').filter((l) => /EDITMODE|Error/.test(l));
    if (!said.some((l) => l.startsWith('EDITMODE_OK'))) throw new Error('editmode: ' + (said.join(' | ') || r.error || 'Blender said nothing'));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(dir, '%05d.png'), '-vf',
      'scale=1080:-2:flags=lanczos,pad=1080:1920:0:(oh-ih)/2:color=0x181818,setsar=1,format=yuv420p', '-c:v', 'libx264', '-crf', '16', dir + '.mp4']);
    console.log('  editmode: ' + said.join(' | '));
  },
  /** Checker Town itself out of a probe copy (the site's trial ends seconds after the door): Player X walks home, one shot a frame at
   *  30 fps (⚠ --write-movie ignores the portrait window), the arrow on the red checker house once the camera stops.
   *  ⛑ his save is checked before and after: the probe's rename is all that keeps it off it */
  async town(page) {
    const dir = path.join(TAKES, 'town'), probe = path.join(GAME, 'tests', 'probes', 'town'), arrow = path.join(WORK, 'arrow.png');
    const ud = (n) => path.join(process.env.APPDATA, 'Godot', 'app_userdata', n), real = path.join(ud('CheckerTown'), 'town.json');
    const mtime = () => (fs.existsSync(real) ? fs.statSync(real).mtimeMs : 0), was = mtime();
    execFileSync('py', [path.join(GAME, 'tests', 'mkprobe.py')], { cwd: GAME, stdio: 'inherit', timeout: 600000 });
    if (!/config\/name="CheckerTownProbe"/.test(fs.readFileSync(path.join(probe, 'project.godot'), 'utf8'))) throw new Error(`${probe} is not renamed: it would write his save`);
    if (fs.existsSync(ud('CheckerTownProbe'))) for (const f of fs.readdirSync(ud('CheckerTownProbe'))) if (/^(town.*|saves)\.json$/.test(f)) fs.rmSync(path.join(ud('CheckerTownProbe'), f));
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    // he walks 525 a second: 14 frames from x 150 reach his door (-91, 440)
    const shots = Array.from({ length: 140 }, (_, i) => (i === 14 ? 'release:ui_left;' : '') + 'shot:t' + String(i).padStart(3, '0'));
    const r = spawnSync(GODOT, ['--path', probe, '--resolution', '594x1056', '--position', '40,0', '--fixed-fps', String(FPS)], { encoding: 'utf8', timeout: 300000,
      env: Object.assign({}, process.env, { FB_SCRIPT: 'told;min:600;day:100;town:square;wait:30;at:150,440;hold:ui_left;' + shots.join(';'), FB_OUT: dir.replace(/\\/g, '/') }) });
    if (mtime() !== was) throw new Error(`⛑ ${real} CHANGED during the probe`);
    const out = (r.stdout || '') + (r.stderr || ''), got = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).length;
    if (/SCRIPT ERROR|Parse Error/.test(out) || got !== shots.length) throw new Error(`town: ${got} of ${shots.length} shots\n` + out.split('\n').filter((l) => /ERROR|Error/.test(l)).slice(0, 8).join('\n'));
    const at = (i) => houseIn(path.join(dir, 't' + String(i).padStart(3, '0') + '.png'));
    const last = at(shots.length - 1);
    let still = shots.length - 1;
    while (still > 0 && Math.abs(at(still - 1).x - last.x) <= 1) still--;
    await page.setContent('<body style="margin:0;background:transparent"><svg width="64" height="80" viewBox="0 0 64 80" style="filter:drop-shadow(0 0 5px rgba(245,197,24,.85))">' +
      '<path d="M24 8H40V38H54L32 66L10 38H24Z" fill="#f5c518" stroke="#1a1a1a" stroke-width="4" stroke-linejoin="round"/></svg></body>');
    await (await page.$('svg')).screenshot({ path: arrow, omitBackground: true });
    // the 594x1056 frames are 1080x1920 at 1080/594; the png is 2.5x its 64x80, the tip 165 px down; 20 px above his rim
    const k = 1080 / 594, x = Math.round(last.x * k - 80), y = Math.round(last.top * k - 20 - 165), t0 = (still / FPS).toFixed(3);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(dir, 't%03d.png'), '-loop', '1', '-framerate', String(FPS), '-i', arrow,
      '-filter_complex', `[0:v]scale=1080:1920:flags=lanczos[t];[1:v]format=rgba,fade=in:st=${t0}:d=0.25:alpha=1[a];` +
      `[t][a]overlay=x=${x}:y='${y}+12*sin(2*PI*1.4*(t-${t0}))':shortest=1,format=yuv420p`, '-c:v', 'libx264', '-crf', '16', dir + '.mp4']);
    console.log(`  town: his house at ${last.x.toFixed(1)},${last.top} of 594x1056, still from frame ${still}: the arrow from ${t0} s`);
  },
};
function blender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const base = 'C:/Program Files/Blender Foundation';
  const v = fs.readdirSync(base).filter((d) => /^Blender \d/.test(d)).sort((a, b) => parseFloat(b.slice(8)) - parseFloat(a.slice(8)))[0];
  return path.join(base, v, 'blender.exe');
}
/** his red checker house in a town frame: the columns and rows with 20 of its red (103,35,42) or more, a tree's baubles fewer */
function houseIn(png) {
  const px = execFileSync('ffmpeg', ['-v', 'error', '-i', png, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 64 << 20 });
  const W = 594, H = px.length / 3 / W, col = new Array(W).fill(0), row = new Array(H).fill(0);
  for (let i = 0; i < W * H; i++) {
    const r = px[3 * i], g = px[3 * i + 1], b = px[3 * i + 2];
    if (r > 80 && r - g > 45 && r - b > 40 && g < 70) { col[i % W]++; row[Math.floor(i / W)]++; }
  }
  const x0 = col.findIndex((n) => n >= 20), x1 = W - 1 - [...col].reverse().findIndex((n) => n >= 20), top = row.findIndex((n) => n >= 20);
  if (x0 < 0 || top < 0) throw new Error(`${png}: no red checker house in it`);
  return { x: (x0 + x1) / 2, top };
}

/** a Short's board, its .mp4 + .png (history.js names them) alone in WORK/<S.board>: none before it renders, nor once its row's saves,
 *  args or pace changed (⚠ else --keep cuts a re-worded hook over the old board's words: made.json holds what it was rendered from) */
const made = (S) => JSON.stringify([S.saves, S.args, S.pace]);
const boardOf = (S) => {
  const dir = path.join(WORK, S.board), f = fs.existsSync(dir) && fs.readdirSync(dir).find((x) => x.endsWith('.mp4')), stamp = path.join(dir, 'made.json');
  return f && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === made(S) ? path.join(dir, f) : null;
};
/** his board under the hook and behind the outro: tests/history.js, its clock pinned by S.pace */
function boardRender(S) {
  const dir = path.join(WORK, S.board), pace = path.join(dir, 'pace.json');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(pace, JSON.stringify(S.pace));
  execFileSync(process.execPath, [path.join(__dirname, 'history.js'), ...S.saves, ...S.args, '--pace', pace],
    { stdio: 'inherit', env: Object.assign({}, process.env, { HISTORY_OUT: dir }) });
  fs.writeFileSync(path.join(dir, 'made.json'), made(S));
}

/** S.words as 1080x1920 PNGs: the hook's two lines (Poppins 600 white over Poppins 800 gold) on a solid plate, laid over the cut by
 *  short(). ⚠ The site's own font files, as data: a fallback face would pass unseen, so a face that did not load throws */
async function plates(S) {
  const dir = path.join(WORK, S.board, 'words'), font = (w) => `@font-face{font-family:P;font-weight:${w};src:url(data:font/woff2;base64,` +
    fs.readFileSync(path.join(__dirname, '..', 'assets', 'fonts', `Poppins-${w}-latin.woff2`)).toString('base64') + ')}';
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: ['--force-device-scale-factor=2.5'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 432, height: 768, deviceScaleFactor: 2.5 });
  const files = [];
  for (const [k, w] of S.words.entries()) {
    await page.setContent(`<style>${font(600)}${font(800)}html,body{margin:0;background:transparent}</style>` +
      `<div style="position:absolute;left:0;right:0;top:${w.top}px;text-align:center"><div style="display:inline-block;max-width:384px;` +
      'padding:12px 20px 14px;border-radius:18px;background:#080712;box-shadow:0 0 22px rgba(0,0,0,.6)">' +
      (w.small ? `<div style="font:600 17px/1.25 P;letter-spacing:.06em;color:#f2e9ff">${w.small}</div>` : '') +
      `<div style="font:800 ${w.size || 38}px/1.1 P;color:#f5c518;margin-top:${w.small ? 6 : 0}px">${w.big.split('|').join('<br>')}</div></div></div>`);
    const ok = await page.evaluate(() => Promise.all(['600 17px P', '800 38px P'].map((f) => document.fonts.load(f)))
      .then((r) => r.every((x) => x.length && x.every((f) => f.status === 'loaded'))));
    if (!ok) throw new Error(`plate ${k}: Poppins did not load`);
    files.push(path.join(dir, k + '.png'));
    await page.screenshot({ path: files[k], omitBackground: true });
  }
  await browser.close();
  return files;
}

/** A Short: the board up to S.cut's a, the site (g ends in [site], its takes inputs 0…B-1; placed = each cut's [first frame, frames] in
 *  it), the board from its b, S.words' plates over their frames → Drafts/<name>.mp4 + .png + .txt and Episode Files/<name>/picture.mp4 */
function short(S, g, ins, enc, B, site, placed, words) {
  const board = boardOf(S), NAME = S.name;
  const [open, back] = S.cut(S.pace).map((x) => Math.round(x * FPS)), bn = frames(board), s = (f) => (f / FPS).toFixed(6);
  const mode = Object.keys(SHORTS).find((k) => SHORTS[k] === S), tmp = path.join(WORK, mode + '.mp4'), planned = open + site + bn - back;
  g += `;[${B}:v]split[b0][b1];[b0]trim=end_frame=${open},setpts=PTS-STARTPTS,format=yuv420p,setsar=1[in];` +
    `[b1]trim=start_frame=${back},setpts=PTS-STARTPTS,format=yuv420p,setsar=1[out];` +
    `[${B}:a]aformat=sample_rates=48000:channel_layouts=stereo,asplit[x][y];[x]atrim=end=${s(open)},asetpts=PTS-STARTPTS[ai];` +
    `[y]atrim=start=${s(back)},asetpts=PTS-STARTPTS[ao];[${B + 1}:a]atrim=end=${s(site)},asetpts=PTS-STARTPTS[as];` +
    '[in][ai][site][as][out][ao]concat=n=3:v=1:a=1[v0][a]';
  // a plate fades in at its first frame and out by its last, 0.25 s each
  const lay = [], at = (j, end) => (j < 0 ? (end ? open : 0) : open + placed[j][0] + (end ? placed[j][1] : 0));
  words.forEach((file, k) => {
    const w = S.words[k], a = (at(w.on[0], false) + (w.lead || 0)) / FPS, b = at(w.on[1], true) / FPS;
    lay.push('-loop', '1', '-framerate', String(FPS), '-t', ((planned + FPS) / FPS).toFixed(3), '-i', file);
    // ⚠ the overlay lags a frame: faded out by b, a plate still showed ~25% on the next take's first frame. Off half a frame before b
    g += `;[${B + 2 + k}:v]format=rgba,fade=in:st=${a.toFixed(4)}:d=0.25:alpha=1,fade=out:st=${(b - 0.25).toFixed(4)}:d=0.25:alpha=1[w${k}];` +
      `[v${k}][w${k}]overlay=0:0:shortest=1:enable='between(t,${a.toFixed(4)},${(b - 0.5 / FPS).toFixed(4)})'[v${k + 1}]`;   // ⚠ shortest: the plate's loop outlasts the cut
  });
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...ins, '-i', board, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', ...lay, '-filter_complex', g,
    '-map', `[v${words.length}]`, '-map', '[a]', ...enc, '-metadata', 'comment=site-trailer --' + mode, tmp]);
  if (frames(tmp) !== planned) throw new Error(`${tmp}: ${frames(tmp)} frames, ${planned} planned`);
  const drafts = path.join(MAKING, 'Drafts'), ep = path.join(MAKING, 'Episode Files', NAME), mp4 = path.join(drafts, NAME + '.mp4');
  for (const d of [drafts, ep]) fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(tmp, mp4);
  fs.copyFileSync(tmp, path.join(ep, 'picture.mp4'));
  fs.copyFileSync(board.replace(/\.mp4$/, '.png'), path.join(drafts, NAME + '.png'));   // its frame 0: the hook over his set
  fs.writeFileSync(path.join(drafts, NAME + '.txt'), ['⚠ DRAFT: the title and description are yours to write.', '', 'TITLE', S.title, '', 'DESCRIPTION',
    ...S.lines(), 'Made by McPuppy Studios · mcpuppystudios.com', ''].join('\r\n'));
  const sheet = path.join(WORK, mode + '-sheet.png');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-vf', "select='not(mod(n,15))',scale=180:320,tile=15x4", '-fps_mode', 'vfr', '-frames:v', '1', sheet]);
  console.log(`${mp4}  ${(planned / FPS).toFixed(1)} s: his board ${s(open)} s, the site ${s(site)} s, the outro ${s(bn - back)} s · ` +
    `picture.mp4 for his voice · every 15th frame: ${sheet}`);
}

(async () => {
  const S = SHORTS[Object.keys(SHORTS).find((k) => opt[k])] || null;
  const list = S ? S.list : CUT;
  const takes = [...new Set(list.map((c) => c[0]))];
  fs.mkdirSync(TAKES, { recursive: true });
  const want = opt.take ? String(opt.take).split(',') : opt.keep ? [] : takes;
  for (const t of want) if (!TAKE[t]) throw new Error(`no take "${t}": ${Object.keys(TAKE).join(', ')}`);
  if (want.length) {
    const exe = findChrome();
    if (!exe) throw new Error('No Chrome found: set CHROME_PATH');
    const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--hide-scrollbars',
      '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--force-device-scale-factor=2.5'] });
    // a first visit each time: nothing one take saves (a Notation Blitz run) reaches the next
    const fresh = async () => {
      const page = await (await browser.createBrowserContext()).newPage();
      // the first-1,000 bar stays down
      await page.evaluateOnNewDocument(() => { try { localStorage.setItem('pjcc.first100k.dismissed.v1', '1'); } catch (e) {} });
      await page.setViewport({ width: 432, height: 768, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true });
      return page;
    };
    for (const name of want) {
      const page = await fresh();
      await TAKE[name](page);
      try { await page.browserContext().close(); } catch (e) {}
    }
    await browser.close();
  }

  if (S && !(boardOf(S) && (opt.keep || opt.take))) boardRender(S);

  const measured = {}, at = {};
  for (const name of new Set(list.flatMap((c) => [c[1], c[2]]).filter((x) => typeof x !== 'number').map((x) => x[0]))) {
    const [take, how, pick] = MARK[name];
    const file = path.join(TAKES, take + '.mp4');
    if (!fs.existsSync(file)) throw new Error(`no ${file}: npm run trailer:site -- --take ${take}`);
    if (!measured[take + how]) measured[take + how] = MEASURE[how](file);
    let f = -1;
    try { f = pick(measured[take + how], MEASURE.log(file)); } catch (e) {}
    if (!(f >= 0)) throw new Error(`${take}: no ${name} in its picture`);
    at[name] = f;
  }
  console.log('  marks: ' + Object.entries(at).map(([k, f]) => `${k} ${f}`).join(' · '));
  const uses = (t) => list.filter((c) => c[0] === t).length;
  let g = '';
  takes.forEach((t, i) => { if (uses(t) > 1) g += `[${i}:v]split=${uses(t)}${list.filter((c) => c[0] === t).map((_, k) => `[${t}${k}]`).join('')};`; });
  const nth = {};
  const span = ([, from, n]) => { const a = typeof from === 'number' ? from : at[from[0]] + from[1]; return [a, typeof n === 'number' ? n : at[n[0]] + n[1] - a]; };
  list.forEach((c, j) => {
    const t = c[0], [a, n] = span(c), k = (nth[t] = (nth[t] ?? -1) + 1);
    if (a < 0) throw new Error(`${t}: its cut starts before the take`);
    g += `${uses(t) > 1 ? `[${t}${k}]` : `[${takes.indexOf(t)}:v]`}trim=start_frame=${a}:end_frame=${a + n},setpts=PTS-STARTPTS,setsar=1[s${j}];`;
  });
  const total = list.reduce((x, c) => x + span(c)[1], 0);
  let o = 0;
  const placed = list.map((c) => { const n = span(c)[1]; o += n; return [o - n, n]; });
  g += list.map((_, j) => `[s${j}]`).join('') + `concat=n=${list.length}:v=1:a=0,fps=${FPS},format=yuv420p,setsar=1[${S ? 'site' : 'v'}]`;
  const ins = takes.flatMap((t) => ['-i', path.join(TAKES, t + '.mp4')]);
  const enc = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-r', String(FPS), '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'];
  if (S) return short(S, g, ins, enc, takes.length, total, placed, S.words ? await plates(S) : []);
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  fs.mkdirSync(OUT, { recursive: true });
  const trailer = path.join(OUT, `site-trailer-${day}.mp4`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...ins, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
    '-filter_complex', g, '-map', '[v]', '-map', `${takes.length}:a`, '-t', (total / FPS).toFixed(4), ...enc, trailer]);
  if (frames(trailer) !== total) throw new Error(`${trailer}: ${frames(trailer)} frames, ${total} planned`);
  const sheet = path.join(WORK, 'trailer-sheet.png');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', trailer, '-vf', "select='not(mod(n,10))',scale=180:320,tile=15x2", '-fps_mode', 'vfr', '-frames:v', '1', sheet]);
  console.log(`${trailer}  ${total / FPS} s · every 10th frame: ${sheet}`);
  if (!opt.into) return;

  const cut = +opt.at, ep = path.join(MAKING, 'Episode Files', opt.into), draft = path.join(MAKING, 'Drafts', opt.into + '.mp4'), board = path.join(ep, 'board.mp4');
  if (!(cut > 0)) throw new Error('--at <frame>: where in the Short the trailer goes');
  if (!fs.existsSync(draft)) throw new Error(`no ${draft}`);
  // ⚠ A SPLICED DRAFT SAYS SO IN ITS TAG: taken for the board, it would get a second trailer
  const tag = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags=comment', '-of', 'csv=p=0', draft], { encoding: 'utf8' }).trim();
  fs.mkdirSync(ep, { recursive: true });
  if (!tag.startsWith('site-trailer')) fs.copyFileSync(draft, board);
  else if (!fs.existsSync(board)) throw new Error(`${draft} has a trailer in it and ${board} is gone: npm run history renders it again`);
  const s = (cut / FPS).toFixed(6), tmp = path.join(WORK, 'spliced.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', board, '-i', trailer, '-filter_complex',
    `[0:v]split[a][b];[a]trim=end_frame=${cut},setpts=PTS-STARTPTS[v0];[b]trim=start_frame=${cut},setpts=PTS-STARTPTS[v2];` +
    `[0:a]aformat=sample_rates=48000:channel_layouts=stereo,asplit[x][y];[x]atrim=end=${s},asetpts=PTS-STARTPTS[a0];[y]atrim=start=${s},asetpts=PTS-STARTPTS[a2];` +
    `[1:v]setpts=PTS-STARTPTS,setsar=1[v1];[1:a]aformat=sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[a1];` +
    '[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[v][o]', '-map', '[v]', '-map', '[o]', '-metadata', `comment=site-trailer ${path.basename(trailer)} at ${cut}`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-r', String(FPS), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp]);
  const planned = frames(board) + total;
  if (frames(tmp) !== planned) throw new Error(`the splice is ${frames(tmp)} frames, ${planned} planned`);
  fs.copyFileSync(tmp, draft);
  fs.copyFileSync(tmp, path.join(ep, 'picture.mp4'));
  console.log(`${draft}  ${(planned / FPS).toFixed(1)} s, the trailer at ${(cut / FPS).toFixed(2)} s · picture.mp4 for his voice-over`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
