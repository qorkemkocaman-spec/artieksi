// ArtıEksi — 4 Haneli PIN Kilidi & Hız Sınırlama Denetleyicisi
window.PinLockController = (() => {
  const $ = (id) => (typeof document !== 'undefined' && typeof document.getElementById === 'function') ? document.getElementById(id) : null;
  const LOCKOUT_KEY = 'artieksi_pin_lockout_v1';
  const BG_IDS = ['appTopBar', 'appMainShell', 'appBottomNav'];

  let pinUnlocked = false;
  let pinFlowMode = 'unlock'; // 'unlock' | 'setup1' | 'setup2' | 'disable' | 'verify_change'
  let pinBuffer = '';
  let pinFirstEntry = '';
  let pinFailCount = 0;
  let pinLockedUntil = 0;
  let pinLockoutTier = 0;
  let isVerifying = false;
  let pendingTimer = null;
  let onStateChangedCb = null;

  function loadLockout() {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCKOUT_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        pinFailCount = Math.max(0, Number(raw.failCount) || 0);
        pinLockedUntil = Math.max(0, Number(raw.lockedUntil) || 0);
        pinLockoutTier = Math.max(0, Number(raw.tier) || 0);
      }
    } catch (e) {}
  }

  function saveLockout() {
    try {
      localStorage.setItem(LOCKOUT_KEY, JSON.stringify({
        failCount: pinFailCount,
        lockedUntil: pinLockedUntil,
        tier: pinLockoutTier
      }));
    } catch (e) {}
  }

  function clearLockout() {
    pinFailCount = 0;
    pinLockedUntil = 0;
    pinLockoutTier = 0;
    try { localStorage.removeItem(LOCKOUT_KEY); } catch (e) {}
  }

  function clearPendingTimer() {
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  }

  function setBackgroundInert(locked) {
    BG_IDS.forEach((id) => {
      const el = $(id);
      if (!el) return;
      if (locked) {
        if (typeof el.setAttribute === 'function') el.setAttribute('aria-hidden', 'true');
        el.inert = true;
      } else {
        if (typeof el.removeAttribute === 'function') el.removeAttribute('aria-hidden');
        el.inert = false;
      }
    });
  }

  loadLockout();

  function setOnStateChanged(cb) {
    onStateChangedCb = typeof cb === 'function' ? cb : null;
  }

  function isUnlocked() { return pinUnlocked; }
  function setUnlocked(val) { pinUnlocked = Boolean(val); }
  function getFlowMode() { return pinFlowMode; }
  function isVisible() {
    const el = $('pinLockOverlay');
    return Boolean(el && el.classList && !el.classList.contains('app-hidden'));
  }

  function updatePinDots(isError = false) {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
    const dots = document.querySelectorAll('#pinDots .pin-dot');
    dots.forEach((d, idx) => {
      d.classList.toggle('filled', idx < pinBuffer.length);
      d.classList.toggle('error', isError);
    });
  }

  function show(mode = 'unlock') {
    clearPendingTimer();
    loadLockout();
    pinFlowMode = mode;
    pinBuffer = '';
    pinFirstEntry = '';
    isVerifying = false;
    if ($('lblPinError')) $('lblPinError').textContent = '';
    updatePinDots(false);

    if (mode === 'unlock') {
      if ($('lblPinTitle')) $('lblPinTitle').textContent = 'ArtıEksi Kilitli';
      if ($('lblPinSub')) $('lblPinSub').textContent = 'Devam etmek için 4 haneli PIN kodunuzu girin';
      if ($('btnPinForgot')) $('btnPinForgot').style.display = 'inline-block';
      if ($('btnPinCancelSetup')) $('btnPinCancelSetup').style.display = 'none';
    } else if (mode === 'verify_change') {
      if ($('lblPinTitle')) $('lblPinTitle').textContent = 'Mevcut PIN’i Doğrula';
      if ($('lblPinSub')) $('lblPinSub').textContent = 'PIN değiştirmek için mevcut 4 haneli kodunuzu girin';
      if ($('btnPinForgot')) $('btnPinForgot').style.display = 'none';
      if ($('btnPinCancelSetup')) $('btnPinCancelSetup').style.display = 'block';
    } else if (mode === 'setup1') {
      if ($('lblPinTitle')) $('lblPinTitle').textContent = 'Yeni PIN Belirle';
      if ($('lblPinSub')) $('lblPinSub').textContent = '4 haneli bir güvenlik PIN’i girin';
      if ($('btnPinForgot')) $('btnPinForgot').style.display = 'none';
      if ($('btnPinCancelSetup')) $('btnPinCancelSetup').style.display = 'block';
    } else if (mode === 'disable') {
      if ($('lblPinTitle')) $('lblPinTitle').textContent = 'PIN’i Kaldır';
      if ($('lblPinSub')) $('lblPinSub').textContent = 'Onaylamak için mevcut 4 haneli PIN’inizi girin';
      if ($('btnPinForgot')) $('btnPinForgot').style.display = 'none';
      if ($('btnPinCancelSetup')) $('btnPinCancelSetup').style.display = 'block';
    }
    if ($('pinLockOverlay')) $('pinLockOverlay').classList.remove('app-hidden');
    setBackgroundInert(true);
  }

  function hide() {
    clearPendingTimer();
    pinBuffer = '';
    pinFirstEntry = '';
    isVerifying = false;
    if ($('pinLockOverlay')) $('pinLockOverlay').classList.add('app-hidden');
    setBackgroundInert(false);
  }

  function reset() {
    clearPendingTimer();
    clearLockout();
    pinUnlocked = false;
    pinFlowMode = 'unlock';
    pinBuffer = '';
    pinFirstEntry = '';
    isVerifying = false;
    if ($('lblPinError')) $('lblPinError').textContent = '';
    updatePinDots(false);
    setBackgroundInert(false);
  }

  function registerFailedAttempt() {
    pinFailCount++;
    updatePinDots(true);
    if (pinFailCount >= 5) {
      const delaysSec = [30, 60, 120, 300];
      const waitSec = delaysSec[Math.min(pinLockoutTier, delaysSec.length - 1)];
      pinLockoutTier++;
      pinLockedUntil = Date.now() + waitSec * 1000;
      pinFailCount = 0;
      saveLockout();
      if ($('lblPinError')) $('lblPinError').textContent = `5 hatalı deneme — ${waitSec} saniye kilitlendi.`;
    } else {
      saveLockout();
      if ($('lblPinError')) {
        $('lblPinError').textContent = `Hatalı PIN, tekrar deneyin (${5 - pinFailCount} hak kaldı).`;
      }
    }
    clearPendingTimer();
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      pinBuffer = '';
      updatePinDots(false);
    }, 450);
  }

  async function handleKeyPress(key) {
    const X = window.ExtensionsService;
    const toast = window.UiHelpers ? window.UiHelpers.showToast : () => {};

    if (isVerifying) return;

    const checksLockout = pinFlowMode === 'unlock' || pinFlowMode === 'disable' || pinFlowMode === 'verify_change';
    if (checksLockout) {
      loadLockout();
      if (Date.now() < pinLockedUntil) {
        const leftSec = Math.ceil((pinLockedUntil - Date.now()) / 1000);
        if ($('lblPinError')) $('lblPinError').textContent = `Çok fazla hatalı deneme. ${leftSec} sn bekleyin.`;
        return;
      }
    }
    if ($('lblPinError')) $('lblPinError').textContent = '';
    if (key === 'clear') {
      pinBuffer = '';
      updatePinDots(false);
      return;
    }
    if (key === 'back') {
      pinBuffer = pinBuffer.slice(0, -1);
      updatePinDots(false);
      return;
    }
    if (!/^\d$/.test(key) || pinBuffer.length >= 4) return;

    pinBuffer += key;
    updatePinDots(false);
    if (pinBuffer.length < 4) return;

    const code = pinBuffer;
    if (pinFlowMode === 'unlock') {
      isVerifying = true;
      try {
        const ok = await X.verifyPin(code);
        if (ok) {
          clearLockout();
          pinUnlocked = true;
          hide();
          if (onStateChangedCb) onStateChangedCb();
        } else {
          registerFailedAttempt();
        }
      } finally {
        isVerifying = false;
      }
    } else if (pinFlowMode === 'verify_change') {
      isVerifying = true;
      try {
        const ok = await X.verifyPin(code);
        if (ok) {
          clearLockout();
          show('setup1');
        } else {
          registerFailedAttempt();
        }
      } finally {
        isVerifying = false;
      }
    } else if (pinFlowMode === 'setup1') {
      pinFirstEntry = code;
      pinFlowMode = 'setup2';
      pinBuffer = '';
      if ($('lblPinTitle')) $('lblPinTitle').textContent = 'PIN’i Tekrar Girin';
      if ($('lblPinSub')) $('lblPinSub').textContent = 'Doğrulamak için aynı 4 rakamı tekrar girin';
      updatePinDots(false);
    } else if (pinFlowMode === 'setup2') {
      if (code === pinFirstEntry) {
        isVerifying = true;
        try {
          await X.setPin(code);
          clearLockout();
          pinUnlocked = true;
          hide();
          if (onStateChangedCb) onStateChangedCb();
          toast('4 haneli PIN kilidi etkinleştirildi');
        } finally {
          isVerifying = false;
        }
      } else {
        updatePinDots(true);
        if ($('lblPinError')) $('lblPinError').textContent = 'PIN kodları eşleşmedi, baştan girin.';
        clearPendingTimer();
        pendingTimer = setTimeout(() => {
          pendingTimer = null;
          show('setup1');
        }, 600);
      }
    } else if (pinFlowMode === 'disable') {
      isVerifying = true;
      try {
        const ok = await X.verifyPin(code);
        if (ok) {
          clearLockout();
          X.clearPin();
          pinUnlocked = true;
          hide();
          if (onStateChangedCb) onStateChangedCb();
          toast('PIN kilidi kaldırıldı');
        } else {
          registerFailedAttempt();
        }
      } finally {
        isVerifying = false;
      }
    }
  }

  function handleKeydown(ev) {
    if (!isVisible()) return false;
    if (/^\d$/.test(ev.key)) { ev.preventDefault(); handleKeyPress(ev.key); return true; }
    if (ev.key === 'Backspace') { ev.preventDefault(); handleKeyPress('back'); return true; }
    if (ev.key === 'Delete') { ev.preventDefault(); handleKeyPress('clear'); return true; }
    if (ev.key === 'Tab' || ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); return true; }
    return true;
  }

  return {
    setOnStateChanged,
    isUnlocked,
    setUnlocked,
    getFlowMode,
    isVisible,
    show,
    hide,
    reset,
    handleKeyPress,
    handleKeydown
  };
})();
