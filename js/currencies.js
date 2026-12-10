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
        return {
          rates: { ...DEFAULT_RATES_TO_TRY, ...(parsed.rates || {}) },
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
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
      if (metalsOk) state.metalsUpdatedAt = new Date().toISOString();
    } catch (e) {}

    if (fiatOk || metalsOk) saveState();
    return { ok: fiatOk || metalsOk, fiatOk, metalsOk, rates: state.rates, updatedAt: state.updatedAt };
  }

  function setManualRate(code, tryValue) {
    const val = parseFloat(tryValue);
    if (!isNaN(val) && val > 0) {
      state.rates[code] = val;
      state.updatedAt = new Date().toISOString();
      saveState();
    }
  }

  function setBaseCurrency(code) {
    if (window.CURRENCY_META[code]) {
      state.baseCurrency = code;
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
    const target = toCode || state.baseCurrency || 'TRY';
    const num = Number(amount) || 0;
    if (fromCode === target) return num;
    const fromToTry = state.rates[fromCode] || 1;
    const targetToTry = state.rates[target] || 1;
    return (num * fromToTry) / targetToTry;
  }

  function format(amount, currencyCode = null) {
    const code = currencyCode || state.baseCurrency || 'TRY';
    const meta = window.CURRENCY_META[code] || { symbol: code };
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
    const code = currencyCode || state.baseCurrency || 'TRY';
    const meta = window.CURRENCY_META[code] || { symbol: code };
    const num = Number(amount) || 0;
    const abs = Math.abs(num);
    if (abs >= 1000000) return `${(num / 1000000).toFixed(1)}M ${meta.symbol}`;
    if (abs >= 1000) return `${(num / 1000).toFixed(1)}B ${meta.symbol}`;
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
    format,
    formatCompact,
    buildOptionsHtml
  };
})();
