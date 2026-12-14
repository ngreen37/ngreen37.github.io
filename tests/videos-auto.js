#!/usr/bin/env node
/* ⭐ HIS 12-07 "let's do number 5": a video he posts reaches chesswild.com's shelves by itself. Windows' Task Scheduler runs
   this hourly ("ChessWild\Videos to the site", windowless through private/tools/hidden.vbs): npm run videos, then a commit of
   ONLY videos.json and the posters, pushed only when nothing of anyone else's is waiting to go out (a push sends every local
   commit). Log: %LOCALAPPDATA%\ChessWild\videos-auto.log
   ⭐ HIS 12-13 "never have to send you numbers": each run also keeps his views by day in private/ (tests/views.js). */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const HOME = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'ChessWild');
const LOG = path.join(HOME, 'videos-auto.log');
const LOCK = path.join(HOME, 'videos-auto.lock');
const MARK = 'New on the video shelves';
const PATHS = ['assets/data/videos.json', 'assets/img/videos'];
const ENV = Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' });   // ⚠ never a sign-in window

function log(s) {
  fs.mkdirSync(HOME, { recursive: true });
  const d = new Date(), pad = (x) => String(x).padStart(2, '0');
  const at = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  const lines = (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean) : []).concat(at + '  ' + s);
  fs.writeFileSync(LOG, lines.slice(-400).join('\n') + '\n');
}
function tail(r) {
  return String((r.stderr || '') + (r.stdout || '')).trim().split('\n').slice(-3).join(' / ');
}
function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', env: ENV });
  if (r.status !== 0) throw new Error('git ' + args[0] + ': ' + tail(r));
  return (r.stdout || '').trim();
}
function videos() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, PATHS[0]), 'utf8')).videos;
}
const pending = () => git(['log', '--format=%s', 'origin/main..HEAD']).split('\n').filter(Boolean);

/* The pages build for the pushed commit, as GitHub reports it (pages-deploy-flaky: check live after a push). */
async function deployed(sha) {
  if (!/github\.com[/:]ngreen37\/ngreen37\.github\.io/.test(git(['remote', 'get-url', 'origin']))) return 'no deploy to watch';
  for (let i = 0; i < 24; i++) {
    await new Promise((ok) => setTimeout(ok, 30000));
    try {
      const r = await fetch('https://api.github.com/repos/ngreen37/ngreen37.github.io/actions/runs?head_sha=' + sha, { headers: { 'User-Agent': 'chesswild-shelves' } });
      const run = ((await r.json()).workflow_runs || [])[0];
      if (run && run.status === 'completed') return 'deploy ' + run.conclusion;
    } catch (e) { /* the next look */ }
  }
  return 'deploy not finished after 12 min';
}

async function run() {
  // first, and outside git: a branch or a staged file must not cost him a day's views, nor a failure here the shelves
  try {
    const v = await require('./views').record();
    if (v.pages) log('views: ' + v.feed + ' from the feed, ' + v.pages + ' from their pages');
  } catch (e) { log('views FAILED: ' + e.message); }
  if (git(['branch', '--show-current']) !== 'main') return log('skipped: the site is not on main');
  if (git(['diff', '--cached', '--name-only'])) return log('skipped: something is staged (a session at work)');
  git(['fetch', '-q', 'origin', 'main']);
  if (git(['rev-list', '--count', 'HEAD..origin/main']) !== '0') return log('skipped: behind origin/main');
  if (pending().some((s) => !s.startsWith(MARK))) return log('skipped: other commits are waiting to go out');
  const before = videos().map((v) => v.id);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tests', 'videos.js')], { cwd: ROOT, encoding: 'utf8', timeout: 300000 });
  if (r.status !== 0) return log('FAILED npm run videos: ' + tail(r));
  if (git(['status', '--porcelain', '--', ...PATHS])) {
    const added = videos().filter((v) => !before.includes(v.id)).map((v) => v.label || v.title);
    git(['add', '--', ...PATHS]);
    git(['commit', '-q', '-m', MARK + ': ' + (added.length ? added.join(', ') : 'titles or covers changed'),
      '-m', 'By the hourly shelf update (tests/videos-auto.js).', '-m', 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>']);
    log('committed: ' + (added.join(', ') || 'titles or covers changed'));
  }
  if (!pending().length) return log('checked: nothing new');
  const p = spawnSync('git', ['push', 'origin', 'main'], { cwd: ROOT, encoding: 'utf8', env: ENV, timeout: 3600000 });
  if (p.status !== 0) return log('push FAILED, kept for the next hour: ' + tail(p));
  const sha = git(['rev-parse', 'HEAD']);
  log('pushed ' + sha.slice(0, 7) + ', ' + await deployed(sha));
}

if (require.main === module) {
  // one at a time: a push runs the gates for minutes
  if (fs.existsSync(LOCK) && Date.now() - fs.statSync(LOCK).mtimeMs < 2 * 3600000) process.exit(0);
  fs.mkdirSync(HOME, { recursive: true });
  fs.writeFileSync(LOCK, String(process.pid));
  run().catch((e) => log('FAILED: ' + e.message)).finally(() => { fs.rmSync(LOCK, { force: true }); process.exit(0); });
}
module.exports = { MARK, PATHS };
