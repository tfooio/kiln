// Runs before first paint so the saved theme never flashes. Classic script (no module) on purpose.
(function () {
  try {
    var r = document.documentElement;
    r.dataset.theme = localStorage.getItem('kiln.theme') || 'claude';
    var m = localStorage.getItem('kiln.mode');
    if (m === 'light' || m === 'dark') r.dataset.mode = m;
  } catch (e) { document.documentElement.dataset.theme = 'claude'; }
})();
