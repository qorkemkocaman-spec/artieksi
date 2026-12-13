// ArtıEksi v3.6 Genişletme Motoru:
// Varlıklar & Net Servet, Kategori Limitleri, Dönem Karşılaştırma,
// What-If Simülatörü, Kartopu/Çığ Borç Kapama, Banka Ekstresi CSV İçe Aktarma & 4 Haneli PIN Kilidi
window.ExtensionsService = (() => {
  const KEYS = {
    ASSETS: 'artieksi_assets_v36',
    CAT_LIMITS: 'artieksi_cat_limits_v36',
    NET_WORTH_HIST: 'artieksi_net_worth_hist_v36',
    EXT_UPDATED: 'artieksi_ext_updated_v36',
    PIN_HASH: 'artieksi_pin_hash_v36',
    PIN_SETTINGS: 'artieksi_pin_settings_v36'
  };

  const ASSET_TYPES = [
    { id: 'cash',   label: 'Nakit / Banka',       icon: '🏦', color: '#10b981' },
    { id: 'gold',   label: 'Altın / Gümüş',       icon: '🪙', color: '#f59e0b' },
    { id: 'fx',     label: 'Döviz',               icon: '💱', color: '#3b82f6' },
    { id: 'fund',   label: 'Fon / Hisse',         icon: '📈', color: '#8b5cf6' },
    { id: 'bes',    label: 'BES / Emeklilik',     icon: '🛡️', color: '#06b6d4' },
    { id: 'estate', label: 'Gayrimenkul / Araç',  icon: '🏠', color: '#ec4899' },
    { id: 'other',  label: 'Diğer Varlık',        icon: '💎', color: '#64748b' }
  ];

  let extSyncStatus = { state: 'local', message: '' };

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch (e) { return fallback; }
  }
  function writeJson(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }
  function getGid() {
    return window.StorageService ? window.StorageService.getActiveGroupId() : 'local_default';
  }
  function getUpdatedMap() {
    return readJson(KEYS.EXT_UPDATED, {});
  }
  function touchGroup(gid, iso = null) {
    const map = getUpdatedMap();
    map[gid] = iso || new Date().toISOString();
    writeJson(KEYS.EXT_UPDATED, map);
    return map[gid];
  }

  function triggerCloudPush(gid) {
    if (window.StorageService && window.StorageService.pushExtensionsToCloud) {
      window.StorageService.pushExtensionsToCloud(gid, getGroupRawState(gid));
    }
  }

  // ==================== 1. VARLIKLARIM & NET SERVET ====================
  function getAssets(gid = null) {
    const targetGid = gid || getGid();
    const all = readJson(KEYS.ASSETS, {});
    return Array.isArray(all[targetGid]) ? all[targetGid] : [];
  }

  function setGroupAssets(gid, list, silent = false) {
    const all = readJson(KEYS.ASSETS, {});
    all[gid] = Array.isArray(list) ? list : [];
    writeJson(KEYS.ASSETS, all);
    if (!silent) {
      touchGroup(gid);
      triggerCloudPush(gid);
    }
  }

  function saveAsset(asset) {
    const gid = getGid();
    const list = getAssets(gid);
    const id = asset.id || window.StorageService.uuid();
    const record = {
      id,
      group_id: gid,
      name: String(asset.name || 'Varlık').trim(),
      asset_type: asset.asset_type || 'cash',
      quantity: Math.max(0, Number(asset.quantity) || 0),
      currency: asset.currency || window.CurrencyService.getBaseCurrency(),
      notes: String(asset.notes || '').trim(),
      updated_at: new Date().toISOString()
    };
    const idx = list.findIndex((a) => a.id === id);
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    setGroupAssets(gid, list);
    return record;
  }

  function deleteAsset(id) {
    const gid = getGid();
    setGroupAssets(gid, getAssets(gid).filter((a) => a.id !== id));
  }

  function getNetWorthHistory(gid = null) {
    const targetGid = gid || getGid();
    const all = readJson(KEYS.NET_WORTH_HIST, {});
    return Array.isArray(all[targetGid]) ? all[targetGid] : [];
  }

  function setGroupNetWorthHistory(gid, list, silent = false) {
    const all = readJson(KEYS.NET_WORTH_HIST, {});
    all[gid] = Array.isArray(list) ? list.slice(-36) : [];
    writeJson(KEYS.NET_WORTH_HIST, all);
    if (!silent) {
      touchGroup(gid);
      triggerCloudPush(gid);
    }
  }

  function computeNetWorth(transactions, baseCurrency, gid = null) {
    const C = window.CurrencyService;
    const M = window.TxMeta;
    const assets = getAssets(gid);

    let totalAssets = 0;
    const byType = {};
    const enrichedAssets = assets.map((a) => {
      const valueInBase = C.convert(a.quantity, a.currency, baseCurrency);
      totalAssets += valueInBase;
      byType[a.asset_type] = (byType[a.asset_type] || 0) + valueInBase;
      return { ...a, valueInBase };
    }).sort((a, b) => b.valueInBase - a.valueInBase);

    let totalRemainingDebt = 0;
    (transactions || []).forEach((t) => {
      if (t.type !== 'expense' || t.is_paid) return;
      const meta = M ? M.parse(t) : { remainingAmount: Number(t.amount || 0) };
      totalRemainingDebt += C.convert(meta.remainingAmount, t.currency, baseCurrency);
    });

    const netWorth = totalAssets - totalRemainingDebt;
    return {
      assets: enrichedAssets,
      byType,
      totalAssets: Number(totalAssets.toFixed(2)),
      totalRemainingDebt: Number(totalRemainingDebt.toFixed(2)),
      netWorth: Number(netWorth.toFixed(2))
    };
  }

  function recordNetWorthSnapshot(transactions, baseCurrency, forceManual = false) {
    const gid = getGid();
    const nw = computeNetWorth(transactions, baseCurrency, gid);
    const hist = getNetWorthHistory(gid);
    const today = window.StorageService.todayISO();
    const ym = today.slice(0, 7);

    const existingIdx = hist.findIndex((h) => h.ym === ym);
    const entry = {
      ym,
      date: today,
      assets: nw.totalAssets,
      debt: nw.totalRemainingDebt,
      netWorth: nw.netWorth,
      currency: baseCurrency
    };

    if (existingIdx >= 0) {
      const prev = hist[existingIdx];
      if (!forceManual && Math.abs(prev.assets - entry.assets) < 1 && Math.abs(prev.debt - entry.debt) < 1) {
        return hist;
      }
      hist[existingIdx] = entry;
    } else if (forceManual || nw.totalAssets > 0 || nw.totalRemainingDebt > 0) {
      hist.push(entry);
    } else {
      return hist;
    }

    hist.sort((a, b) => a.ym.localeCompare(b.ym));
    setGroupNetWorthHistory(gid, hist, !forceManual);
    return hist;
  }

  // ==================== 2. KATEGORİ AYLIK HARCAMA LİMİTLERİ ====================
  function getCategoryLimits(gid = null) {
    const targetGid = gid || getGid();
    const all = readJson(KEYS.CAT_LIMITS, {});
    return all[targetGid] && typeof all[targetGid] === 'object' ? all[targetGid] : {};
  }

  function saveCategoryLimits(limitsMap, gid = null, silent = false) {
    const targetGid = gid || getGid();
    const clean = {};
    Object.entries(limitsMap || {}).forEach(([k, v]) => {
      const num = Number(v);
      if (k && !isNaN(num) && num > 0) clean[k] = Number(num.toFixed(2));
    });
    const all = readJson(KEYS.CAT_LIMITS, {});
    all[targetGid] = clean;
    writeJson(KEYS.CAT_LIMITS, all);
    if (!silent) {
      touchGroup(targetGid);
      triggerCloudPush(targetGid);
    }
  }

  function evaluateCategoryLimits(transactions, ym, baseCurrency, excludeCard = false) {
    const limits = getCategoryLimits();
    const entries = Object.entries(limits);
    if (!entries.length) return [];

    const A = window.AnalyticsService;
    const breakdown = A.getCategoryBreakdown(transactions, ym, 'expense', baseCurrency, excludeCard);
    const spentMap = {};
    const colorMap = {};
    breakdown.list.forEach((c) => {
      spentMap[c.name] = c.amount;
      colorMap[c.name] = c.color;
    });
    window.StorageService.getAllCategories('expense').forEach((c) => {
      if (!colorMap[c.name]) colorMap[c.name] = c.color;
    });

    return entries.map(([cat, limit]) => {
      const spent = Number((spentMap[cat] || 0).toFixed(2));
      const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
      const remaining = Number((limit - spent).toFixed(2));
      const status = pct > 100 ? 'over' : pct >= 80 ? 'warn' : 'ok';
      return {
        category: cat,
        color: colorMap[cat] || '#64748b',
        limit,
        spent,
        remaining,
        pct,
        status
      };
    }).sort((a, b) => b.pct - a.pct);
  }

  // ==================== 3. DÖNEM KARŞILAŞTIRMA (GEÇEN AY vs 6 AY ORT.) ====================
  function comparePeriods(transactions, currentYm, mode = 'prev', baseCurrency, excludeCard = false, tagFilter = 'all') {
    const A = window.AnalyticsService;
    const M = window.TxMeta;
    const baseTxs = tagFilter && tagFilter !== 'all' && M
      ? transactions.filter((t) => M.hasTag(t, tagFilter))
      : transactions;

    const curSum = A.summarizeMonth(baseTxs, currentYm, baseCurrency, excludeCard);
    const curBreak = A.getCategoryBreakdown(baseTxs, currentYm, 'expense', baseCurrency, excludeCard);
    const curCatMap = {};
    curBreak.list.forEach((c) => { curCatMap[c.name] = c; });

    let refIncome = 0, refExpense = 0, refNet = 0;
    const refCatMap = {};
    let refLabel = '';

    if (mode === 'avg6') {
      refLabel = 'Son 6 Ay Ortalaması';
      let monthsWithData = 0;
      for (let i = 1; i <= 6; i++) {
        const pym = A.shiftMonthKey(currentYm, -i);
        const s = A.summarizeMonth(baseTxs, pym, baseCurrency, excludeCard);
        if (s.items.length > 0) monthsWithData++;
        refIncome += s.totalIncome;
        refExpense += s.totalExpense;
        refNet += s.remainingIncome;
        const br = A.getCategoryBreakdown(baseTxs, pym, 'expense', baseCurrency, excludeCard);
        br.list.forEach((c) => {
          refCatMap[c.name] = (refCatMap[c.name] || 0) + c.amount;
        });
      }
      const div = Math.max(1, monthsWithData || 6);
      refIncome /= div;
      refExpense /= div;
      refNet /= div;
      Object.keys(refCatMap).forEach((k) => { refCatMap[k] /= div; });
    } else {
      const prevYm = A.shiftMonthKey(currentYm, -1);
      refLabel = A.getPeriodRange(prevYm).shortLabel;
      const pSum = A.summarizeMonth(baseTxs, prevYm, baseCurrency, excludeCard);
      refIncome = pSum.totalIncome;
      refExpense = pSum.totalExpense;
      refNet = pSum.remainingIncome;
      const pBreak = A.getCategoryBreakdown(baseTxs, prevYm, 'expense', baseCurrency, excludeCard);
      pBreak.list.forEach((c) => { refCatMap[c.name] = c.amount; });
    }

    const pctDiff = (cur, ref) => {
      if (Math.abs(ref) < 0.01) return cur > 0 ? 100 : cur < 0 ? -100 : 0;
      return Math.round(((cur - ref) / Math.abs(ref)) * 100);
    };

    const allCats = new Set([...Object.keys(curCatMap), ...Object.keys(refCatMap)]);
    const catColors = {};
    window.StorageService.getAllCategories('expense').forEach((c) => { catColors[c.name] = c.color; });

    const categories = Array.from(allCats).map((name) => {
      const curAmt = curCatMap[name] ? curCatMap[name].amount : 0;
      const refAmt = refCatMap[name] || 0;
      const diff = curAmt - refAmt;
      return {
        name,
        color: (curCatMap[name] && curCatMap[name].color) || catColors[name] || '#64748b',
        curAmt,
        refAmt,
        diff,
        pct: pctDiff(curAmt, refAmt)
      };
    }).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

    return {
      mode,
      refLabel,
      curIncome: curSum.totalIncome,
      refIncome,
      incomeDiff: curSum.totalIncome - refIncome,
      incomePct: pctDiff(curSum.totalIncome, refIncome),
      curExpense: curSum.totalExpense,
      refExpense,
      expenseDiff: curSum.totalExpense - refExpense,
      expensePct: pctDiff(curSum.totalExpense, refExpense),
      curNet: curSum.remainingIncome,
      refNet,
      netDiff: curSum.remainingIncome - refNet,
      categories
    };
  }

  // ==================== 4. WHAT-IF ("YA ŞÖYLE OLURSA?") SİMÜLATÖRÜ ====================
  function runWhatIfSimulation(transactions, currentYm, baseCurrency, params) {
    const A = window.AnalyticsService;
    const months = Math.min(60, Math.max(12, parseInt(params.months, 10) || 36));
    const incomeRaisePct = Number(params.incomeRaisePct || 0);
    const extraMonthlyIncome = Number(params.extraMonthlyIncome || 0);
    const raiseStartOffset = Math.max(0, parseInt(params.raiseStartOffset, 10) || 0);
    const newInstAmount = Math.max(0, Number(params.newInstAmount || 0));
    const newInstMonths = Math.max(0, parseInt(params.newInstMonths, 10) || 0);
    const newInstStartOffset = Math.max(0, parseInt(params.newInstStartOffset, 10) || 0);
    const closeSeriesKey = params.closeSeriesKey || '';
    const closeStartOffset = Math.max(0, parseInt(params.closeStartOffset, 10) || 0);
    const monthlySavingsCut = Math.max(0, Number(params.monthlySavingsCut || 0));

    const baseProj = A.getProjection(transactions, currentYm, months, baseCurrency, false);
    const baseFreedom = A.getDebtFreedomSummary(transactions, currentYm, baseCurrency);

    const raiseStartYm = A.shiftMonthKey(currentYm, raiseStartOffset);
    const closeStartYm = A.shiftMonthKey(currentYm, closeStartOffset);

    const simTxs = [];
    (transactions || []).forEach((t) => {
      const ym = A.getMonthKey(t.due_date);
      const sKey = t.series_id || (t.installment_total > 1 ? `inst_${t.title}_${t.installment_total}` : '');
      if (closeSeriesKey && sKey === closeSeriesKey && ym >= closeStartYm && !t.is_paid) {
        return;
      }
      const copy = { ...t };
      if (copy.type === 'income' && incomeRaisePct !== 0 && ym >= raiseStartYm) {
        copy.amount = Number((Number(copy.amount) * (1 + incomeRaisePct / 100)).toFixed(2));
      }
      simTxs.push(copy);
    });

    if (newInstAmount > 0 && newInstMonths > 0) {
      const virtualSeries = 'whatif_new_inst';
      for (let i = 0; i < newInstMonths; i++) {
        const ym = A.shiftMonthKey(currentYm, newInstStartOffset + i);
        simTxs.push({
          id: `whatif_i_${i}`,
          series_id: virtualSeries,
          type: 'expense',
          title: 'Yeni Senaryo Taksidi',
          amount: newInstAmount,
          currency: baseCurrency,
          category: 'Diğer Gider',
          due_date: `${ym}-15`,
          is_paid: false,
          installment_index: i + 1,
          installment_total: newInstMonths,
          notes: ''
        });
      }
    }

    for (let i = 0; i < months; i++) {
      const ym = A.shiftMonthKey(currentYm, i);
      if (extraMonthlyIncome !== 0 && i >= raiseStartOffset) {
        simTxs.push({
          id: `whatif_inc_${i}`,
          series_id: null,
          type: extraMonthlyIncome > 0 ? 'income' : 'expense',
          title: 'Senaryo Gelir Farkı',
          amount: Math.abs(extraMonthlyIncome),
          currency: baseCurrency,
          category: extraMonthlyIncome > 0 ? 'Ek Gelir' : 'Diğer Gider',
          due_date: `${ym}-15`,
          is_paid: false,
          installment_index: 1,
          installment_total: 1,
          notes: ''
        });
      }
      if (monthlySavingsCut > 0) {
        simTxs.push({
          id: `whatif_cut_${i}`,
          series_id: null,
          type: 'income',
          title: 'Aylık Gider Tasarrufu',
          amount: monthlySavingsCut,
          currency: baseCurrency,
          category: 'Diğer Gelir',
          due_date: `${ym}-15`,
          is_paid: false,
          installment_index: 1,
          installment_total: 1,
          notes: ''
        });
      }
    }

    const simProj = A.getProjection(simTxs, currentYm, months, baseCurrency, false);
    const simFreedom = A.getDebtFreedomSummary(simTxs, currentYm, baseCurrency);

    const baseEndCum = baseProj.cumulative[baseProj.cumulative.length - 1] || 0;
    const simEndCum = simProj.cumulative[simProj.cumulative.length - 1] || 0;
    const cumDiff = Number((simEndCum - baseEndCum).toFixed(2));
    const avgMonthlyDiff = Number((cumDiff / months).toFixed(2));
    const freedomMonthsDiff = baseFreedom.maxMonthsLeft - simFreedom.maxMonthsLeft;

    return {
      months,
      labels: baseProj.labels,
      baseCumulative: baseProj.cumulative,
      simCumulative: simProj.cumulative,
      baseNets: baseProj.nets,
      simNets: simProj.nets,
      baseEndCum,
      simEndCum,
      cumDiff,
      avgMonthlyDiff,
      baseFreedomLabel: baseFreedom.freedomLabel,
      simFreedomLabel: simFreedom.freedomLabel,
      freedomMonthsDiff
    };
  }

  // ==================== 5. BORÇ ERKEN KAPAMA (KARTOPU / ÇIĞ) HESAPLAYICI ====================
  function buildDebtPortfolio(transactions, currentYm, baseCurrency) {
    const C = window.CurrencyService;
    const A = window.AnalyticsService;
    const M = window.TxMeta;
    const allExpenses = (transactions || []).filter((t) => t.type === 'expense');

    const seriesMap = {};
    allExpenses.forEach((t) => {
      const key = t.series_id || (t.installment_total > 1 ? `inst_${t.title}_${t.installment_total}` : null);
      if (!key) return;
      if (!seriesMap[key]) seriesMap[key] = [];
      seriesMap[key].push(t);
    });

    const debts = [];
    Object.entries(seriesMap).forEach(([key, list]) => {
      list.sort((a, b) => a.due_date.localeCompare(b.due_date));
      const unpaid = list.filter((t) => !t.is_paid && A.getMonthKey(t.due_date) >= currentYm);
      if (!unpaid.length) return;

      const first = unpaid[0];
      const isDebtLike = first.installment_total > 1 || first.category === 'Kredi & Borç' || first.category === 'Kredi Kartı';
      if (!isDebtLike) return;

      let remainingPrincipal = 0;
      unpaid.forEach((t) => {
        const rem = M ? M.parse(t).remainingAmount : Number(t.amount || 0);
        remainingPrincipal += C.convert(rem, t.currency, baseCurrency);
      });
      const monthlyPayment = C.convert(first.amount, first.currency, baseCurrency);
      if (remainingPrincipal < 1 || monthlyPayment < 1) return;

      const defaultRate = first.category === 'Kredi & Borç' ? 3.2 : first.category === 'Kredi Kartı' ? 4.25 : 0;

      debts.push({
        key,
        title: first.title,
        category: first.category,
        balance: Number(remainingPrincipal.toFixed(2)),
        monthlyPayment: Number(monthlyPayment.toFixed(2)),
        remainingMonths: unpaid.length,
        monthlyRatePct: defaultRate
      });
    });

    return debts.sort((a, b) => a.balance - b.balance);
  }

  function simulatePayoffStrategy(debtsInput, { strategy = 'baseline', extraMonthly = 0, rolloverPower = true, lumpSum = 0, rateOverrides = {} }) {
    if (!debtsInput || !debtsInput.length) {
      return { months: 0, totalInterest: 0, order: [], lumpSumTarget: null };
    }

    const items = debtsInput.map((d) => ({
      key: d.key,
      title: d.title,
      balance: Number(d.balance),
      minPay: Number(d.monthlyPayment),
      rate: Math.max(0, Number(rateOverrides[d.key] !== undefined ? rateOverrides[d.key] : d.monthlyRatePct)) / 100,
      closedMonth: null
    }));

    const pickOrder = (arr) => {
      const alive = arr.filter((x) => x.balance > 0.01);
      if (strategy === 'snowball') return alive.sort((a, b) => a.balance - b.balance);
      if (strategy === 'avalanche') return alive.sort((a, b) => b.rate - a.rate || a.balance - b.balance);
      return alive;
    };

    let lumpLeft = Math.max(0, Number(lumpSum || 0));
    let lumpSumTarget = null;
    if (lumpLeft > 0 && strategy !== 'baseline') {
      const targets = pickOrder(items);
      if (targets.length) lumpSumTarget = targets[0].title;
      for (const d of targets) {
        if (lumpLeft <= 0) break;
        const pay = Math.min(d.balance, lumpLeft);
        d.balance = Number((d.balance - pay).toFixed(2));
        lumpLeft -= pay;
        if (d.balance <= 0.01) {
          d.balance = 0;
          d.closedMonth = 0;
        }
      }
    }

    const baseMonthlyBudget = items.reduce((acc, d) => acc + d.minPay, 0);
    let totalInterest = 0;
    let month = 0;
    const MAX_MONTHS = 180;

    while (month < MAX_MONTHS && items.some((d) => d.balance > 0.01)) {
      month++;
      items.forEach((d) => {
        if (d.balance <= 0.01) return;
        const interest = d.balance * d.rate;
        totalInterest += interest;
        d.balance += interest;
      });

      let spentThisMonth = 0;
      items.forEach((d) => {
        if (d.balance <= 0.01) return;
        const pay = Math.min(d.balance, d.minPay);
        d.balance = Number((d.balance - pay).toFixed(2));
        spentThisMonth += pay;
        if (d.balance <= 0.01) {
          d.balance = 0;
          if (d.closedMonth === null) d.closedMonth = month;
        }
      });

      if (strategy !== 'baseline') {
        let extraPool = Math.max(0, Number(extraMonthly || 0));
        if (rolloverPower) {
          extraPool += Math.max(0, baseMonthlyBudget - spentThisMonth);
        }
        const targets = pickOrder(items);
        for (const d of targets) {
          if (extraPool <= 0.01) break;
          const pay = Math.min(d.balance, extraPool);
          d.balance = Number((d.balance - pay).toFixed(2));
          extraPool -= pay;
          if (d.balance <= 0.01) {
            d.balance = 0;
            if (d.closedMonth === null) d.closedMonth = month;
          }
        }
      }
    }

    const order = items
      .slice()
      .sort((a, b) => (a.closedMonth ?? 999) - (b.closedMonth ?? 999))
      .map((d) => ({ title: d.title, closedMonth: d.closedMonth ?? month }));

    return {
      months: month,
      totalInterest: Number(totalInterest.toFixed(2)),
      order,
      lumpSumTarget
    };
  }

  function comparePayoffStrategies(debtsInput, opts) {
    const baseline = simulatePayoffStrategy(debtsInput, { strategy: 'baseline', extraMonthly: 0, rolloverPower: false, lumpSum: 0, rateOverrides: opts.rateOverrides || {} });
    const snowball = simulatePayoffStrategy(debtsInput, { ...opts, strategy: 'snowball' });
    const avalanche = simulatePayoffStrategy(debtsInput, { ...opts, strategy: 'avalanche' });
    return {
      baseline,
      snowball: {
        ...snowball,
        monthsSaved: Math.max(0, baseline.months - snowball.months),
        interestSaved: Math.max(0, Number((baseline.totalInterest - snowball.totalInterest).toFixed(2)))
      },
      avalanche: {
        ...avalanche,
        monthsSaved: Math.max(0, baseline.months - avalanche.months),
        interestSaved: Math.max(0, Number((baseline.totalInterest - avalanche.totalInterest).toFixed(2)))
      }
    };
  }

  // ==================== 6. BANKA EKSTRESİ (PDF / EXCEL / CSV) AYRIŞTIRICI ====================
  const loadedScripts = {};
  function loadScriptOnce(url) {
    if (loadedScripts[url]) return loadedScripts[url];
    loadedScripts[url] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        delete loadedScripts[url];
        reject(new Error('Gerekli kütüphane yüklenemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.'));
      };
      document.head.appendChild(s);
    });
    return loadedScripts[url];
  }

  async function ensurePdfJs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    await loadScriptOnce('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
    if (!window.pdfjsLib) throw new Error('PDF okuyucu başlatılamadı.');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
    return window.pdfjsLib;
  }

  async function ensureSheetJs() {
    if (window.XLSX) return window.XLSX;
    await loadScriptOnce('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
    if (!window.XLSX) throw new Error('Excel okuyucu başlatılamadı.');
    return window.XLSX;
  }

  function detectDelimiter(sampleLines) {
    const candidates = [';', '\t', ','];
    let best = ';';
    let bestScore = -1;
    candidates.forEach((sep) => {
      const counts = sampleLines.slice(0, 6).map((l) => l.split(sep).length);
      const minC = Math.min(...counts);
      const maxC = Math.max(...counts);
      if (minC >= 2 && (minC * 10 - (maxC - minC)) > bestScore) {
        bestScore = minC * 10 - (maxC - minC);
        best = sep;
      }
    });
    return best;
  }

  function parseCsvLine(line, sep) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === sep && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function buildTabularResult(rows, sourceKind = 'csv') {
    if (!rows || rows.length < 2) {
      throw new Error('En az bir başlık satırı ve bir işlem satırı bulunmalıdır.');
    }

    // Banka Excel/CSV dosyalarındaki üst bilgi satırlarını atlayıp gerçek tablo başlığını bul
    let headerIdx = 0;
    const scanLimit = Math.min(25, rows.length - 1);
    let bestHeaderScore = -1;
    for (let i = 0; i < scanLimit; i++) {
      const joined = rows[i].map((c) => String(c || '').toLocaleLowerCase('tr')).join(' | ');
      let sc = 0;
      if (joined.includes('tarih') || joined.includes('date')) sc += 3;
      if (joined.includes('açıklama') || joined.includes('aciklama') || joined.includes('işlem') || joined.includes('islem') || joined.includes('detay')) sc += 3;
      if (joined.includes('tutar') || joined.includes('miktar') || joined.includes('amount') || joined.includes('borç') || joined.includes('harcama')) sc += 3;
      if (joined.includes('bakiye') || joined.includes('tür') || joined.includes('para birimi')) sc += 1;
      if (sc > bestHeaderScore && rows[i].filter((c) => String(c || '').trim() !== '').length >= 2) {
        bestHeaderScore = sc;
        headerIdx = i;
      }
    }

    const headers = rows[headerIdx].map((h, i) => String(h || '').trim() || `Sütun ${i + 1}`);
    const dataRows = rows
      .slice(headerIdx + 1)
      .map((r) => r.map((c) => String(c ?? '').trim()))
      .filter((r) => r.some((cell) => cell !== ''));

    const lower = headers.map((h) => h.toLocaleLowerCase('tr'));
    const findIdx = (keywords, excludeKeywords = []) => lower.findIndex((h) =>
      keywords.some((k) => h.includes(k)) && !excludeKeywords.some((ex) => h.includes(ex))
    );

    let dateCol = findIdx(['işlem tarihi', 'tarih', 'date', 'vade', 'gün'], ['son ödeme', 'kesim']);
    let descCol = findIdx(['açıklama', 'aciklama', 'işlem açıklaması', 'üye işyeri', 'işlem', 'islem', 'başlık', 'detay', 'description', 'merchant'], ['tarih', 'tutar', 'tip', 'tür']);
    let amountCol = findIdx(['işlem tutarı', 'tutar', 'miktar', 'amount', 'borç', 'harcama', 'tl', 'try'], ['bakiye', 'limit', 'puan']);
    let typeCol = findIdx(['borç/alacak', 'tür', 'tur', 'tip', 'yön', 'yon', 'type', 'durum']);

    if (dateCol < 0) dateCol = 0;
    if (descCol < 0) descCol = Math.min(1, headers.length - 1);
    if (amountCol < 0) amountCol = Math.min(2, headers.length - 1);

    return {
      sourceKind,
      headers,
      dataRows,
      suggested: { dateCol, descCol, amountCol, typeCol }
    };
  }

  function parseDelimitedText(rawText) {
    const lines = String(rawText || '')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) {
      throw new Error('En az bir başlık satırı ve bir işlem satırı bulunmalıdır.');
    }
    const sep = detectDelimiter(lines);
    const rows = lines.map((l) => parseCsvLine(l, sep));
    return buildTabularResult(rows, 'csv');
  }

  async function parseExcelStatementFile(file) {
    const XLSX = await ensureSheetJs();
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    if (!wb.SheetNames || !wb.SheetNames.length) {
      throw new Error('Excel dosyasında okunabilir sayfa bulunamadı.');
    }
    let bestRows = [];
    for (const sName of wb.SheetNames) {
      const sheet = wb.Sheets[sName];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, dateNF: 'dd.mm.yyyy', defval: '' });
      if (rows.length > bestRows.length) bestRows = rows;
    }
    return buildTabularResult(bestRows, 'excel');
  }

  const TR_MONTHS = {
    oca: '01', ocak: '01',
    sub: '02', şub: '02', subat: '02', şubat: '02',
    mar: '03', mart: '03',
    nis: '04', nisan: '04',
    may: '05', mayis: '05', mayıs: '05',
    haz: '06', haziran: '06',
    tem: '07', temmuz: '07',
    agu: '08', ağu: '08', agustos: '08', ağustos: '08',
    eyl: '09', eylul: '09', eylül: '09',
    eki: '10', ekim: '10',
    kas: '11', kasim: '11', kasım: '11',
    ara: '12', aralik: '12', aralık: '12'
  };

  function parseTurkishDate(raw, fallbackYear = null) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const firstTok = s.split(/\s+/)[0];
    let m = firstTok.match(/^(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})$/);
    if (m) {
      const mo = Number(m[2]), dy = Number(m[3]);
      if (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
        return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      }
    }
    m = firstTok.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})$/);
    if (m) {
      const dy = Number(m[1]), mo = Number(m[2]);
      if (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
        const y = m[3].length === 2 ? `20${m[3]}` : m[3];
        return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      }
    }
    // DD.MM (yıl belirtilmemişse ekstre yılı kullanılır)
    m = firstTok.match(/^(\d{1,2})[.\/-](\d{1,2})$/);
    if (m && fallbackYear) {
      const dy = Number(m[1]), mo = Number(m[2]);
      if (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
        return `${fallbackYear}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      }
    }
    // "15 Ara 2026" veya "15 Aralık 2026"
    m = s.match(/^(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)(?:\s+(\d{4}))?/);
    if (m) {
      const key = m[2].toLocaleLowerCase('tr').slice(0, 3);
      const mo = TR_MONTHS[m[2].toLocaleLowerCase('tr')] || TR_MONTHS[key];
      const yr = m[3] || fallbackYear;
      if (mo && yr) {
        return `${yr}-${mo}-${m[1].padStart(2, '0')}`;
      }
    }
    return null;
  }

  function parseTurkishNumber(raw) {
    let s = String(raw || '').trim();
    if (!s) return NaN;
    let negative = false;
    if (s.startsWith('(') && s.endsWith(')')) {
      negative = true;
      s = s.slice(1, -1);
    }
    if (s.startsWith('-') || s.endsWith('-')) negative = true;
    s = s.replace(/[^\d.,]/g, '');
    if (!s) return NaN;

    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (lastDot > lastComma) {
      // 1.250.00 veya 1250.50 kontrolü; 1.450 gibi binlik nokta ayrımı
      const afterDot = s.slice(lastDot + 1);
      if (afterDot.length === 3 && lastComma === -1) {
        s = s.replace(/\./g, '');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if (lastComma >= 0) {
      s = s.replace(',', '.');
    }
    const val = parseFloat(s);
    if (isNaN(val)) return NaN;
    return negative ? -Math.abs(val) : val;
  }

  // Türkiye bankaları PDF ekstre ayrıştırıcısı
  // (İş Bankası Maximum, Ziraat, Garanti, Yapı Kredi, Akbank, QNB, VakıfBank, Halkbank, Enpara)
  async function extractPdfVisualLines(file, password = null) {
    const pdfjsLib = await ensurePdfJs();
    const buf = await file.arrayBuffer();
    const loadParams = { data: new Uint8Array(buf) };
    if (password) loadParams.password = password;

    const pdf = await pdfjsLib.getDocument(loadParams).promise;
    const allLines = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const rowBuckets = [];

      tc.items.forEach((item) => {
        const rawStr = String(item.str || '');
        if (!rawStr) return;

        // Dikey döndürülmüş kenar metinlerini (ör. dikey Belge Numarası / Müşteri No) filtrele
        const tr = item.transform || [1, 0, 0, 1, 0, 0];
        if (Math.abs(tr[1]) > 0.05 || Math.abs(tr[2]) > 0.05) return;

        const x = tr[4] || 0;
        const y = tr[5] || 0;
        const w = Math.abs(item.width || 0);
        const fs = Math.max(5, Math.hypot(tr[0] || 0, tr[1] || 0) || Math.abs(tr[3] || 0) || 8);

        const isSpace = !rawStr.trim();

        let bucket = rowBuckets.find((b) => Math.abs(b.y - y) <= 3.2);
        if (!bucket) {
          bucket = { y, page: p, items: [] };
          rowBuckets.push(bucket);
        }
        bucket.items.push({ str: rawStr, isSpace, x, x1: x + w, w, fs });
      });

      // Sayfada yukarıdan aşağıya, her satırda soldan sağa sırala
      rowBuckets.sort((a, b) => b.y - a.y);

      rowBuckets.forEach((b) => {
        b.items.sort((a, c) => a.x - c.x);

        // Parçalanmış PDF metin öbeklerini (ör. "21/11/20"+"26", "316,"+"67") yatay boşluğa göre gerçek hücrelere birleştir
        const cells = [];
        let pendingSpace = false;
        b.items.forEach((it) => {
          if (it.isSpace) {
            if (cells.length) pendingSpace = true;
            return;
          }
          if (!cells.length) {
            cells.push({ text: it.str, x0: it.x, x1: it.x1, fs: it.fs });
            pendingSpace = false;
            return;
          }
          const prev = cells[cells.length - 1];
          const gap = it.x - prev.x1;
          const refFs = Math.max(prev.fs, it.fs, 7);

          if (gap > refFs * 0.52) {
            // Sütun ayrımı (ör. Açıklama -> Tutar -> Taksit Bilgisi -> MaxiPuan)
            cells.push({ text: it.str, x0: it.x, x1: it.x1, fs: it.fs });
          } else if (pendingSpace || gap > refFs * 0.16) {
            // Aynı sütun içinde kelime boşluğu (ör. Tarih -> Açıklama veya kelime -> kelime)
            const needsSpace = !/\s$/.test(prev.text) && !/^\s/.test(it.str);
            prev.text += (needsSpace ? ' ' : '') + it.str;
            prev.x1 = Math.max(prev.x1, it.x1);
            prev.fs = Math.max(prev.fs, it.fs);
          } else {
            // Bitişik parçalar: boşluksuz birleştir (ör. "316," + "67" => "316,67", "21/11/20" + "26" => "21/11/2026")
            prev.text += it.str;
            prev.x1 = Math.max(prev.x1, it.x1);
            prev.fs = Math.max(prev.fs, it.fs);
          }
          pendingSpace = false;
        });

        const cleanCells = cells
          .map((c) => ({
            text: c.text.replace(/\s{2,}/g, ' ').trim(),
            x0: c.x0,
            x1: c.x1,
            cx: (c.x0 + c.x1) / 2
          }))
          .filter((c) => c.text.length > 0);

        if (!cleanCells.length) return;
        const joined = cleanCells.map((c) => c.text).join(' ').replace(/\s{2,}/g, ' ').trim();
        allLines.push({ page: p, y: b.y, cells: cleanCells, text: joined });
      });
    }

    return { numPages: pdf.numPages, lines: allLines };
  }

  function parsePdfVisualLines(lines, docTypeHint = 'auto') {
    const fullTextLower = lines.map((l) => l.text.toLocaleLowerCase('tr')).join('\n');

    // Ekstre yılını tespit et
    let statementYear = new Date().getFullYear();
    const yearMatches = fullTextLower.match(/\b(202[0-9])\b/g);
    if (yearMatches && yearMatches.length) {
      const freq = {};
      yearMatches.forEach((y) => { freq[y] = (freq[y] || 0) + 1; });
      statementYear = Number(Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0]);
    }

    // Belge türü (Kredi Kartı vs Vadesiz Hesap)
    const isCardDoc = docTypeHint === 'card'
      ? true
      : docTypeHint === 'bank'
        ? false
        : (
            fullTextLower.includes('kredi kart') ||
            fullTextLower.includes('hesap özeti') ||
            fullTextLower.includes('maximum') ||
            fullTextLower.includes('bonus') ||
            fullTextLower.includes('worldcard') ||
            fullTextLower.includes('axess') ||
            fullTextLower.includes('paraf') ||
            fullTextLower.includes('dönem borcu') ||
            fullTextLower.includes('asgari ödeme') ||
            fullTextLower.includes('hesap kesim')
          );

    // Ekstre toplam borcunu (varsa) sağlama göstergesi için yakala
    let statementTotal = null;
    for (const ln of lines) {
      const tl = ln.text.toLocaleLowerCase('tr');
      if (tl.includes('hesap özeti borcu') || tl.includes('dönem borcu') || /^toplam\b/.test(tl)) {
        const m = ln.text.match(/((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})/);
        if (m) {
          const v = parseTurkishNumber(m[1]);
          if (!isNaN(v) && v > 0) {
            statementTotal = v;
            break;
          }
        }
      }
    }

    // Tablo başlık satırından TUTAR, TAKSİT BİLGİSİ, MAXIPUAN ve BAKİYE sütun konumlarını yakala
    let tutarCol = null;
    let taksitCol = null;
    let puanCol = null;
    let balanceCol = null;

    for (const ln of lines) {
      const tl = ln.text.toLocaleLowerCase('tr');
      if ((tl.includes('tarih') || tl.includes('açıklama') || tl.includes('işlem')) && (tl.includes('tutar') || tl.includes('borç'))) {
        const cells = ln.cells || [];
        cells.forEach((c) => {
          const cl = c.text.toLocaleLowerCase('tr');
          if ((cl.includes('tutar') || cl === 'borç') && !cl.includes('asgari') && !cl.includes('toplam')) {
            tutarCol = c;
          } else if (cl.includes('taksit')) {
            taksitCol = c;
          } else if (cl.includes('maxipuan') || cl.includes('puan') || cl.includes('chip')) {
            puanCol = c;
          } else if (cl.includes('bakiye')) {
            balanceCol = c;
          }
        });
        if (tutarCol) break;
      }
    }

    const hasBalanceCol = Boolean(balanceCol) || (fullTextLower.includes('bakiye') && !isCardDoc);
    const hasPointsCol = Boolean(puanCol) || (isCardDoc && (fullTextLower.includes('maxipuan') || fullTextLower.includes('chip-para') || fullTextLower.includes('worldpuan')));

    const SKIP_RE = /(bir\s+önceki|önceki\s+hesap|önceki\s+dönem|donem\s+borcu|dönem\s+borcu|hesap\s+özeti\s+borcu|asgari\s+ödeme|asgari\s+odeme|son\s+ödeme\s+tarihi|hesap\s+kesim\s+tarihi|kullanılabilir\s+limit|kart\s+limiti|toplam\s+limit|toplam\s+harcama|toplam\s+borç|aylık\s+taksitli|kalan\s+taksitli|devreden\s+bakiye|açılış\s+bakiyesi|kapanış\s+bakiyesi|sanal\s+kart\s+no|ödemeleriniz\s+için|odemeleriniz\s+icin|sayfa\s*\d|mersis|vergi\s+dairesi|müşteri\s+hizmetleri|çağrı\s+merkezi|www\.isbank|maximum\.com|iban\s*:|kart\s+no\s*:|hesap\s+no\s*:|akdi\s+faiz|gecikme\s+faiz|kkdf|bsmv\s+oran)/i;
    const REPAY_RE = /(hesaptan\s+aktarım|hesaptan\s+aktarim|teşekkür|tesekkur|otomatik\s+ödeme|kart\s+ödeme|borç\s+ödeme|borc\s+odeme|hesaptan\s+ödeme|eft.*kart|havale.*kart|iade|iptal|nakit\s+iade|puan\s+kullanım|artı\s+bakiye)/i;
    const PUAN_DESC_RE = /(maxipuan|puan\s+yükleme|puan\s+yukleme|puan\s+kazan|kampanya\s+puan|chip-para|worldpuan|bonus\s+yükleme)/i;

    // Tarih deseninde \b zorunluluğu yok ("06/11/2026ELVAN" ve "10/11/20269931..." durumları için)
    const DATE_START_RE = /^(\d{1,2}[.\/-]\d{1,2}(?:[.\/-]\d{2,4})?|\d{4}-\d{2}-\d{2})/;
    const CELL_AMOUNT_RE = /^([+-]?\s*(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}\s*[+-]?(?:\s*(?:TL|TRY|USD|EUR|GBP|B|A))?)$/i;
    const INLINE_AMOUNT_RE = /([+-]?\s*(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}\s*[+-]?(?:\s*(?:TL|TRY|USD|EUR|GBP|B|A))?)/gi;

    const rows = [];
    let skippedPointsCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      const txt = ln.text;
      if (SKIP_RE.test(txt)) continue;

      const dm = txt.match(DATE_START_RE);
      if (!dm) continue;

      const isoDate = parseTurkishDate(dm[1], statementYear);
      if (!isoDate) continue;

      const cells = ln.cells && ln.cells.length ? ln.cells : [{ text: txt, x0: 0, x1: 0, cx: 0 }];

      const amountCandidates = [];
      const taksitParts = [];
      const descParts = [];
      let sawPointsOnlyCell = false;

      cells.forEach((c) => {
        const cTxt = c.text.trim();
        if (!cTxt) return;

        // 1) MaxiPuan / Puan sütununda mı?
        const inPuanCol = puanCol && (
          c.x0 >= puanCol.x0 - 16 ||
          (tutarCol && Math.abs(c.cx - puanCol.cx) < Math.abs(c.cx - tutarCol.cx))
        );
        if (inPuanCol) {
          if (CELL_AMOUNT_RE.test(cTxt)) sawPointsOnlyCell = true;
          return;
        }

        // 2) Taksit Bilgisi sütununda mı? (örn. "2/6 taksidi (6.506,15)")
        const inTaksitCol = taksitCol && c.x0 >= taksitCol.x0 - 14 && (!puanCol || c.x1 <= puanCol.x0 + 8);
        if (inTaksitCol) {
          taksitParts.push(cTxt);
          return;
        }

        // 3) Vadesiz hesap Bakiye sütununda mı?
        const inBalanceCol = !isCardDoc && balanceCol && tutarCol && (
          Math.abs(c.cx - balanceCol.cx) < Math.abs(c.cx - tutarCol.cx)
        );
        if (inBalanceCol) {
          return;
        }

        // 4) Parantez içi toplam tutar (ör. "(6.506,15)") asla işlem tutarı değildir
        if (/^\([^)]*\)$/.test(cTxt)) {
          if (/\d\s*\/\s*\d/.test(cTxt)) taksitParts.push(cTxt);
          return;
        }

        // 5) Doğrudan tutar hücresi mi?
        const am = cTxt.match(CELL_AMOUNT_RE);
        if (am) {
          const num = parseTurkishNumber(am[1]);
          if (!isNaN(num) && Math.abs(num) >= 0.01 && Math.abs(num) < 50000000) {
            // Eğer TUTAR sütunu belliyse ve bu hücre TUTAR sütunundan aşırı uzaktaysa (ör. sağdaki puan/bakiye) alma
            if (tutarCol && c.x0 > tutarCol.x1 + 35) {
              sawPointsOnlyCell = true;
              return;
            }
            amountCandidates.push({
              raw: am[1].trim(),
              val: num,
              x0: c.x0,
              x1: c.x1,
              cx: c.cx,
              hasPlus: am[1].includes('+'),
              hasMinus: am[1].includes('-'),
              hasA: /\bA$/i.test(am[1].trim()),
              hasB: /\bB$/i.test(am[1].trim())
            });
            return;
          }
        }

        // 6) Açıklama hücresi (veya taksit bilgisi içeren metin)
        descParts.push(cTxt);
      });

      // Fallback: Eğer başlık satırı hiç yakalanmadıysa ve tutar açıklama hücresine yapışıksa satır içi tara
      if (!amountCandidates.length && !tutarCol && !sawPointsOnlyCell) {
        let m;
        INLINE_AMOUNT_RE.lastIndex = 0;
        const strippedParens = txt.replace(/\([^)]*\)/g, ' ');
        while ((m = INLINE_AMOUNT_RE.exec(strippedParens)) !== null) {
          const rawStr = m[1].trim();
          const num = parseTurkishNumber(rawStr);
          if (!isNaN(num) && Math.abs(num) >= 0.01 && Math.abs(num) < 50000000) {
            amountCandidates.push({
              raw: rawStr,
              val: num,
              x0: 0,
              x1: 0,
              cx: 0,
              hasPlus: rawStr.includes('+'),
              hasMinus: rawStr.includes('-'),
              hasA: /\bA$/i.test(rawStr),
              hasB: /\bB$/i.test(rawStr)
            });
          }
        }
      }

      // Sadece MaxiPuan / puan yükleme satırıysa (TUTAR sütunu boşsa) tamamen atla
      if (!amountCandidates.length) {
        if (sawPointsOnlyCell) skippedPointsCount++;
        continue;
      }

      // Birden fazla tutar adayı kaldıysa TUTAR sütununa en yakın olanı seç
      let chosen = amountCandidates[amountCandidates.length - 1];
      if (amountCandidates.length >= 2) {
        if (tutarCol) {
          chosen = amountCandidates.reduce((best, cur) =>
            Math.abs(cur.cx - tutarCol.cx) < Math.abs(best.cx - tutarCol.cx) ? cur : best
          );
        } else if (hasBalanceCol || hasPointsCol) {
          chosen = amountCandidates[amountCandidates.length - 2];
        }
      }

      // Açıklamayı temizle
      let desc = descParts.join(' ').trim();
      desc = desc.replace(DATE_START_RE, '').trim();
      desc = desc.replace(/^\d{2}:\d{2}(?::\d{2})?\s+/, '');
      if (!tutarCol) {
        const idx = desc.lastIndexOf(chosen.raw);
        if (idx >= 0) desc = (desc.slice(0, idx) + ' ' + desc.slice(idx + chosen.raw.length)).trim();
      }
      desc = desc.replace(/\b(?:TL|TRY|USD|EUR|GBP)\b\s*$/i, '').replace(/\s{2,}/g, ' ').trim();
      if (!desc || desc.length < 2) continue;

      // Başlık olmadan okunan PDF'lerde MaxiPuan yükleme satırı yakalandıysa atla
      if (!tutarCol && isCardDoc && PUAN_DESC_RE.test(desc)) {
        skippedPointsCount++;
        continue;
      }

      // Taksit bilgisi varsa (ör. "2/6 taksidi (6.506,15)") sadeleştirip açıklamadan ayrı tut
      let instIdx = 1, instTot = 1;
      const taksitJoined = taksitParts.join(' ');
      const im = (taksitJoined || desc).match(/(?:\(|^|\s)(\d{1,2})\s*\/\s*(\d{1,2})(?:\)|\s|$)/);
      if (im) {
        const a = parseInt(im[1], 10), b = parseInt(im[2], 10);
        if (b >= 2 && b <= 36 && a >= 1 && a <= b) {
          instIdx = a;
          instTot = b;
        }
      }

      // Yön (Gelir / Gider) & Kart borç ödemesi / iade tespiti
      let direction = 'Gider';
      let isRepaymentOrRefund = false;
      if (isCardDoc) {
        if (chosen.hasA || chosen.hasMinus || chosen.val < 0 || REPAY_RE.test(desc)) {
          direction = 'Gelir';
          isRepaymentOrRefund = true;
        } else {
          direction = 'Gider';
        }
      } else {
        if (chosen.hasMinus || chosen.hasB || chosen.val < 0) direction = 'Gider';
        else if (chosen.hasPlus || chosen.hasA || chosen.val > 0) direction = 'Gelir';
      }

      const signedAmt = direction === 'Gider' ? -Math.abs(chosen.val) : Math.abs(chosen.val);

      rows.push({
        row: [isoDate, desc, signedAmt.toFixed(2).replace('.', ','), direction],
        flag: {
          preUnchecked: isCardDoc && isRepaymentOrRefund,
          instIdx,
          instTot
        }
      });
    }

    return {
      sourceKind: 'pdf',
      docType: isCardDoc ? 'card' : 'bank',
      statementTotal,
      skippedPointsCount,
      headers: ['Tarih', 'Açıklama', 'Tutar', 'Tür'],
      dataRows: rows.map((r) => r.row),
      rowFlags: rows.map((r) => r.flag),
      suggested: { dateCol: 0, descCol: 1, amountCol: 2, typeCol: 3 }
    };
  }

  async function parsePdfStatementFile(file, { docTypeHint = 'auto', password = null } = {}) {
    const extracted = await extractPdfVisualLines(file, password);
    if (!extracted.lines.length) {
      throw new Error('Bu PDF metin içermiyor (taranmış görsel PDF olabilir). Bankanızın metin tabanlı PDF veya Excel ekstresini kullanın.');
    }
    const parsed = parsePdfVisualLines(extracted.lines, docTypeHint);
    parsed.numPages = extracted.numPages;
    parsed.rawLines = extracted.lines;
    return parsed;
  }

  // Türkiye işyerlerine göre akıllı kategori tahmini
  function guessCategoryFromTitle(title, type, fallbackCat) {
    if (type === 'income') {
      const l = String(title || '').toLocaleLowerCase('tr');
      if (l.includes('maaş') || l.includes('maas') || l.includes('ek ders')) return 'Maaş';
      if (l.includes('kira') || l.includes('temettü') || l.includes('faiz')) return 'Kira & Yatırım';
      return fallbackCat || 'Diğer Gelir';
    }
    const l = String(title || '').toLocaleLowerCase('tr');
    const rules = [
      { cat: 'Market & Gıda', keys: ['migros', 'bim ', ' bim', 'a101', 'şok', 'sok market', 'carrefour', 'file market', 'tarım kredi', 'macrocenter', 'getir', 'yemeksepeti', 'trendyol yemek', 'starbucks', 'kahve', 'fırın', 'kasap', 'manav', 'market', 'gıda', 'restoran', 'lokanta', 'kebap', 'köfteci', 'kofteci', 'döner', 'doner', 'pasta', 'şekerleme', 'fırıncı', 'çitlekçi', 'citlekci', 'gross', 'file ', 'oba gıda', 'abone gıda', 'burger', 'pizza', 'cafe', 'kafe'] },
      { cat: 'Ulaşım & Araç', keys: ['opet', 'shell', 'petrol ofisi', 'total', 'aytemiz', 'tp petrol', 'akaryakıt', 'yakıt', 'lpg', 'hgs', 'ogs', 'otopark', 'tüvtürk', 'lastik', 'oto ', 'servis', 'uber', 'taksi', 'thy', 'pegasus', 'ajet', 'tcdd', 'metro'] },
      { cat: 'Faturalar', keys: ['turkcell', 'vodafone', 'türk telekom', 'turk telekom', 'superonline', 'turknet', 'enerjisa', 'başkent elektrik', 'başkentgaz', 'igdaş', 'iski', 'aski', 'elektrik', 'doğalgaz', 'su fatur', 'belediye', 'aidat', 'fatura'] },
      { cat: 'Sağlık', keys: ['eczane', 'hastane', 'poliklinik', 'sağlık', 'saglik', 'diş ', 'optik', 'gözlük', 'medikal', 'tıp merkezi'] },
      { cat: 'Eğitim & Çocuk', keys: ['anaokulu', 'kreş', 'okul', 'kırtasiye', 'kitap', 'd&r', 'oyuncak', 'toyzz', 'mimardan', 'çocuk', 'ebek', 'ebebek', 'civil', 'kurs', 'üniversite'] },
      { cat: 'Abonelikler', keys: ['netflix', 'spotify', 'youtube', 'apple.com', 'icloud', 'google *', 'amazon prime', 'disney', 'exxen', 'blutv', 'tod ', 'gain', 'chatgpt', 'openai', 'adobe', 'microsoft', 'gym', 'macfit'] },
      { cat: 'Giyim & Kişisel', keys: ['lc waikiki', 'lcw', 'defacto', 'koton', 'zara', 'mango', 'mavi ', 'boyner', 'flo ', 'decathlon', 'gratis', 'watsons', 'rossmann', 'kuaför', 'berber', 'giyim', 'ayakkabı'] },
      { cat: 'Kredi & Borç', keys: ['kredi taksit', 'konut kredisi', 'ihtiyaç kredisi', 'taşıt kredisi', 'taksitli nakit'] },
      { cat: 'Konut & Kira', keys: ['kira', 'koçtaş', 'bauhaus', 'ikea', 'tekzen', 'nalbur', 'mobilya', 'demirbaş'] }
    ];

    const availableCats = new Set(window.StorageService.getAllCategories('expense').map((c) => c.name));
    for (const r of rules) {
      if (availableCats.has(r.cat) && r.keys.some((k) => l.includes(k))) {
        return r.cat;
      }
    }
    return fallbackCat || 'Kredi Kartı';
  }

  function buildStatementTransactions(parsed, mapping, defaults) {
    const M = window.TxMeta;
    const out = [];
    const today = window.StorageService.todayISO();

    parsed.dataRows.forEach((row, idx) => {
      const rawDate = row[mapping.dateCol] || '';
      const rawDesc = row[mapping.descCol] || '';
      const rawAmt = row[mapping.amountCol] || '';
      const rawType = mapping.typeCol >= 0 ? (row[mapping.typeCol] || '') : '';

      const dueDate = parseTurkishDate(rawDate) || today;
      const numVal = parseTurkishNumber(rawAmt);
      if (isNaN(numVal) || Math.abs(numVal) < 0.01) return;

      let type = defaults.defaultType || 'expense';
      const tl = rawType.toLocaleLowerCase('tr');
      if (defaults.signMode === 'all_expense') {
        type = 'expense';
      } else if (defaults.signMode === 'all_income') {
        type = 'income';
      } else if (tl.includes('gelir') || tl.includes('alacak') || tl.includes('gelen') || tl.includes('iade') || tl.includes('credit') || tl === '+') {
        type = 'income';
      } else if (tl.includes('gider') || tl.includes('borç') || tl.includes('borc') || tl.includes('giden') || tl.includes('harcama') || tl.includes('debit') || tl === '-') {
        type = 'expense';
      } else if (defaults.signMode === 'signed') {
        type = numVal >= 0 ? 'income' : 'expense';
      }

      const title = (rawDesc || `Ekstre Satırı ${idx + 1}`).trim().slice(0, 100);
      const baseCat = type === 'income' ? (defaults.incomeCategory || 'Diğer Gelir') : (defaults.expenseCategory || 'Kredi Kartı');
      const finalCat = defaults.autoCategory ? guessCategoryFromTitle(title, type, baseCat) : baseCat;

      const flag = (parsed.rowFlags && parsed.rowFlags[idx]) ? parsed.rowFlags[idx] : {};

      // Taksit bilgisi PDF TAKSİT sütunundan veya açıklamadan (2/6) yakala
      let instIdx = flag.instIdx || 1;
      let instTot = flag.instTot || 1;
      if (instTot <= 1) {
        const im = title.match(/(?:\(|^|\s)(\d{1,2})\s*\/\s*(\d{1,2})(?:\)|\s|$)/);
        if (im) {
          const a = parseInt(im[1], 10), b = parseInt(im[2], 10);
          if (b >= 2 && b <= 36 && a >= 1 && a <= b) {
            instIdx = a;
            instTot = b;
          }
        }
      }

      const sourceNote = parsed.sourceKind === 'pdf'
        ? 'PDF ekstreden aktarıldı'
        : parsed.sourceKind === 'excel'
          ? 'Excel ekstreden aktarıldı'
          : 'Banka ekstresinden aktarıldı';

      const notes = M
        ? M.compose({ cleanNotes: sourceNote, tags: defaults.tags || [] })
        : sourceNote;

      out.push({
        id: window.StorageService.uuid(),
        series_id: null,
        card_id: defaults.paymentMethod === 'card' ? (defaults.cardId || null) : null,
        type,
        title,
        amount: Number(Math.abs(numVal).toFixed(2)),
        currency: defaults.currency || window.CurrencyService.getBaseCurrency(),
        category: finalCat,
        subcategory: '',
        payment_method: defaults.paymentMethod || 'card',
        due_date: dueDate,
        is_paid: Boolean(defaults.markPaid),
        paid_at: defaults.markPaid ? new Date().toISOString() : null,
        recurrence: 'none',
        installment_index: instIdx,
        installment_total: instTot,
        notes,
        _preUnchecked: Boolean(flag.preUnchecked),
        updated_at: new Date().toISOString()
      });
    });

    return out;
  }

  async function readFileSmartEncoding(file) {
    const buf = await file.arrayBuffer();
    const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    if (!utf8.includes('\uFFFD')) return utf8;
    try {
      return new TextDecoder('windows-1254').decode(buf);
    } catch (e) {
      return utf8;
    }
  }

  // ==================== 7. HIZLI 4 HANELİ PIN KİLİDİ ====================
  async function hashPin(pin) {
    const clean = String(pin || '').trim();
    const input = `artieksi_pin_salt_v36::${clean}`;
    if (window.crypto && window.crypto.subtle) {
      const data = new TextEncoder().encode(input);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fnv_${(h >>> 0).toString(16)}`;
  }

  function isPinEnabled() {
    try { return Boolean(localStorage.getItem(KEYS.PIN_HASH)); } catch (e) { return false; }
  }

  function getPinSettings() {
    return { autoLockSec: 60, ...readJson(KEYS.PIN_SETTINGS, {}) };
  }

  function savePinSettings(partial) {
    writeJson(KEYS.PIN_SETTINGS, { ...getPinSettings(), ...partial });
  }

  async function setPin(pin) {
    if (!/^\d{4}$/.test(String(pin))) throw new Error('PIN tam olarak 4 rakamdan oluşmalıdır.');
    const h = await hashPin(pin);
    localStorage.setItem(KEYS.PIN_HASH, h);
  }

  async function verifyPin(pin) {
    const saved = localStorage.getItem(KEYS.PIN_HASH);
    if (!saved) return true;
    const h = await hashPin(pin);
    return h === saved;
  }

  function clearPin() {
    localStorage.removeItem(KEYS.PIN_HASH);
  }

  // ==================== BULUT SENKRON YARDIMCILARI ====================
  function getGroupRawState(gid = null) {
    const targetGid = gid || getGid();
    const updMap = getUpdatedMap();
    return {
      assets: getAssets(targetGid),
      category_limits: getCategoryLimits(targetGid),
      net_worth_history: getNetWorthHistory(targetGid),
      updated_at: updMap[targetGid] || null
    };
  }

  function setGroupRawState(gid, data) {
    if (!gid || !data) return;
    if (Array.isArray(data.assets)) setGroupAssets(gid, data.assets, true);
    if (data.category_limits && typeof data.category_limits === 'object') {
      saveCategoryLimits(data.category_limits, gid, true);
    }
    if (Array.isArray(data.net_worth_history)) setGroupNetWorthHistory(gid, data.net_worth_history, true);
    if (data.updated_at) touchGroup(gid, data.updated_at);
  }

  function hasLocalGroupData(gid = null) {
    const targetGid = gid || getGid();
    return (
      getAssets(targetGid).length > 0 ||
      Object.keys(getCategoryLimits(targetGid)).length > 0 ||
      getNetWorthHistory(targetGid).length > 0
    );
  }

  function setSyncStatus(state, message = '') {
    extSyncStatus = { state, message };
  }

  function getSyncStatus() {
    return { ...extSyncStatus };
  }

  return {
    ASSET_TYPES,
    getAssets,
    saveAsset,
    deleteAsset,
    getNetWorthHistory,
    computeNetWorth,
    recordNetWorthSnapshot,
    getCategoryLimits,
    saveCategoryLimits,
    evaluateCategoryLimits,
    comparePeriods,
    runWhatIfSimulation,
    buildDebtPortfolio,
    comparePayoffStrategies,
    parseDelimitedText,
    parseExcelStatementFile,
    parsePdfStatementFile,
    parsePdfVisualLines,
    guessCategoryFromTitle,
    buildStatementTransactions,
    readFileSmartEncoding,
    isPinEnabled,
    getPinSettings,
    savePinSettings,
    setPin,
    verifyPin,
    clearPin,
    getGroupRawState,
    setGroupRawState,
    hasLocalGroupData,
    setSyncStatus,
    getSyncStatus
  };
})();
