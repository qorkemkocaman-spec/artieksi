// ArtıEksi — Ortak UI, Güvenlik, Tema, Toast & Küresel Yükleme Yardımcıları
window.UiHelpers = (() => {
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function safeColor(color, fallback = '#64748b') {
    const c = String(color || '').trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c)) return c;
    if (/^(?:rgb|hsl)a?\(\s*[0-9.,%\s/]+\)$/i.test(c)) return c;
    if (/^var\(--[a-z0-9_-]+\)$/i.test(c)) return c;
    return fallback;
  }

  function normalizeTrSearchText(str) {
    return String(str || '')
      .toLocaleLowerCase('tr')
      .replace(/ç/g, 'c')
      .replace(/ğ/g, 'g')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ş/g, 's')
      .replace(/ü/g, 'u')
      .replace(/\s+/g, ' ')
      .trim();
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2700);
  }

  let globalLoadingDepth = 0;
  let globalProgressVal = 0;
  let globalProgressTicker = null;
  let globalProgressHideTimer = null;

  function startGlobalLoading(message = 'Kaydediliyor...') {
    const bar = $('globalProgressBar');
    const fill = $('globalProgressFill');
    const pill = $('globalLoadingPill');
    const txt = $('globalLoadingText');
    if (globalProgressHideTimer) {
      clearTimeout(globalProgressHideTimer);
      globalProgressHideTimer = null;
    }
    globalLoadingDepth++;
    if (txt && message) txt.textContent = message;
    if (pill && message) pill.classList.add('active');
    if (bar && fill) {
      bar.classList.add('active');
      if (globalLoadingDepth === 1) {
        globalProgressVal = 18;
        fill.style.width = `${globalProgressVal}%`;
      }
      if (!globalProgressTicker) {
        globalProgressTicker = setInterval(() => {
          if (globalProgressVal < 88) {
            globalProgressVal = Math.min(88, globalProgressVal + Math.max(2, (90 - globalProgressVal) * 0.14));
            if ($('globalProgressFill')) $('globalProgressFill').style.width = `${globalProgressVal.toFixed(0)}%`;
          }
        }, 180);
      }
    }
  }

  function updateGlobalLoading(pct, message = null) {
    if (typeof pct === 'number' && !isNaN(pct)) {
      globalProgressVal = Math.max(globalProgressVal, Math.min(96, pct));
      if ($('globalProgressFill')) $('globalProgressFill').style.width = `${globalProgressVal}%`;
    }
    if (message && $('globalLoadingText')) $('globalLoadingText').textContent = message;
  }

  function stopGlobalLoading() {
    globalLoadingDepth = Math.max(0, globalLoadingDepth - 1);
    if (globalLoadingDepth > 0) return;
    if (globalProgressTicker) {
      clearInterval(globalProgressTicker);
      globalProgressTicker = null;
    }
    const bar = $('globalProgressBar');
    const fill = $('globalProgressFill');
    const pill = $('globalLoadingPill');
    if (fill) fill.style.width = '100%';
    globalProgressHideTimer = setTimeout(() => {
      if (bar) bar.classList.remove('active');
      if (pill) pill.classList.remove('active');
      if (fill) fill.style.width = '0%';
      globalProgressVal = 0;
    }, 240);
  }

  async function runWithLoading(message, asyncFn, btnEl = null) {
    if (btnEl && btnEl.dataset.busy === '1') return;
    let prevHtml = '';
    if (btnEl) {
      btnEl.dataset.busy = '1';
      prevHtml = btnEl.innerHTML;
      btnEl.disabled = true;
      btnEl.classList.add('is-loading');
      btnEl.innerHTML = `<span class="mini-spinner"></span> <span>${escapeHtml(message)}</span>`;
    }
    startGlobalLoading(message);
    try {
      return await asyncFn();
    } finally {
      stopGlobalLoading();
      if (btnEl) {
        delete btnEl.dataset.busy;
        btnEl.disabled = false;
        btnEl.classList.remove('is-loading');
        btnEl.innerHTML = prevHtml;
      }
    }
  }

  function applyTheme(mode) {
    let target = mode;
    if (mode === 'system') {
      target = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', target);
  }

  function applyAccentColor(hex) {
    if (!hex) return;
    document.documentElement.style.setProperty('--primary', safeColor(hex, '#059669'));
  }

  function applyCompactLayout(enabled) {
    document.body.classList.toggle('compact-mode', Boolean(enabled));
  }

  function applyPrivacyMode(enabled) {
    document.body.classList.toggle('privacy-masked', Boolean(enabled));
    const btn = $('btnTogglePrivacy');
    if (btn) btn.textContent = enabled ? '🙈' : '👁️';
  }

  return {
    escapeHtml,
    safeColor,
    normalizeTrSearchText,
    showToast,
    startGlobalLoading,
    updateGlobalLoading,
    stopGlobalLoading,
    runWithLoading,
    applyTheme,
    applyAccentColor,
    applyCompactLayout,
    applyPrivacyMode
  };
})();
