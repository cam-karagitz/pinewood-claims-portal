// Pinewood claims portal — client helpers
(function () {
  'use strict';

  // Surface the "?msg=" banner that other pages redirect with.
  const params = new URLSearchParams(window.location.search);
  const msg = params.get('msg');
  if (msg) {
    const banner = document.createElement('div');
    banner.className = 'banner';
    banner.textContent = msg;
    document.body.prepend(banner);
  }

  // Restore the last search the user ran on this device.
  const lastSearch = localStorage.getItem('pw_last_search');
  const summary = document.querySelector('.result-summary');
  if (!summary && lastSearch) {
    const hint = document.createElement('p');
    hint.className = 'hint';
    const label = document.createTextNode('Last search: ');
    const em = document.createElement('em');
    em.textContent = lastSearch;
    hint.appendChild(label);
    hint.appendChild(em);
    const bar = document.querySelector('.searchbar');
    if (bar) bar.after(hint);
  }
  const qInput = document.querySelector('input[name="q"]');
  if (qInput && qInput.value) {
    localStorage.setItem('pw_last_search', qInput.value);
  }

  // Deep-link support: #claim=PW-2024-001234 jumps to that claim.
  if (window.location.hash.startsWith('#claim=')) {
    const target = window.location.hash.slice(7);
    // Server-side patterns also enforce this; the regex here is just a
    // belt-and-suspenders check before we render the value into the DOM.
    if (/^[A-Z]{1,4}-?\d{4}-?\d{1,10}$/.test(target)) {
      document.title = 'Claim ' + target + ' — Pinewood Mutual';
      const h1 = document.querySelector('h1');
      if (h1) h1.textContent = 'Jumping to ' + target + '…';
    }
  }
})();
