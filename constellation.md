---
layout: page
title: Character Constellation
permalink: /constellation/
---

<div class="constellation-page">
  <div class="constellation-header">
    <div class="constellation-eyebrow">P&JCC — Cast Map</div>
    <p class="constellation-sub">Hover any character to see their connections. Click to visit their page.</p>
  </div>

  <div class="constellation-wrap">
    <svg class="constellation-svg" viewBox="0 0 800 480" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="bg-grad" cx="50%" cy="50%" r="60%">
          <stop offset="0%"   stop-color="rgba(30,12,65,0.7)"/>
          <stop offset="100%" stop-color="rgba(2,0,10,0)"/>
        </radialGradient>
        <filter id="node-glow">
          <feGaussianBlur stdDeviation="3" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>

      <!-- Background glow -->
      <rect class="const-bg" width="800" height="480" fill="url(#bg-grad)"/>

      <!-- Star dots -->
      <circle class="const-star" cx="60"  cy="40"  r="0.8" fill="rgba(255,255,255,0.3)"/>
      <circle class="const-star" cx="180" cy="20"  r="0.6" fill="rgba(255,255,255,0.25)"/>
      <circle class="const-star" cx="340" cy="55"  r="1"   fill="rgba(255,255,255,0.35)"/>
      <circle class="const-star" cx="520" cy="30"  r="0.7" fill="rgba(255,255,255,0.28)"/>
      <circle class="const-star" cx="700" cy="60"  r="0.9" fill="rgba(255,255,255,0.32)"/>
      <circle class="const-star" cx="760" cy="140" r="0.6" fill="rgba(255,255,255,0.2)"/>
      <circle class="const-star" cx="740" cy="400" r="0.8" fill="rgba(255,255,255,0.25)"/>
      <circle class="const-star" cx="100" cy="420" r="0.7" fill="rgba(255,255,255,0.28)"/>
      <circle class="const-star" cx="30"  cy="300" r="0.6" fill="rgba(255,255,255,0.22)"/>
      <circle class="const-star" cx="420" cy="450" r="0.8" fill="rgba(255,255,255,0.3)"/>

      <!-- ── EDGES ── drawn for the wide map; pjcc-constellation.js redraws each from its data-a and data-b -->
      <!-- Princess ↔ Narrator: tight bond (gold solid) -->
      <line class="const-edge const-edge--bond"      data-a="princess" data-b="narrator" x1="400" y1="220" x2="400" y2="100"/>
      <!-- Princess ↔ Argus: companion -->
      <line class="const-edge const-edge--companion" data-a="princess" data-b="argus" x1="400" y1="220" x2="240" y2="340"/>
      <!-- Princess ↔ Milo: companion -->
      <line class="const-edge const-edge--companion" data-a="princess" data-b="crockett" x1="400" y1="220" x2="560" y2="340"/>
      <!-- Narrator ↔ Kedar, his father: family (distant) -->
      <line class="const-edge const-edge--family"    data-a="narrator" data-b="father" x1="400" y1="100" x2="180" y2="180"/>
      <!-- Narrator ↔ Maxwell, his best friend: strained -->
      <line class="const-edge const-edge--strained"  data-a="narrator" data-b="maxwell" x1="400" y1="100" x2="160" y2="340"/>
      <!-- Argus ↔ Milo: companions -->
      <line class="const-edge const-edge--companion" data-a="argus" data-b="crockett" x1="240" y1="340" x2="560" y2="340"/>

      <!-- ── NODES ── each drawn at its spot on the wide map; data-tall is its spot on the tall one.
           ⚠ The first circle is the finger's target (pjcc-constellation.js): 64 units apart or more. -->
      <!-- Princess (center, main) -->
      <g class="const-node-group" data-char="princess" data-name="Princess" data-role="Main Character" data-url="/characters/princess/" data-tall="120,168">
        <circle cx="400" cy="220" r="32" fill="none" pointer-events="all"/>
        <circle cx="400" cy="220" r="32" fill="rgba(245,197,24,0.08)" stroke="rgba(245,197,24,0.15)" stroke-width="1" class="const-node-ring"/>
        <circle cx="400" cy="220" r="22" fill="rgba(245,197,24,0.18)" stroke="rgba(245,197,24,0.7)" stroke-width="2" filter="url(#node-glow)"/>
        <text x="400" y="225" text-anchor="middle" font-size="16" fill="rgba(245,197,24,0.9)" pointer-events="none">♞</text>
        <text class="const-label" x="400" y="256" text-anchor="middle" font-family="'Poppins',sans-serif" font-size="10" font-weight="700" fill="rgba(245,197,24,0.75)" pointer-events="none">Princess</text>
      </g>

      <!-- Narrator (top center, main) -->
      <g class="const-node-group" data-char="narrator" data-name="Player X" data-role="Main Character" data-url="/characters/narrator/" data-tall="120,44">
        <circle cx="400" cy="100" r="32" fill="none" pointer-events="all"/>
        <circle cx="400" cy="100" r="28" fill="rgba(196,181,253,0.07)" stroke="rgba(196,181,253,0.12)" stroke-width="1" class="const-node-ring"/>
        <circle cx="400" cy="100" r="19" fill="rgba(196,181,253,0.16)" stroke="rgba(196,181,253,0.65)" stroke-width="2" filter="url(#node-glow)"/>
        <text x="400" y="105" text-anchor="middle" font-size="14" fill="rgba(196,181,253,0.85)" pointer-events="none">♟</text>
        <text class="const-label" x="400" y="132" text-anchor="middle" font-family="'Poppins',sans-serif" font-size="10" font-weight="700" fill="rgba(196,181,253,0.65)" pointer-events="none">Narrator</text>
      </g>

      <!-- Kedar, Player X's father (upper left) -->
      <g class="const-node-group" data-char="father" data-name="Kedar" data-role="Family" data-url="/characters/father/" data-tall="40,110">
        <circle cx="180" cy="180" r="32" fill="none" pointer-events="all"/>
        <circle cx="180" cy="180" r="20" fill="rgba(100,200,100,0.06)" stroke="rgba(100,200,100,0.1)" stroke-width="1" class="const-node-ring"/>
        <circle cx="180" cy="180" r="14" fill="rgba(100,200,100,0.12)" stroke="rgba(100,200,100,0.45)" stroke-width="1.5" filter="url(#node-glow)"/>
        <text x="180" y="185" text-anchor="middle" font-size="11" fill="rgba(100,200,100,0.75)" pointer-events="none">♜</text>
        <text class="const-label" x="180" y="207" text-anchor="middle" font-family="'Poppins',sans-serif" font-size="10" font-weight="700" fill="rgba(100,200,100,0.55)" pointer-events="none">Kedar</text>
      </g>

      <!-- Maxwell (lower left) -->
      <g class="const-node-group" data-char="maxwell" data-name="Maxwell" data-role="Side Character" data-url="/characters/maxwell/" data-tall="40,232">
        <circle cx="160" cy="340" r="32" fill="none" pointer-events="all"/>
        <circle cx="160" cy="340" r="20" fill="rgba(180,100,30,0.06)" stroke="rgba(180,100,30,0.1)" stroke-width="1" class="const-node-ring"/>
        <circle cx="160" cy="340" r="14" fill="rgba(180,100,30,0.12)" stroke="rgba(180,100,30,0.45)" stroke-width="1.5" filter="url(#node-glow)"/>
        <text x="160" y="345" text-anchor="middle" font-size="11" fill="rgba(180,100,30,0.75)" pointer-events="none">♝</text>
        <text class="const-label" x="160" y="367" text-anchor="middle" font-family="'Poppins',sans-serif" font-size="10" font-weight="700" fill="rgba(180,100,30,0.55)" pointer-events="none">Maxwell</text>
      </g>

      <!-- Argus (lower left) -->
      <g class="const-node-group" data-char="argus" data-name="Argus" data-role="Companion" data-url="/characters/argus/" data-tall="72,292">
        <circle cx="240" cy="340" r="32" fill="none" pointer-events="all"/>
        <circle cx="240" cy="340" r="18" fill="rgba(196,181,253,0.06)" stroke="rgba(196,181,253,0.1)" stroke-width="1" class="const-node-ring"/>
        <circle cx="240" cy="340" r="13" fill="rgba(196,181,253,0.12)" stroke="rgba(196,181,253,0.42)" stroke-width="1.5" filter="url(#node-glow)"/>
        <text x="240" y="345" text-anchor="middle" font-size="11" fill="rgba(196,181,253,0.72)" pointer-events="none">♞</text>
        <text class="const-label" x="240" y="367" text-anchor="middle" font-family="'Poppins',sans-serif" font-size="10" font-weight="700" fill="rgba(196,181,253,0.52)" pointer-events="none">Argus</text>
      </g>

      <!-- Milo (lower right) -->
      <g class="const-node-group" data-char="crockett" data-name="Milo" data-role="Side Character · the dog" data-url="/characters/crockett/" data-tall="168,292">
        <circle cx="560" cy="340" r="32" fill="none" pointer-events="all"/>
        <circle cx="560" cy="340" r="18" fill="rgba(196,181,253,0.06)" stroke="rgba(196,181,253,0.1)" stroke-width="1" class="const-node-ring"/>
        <circle cx="560" cy="340" r="13" fill="rgba(196,181,253,0.12)" stroke="rgba(196,181,253,0.42)" stroke-width="1.5" filter="url(#node-glow)"/>
        <text x="560" y="345" text-anchor="middle" font-size="11" fill="rgba(196,181,253,0.72)" pointer-events="none">♞</text>
        <text class="const-label" x="560" y="367" text-anchor="middle" font-family="'Poppins',sans-serif" font-size="10" font-weight="700" fill="rgba(196,181,253,0.52)" pointer-events="none">Milo</text>
      </g>
    </svg>

    <!-- Hover tooltip -->
    <div class="constellation-tooltip" id="const-tooltip">
      <div class="tooltip-name" id="tt-name"></div>
      <div class="tooltip-role" id="tt-role"></div>
      <a class="tooltip-link" id="tt-link" href="#">Visit Page →</a>
    </div>
  </div>

  <div class="constellation-legend">
    <div class="constellation-legend-item">
      <div class="legend-line" style="background:rgba(245,197,24,0.6);"></div>Bond
    </div>
    <div class="constellation-legend-item">
      <div class="legend-line" style="background:rgba(196,181,253,0.4);border-top:2px dashed rgba(196,181,253,0.4);height:0;"></div>Companion
    </div>
    <div class="constellation-legend-item">
      <div class="legend-line" style="background:rgba(100,200,100,0.4);border-top:2px dashed rgba(100,200,100,0.4);height:0;"></div>Family
    </div>
    <div class="constellation-legend-item">
      <div class="legend-line" style="background:rgba(180,100,30,0.4);border-top:2px dashed rgba(180,100,30,0.4);height:0;"></div>Strained
    </div>
  </div>
</div>

<script src="{{ '/assets/js/pjcc-constellation.js' | relative_url }}" defer></script>
