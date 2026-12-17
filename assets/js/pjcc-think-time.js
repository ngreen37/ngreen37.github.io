/*! pjcc-think-time.js — what a move costs a person's clock, and how long you watch them think (2026-12-17).
 *
 *  ⭐ His 12-17: "random think-times where the opponent pauses three seconds, but the clock moves 5 or 10 or 20 or
 *  30 seconds or anywhere in between. During time pressure, have them act accordingly. As natural as possible."
 *  Fitted on 1.2 million rated Lichess games of 2026-11 (CC0) at every clock the Park Tables and the town offer.
 *  ⚠ NUMBER FOR NUMBER WITH THE TOWN'S games/chess/table_pace.gd: `test:town` holds each one.
 *
 *  window.PJCCThinkTime:
 *    spend(clock, n, kind, men, deep, pace, z) -> ms   clock {base, inc, left} in ms; n their move number; kind
 *                                                     'forced' | 'recapture' | 'book' | ''; men the pieces on the
 *                                                     board; deep the longer think; pace theirs, ms; z from z()
 *    pause(ms) -> seconds                             how long you watch them think for that spend
 *    z()                                              a standard normal draw, within 2.5 either way
 */
(function (root) {
  'use strict';
  var PEAK_S = 7.05, PEAK_INC = 90, PEAK_EXP = 0.6;   // a middlegame move at 5+0, s, times ((base + 90 inc) / 300 s)^0.6
  var RAMP = [0.1, 0.065, 0.3];                       // ×(0.1 + 0.065 n) by their move number, from 0.3 up to all of it
  var ENDGAME_MEN = 12, ENDGAME = 0.65;
  var STYLE = [0.25, 0.8, 1.2];                       // ×(pace / 1 s)^0.25, from 0.8 to 1.2
  var PRESS = [0.45, 0.62, 0.45];                     // ⭐ under time at most 0.45 inc + 0.62 left^0.45 s on average
  var KIND = { forced: 0.25, recapture: 0.45, book: 0.6 };
  var DEEP = 1.5;                                     // his 08-20: "only one good move available, or they are losing badly"
  var SPREAD = 0.9;                                   // lognormal
  var CAP = [60, 0.18, 0.9, 0.6, 20];                 // ⛑ never flags: 60 s, 0.18 left + 0.9 inc, 0.6 left, and with no
                                                      // increment a twentieth of what is left (1+0 flagged without it)
  var FLOOR = [0.1, 0.2, 0.5];                        // at least 0.1 left, from 0.2 s to 0.5 s, under the cap
  var PAUSE = [1.2, 3.0, 3.0];                        // the real wait: all of it up to 1.2 s, then easing to 3 s

  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

  function spend(clock, n, kind, men, deep, pace, z) {
    var base = (+clock.base || 0) / 1000, inc = (+clock.inc || 0) / 1000, left = Math.max(0, (+clock.left || 0) / 1000);
    var mean = PEAK_S * Math.pow((base + PEAK_INC * inc) / 300, PEAK_EXP) * clamp(RAMP[0] + RAMP[1] * n, RAMP[2], 1) *
      (men <= ENDGAME_MEN ? ENDGAME : 1) * clamp(Math.pow(pace / 1000, STYLE[0]), STYLE[1], STYLE[2]);
    mean = Math.min(mean, PRESS[0] * inc + PRESS[1] * Math.pow(left, PRESS[2])) * (KIND[kind] || (deep ? DEEP : 1));
    var cap = Math.min(CAP[0], Math.min(CAP[1] * left + CAP[2] * inc, CAP[3] * left));
    if (inc <= 0) cap = Math.min(cap, left / CAP[4]);
    var s = mean * Math.exp(SPREAD * z - SPREAD * SPREAD / 2);
    return Math.round(clamp(s, Math.min(cap, clamp(FLOOR[0] * left, FLOOR[1], FLOOR[2])), cap) * 1000);
  }

  function pause(ms) {
    var s = ms / 1000;
    if (s <= PAUSE[0]) return s;
    return PAUSE[0] + (PAUSE[1] - PAUSE[0]) * (1 - Math.exp(-(s - PAUSE[0]) / PAUSE[2]));
  }

  function z() {
    var u = 1 - Math.random(), v = Math.random();
    return clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v), -2.5, 2.5);
  }

  root.PJCCThinkTime = { spend: spend, pause: pause, z: z };
  if (typeof module === 'object' && module.exports) module.exports = root.PJCCThinkTime;
})(typeof window !== 'undefined' ? window : this);
