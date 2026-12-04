---
layout: page
title: Watch
permalink: /watch/
description: Every ChessWild video in one place, newest first, with Garrett, Jacob and Dominic in the booth.
# ⭐ His 12-03 pick #2: every video, newest first. The shelves are assets/data/videos.json (npm run videos).
body_class: theme-hall
---
<div class="wc">
<p class="wc-quiet watch-lede">Every ChessWild video, newest first. Tap one to play it here, or find them all on <a href="https://youtube.com/@ChessWild_Official" rel="noopener">YouTube</a>.</p>
<div data-video-shelves></div>
</div>
<script src="{{ '/assets/js/pjcc-video.js' | relative_url }}" data-src="{{ '/assets/data/videos.json' | relative_url }}"></script>
