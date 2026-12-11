const DEF = { enabled: true, showArrow: true, autoMove: false, depth: 5, timeMs: 700 };

chrome.storage.sync.get(DEF, (v) => {
  document.getElementById('en').checked = v.enabled;
  document.getElementById('ar').checked = v.showArrow;
  document.getElementById('am').checked = v.autoMove;
  document.getElementById('dep').value = v.depth;
  document.getElementById('tme').value = v.timeMs;
  document.getElementById('dv').textContent = v.depth;
  document.getElementById('tv').textContent = v.timeMs;
});

const bind = (id, key, cb) => {
  document.getElementById(id).addEventListener('input', (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : parseInt(e.target.value, 10);
    chrome.storage.sync.set({ [key]: val });
    if (cb) cb(val);
  });
};

bind('en', 'enabled');
bind('ar', 'showArrow');
bind('am', 'autoMove');
bind('dep', 'depth', (v) => (document.getElementById('dv').textContent = v));
bind('tme', 'timeMs', (v) => (document.getElementById('tv').textContent = v));