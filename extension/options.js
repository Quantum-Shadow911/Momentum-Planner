/* Momentum Blocker — options page: edit the blocked list, quick-add packs. */
(function () {
  'use strict';

  var KEY = 'blockedDomains';
  var ta = document.getElementById('domainList');
  var countLine = document.getElementById('countLine');
  var statusLine = document.getElementById('statusLine');
  var saveBtn = document.getElementById('saveBtn');

  function updateCount(n) {
    countLine.textContent = n === 1 ? '1 site blocked' : n + ' sites blocked';
  }

  function refreshFromText() {
    var list = MomentumRules.parseDomainList(ta.value);
    updateCount(list.length);
    return list;
  }

  /* Load the saved list. */
  chrome.storage.local.get(KEY).then(function (res) {
    var list = Array.isArray(res[KEY]) ? res[KEY] : [];
    ta.value = list.join('\n');
    updateCount(list.length);
  });

  ta.addEventListener('input', refreshFromText);

  /* Example packs merge into the textarea (no duplicates). */
  var packBtns = document.querySelectorAll('[data-pack]');
  for (var i = 0; i < packBtns.length; i++) {
    packBtns[i].addEventListener('click', function () {
      var pack = MomentumRules.EXAMPLE_PACKS[this.getAttribute('data-pack')] || [];
      var current = refreshFromText();
      var seen = {};
      current.forEach(function (d) { seen[d] = true; });
      pack.forEach(function (d) { if (!seen[d]) { seen[d] = true; current.push(d); } });
      ta.value = current.join('\n');
      updateCount(current.length);
      flash('Pack added — click Save list to apply.');
    });
  }

  function flash(msg) {
    statusLine.innerHTML = '<span class="ok"></span>';
    statusLine.firstChild.textContent = msg;
  }

  saveBtn.addEventListener('click', function () {
    var list = MomentumRules.parseDomainList(ta.value);
    chrome.storage.local.set({ blockedDomains: list }).then(function () {
      ta.value = list.join('\n');
      updateCount(list.length);
      flash('\u2705 Saved \u2014 ' + (list.length === 1 ? '1 site is' : list.length + ' sites are') + ' now blocked.');
    });
  });
})();
