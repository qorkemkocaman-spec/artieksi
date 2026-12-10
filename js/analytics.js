// Analiz, 12 Aylık Projeksiyon, Bugünün Parasıyla Alım Gücü ve Enflasyonlu Birikim Motoru
window.AnalyticsService = (() => {
  const MONTH_NAMES = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const FULL_MONTH_NAMES = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

  function getMonthKey(isoDate) {
    return (isoDate || '').slice(0, 7); // YYYY-MM
  }

  function formatMonthLabel(ym, full = false) {
    const [y, m] = ym.split('-').map(Number);
    return `${(full ? FULL_MONTH_NAMES : MONTH_NAMES)[m - 1]} ${y}`;
  }

  function shiftMonthKey(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  }

  function summarizeMonth(transactions, ym, baseCurrency) {
    const conv = (tx) => window.CurrencyService.convert(tx.amount, tx.currency, baseCurrency);
    const monthTxs = transactions.filter((t) => getMonthKey(t.due_date) === ym);
    let totalIncome = 0, receivedIncome = 0, totalExpense = 0, paidExpense = 0, unpaidExpense = 0;
    let overdueCount = 0;
    const today = window.StorageService.todayISO();

    monthTxs.forEach((tx) => {
      const val = conv(tx);
      if (tx.type === 'income') {
        totalIncome += val;
        if (tx.is_paid) receivedIncome += val;
      } else {
        totalExpense += val;
        if (tx.is_paid) paidExpense += val;
        else {
          unpaidExpense += val;
          if (tx.due_date < today) overdueCount++;
        }
      }
    });

    const remainingIncome = totalIncome - totalExpense;
    const paidRatio = totalExpense > 0 ? Math.min(100, Math.round((paidExpense / totalExpense) * 100)) : 100;

    return {
      ym,
      items: monthTxs,
      totalIncome,
      receivedIncome,
      totalExpense,
      paidExpense,
      unpaidExpense,
      remainingIncome,
      paidRatio,
      overdueCount
    };
  }

  function get12MonthProjection(transactions, startYm, baseCurrency) {
    const labels = [];
    const incomes = [];
    const expenses = [];
    const nets = [];
    const cumulative = [];
    let runningNet = 0;

    for (let i = 0; i < 12; i++) {
      const ym = shiftMonthKey(startYm, i);
      const sum = summarizeMonth(transactions, ym, baseCurrency);
      labels.push(formatMonthLabel(ym, false));
      incomes.push(Number(sum.totalIncome.toFixed(2)));
      expenses.push(Number(sum.totalExpense.toFixed(2)));
      nets.push(Number(sum.remainingIncome.toFixed(2)));
      runningNet += sum.remainingIncome;
      cumulative.push(Number(runningNet.toFixed(2)));
    }

    return { labels, incomes, expenses, nets, cumulative };
  }

  function getCategoryBreakdown(transactions, ym, type = 'expense', baseCurrency) {
    const monthTxs = transactions.filter((t) => getMonthKey(t.due_date) === ym && t.type === type);
    const catDefs = window.StorageService.getAllCategories(type);
    const colorMap = {};
    catDefs.forEach((c) => { colorMap[c.name] = c.color; });

    const map = {};
    let total = 0;
    monthTxs.forEach((tx) => {
      const val = window.CurrencyService.convert(tx.amount, tx.currency, baseCurrency);
      total += val;
      if (!map[tx.category]) {
        map[tx.category] = {
          name: tx.category,
          amount: 0,
          count: 0,
          color: colorMap[tx.category] || '#64748b',
          subs: {}
        };
      }
      map[tx.category].amount += val;
      map[tx.category].count += 1;
      const subName = tx.subcategory || 'Genel';
      map[tx.category].subs[subName] = (map[tx.category].subs[subName] || 0) + val;
    });

    const list = Object.values(map)
      .sort((a, b) => b.amount - a.amount)
      .map((item) => ({
        ...item,
        share: total > 0 ? (item.amount / total) * 100 : 0,
        subList: Object.entries(item.subs)
          .map(([name, amount]) => ({ name, amount }))
          .sort((a, b) => b.amount - a.amount)
      }));

    return { total, list };
  }

  // Bugünün Parasıyla (Enflasyon Düzeltmeli Alım Gücü) Analizi
  function getPurchasingPowerAnalysis(transactions, annualInflationPct, baseCurrency) {
    const now = new Date();
    const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthlyRate = Math.pow(1 + Math.max(0, annualInflationPct) / 100, 1 / 12) - 1;

    // Son 6 ay + bu ay
    const rows = [];
    for (let i = -5; i <= 0; i++) {
      const ym = shiftMonthKey(currentYm, i);
      const monthsAgo = Math.abs(i);
      const factor = Math.pow(1 + monthlyRate, monthsAgo);
      const sum = summarizeMonth(transactions, ym, baseCurrency);

      rows.push({
        ym,
        label: formatMonthLabel(ym, false),
        monthsAgo,
        factor,
        nominalExpense: sum.totalExpense,
        realExpense: sum.totalExpense * factor,
        nominalIncome: sum.totalIncome,
        realIncome: sum.totalIncome * factor
      });
    }
    return rows;
  }

  // Enflasyonlu Birikim Planlayıcı (Geçmişten yeniden hesaplama destekli)
  function calculateSavingsPlan(goal) {
    const targetToday = Math.max(1, Number(goal.target_amount) || 0);
    const startBal = Math.max(0, Number(goal.current_amount) || 0);
    const monthlyContrib = Math.max(0, Number(goal.monthly_contribution) || 0);
    const annualInf = Math.max(0, Number(goal.annual_inflation) || 0) / 100;
    const annualRet = Math.max(0, Number(goal.annual_return) || 0) / 100;

    const mInf = Math.pow(1 + annualInf, 1 / 12) - 1;
    const mRet = Math.pow(1 + annualRet, 1 / 12) - 1;

    const startDate = goal.start_date ? new Date(goal.start_date + 'T00:00:00') : new Date();
    const maxMonths = 240; // 20 yıl üst sınır

    let balance = startBal;
    let nominalTarget = targetToday;
    let reachedMonth = balance >= nominalTarget ? 0 : null;

    const seriesLabels = [];
    const seriesRealBalance = [];
    const seriesNominalBalance = [];
    const seriesNominalTarget = [];

    for (let m = 0; m <= maxMonths; m++) {
      const dt = new Date(startDate.getFullYear(), startDate.getMonth() + m, 1);
      const label = `${MONTH_NAMES[dt.getMonth()]} ${String(dt.getFullYear()).slice(2)}`;
      const deflator = Math.pow(1 + mInf, m);
      const realBal = balance / deflator;

      if (m === 0 || m % 3 === 0 || m === reachedMonth) {
        seriesLabels.push(label);
        seriesRealBalance.push(Number(realBal.toFixed(0)));
        seriesNominalBalance.push(Number(balance.toFixed(0)));
        seriesNominalTarget.push(Number(nominalTarget.toFixed(0)));
      }

      if (reachedMonth === null && balance >= nominalTarget) {
        reachedMonth = m;
        // Birkaç ay daha grafik için gösterip dur
        if (m >= 6) break;
      }

      if (reachedMonth !== null && m >= reachedMonth + 2) break;

      // Bir sonraki ay: getiri + enflasyona uyarlı katkı (alım gücü sabit katkı)
      const adjustedContrib = monthlyContrib * deflator;
      balance = balance * (1 + mRet) + adjustedContrib;
      nominalTarget = nominalTarget * (1 + mInf);
    }

    let targetDateText = '20+ Yıl (Katkıyı artırın)';
    let targetDateObj = null;
    if (reachedMonth !== null) {
      targetDateObj = new Date(startDate.getFullYear(), startDate.getMonth() + reachedMonth, 1);
      targetDateText = `${FULL_MONTH_NAMES[targetDateObj.getMonth()]} ${targetDateObj.getFullYear()}`;
    }

    const realProgressPct = Math.min(100, Math.round((startBal / targetToday) * 100));
    const finalNominalTarget = reachedMonth !== null
      ? targetToday * Math.pow(1 + mInf, reachedMonth)
      : targetToday * Math.pow(1 + mInf, 60);

    return {
      reachedMonth,
      targetDateText,
      realProgressPct,
      finalNominalTarget,
      realRateAnnual: (((1 + annualRet) / (1 + annualInf)) - 1) * 100,
      seriesLabels,
      seriesRealBalance,
      seriesNominalBalance,
      seriesNominalTarget
    };
  }

  return {
    MONTH_NAMES,
    FULL_MONTH_NAMES,
    getMonthKey,
    formatMonthLabel,
    shiftMonthKey,
    summarizeMonth,
    get12MonthProjection,
    getCategoryBreakdown,
    getPurchasingPowerAnalysis,
    calculateSavingsPlan
  };
})();
