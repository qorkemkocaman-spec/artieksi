// Analiz, 12 Aylık Projeksiyon, Kart Ekstre Dönemi, Sankey Verisi, Alım Gücü ve Enflasyonlu Birikim Motoru
window.AnalyticsService = (() => {
  const MONTH_NAMES = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const FULL_MONTH_NAMES = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

  function getMonthKey(isoDate) {
    return (isoDate || '').slice(0, 7);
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

  function clampDate(year, monthIndex, day) {
    const maxD = new Date(year, monthIndex + 1, 0).getDate();
    const safeD = Math.min(Math.max(1, day), maxD);
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(safeD).padStart(2, '0')}`;
  }

  function summarizeList(items, baseCurrency) {
    const conv = (tx) => window.CurrencyService.convert(tx.amount, tx.currency, baseCurrency);
    let totalIncome = 0, receivedIncome = 0, totalExpense = 0, paidExpense = 0, unpaidExpense = 0;
    let overdueCount = 0;
    const today = window.StorageService.todayISO();

    items.forEach((tx) => {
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
      items,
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

  function summarizeMonth(transactions, ym, baseCurrency) {
    const monthTxs = transactions.filter((t) => getMonthKey(t.due_date) === ym);
    return { ym, ...summarizeList(monthTxs, baseCurrency) };
  }

  function summarizeAllTime(transactions, baseCurrency) {
    return { ym: 'ALL', ...summarizeList(transactions, baseCurrency) };
  }

  // Kredi Kartı Hesap Kesim & Ekstre Dönemi Hesaplayıcı
  function getCardCycleSummary(card, transactions, refIsoDate = null) {
    const todayStr = refIsoDate || window.StorageService.todayISO();
    const [ry, rm, rd] = todayStr.split('-').map(Number);
    const cutoff = Math.min(31, Math.max(1, Number(card.cutoff_day) || 15));
    const due = Math.min(31, Math.max(1, Number(card.due_day) || 25));

    let endY = ry, endM = rm - 1;
    if (rd > cutoff) {
      endM += 1;
      if (endM > 11) { endM = 0; endY += 1; }
    }
    const cycleEnd = clampDate(endY, endM, cutoff);

    // Başlangıç: önceki dönemin kesim gününün ertesi günü
    let prevY = endY, prevM = endM - 1;
    if (prevM < 0) { prevM = 11; prevY -= 1; }
    const prevEnd = clampDate(prevY, prevM, cutoff);
    const [py, pm, pd] = prevEnd.split('-').map(Number);
    const startDt = new Date(py, pm - 1, pd + 1);
    const cycleStart = `${startDt.getFullYear()}-${String(startDt.getMonth() + 1).padStart(2, '0')}-${String(startDt.getDate()).padStart(2, '0')}`;

    // Son ödeme tarihi
    let dueY = endY, dueM = endM;
    if (due < cutoff) {
      dueM += 1;
      if (dueM > 11) { dueM = 0; dueY += 1; }
    }
    const statementDueDate = clampDate(dueY, dueM, due);

    const cardCur = card.currency || window.CurrencyService.getBaseCurrency();
    const cardTxs = transactions.filter((t) => t.card_id === card.id && t.type === 'expense');

    let cycleTotal = 0, cycleUnpaid = 0, pastUnpaid = 0, totalUnpaidDebt = 0, cycleCount = 0;

    cardTxs.forEach((t) => {
      const val = window.CurrencyService.convert(t.amount, t.currency, cardCur);
      if (!t.is_paid) totalUnpaidDebt += val;

      if (t.due_date >= cycleStart && t.due_date <= cycleEnd) {
        cycleTotal += val;
        cycleCount++;
        if (!t.is_paid) cycleUnpaid += val;
      } else if (t.due_date < cycleStart && !t.is_paid) {
        pastUnpaid += val;
      }
    });

    const limit = Number(card.credit_limit) || 0;
    const usedRatio = limit > 0 ? Math.min(100, Math.round((totalUnpaidDebt / limit) * 100)) : 0;
    const availableLimit = Math.max(0, limit - totalUnpaidDebt);
    const daysToCutoff = Math.round((new Date(cycleEnd + 'T00:00:00') - new Date(todayStr + 'T00:00:00')) / 86400000);
    const daysToDue = Math.round((new Date(statementDueDate + 'T00:00:00') - new Date(todayStr + 'T00:00:00')) / 86400000);

    return {
      card,
      cardCur,
      cycleStart,
      cycleEnd,
      statementDueDate,
      cycleTotal,
      cycleUnpaid,
      pastUnpaid,
      payableNow: cycleUnpaid + pastUnpaid,
      totalUnpaidDebt,
      limit,
      availableLimit,
      usedRatio,
      cycleCount,
      daysToCutoff,
      daysToDue
    };
  }

  function get12MonthProjection(transactions, startYm, baseCurrency) {
    const labels = [], incomes = [], expenses = [], nets = [], cumulative = [];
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
    const monthTxs = ym === 'ALL'
      ? transactions.filter((t) => t.type === type)
      : transactions.filter((t) => getMonthKey(t.due_date) === ym && t.type === type);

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

  // Gerçek Sankey Akış Diyagramı Veri Hazırlayıcı
  function buildSankeyData(transactions, ym, baseCurrency) {
    const incBreak = getCategoryBreakdown(transactions, ym, 'income', baseCurrency);
    const expBreak = getCategoryBreakdown(transactions, ym, 'expense', baseCurrency);

    const sources = incBreak.list.slice(0, 5).map((c) => ({
      name: c.name,
      value: c.amount,
      color: c.color
    }));
    if (incBreak.list.length > 5) {
      const rest = incBreak.list.slice(5).reduce((acc, c) => acc + c.amount, 0);
      sources.push({ name: 'Diğer Gelirler', value: rest, color: '#14b8a6' });
    }

    const targets = expBreak.list.slice(0, 6).map((c) => ({
      name: c.name,
      value: c.amount,
      color: c.color
    }));
    if (expBreak.list.length > 6) {
      const rest = expBreak.list.slice(6).reduce((acc, c) => acc + c.amount, 0);
      targets.push({ name: 'Diğer Giderler', value: rest, color: '#64748b' });
    }

    const net = incBreak.total - expBreak.total;
    if (net > 0.01) {
      targets.push({ name: 'Kalan Birikim', value: net, color: '#10b981', isSavings: true });
    } else if (net < -0.01) {
      sources.push({ name: 'Bütçe Açığı / Borç', value: Math.abs(net), color: '#ef4444', isDeficit: true });
    }

    const totalFlow = Math.max(incBreak.total, expBreak.total);
    return {
      totalIncome: incBreak.total,
      totalExpense: expBreak.total,
      net,
      totalFlow,
      sources,
      targets
    };
  }

  function getPurchasingPowerAnalysis(transactions, annualInflationPct, baseCurrency) {
    const now = new Date();
    const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthlyRate = Math.pow(1 + Math.max(0, annualInflationPct) / 100, 1 / 12) - 1;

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

  function calculateSavingsPlan(goal) {
    const targetToday = Math.max(1, Number(goal.target_amount) || 0);
    const startBal = Math.max(0, Number(goal.current_amount) || 0);
    const monthlyContrib = Math.max(0, Number(goal.monthly_contribution) || 0);
    const annualInf = Math.max(0, Number(goal.annual_inflation) || 0) / 100;
    const annualRet = Math.max(0, Number(goal.annual_return) || 0) / 100;

    const mInf = Math.pow(1 + annualInf, 1 / 12) - 1;
    const mRet = Math.pow(1 + annualRet, 1 / 12) - 1;
    const startDate = goal.start_date ? new Date(goal.start_date + 'T00:00:00') : new Date();
    const maxMonths = 240;

    let balance = startBal;
    let nominalTarget = targetToday;
    let reachedMonth = balance >= nominalTarget ? 0 : null;

    const seriesLabels = [], seriesRealBalance = [], seriesNominalBalance = [], seriesNominalTarget = [];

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
        if (m >= 6) break;
      }
      if (reachedMonth !== null && m >= reachedMonth + 2) break;

      const adjustedContrib = monthlyContrib * deflator;
      balance = balance * (1 + mRet) + adjustedContrib;
      nominalTarget = nominalTarget * (1 + mInf);
    }

    let targetDateText = '20+ Yıl (Katkıyı artırın)';
    if (reachedMonth !== null) {
      const targetDateObj = new Date(startDate.getFullYear(), startDate.getMonth() + reachedMonth, 1);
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
    summarizeList,
    summarizeMonth,
    summarizeAllTime,
    getCardCycleSummary,
    get12MonthProjection,
    getCategoryBreakdown,
    buildSankeyData,
    getPurchasingPowerAnalysis,
    calculateSavingsPlan
  };
})();
