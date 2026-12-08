/* 脆脆鲨·运营工作台 — 跨 iframe 实时主题同步脚本 */
(function () {
  const THEME_KEY = 'ccs_workbench_theme';
  const VALID = ['minimal', 'tech', 'aurora', 'cyber', 'apple', 'ocean'];

  function applyTheme(name) {
    const t = VALID.includes(name) ? name : 'minimal';
    document.documentElement.setAttribute('data-theme', t);
    return t;
  }

  // 页面加载立即应用已保存主题（防闪烁）
  let saved = 'ocean';
  try {
    saved = localStorage.getItem(THEME_KEY) || 'ocean';
  } catch (e) {}
  applyTheme(saved);

  // 监听来自主工作台的 postMessage 实时换肤指令
  window.addEventListener('message', function (e) {
    if (e && e.data && e.data.type === 'CCS_SET_THEME') {
      applyTheme(e.data.theme);
    }
  });

  // 监听同源标签页的 localStorage 变化
  window.addEventListener('storage', function (e) {
    if (e.key === THEME_KEY && e.newValue) {
      applyTheme(e.newValue);
    }
  });

  // 暴露全局方法给主工作台调用
  window.CCSTheme = {
    get: function () {
      return document.documentElement.getAttribute('data-theme') || 'ocean';
    },
    set: function (name) {
      const t = applyTheme(name);
      try {
        localStorage.setItem(THEME_KEY, t);
      } catch (e) {}
      // 通知页面内所有 iframe 同步切换
      document.querySelectorAll('iframe').forEach(function (fr) {
        try {
          fr.contentWindow.postMessage({ type: 'CCS_SET_THEME', theme: t }, '*');
        } catch (err) {}
      });
      return t;
    }
  };
})();
