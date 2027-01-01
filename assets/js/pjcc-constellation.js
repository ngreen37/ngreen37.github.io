/* The cast map on /constellation/. ⚑ #60 (12-31): drawn 800×480, it came out 188px wide on a 320 phone, its circles
   8–15px, its names 3px, Maxwell and Argus 10px apart. Up to 760px wide it is redrawn TALL: each node at its
   data-tall, in a 240×340 frame the stylesheet has already shaped the box to (_pjcc-06-world.scss), so nothing under
   the map moves when this runs. ⚠ Each node's first circle is the finger's target: 32 units is 44px at either map's
   smallest size, and no two nodes may sit nearer than 64. tests/mobile.check.js part 7 taps every one. */
(function () {
  var svg = document.querySelector('.constellation-svg');
  if (!svg) return;
  var WIDE = [800, 480], TALL = [240, 340];
  var mq = window.matchMedia('(max-width: 760px)');
  var groups = [].slice.call(svg.querySelectorAll('.const-node-group'));
  var home = {}, tallAt = {};
  groups.forEach(function (g) {
    var c = g.querySelector('circle'), ch = g.getAttribute('data-char');
    home[ch] = [+c.getAttribute('cx'), +c.getAttribute('cy')];
    tallAt[ch] = g.getAttribute('data-tall').split(',').map(Number);
  });
  var edges = [].slice.call(svg.querySelectorAll('.const-edge'));
  var stars = [].slice.call(svg.querySelectorAll('.const-star')).map(function (c) {
    return [c, +c.getAttribute('cx'), +c.getAttribute('cy')];
  });
  var bg = svg.querySelector('.const-bg');

  function draw() {
    var tall = mq.matches, f = tall ? TALL : WIDE, at = tall ? tallAt : home;
    svg.setAttribute('viewBox', '0 0 ' + f[0] + ' ' + f[1]);
    bg.setAttribute('width', f[0]);
    bg.setAttribute('height', f[1]);
    groups.forEach(function (g) {
      var ch = g.getAttribute('data-char'), p = at[ch], h = home[ch];
      if (tall) g.setAttribute('transform', 'translate(' + (p[0] - h[0]) + ' ' + (p[1] - h[1]) + ')');
      else g.removeAttribute('transform');
    });
    edges.forEach(function (e) {
      var a = at[e.getAttribute('data-a')], b = at[e.getAttribute('data-b')];
      e.setAttribute('x1', a[0]); e.setAttribute('y1', a[1]);
      e.setAttribute('x2', b[0]); e.setAttribute('y2', b[1]);
    });
    stars.forEach(function (s) {
      s[0].setAttribute('cx', s[1] * f[0] / WIDE[0]);
      s[0].setAttribute('cy', s[2] * f[1] / WIDE[1]);
    });
  }
  draw();
  if (mq.addEventListener) mq.addEventListener('change', draw);
  else if (mq.addListener) mq.addListener(draw);

  var tooltip = document.getElementById('const-tooltip');
  var ttName = document.getElementById('tt-name'), ttRole = document.getElementById('tt-role'), ttLink = document.getElementById('tt-link');
  groups.forEach(function (g) {
    g.addEventListener('mouseenter', function () {
      ttName.textContent = g.getAttribute('data-name');
      ttRole.textContent = g.getAttribute('data-role');
      ttLink.href = g.getAttribute('data-url');
      tooltip.classList.add('is-visible');
    });
    g.addEventListener('mouseleave', function () { tooltip.classList.remove('is-visible'); });
    g.addEventListener('click', function () { window.location.href = g.getAttribute('data-url'); });
  });
})();
