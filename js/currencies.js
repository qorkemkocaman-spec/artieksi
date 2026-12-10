// Çoklu Para Birimi & Anlık Kur Yöneticisi
window.CurrencyService = (() => {
  const STORAGE_KEY = 'artieksi_rates_v1';
  const DEFAULT_RATES_TO_TRY = {
    TRY: 1,
    USD: 36.50,
    EUR: 39.20,
    GBP: 46.10,
    GA: 3350.00
  };

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          rates: { ...DEFAULT_RATES_TO_TRY, ...(parsed.rates || {}) },
          updatedAt: parsed.updatedAt || null,
          baseCurrency: parsed.baseCurrency || window.ARTIEKSI_CONFIG.DEFAULT_BASE_CURRENCY || 'TRY'
        };
      }
    } catch (e) {}
    return {
      rates: { ...DEFAULT_RATES_TO_TRY },
      updatedAt: null,
      baseCurrency: window.ARTIEKSI_CONFIG.DEFAULT_BASE_CURRENCY || 'TRY'
    };
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  async function fetchLiveRates() {
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/TRY');
      if (!res.ok) throw new Error('Kur servisine ulaşılamadı');
      const data = await res.json();
      if (data && data.result === 'success' && data.rates) {
        if (data.rates.USD) state.rates.USD = Number((1 / data.rates.USD).toFixed(4));
        if (data.rates.EUR) state.rates.EUR = Number((1 / data.rates.EUR).toFixed(4));
        if (data.rates.GBP) state.rates.GBP = Number((1 / data.rates.GBP).toFixed(4));
        state.rates.TRY = 1;
        state.updatedAt = new Date().toISOString();
        saveState();
        return { ok: true, rates: state.rates, updatedAt: state.updatedAt };
      }
      throw new Error('Geçersiz kur yanıtı');
    } catch (err) {
      return { ok: false, error: err.message, rates: state.rates };
    }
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

  return {
    fetchLiveRates,
    setManualRate,
    setBaseCurrency,
    getBaseCurrency,
    getRates,
    getUpdatedAt,
    convert,
    format,
    formatCompact
  };
})();
