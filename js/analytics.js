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


  function getPeriodStartDay() {
    try {
      const d = Number(window.StorageService.getSettings().periodStartDay || 1);
      return Math.min(28, Math.max(1, isNaN(d) ? 1 : d));
    } catch (e) {
      return 1;
    }
  }

  // Bugünkü tarih hangi bütçe dönemine (YYYY-MM) düşüyor?
  function getCurrentPeriodYm(refIso = null, startDay = null) {
    const sDay = startDay || getPeriodStartDay();
    const iso = refIso || window.StorageService.todayISO();
    const [y, m, d] = iso.split('-').map(Number);
    const baseYm = `${y}-${String(m).padStart(2, '0')}`;
    if (sDay <= 1) return baseYm;
    return d < sDay ? shiftMonthKey(baseYm, -1) : baseYm;
  }

  // Seçili dönem (ym) için başlangıç-bitiş ISO tarihleri ve etiket
  function getPeriodRange(ym, startDay = null) {
    const sDay = startDay || getPeriodStartDay();
    const [y, m] = ym.split('-').map(Number);
    if (sDay <= 1) {
      const start = `${ym}-01`;
      const end = clampDate(y, m - 1, 31);
      return {
        ym,
        startDay: 1,
        start,
        end,
        shortLabel: formatMonthLabel(ym, false),
        fullLabel: formatMonthLabel(ym, true)
      };
    }
    const start = clampDate(y, m - 1, sDay);
    const nextYm = shiftMonthKey(ym, 1);
    const [ny, nm] = nextYm.split('-').map(Number);
    const end = clampDate(ny, nm - 1, sDay - 1);
    const shortLabel = `${sDay} ${MONTH_NAMES[m - 1]}–${sDay - 1} ${MONTH_NAMES[nm - 1]}`;
    const fullLabel = `${sDay} ${FULL_MONTH_NAMES[m - 1]} ${y} – ${sDay - 1} ${FULL_MONTH_NAMES[nm - 1]} ${ny}`;
    return { ym, startDay: sDay, start, end, shortLabel, fullLabel };
  }

  // Bir işlemin gerçekte hangi bütçe dönemine (YYYY-MM) sayılacağını hesaplar (Ek Ders vb. için [Donem:+1] desteğiyle)
  function getEffectivePeriodYm(tx, startDay = null) {
    if (!tx || !tx.due_date) return getCurrentPeriodYm(null, startDay);
    const baseYm = getCurrentPeriodYm(tx.due_date, startDay);
    const shift = window.TxMeta ? window.TxMeta.parse(tx).periodShift : 0;
    return shift ? shiftMonthKey(baseYm, shift) : baseYm;
  }

  function filterByPeriod(transactions, ym, startDay = null) {
    if (ym === 'ALL') return transactions.slice();
    return transactions.filter((t) => getEffectivePeriodYm(t, startDay) === ym);
  }

  // Analizde "Kart Hariç" filtresi (ekstre çift sayımını önlemek için tekil kart harcamalarını çıkarır; ekstre borcu ödemelerini korur)
  function filterForAnalytics(transactions, excludeCard = false) {
    if (!excludeCard) return transactions;
    const M = window.TxMeta;
    return transactions.filter((t) => {
      if (t.type !== 'expense') return true;
      const isStatementBill = t.category === 'Kredi Kartı' || Boolean(M && M.parse(t).hasStatementDetails);
      if (isStatementBill) return true;
      return !(t.payment_method === 'card' || Boolean(t.card_id));
    });
  }

  function summarizeList(items, baseCurrency) {
    const conv = (tx) => window.CurrencyService.convert(tx.amount, tx.currency, baseCurrency);
    let totalIncome = 0, receivedIncome = 0, totalExpense = 0, paidExpense = 0, unpaidExpense = 0;
    let overdueCount = 0;
    const today = window.StorageService.todayISO();

    const M = window.TxMeta;
    items.forEach((tx) => {
      const val = conv(tx);
      const meta = M ? M.parse(tx) : { paidAmount: tx.is_paid ? tx.amount : 0, remainingAmount: tx.is_paid ? 0 : tx.amount };
      const paidVal = tx.is_paid ? val : window.CurrencyService.convert(meta.paidAmount, tx.currency, baseCurrency);
      const remVal = tx.is_paid ? 0 : Math.max(0, val - paidVal);

      if (tx.type === 'income') {
        totalIncome += val;
        receivedIncome += paidVal;
      } else {
        totalExpense += val;
        paidExpense += paidVal;
        if (!tx.is_paid) {
          unpaidExpense += remVal;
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

  function summarizeMonth(transactions, ym, baseCurrency, excludeCard = false) {
    const src = filterForAnalytics(transactions, excludeCard);
    const monthTxs = filterByPeriod(src, ym);
    return { ym, range: getPeriodRange(ym), ...summarizeList(monthTxs, baseCurrency) };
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

    const buildCycle = (year, monthIndex) => {
      const cEnd = clampDate(year, monthIndex, cutoff);
      let pY = year, pM = monthIndex - 1;
      if (pM < 0) { pM = 11; pY -= 1; }
      const pEnd = clampDate(pY, pM, cutoff);
      const [py, pm, pd] = pEnd.split('-').map(Number);
      const sDt = new Date(py, pm - 1, pd + 1);
      const cStart = `${sDt.getFullYear()}-${String(sDt.getMonth() + 1).padStart(2, '0')}-${String(sDt.getDate()).padStart(2, '0')}`;

      let dY = year, dM = monthIndex;
      if (due < cutoff) {
        dM += 1;
        if (dM > 11) { dM = 0; dY += 1; }
      }
      const dDate = clampDate(dY, dM, due);
      return { cycleStart: cStart, cycleEnd: cEnd, statementDueDate: dDate };
    };

    // En son kesilmiş dönem (cycleEnd <= todayStr) ve bir sonraki açık (biriken) dönem
    let closedY = ry, closedM = rm - 1;
    if (rd < cutoff) {
      closedM -= 1;
      if (closedM < 0) { closedM = 11; closedY -= 1; }
    }
    const closedCycle = buildCycle(closedY, closedM);

    let openY = closedY, openM = closedM + 1;
    if (openM > 11) { openM = 0; openY += 1; }
    const openCycle = buildCycle(openY, openM);

    const cardCur = card.currency || window.CurrencyService.getBaseCurrency();
    const cardTxs = transactions.filter((t) => t.card_id === card.id && t.type === 'expense');

    const hasUnpaidInClosed = cardTxs.some((t) => !t.is_paid && t.due_date <= closedCycle.statementDueDate);
    const hasPaidInClosed = cardTxs.some((t) => t.is_paid && t.due_date >= closedCycle.cycleStart && t.due_date <= closedCycle.statementDueDate);

    // Kesilmiş ekstrenin ödenmemiş borcu varsa VEYA kesim-son ödeme penceresindeysek (ve ödenmemişse) kesilmiş dönemi baz al!
    const useClosedCycle = hasUnpaidInClosed || (todayStr <= closedCycle.statementDueDate && !hasPaidInClosed);
    const activeCycle = useClosedCycle ? closedCycle : openCycle;
    const cycleStart = activeCycle.cycleStart;
    const cycleEnd = activeCycle.cycleEnd;
    let statementDueDate = activeCycle.statementDueDate;

    let cycleTotal = 0, cycleUnpaid = 0, pastUnpaid = 0, totalUnpaidDebt = 0, cycleCount = 0;
    let earliestUnpaidBillDue = null;

    const M = window.TxMeta;
    cardTxs.forEach((t) => {
      const val = window.CurrencyService.convert(t.amount, t.currency, cardCur);
      const meta = M ? M.parse(t) : null;
      const unpaidVal = t.is_paid ? 0 : (meta ? window.CurrencyService.convert(meta.remainingAmount, t.currency, cardCur) : val);
      const isStatementBill = t.category === 'Kredi Kartı' || Boolean(meta && meta.hasStatementDetails);

      if (!t.is_paid) {
        totalUnpaidDebt += unpaidVal;
        if (isStatementBill && (!earliestUnpaidBillDue || t.due_date < earliestUnpaidBillDue)) {
          earliestUnpaidBillDue = t.due_date;
        }
      }

      const inActiveCycle = (t.due_date >= cycleStart && t.due_date <= cycleEnd)
        || (isStatementBill && t.due_date > cycleEnd && t.due_date <= statementDueDate);

      if (inActiveCycle) {
        cycleTotal += val;
        cycleCount++;
        if (!t.is_paid) cycleUnpaid += unpaidVal;
      } else if (t.due_date < cycleStart && !t.is_paid) {
        pastUnpaid += unpaidVal;
      }
    });

    // Eğer kartta açık bir ekstre faturası varsa ve son ödeme tarihi daha yakınsa (ör. hafta sonu kayması) onu baz al
    if (earliestUnpaidBillDue && earliestUnpaidBillDue <= statementDueDate) {
      statementDueDate = earliestUnpaidBillDue;
    }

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


  function formatDurationTR(totalMonths) {
    const m = Math.max(0, Math.round(totalMonths));
    if (m === 0) return 'Bu Ay';
    const years = Math.floor(m / 12);
    const rem = m % 12;
    if (years > 0 && rem > 0) return `${years} yıl ${rem} ay`;
    if (years > 0) return `${years} yıl`;
    return `${rem} ay`;
  }

  function monthsBetweenYm(ymStart, ymEnd) {
    const [y1, m1] = ymStart.split('-').map(Number);
    const [y2, m2] = ymEnd.split('-').map(Number);
    return (y2 - y1) * 12 + (m2 - m1);
  }

  function getProjection(transactions, startYm, monthsCount = 12, baseCurrency, excludeCard = false) {
    const count = Math.min(60, Math.max(1, parseInt(monthsCount, 10) || 12));
    const labels = [], incomes = [], expenses = [], nets = [], cumulative = [];
    let runningNet = 0;

    for (let i = 0; i < count; i++) {
      const ym = shiftMonthKey(startYm, i);
      const sum = summarizeMonth(transactions, ym, baseCurrency, excludeCard);
      labels.push(formatMonthLabel(ym, false));
      incomes.push(Number(sum.totalIncome.toFixed(2)));
      expenses.push(Number(sum.totalExpense.toFixed(2)));
      nets.push(Number(sum.remainingIncome.toFixed(2)));
      runningNet += sum.remainingIncome;
      cumulative.push(Number(runningNet.toFixed(2)));
    }
    return { count, labels, incomes, expenses, nets, cumulative };
  }

  // Özgürlüğe Kalan Süre, Kalan Borç Yüzdesi & Ödeme Gücü Değişimi (5 Yıla Kadar)
  function getDebtFreedomSummary(transactions, currentYm, baseCurrency) {
    const conv = (tx) => window.CurrencyService.convert(tx.amount, tx.currency, baseCurrency);
    const catDefs = window.StorageService.getAllCategories('expense');
    const colorMap = {};
    catDefs.forEach((c) => { colorMap[c.name] = c.color; });

    // Tüm giderler üzerinden toplam/ödenen/kalan borç
    const allExpenses = transactions.filter((t) => t.type === 'expense');
    let totalDebt = 0, paidDebt = 0, remainingDebt = 0;
    const M = window.TxMeta;
    allExpenses.forEach((t) => {
      const val = conv(t);
      const meta = M ? M.parse(t) : { paidAmount: t.is_paid ? t.amount : 0 };
      const pVal = t.is_paid ? val : window.CurrencyService.convert(meta.paidAmount, t.currency, baseCurrency);
      totalDebt += val;
      paidDebt += pVal;
      remainingDebt += Math.max(0, val - pVal);
    });
    const remainingDebtPct = totalDebt > 0 ? Math.round((remainingDebt / totalDebt) * 100) : 0;

    // Seri bazlı taksit / borç / düzenli giderleri grupla
    const seriesMap = {};
    allExpenses.forEach((t) => {
      const key = t.series_id || (t.installment_total > 1 ? `inst_${t.title}_${t.installment_total}` : null);
      if (!key) return;
      if (!seriesMap[key]) seriesMap[key] = [];
      seriesMap[key].push(t);
    });

    const activeDebts = [];
    let maxMonthsLeft = 0;

    Object.entries(seriesMap).forEach(([key, list]) => {
      list.sort((a, b) => a.due_date.localeCompare(b.due_date));
      const futureOrCurrent = list.filter((t) => getMonthKey(t.due_date) >= currentYm && !t.is_paid);
      if (!futureOrCurrent.length) return;

      const lastTx = futureOrCurrent[futureOrCurrent.length - 1];
      const lastYm = getMonthKey(lastTx.due_date);
      const monthsLeft = Math.max(1, monthsBetweenYm(currentYm, lastYm) + 1);
      if (monthsLeft > maxMonthsLeft) maxMonthsLeft = monthsLeft;

      const totalCount = list.length;
      const paidCount = list.filter((t) => t.is_paid).length;
      const progressPct = totalCount > 0 ? Math.round((paidCount / totalCount) * 100) : 0;
      const monthlyAmount = conv(futureOrCurrent[0]);

      activeDebts.push({
        key,
        title: lastTx.title,
        category: lastTx.category,
        color: colorMap[lastTx.category] || '#3b82f6',
        monthsLeft,
        remainingLabel: `${formatDurationTR(monthsLeft)} kaldı`,
        monthlyAmount,
        paidCount,
        totalCount,
        progressPct,
        lastYm,
        sampleTxId: futureOrCurrent[0].id
      });
    });

    // Kalan süreye göre en yakın bitenden en uzağa sırala
    activeDebts.sort((a, b) => a.monthsLeft - b.monthsLeft || b.monthlyAmount - a.monthlyAmount);

    // Ödeme Gücü Değişimi (60 aya kadar gelecek gider dönemleri)
    const horizon = Math.min(60, Math.max(12, maxMonthsLeft + 1));
    const monthlyTotals = [];
    for (let i = 0; i < horizon; i++) {
      const ym = shiftMonthKey(currentYm, i);
      const exp = transactions
        .filter((t) => t.type === 'expense' && getMonthKey(t.due_date) === ym)
        .reduce((acc, t) => acc + conv(t), 0);
      monthlyTotals.push({ ym, offset: i, expense: Number(exp.toFixed(2)) });
    }

    // Ardışık aynı giderli ayları tek dönemde birleştir (Dönemsel Ödeme Gücü Değişimi)
    const rawPeriods = [];
    monthlyTotals.forEach((m) => {
      if (m.expense <= 0 && rawPeriods.length > 0 && rawPeriods[rawPeriods.length - 1].expense <= 0) {
        rawPeriods[rawPeriods.length - 1].endYm = m.ym;
        return;
      }
      const prev = rawPeriods[rawPeriods.length - 1];
      if (prev && Math.abs(prev.expense - m.expense) < 1) {
        prev.endYm = m.ym;
      } else {
        rawPeriods.push({
          startYm: m.ym,
          endYm: m.ym,
          startOffset: m.offset,
          expense: m.expense
        });
      }
    });

    // Son sıfır gider dönemini (borçsuz dönem) temiz tut, her dönem için sonraki döneme göre Artı Güç hesapla
    const periods = rawPeriods
      .filter((p) => p.expense > 0)
      .map((p, idx, arr) => {
        const nextExp = idx + 1 < arr.length ? arr[idx + 1].expense : 0;
        const powerGain = Math.max(0, p.expense - nextExp);
        return {
          ...p,
          periodLabel: `${formatMonthLabel(p.startYm, false)} – ${formatMonthLabel(p.endYm, false)}`,
          whenLabel: p.startOffset === 0 ? 'Bu Ay' : `${formatDurationTR(p.startOffset)} sonra`,
          powerGain
        };
      });

    return {
      totalDebt,
      paidDebt,
      remainingDebt,
      remainingDebtPct,
      maxMonthsLeft,
      freedomLabel: maxMonthsLeft > 0 ? formatDurationTR(maxMonthsLeft) : 'Borçsuz 🎉',
      activeDebts,
      periods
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

  function getCategoryBreakdown(transactions, ym, type = 'expense', baseCurrency, excludeCard = false) {
    const src = filterForAnalytics(transactions, excludeCard);
    const monthTxs = filterByPeriod(src, ym).filter((t) => t.type === type);

    const catDefs = window.StorageService.getAllCategories(type);
    const colorMap = {};
    catDefs.forEach((c) => { colorMap[c.name] = c.color; });

    const map = {};
    let total = 0;
    const M = window.TxMeta;
    const addEntry = (catName, amountVal, subName, countInc = 1) => {
      if (amountVal <= 0.005) return;
      const key = catName || (type === 'income' ? 'Diğer Gelir' : 'Diğer Gider');
      if (!map[key]) {
        map[key] = {
          name: key,
          amount: 0,
          count: 0,
          color: colorMap[key] || '#64748b',
          subs: {}
        };
      }
      map[key].amount += amountVal;
      map[key].count += countInc;
      const sKey = subName || 'Genel';
      map[key].subs[sKey] = (map[key].subs[sKey] || 0) + amountVal;
    };

    monthTxs.forEach((tx) => {
      const val = window.CurrencyService.convert(tx.amount, tx.currency, baseCurrency);
      total += val;

      // Ekstre detayı bağlı bir giderse, gerçek harcama kategorilerini analize aç (çift sayım olmadan!)
      const meta = (type === 'expense' && M) ? M.parse(tx) : null;
      if (meta && meta.hasStatementDetails && val > 0) {
        const stmtCatNet = {};
        const stmtCatCnt = {};
        let totalRefundUnmatched = 0;

        meta.statementItems.forEach((it) => {
          const itemVal = window.CurrencyService.convert(it.amount, tx.currency, baseCurrency);
          if (it.type === 'income') {
            if (stmtCatNet[it.category]) {
              stmtCatNet[it.category] = Math.max(0, stmtCatNet[it.category] - itemVal);
            } else {
              totalRefundUnmatched += itemVal;
            }
          } else {
            stmtCatNet[it.category] = (stmtCatNet[it.category] || 0) + itemVal;
            stmtCatCnt[it.category] = (stmtCatCnt[it.category] || 0) + 1;
          }
        });

        let posEntries = Object.entries(stmtCatNet).filter(([, v]) => v > 0.005);
        let posSum = posEntries.reduce((acc, [, v]) => acc + v, 0);

        // İade tutarları varsa orantılı düş
        if (totalRefundUnmatched > 0 && posSum > 0) {
          const netFactor = Math.max(0, (posSum - totalRefundUnmatched) / posSum);
          posEntries = posEntries.map(([k, v]) => [k, v * netFactor]).filter(([, v]) => v > 0.005);
          posSum = posEntries.reduce((acc, [, v]) => acc + v, 0);
        }

        if (posSum > 0) {
          const scale = posSum > val + 0.5 ? (val / posSum) : 1;
          let allocated = 0;
          posEntries.forEach(([catName, catAmt]) => {
            const finalAmt = catAmt * scale;
            allocated += finalAmt;
            addEntry(catName, finalAmt, tx.title, stmtCatCnt[catName] || 1);
          });
          const remainder = val - allocated;
          if (remainder > 0.5) {
            addEntry(tx.category || 'Kredi Kartı', remainder, `${tx.title} (Diğer / Fark)`, 1);
          }
          return;
        }
      }

      addEntry(tx.category, val, tx.subcategory || 'Genel', 1);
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
  function buildSankeyData(transactions, ym, baseCurrency, excludeCard = false) {
    const incBreak = getCategoryBreakdown(transactions, ym, 'income', baseCurrency, excludeCard);
    const expBreak = getCategoryBreakdown(transactions, ym, 'expense', baseCurrency, excludeCard);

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

  function getPurchasingPowerAnalysis(transactions, annualInflationPct, baseCurrency, excludeCard = false) {
    const curPeriodYm = getCurrentPeriodYm();
    const monthlyRate = Math.pow(1 + Math.max(0, annualInflationPct) / 100, 1 / 12) - 1;

    const rows = [];
    for (let i = -5; i <= 0; i++) {
      const ym = shiftMonthKey(curPeriodYm, i);
      const monthsAgo = Math.abs(i);
      const factor = Math.pow(1 + monthlyRate, monthsAgo);
      const sum = summarizeMonth(transactions, ym, baseCurrency, excludeCard);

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
    getPeriodStartDay,
    getCurrentPeriodYm,
    getPeriodRange,
    getEffectivePeriodYm,
    filterByPeriod,
    filterForAnalytics,
    summarizeList,
    summarizeMonth,
    summarizeAllTime,
    getCardCycleSummary,
    formatDurationTR,
    getProjection,
    getDebtFreedomSummary,
    get12MonthProjection,
    getCategoryBreakdown,
    buildSankeyData,
    getPurchasingPowerAnalysis,
    calculateSavingsPlan
  };
})();
