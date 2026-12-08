/* Momentum Blocker — blocked page behavior: site name, starfield, quotes,
   back button, and the 10-second breather. */
(function () {
  'use strict';

  /* 1. Which site got blocked? The redirect rule puts it in ?site= */
  var site = 'this site';
  try {
    var q = new URLSearchParams(location.search);
    var s = (q.get('site') || '').trim();
    if (s) site = s;
  } catch (e) { /* older engines — fall back to the default label */ }
  var siteEl = document.getElementById('siteName');
  if (siteEl) siteEl.textContent = site;

  /* 2. Twinkling starfield (positions/delays randomized per visit). */
  var stars = document.getElementById('stars');
  if (stars) {
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 60; i++) {
      var st = document.createElement('span');
      st.className = 'star';
      st.style.left = (Math.random() * 100).toFixed(2) + '%';
      st.style.top = (Math.random() * 100).toFixed(2) + '%';
      st.style.animationDelay = (Math.random() * 3.2).toFixed(2) + 's';
      var size = (Math.random() * 2 + 1).toFixed(1);
      st.style.width = size + 'px';
      st.style.height = size + 'px';
      frag.appendChild(st);
    }
    stars.appendChild(frag);
  }

  /* 3. Rotating pep talks (original lines — written for Momentum). */
  var QUOTES = [
    'You blocked this for a reason. Trust that person.',
    'Past-you knew what present-you needed.',
    'Five minutes of scroll is rarely worth it.',
    'The work you finish today is the freedom you feel tonight.',
    'Boredom is where good ideas start.',
    'This page will still be here later. Your focus might not be.',
    'Small choice now, big difference in an hour.',
    'You are stronger than an autoplay feed.'
  ];
  var quoteEl = document.getElementById('quote');
  if (quoteEl) {
    var qi = Math.floor(Math.random() * QUOTES.length);
    quoteEl.textContent = '\u201C' + QUOTES[qi] + '\u201D';
    if (QUOTES.length > 1) {
      setInterval(function () {
        quoteEl.classList.add('fading');
        setTimeout(function () {
          qi = (qi + 1) % QUOTES.length;
          quoteEl.textContent = '\u201C' + QUOTES[qi] + '\u201D';
          quoteEl.classList.remove('fading');
        }, 450);
      }, 6000);
    }
  }

  /* 4. Back to what I was doing (fall back to a fresh tab if no history). */
  var backBtn = document.getElementById('backBtn');
  if (backBtn) {
    backBtn.addEventListener('click', function () {
      if (history.length > 1) history.back();
      else location.replace('https://www.google.com');
    });
  }

  /* 5. 10-second breather: big counting circle, synced with the CSS breathe animation. */
  var breatheBtn = document.getElementById('breatheBtn');
  var overlay = document.getElementById('breatheOverlay');
  var countEl = document.getElementById('breatheCount');
  if (breatheBtn && overlay && countEl) {
    breatheBtn.addEventListener('click', function () {
      overlay.classList.add('on');
      var left = 10;
      countEl.textContent = left;
      var iv = setInterval(function () {
        left -= 1;
        if (left <= 0) {
          clearInterval(iv);
          overlay.classList.remove('on');
        } else {
          countEl.textContent = left;
        }
      }, 1000);
    });
  }
})();
