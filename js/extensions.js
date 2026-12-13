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

  // ==================== 6. BANKA EKSTRESİ CSV / EXCEL AYRIŞTIRICI ====================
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
    const headers = rows[0].map((h, i) => h || `Sütun ${i + 1}`);
    const dataRows = rows.slice(1).filter((r) => r.some((cell) => cell.trim() !== ''));

    const lower = headers.map((h) => h.toLocaleLowerCase('tr'));
    const findIdx = (keywords) => lower.findIndex((h) => keywords.some((k) => h.includes(k)));
    let dateCol = findIdx(['tarih', 'date', 'işlem tarihi', 'vade', 'gün']);
    let descCol = findIdx(['açıklama', 'aciklama', 'işlem', 'islem', 'başlık', 'detay', 'description', 'merchant', 'üye işyeri']);
    let amountCol = findIdx(['tutar', 'miktar', 'amount', 'borç', 'harcama', 'tl', 'try']);
    let typeCol = findIdx(['tür', 'tur', 'tip', 'yön', 'yon', 'borç/alacak', 'type', 'durum']);

    if (dateCol < 0) dateCol = 0;
    if (descCol < 0) descCol = Math.min(1, headers.length - 1);
    if (amountCol < 0) amountCol = Math.min(2, headers.length - 1);

    return { headers, dataRows, suggested: { dateCol, descCol, amountCol, typeCol } };
  }

  function parseTurkishDate(raw) {
    const s = String(raw || '').trim().split(' ')[0];
    if (!s) return null;
    let m = s.match(/^(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})$/);
    if (m) {
      return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    }
    m = s.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})$/);
    if (m) {
      const y = m[3].length === 2 ? `20${m[3]}` : m[3];
      return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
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
    if (s.includes('-')) negative = true;
    s = s.replace(/[^\d.,]/g, '');
    if (!s) return NaN;

    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (lastDot > lastComma) {
      s = s.replace(/,/g, '');
    } else if (lastComma >= 0) {
      s = s.replace(',', '.');
    }
    const val = parseFloat(s);
    if (isNaN(val)) return NaN;
    return negative ? -Math.abs(val) : val;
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
      if (tl.includes('gelir') || tl.includes('alacak') || tl.includes('gelen') || tl.includes('iade') || tl.includes('credit') || tl === '+') {
        type = 'income';
      } else if (tl.includes('gider') || tl.includes('borç') || tl.includes('borc') || tl.includes('giden') || tl.includes('harcama') || tl.includes('debit') || tl === '-') {
        type = 'expense';
      } else if (defaults.signMode === 'signed') {
        type = numVal >= 0 ? 'income' : 'expense';
      } else if (defaults.signMode === 'all_income') {
        type = 'income';
      } else {
        type = 'expense';
      }

      const title = (rawDesc || `Ekstre Satırı ${idx + 1}`).trim().slice(0, 100);
      const notes = M
        ? M.compose({ cleanNotes: 'Banka ekstresinden aktarıldı', tags: defaults.tags || [] })
        : 'Banka ekstresinden aktarıldı';

      out.push({
        id: window.StorageService.uuid(),
        series_id: null,
        card_id: defaults.paymentMethod === 'card' ? (defaults.cardId || null) : null,
        type,
        title,
        amount: Number(Math.abs(numVal).toFixed(2)),
        currency: defaults.currency || window.CurrencyService.getBaseCurrency(),
        category: type === 'income' ? (defaults.incomeCategory || 'Diğer Gelir') : (defaults.expenseCategory || 'Kredi Kartı'),
        subcategory: '',
        payment_method: defaults.paymentMethod || 'card',
        due_date: dueDate,
        is_paid: Boolean(defaults.markPaid),
        paid_at: defaults.markPaid ? new Date().toISOString() : null,
        recurrence: 'none',
        installment_index: 1,
        installment_total: 1,
        notes,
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
