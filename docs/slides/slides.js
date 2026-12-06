// PharmaSee slides: scaling, presenter navigation and step reveals.
// Right click = next step, then next slide. Shift + right click = back (to the last step of the previous slide).
// Arrow keys and PageUp/PageDown work too.
(function () {
  var ORDER = [
    '01-demo.html',
    '02-technical-design.html',
    '03-agent.html',
    '04-safety.html',
    '05-accuracy.html',
    '06-benefits-and-adoption.html',
    '07-final.html'
  ];

  var here = location.pathname.split('/').pop() || 'index.html';
  var idx = ORDER.indexOf(here);
  var frame = document.querySelector('.frame');
  var slide = frame.querySelector('.slide');

  var max = 0;
  slide.querySelectorAll('[data-step], [data-hide-at], [data-up-at]').forEach(function (el) {
    ['step', 'hideAt', 'upAt'].forEach(function (k) {
      if (el.dataset[k]) max = Math.max(max, +el.dataset[k]);
    });
  });

  var shown = location.hash === '#end' ? max : 0;

  function apply() {
    slide.querySelectorAll('[data-step]').forEach(function (el) {
      el.classList.toggle('is-on', shown >= +el.dataset.step);
    });
    slide.querySelectorAll('[data-hide-at]').forEach(function (el) {
      el.classList.toggle('is-off', shown >= +el.dataset.hideAt);
    });
    slide.querySelectorAll('[data-up-at]').forEach(function (el) {
      el.classList.toggle('is-up', shown >= +el.dataset.upAt);
    });
    var status = slide.querySelector('.status');
    if (status && status.dataset.captions) {
      var captions = JSON.parse(status.dataset.captions);
      status.textContent = captions[Math.min(shown, captions.length - 1)];
    }
    var counter = slide.querySelector('.stepno');
    if (counter) counter.textContent = 'Step ' + shown + ' / ' + max;
  }

  function go(file, hash) {
    if (file) location.href = file + (hash || '');
  }

  function next() {
    if (shown < max) { shown++; apply(); }
    else if (idx >= 0 && idx < ORDER.length - 1) go(ORDER[idx + 1]);
  }

  function prev() {
    if (shown > 0) { shown--; apply(); }
    else if (idx > 0) go(ORDER[idx - 1], '#end');
  }

  document.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    if (e.shiftKey) prev(); else next();
  });

  document.addEventListener('keydown', function (e) {
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].indexOf(e.key) >= 0) { e.preventDefault(); next(); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp'].indexOf(e.key) >= 0) { e.preventDefault(); prev(); }
  });

  var hint = document.createElement('div');
  hint.className = 'hint';
  hint.textContent = 'Right click: next · Shift + right click: back';
  frame.appendChild(hint);
  setTimeout(function () { hint.classList.add('off'); }, 6000);

  function fit() {
    var s = Math.max(0.1, Math.min((window.innerWidth - 48) / 1280, (window.innerHeight - 48) / 720));
    slide.style.transform = 'scale(' + s + ')';
    frame.style.width = 1280 * s + 'px';
    frame.style.height = 720 * s + 'px';
  }
  window.addEventListener('resize', fit);
  window.addEventListener('beforeprint', function () { slide.style.transform = ''; });
  window.addEventListener('afterprint', fit);

  fit();
  apply();
})();
