// ArtıEksi — 4 Haneli PIN Kilidi & Hız Sınırlama Denetleyicisi
window.PinLockController = (() => {
  const $ = (id) => document.getElementById(id);

  let pinUnlocked = false;
  let pinFlowMode = 'unlock'; // 'unlock' | 'setup1' | 'setup2' | 'disable'
  let pinBuffer = '';
  let pinFirstEntry = '';
  let pinFailCount = 0;
  let pinLockedUntil = 0;
  let onStateChangedCb = null;

  function setOnStateChanged(cb) {
    onStateChangedCb = typeof cb === 'function' ? cb : null;
  }

  function isUnlocked() { return pinUnlocked; }
  function setUnlocked(val) { pinUnlocked = Boolean(val); }

  function updatePinDots(isError = false) {
    const dots = document.querySelectorAll('#pinDots .pin-dot');
    dots.forEach((d, idx) => {
      d.classList.toggle('filled', idx < pinBuffer.length);
      d.classList.toggle('error', isError);
    });
  }

  function show(mode = 'unlock') {
    pinFlowMode = mode;
    pinBuffer = '';
    pinFirstEntry = '';
    if ($('lblPinError')) $('lblPinError').textContent = '';
    updatePinDots(false);

    if (mode === 'unlock') {
      if ($('lblPinTitle')) $('lblPinTitle').textContent = 'ArtıEksi Kilitli';
      if ($('lblPinSub')) $('lblPinSub').textContent = 'Devam etmek için 4 haneli PIN kodunuzu girin';
      if ($('btnPinForgot')) $('btnPinForgot').style.display = 'inline-block';
      if ($('btnPinCancelSetup')) $('btnPinCancelSetup').style.display = 'none';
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
  }

  function hide() {
    pinBuffer = '';
    pinFirstEntry = '';
    if ($('pinLockOverlay')) $('pinLockOverlay').classList.add('app-hidden');
  }

  async function handleKeyPress(key) {
    const X = window.ExtensionsService;
    const toast = window.UiHelpers ? window.UiHelpers.showToast : () => {};

    if (pinFlowMode === 'unlock' && Date.now() < pinLockedUntil) {
      const leftSec = Math.ceil((pinLockedUntil - Date.now()) / 1000);
      if ($('lblPinError')) $('lblPinError').textContent = `Çok fazla hatalı deneme. ${leftSec} sn bekleyin.`;
      return;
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
      const ok = await X.verifyPin(code);
      if (ok) {
        pinFailCount = 0;
        pinLockedUntil = 0;
        pinUnlocked = true;
        hide();
      } else {
        pinFailCount++;
        updatePinDots(true);
        if (pinFailCount >= 5) {
          pinLockedUntil = Date.now() + 30000;
          pinFailCount = 0;
          if ($('lblPinError')) $('lblPinError').textContent = '5 hatalı deneme — 30 saniye kilitlendi.';
        } else if ($('lblPinError')) {
          $('lblPinError').textContent = `Hatalı PIN, tekrar deneyin (${5 - pinFailCount} hak kaldı).`;
        }
        setTimeout(() => { pinBuffer = ''; updatePinDots(false); }, 450);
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
        await X.setPin(code);
        pinUnlocked = true;
        hide();
        if (onStateChangedCb) onStateChangedCb();
        toast('4 haneli PIN kilidi etkinleştirildi');
      } else {
        updatePinDots(true);
        if ($('lblPinError')) $('lblPinError').textContent = 'PIN kodları eşleşmedi, baştan girin.';
        setTimeout(() => show('setup1'), 600);
      }
    } else if (pinFlowMode === 'disable') {
      const ok = await X.verifyPin(code);
      if (ok) {
        X.clearPin();
        pinUnlocked = true;
        hide();
        if (onStateChangedCb) onStateChangedCb();
        toast('PIN kilidi kaldırıldı');
      } else {
        updatePinDots(true);
        if ($('lblPinError')) $('lblPinError').textContent = 'Mevcut PIN hatalı.';
        setTimeout(() => { pinBuffer = ''; updatePinDots(false); }, 450);
      }
    }
  }

  function handleKeydown(ev) {
    const pinEl = $('pinLockOverlay');
    if (!pinEl || pinEl.classList.contains('app-hidden')) return false;
    if (/^\d$/.test(ev.key)) { ev.preventDefault(); handleKeyPress(ev.key); return true; }
    if (ev.key === 'Backspace') { ev.preventDefault(); handleKeyPress('back'); return true; }
    if (ev.key === 'Delete') { ev.preventDefault(); handleKeyPress('clear'); return true; }
    return true;
  }

  return {
    setOnStateChanged,
    isUnlocked,
    setUnlocked,
    show,
    hide,
    handleKeyPress,
    handleKeydown
  };
})();
