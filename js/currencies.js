// Genişletilmiş Çoklu Para Birimi (20+ Birim) & Anlık Kur / Maden Yöneticisi
window.CurrencyService = (() => {
  const STORAGE_KEY = 'artieksi_rates_v2';
  const TROY_OUNCE_GRAMS = 31.1034768;

  const DEFAULT_RATES_TO_TRY = {
    TRY: 1,
    USD: 36.50,
    EUR: 39.20,
    GBP: 46.10,
    GA:  3450.00,
    XAG: 40.50,
    CHF: 41.20,
    CAD: 25.80,
    AUD: 23.10,
    JPY: 0.24,
    SAR: 9.73,
    AED: 9.94,
    AZN: 21.47,
    RUB: 0.39,
    CNY: 5.05,
    SEK: 3.45,
    NOK: 3.32,
    DKK: 5.25,
    PLN: 9.25,
    BGN: 20.04
  };

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('artieksi_rates_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        const safeRates = { ...DEFAULT_RATES_TO_TRY };
        if (parsed && parsed.rates && typeof parsed.rates === 'object') {
          Object.entries(parsed.rates).forEach(([k, v]) => {
            const num = Number(v);
            if (k !== 'TRY' && Number.isFinite(num) && num > 0) safeRates[k] = num;
          });
        }
        safeRates.TRY = 1;
        return {
          rates: safeRates,
          updatedAt: parsed.updatedAt || null,
          metalsUpdatedAt: parsed.metalsUpdatedAt || null,
          baseCurrency: parsed.baseCurrency || window.ARTIEKSI_CONFIG.DEFAULT_BASE_CURRENCY || 'TRY'
        };
      }
    } catch (e) {}
    return {
      rates: { ...DEFAULT_RATES_TO_TRY },
      updatedAt: null,
      metalsUpdatedAt: null,
      baseCurrency: window.ARTIEKSI_CONFIG.DEFAULT_BASE_CURRENCY || 'TRY'
    };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  async function fetchLiveRates() {
    let fiatOk = false;
    let metalsOk = false;
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/TRY');
      if (res.ok) {
        const data = await res.json();
        if (data && data.result === 'success' && data.rates) {
          Object.keys(window.CURRENCY_META).forEach((code) => {
            if (code === 'TRY') state.rates.TRY = 1;
            else if (code !== 'GA' && code !== 'XAG' && data.rates[code]) {
              state.rates[code] = Number((1 / data.rates[code]).toFixed(4));
            }
          });
          state.updatedAt = new Date().toISOString();
          fiatOk = true;
        }
      }
    } catch (err) {}

    // Canlı ons altın/gümüş -> gram TL dönüşümü (ücretsiz API, başarısız olursa mevcut değer korunur)
    try {
      const usdTry = state.rates.USD || 36.5;
      const [auRes, agRes] = await Promise.all([
        fetch('https://api.gold-api.com/price/XAU').catch(() => null),
        fetch('https://api.gold-api.com/price/XAG').catch(() => null)
      ]);
      if (auRes && auRes.ok) {
        const au = await auRes.json();
        if (au && au.price > 0) {
          state.rates.GA = Number(((au.price / TROY_OUNCE_GRAMS) * usdTry).toFixed(2));
          metalsOk = true;
        }
      }
      if (agRes && agRes.ok) {
        const ag = await agRes.json();
        if (ag && ag.price > 0) {
          state.rates.XAG = Number(((ag.price / TROY_OUNCE_GRAMS) * usdTry).toFixed(2));
          metalsOk = true;
        }
      }
      if (metalsOk) {
        const nowIso = new Date().toISOString();
        state.metalsUpdatedAt = nowIso;
        if (!fiatOk) state.updatedAt = nowIso;
      }
    } catch (e) {}

    if (fiatOk || metalsOk) saveState();
    return { ok: fiatOk || metalsOk, fiatOk, metalsOk, rates: state.rates, updatedAt: state.updatedAt };
  }

  function parseLocaleRate(rawVal) {
    if (typeof rawVal === 'number') return Number.isFinite(rawVal) ? rawVal : NaN;
    const s = String(rawVal ?? '').trim().replace(/\s+/g, '');
    if (!s) return NaN;
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    let norm = s;
    if (lastComma > -1 && lastDot > -1) {
      if (lastComma > lastDot) {
        // Turkish style: 3.450,50
        norm = s.replace(/\./g, '').replace(',', '.');
      } else {
        // US style: 3,450.50
        norm = s.replace(/,/g, '');
      }
    } else if (lastComma > -1) {
      const parts = s.split(',');
      if (parts.length === 2 && parts[1].length === 3 && /^[1-9]\d{0,2}$/.test(parts[0])) {
        norm = parts[0] + parts[1];
      } else {
        norm = s.replace(',', '.');
      }
    } else if (lastDot > -1) {
      const parts = s.split('.');
      if (parts.length > 2) {
        norm = s.replace(/\./g, '');
      } else if (parts.length === 2 && parts[1].length === 3 && /^[1-9]\d{0,2}$/.test(parts[0])) {
        norm = parts[0] + parts[1];
      }
    }
    const n = parseFloat(norm);
    return Number.isFinite(n) ? n : NaN;
  }

  function sanitizeSymbol(sym) {
    return String(sym || '').replace(/[<>"'&]/g, '').slice(0, 8);
  }

  function setManualRate(code, tryValue) {
    const c = String(code || '').trim().toUpperCase();
    if (!c || c === 'TRY') return;
    const val = parseLocaleRate(tryValue);
    if (Number.isFinite(val) && val > 0) {
      state.rates[c] = val;
      state.updatedAt = new Date().toISOString();
      saveState();
    }
  }

  function setBaseCurrency(code) {
    const c = String(code || '').trim().toUpperCase();
    if (window.CURRENCY_META[c]) {
      state.baseCurrency = c;
      saveState();
    }
  }

  function getBaseCurrency() {
    return state.baseCurrency || 'TRY';
  }

  function getRates() {
    return { ...state.rates };
  }

  function getUpdatedAt() {
    return state.updatedAt;
  }

  function getSupportedCodes() {
    return Object.keys(window.CURRENCY_META);
  }

  function convert(amount, fromCode = 'TRY', toCode = null) {
    const from = String(fromCode || 'TRY').trim().toUpperCase() || 'TRY';
    const target = String(toCode || state.baseCurrency || 'TRY').trim().toUpperCase() || 'TRY';
    const num = Number(amount) || 0;
    if (from === target) return num;
    const rawFrom = Number(state.rates[from]);
    const rawTarget = Number(state.rates[target]);
    const fromToTry = Number.isFinite(rawFrom) && rawFrom > 0 ? rawFrom : 1;
    const targetToTry = Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : 1;
    return (num * fromToTry) / targetToTry;
  }

  function tryThreshold(tryAmount, baseCurrency = null) {
    return convert(Number(tryAmount) || 0, 'TRY', baseCurrency || getBaseCurrency());
  }

  function format(amount, currencyCode = null) {
    const code = String(currencyCode || state.baseCurrency || 'TRY').trim().toUpperCase() || 'TRY';
    const meta = window.CURRENCY_META[code] || { symbol: sanitizeSymbol(code) };
    const num = Number(amount) || 0;
    const formatted = new Intl.NumberFormat('tr-TR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num);
    if (code === 'GA') return `${formatted} gr Altın`;
    if (code === 'XAG') return `${formatted} gr Gümüş`;
    return `${formatted} ${meta.symbol}`;
  }

  function formatCompact(amount, currencyCode = null) {
    const code = String(currencyCode || state.baseCurrency || 'TRY').trim().toUpperCase() || 'TRY';
    const meta = window.CURRENCY_META[code] || { symbol: sanitizeSymbol(code) };
    const num = Number(amount) || 0;
    const abs = Math.abs(num);
    if (abs >= 1000000) return `${(num / 1000000).toFixed(1).replace('.', ',')}M ${meta.symbol}`;
    if (abs >= 1000) return `${(num / 1000).toFixed(1).replace('.', ',')}B ${meta.symbol}`;
    return `${Math.round(num)} ${meta.symbol}`;
  }

  function buildOptionsHtml(selectedCode = 'TRY') {
    const groups = [
      { key: 'popular', label: 'Sık Kullanılanlar' },
      { key: 'metal', label: 'Değerli Madenler' },
      { key: 'world', label: 'Diğer Dünya Para Birimleri' }
    ];
    return groups.map((g) => {
      const opts = Object.entries(window.CURRENCY_META)
        .filter(([, m]) => m.group === g.key)
        .map(([code, m]) => `<option value="${code}" ${code === selectedCode ? 'selected' : ''}>${m.flag} ${code} — ${m.name} (${m.symbol})</option>`)
        .join('');
      return `<optgroup label="${g.label}">${opts}</optgroup>`;
    }).join('');
  }

  return {
    fetchLiveRates,
    setManualRate,
    setBaseCurrency,
    getBaseCurrency,
    getRates,
    getUpdatedAt,
    getSupportedCodes,
    convert,
    tryThreshold,
    format,
    formatCompact,
    buildOptionsHtml
  };
})();
