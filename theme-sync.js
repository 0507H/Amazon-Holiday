/* 脆脆鲨·运营工作台 — 跨 iframe 实时主题同步脚本（支持 10 套主题 + 自动暗黑标记） */
(function () {
  const THEME_KEY = 'ccs_workbench_theme';
  const VALID = ['minimal', 'apple', 'tech', 'aurora', 'sunset', 'latte', 'mint', 'ocean', 'cyber', 'obsidian'];
  const DARK_THEMES = ['cyber', 'obsidian'];

  function applyTheme(name) {
    const t = VALID.includes(name) ? name : 'minimal';
    document.documentElement.setAttribute('data-theme', t);
    if (DARK_THEMES.includes(t)) {
      document.documentElement.setAttribute('data-dark', 'true');
    } else {
      document.documentElement.removeAttribute('data-dark');
    }
    return t;
  }

  let saved = 'minimal';
  try {
    saved = localStorage.getItem(THEME_KEY) || 'minimal';
  } catch (e) {}
  applyTheme(saved);

  window.addEventListener('message', function (e) {
    if (e && e.data && e.data.type === 'CCS_SET_THEME') {
      applyTheme(e.data.theme);
    }
  });

  window.addEventListener('storage', function (e) {
    if (e.key === THEME_KEY && e.newValue) {
      applyTheme(e.newValue);
    }
  });

  window.CCSTheme = {
    get: function () {
      return document.documentElement.getAttribute('data-theme') || 'minimal';
    },
    set: function (name) {
      const t = applyTheme(name);
      try {
        localStorage.setItem(THEME_KEY, t);
      } catch (e) {}
      document.querySelectorAll('iframe').forEach(function (fr) {
        try {
          fr.contentWindow.postMessage({ type: 'CCS_SET_THEME', theme: t }, '*');
        } catch (err) {}
      });
      return t;
    }
  };
})();
