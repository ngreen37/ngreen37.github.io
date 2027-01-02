/* pjcc-chess-ai-worker.js — the negamax (pjcc-chess-ai.js) on its own thread, for pjcc-gauntlet-engine.js: it posts
   { id, S, persona } and gets { id, mv } back (mv null when there is none). */
importScripts('pjcc-chess.js', 'pjcc-chess-ai.js');
onmessage = function (e) {
  var d = e.data || {}, mv = null;
  try { mv = self.PJCCChessAI.bestMove(d.S, d.persona); } catch (err) { mv = null; }
  postMessage({ id: d.id, mv: mv });
};
