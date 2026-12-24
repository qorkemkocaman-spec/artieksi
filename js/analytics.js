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
    const rawDay = startDay || getPeriodStartDay();
    const sDay = Math.min(28, Math.max(1, Number(rawDay) || 1));
    const iso = refIso || window.StorageService.todayISO();
    const [y, m, d] = iso.split('-').map(Number);
    const baseYm = `${y}-${String(m).padStart(2, '0')}`;
    if (sDay <= 1) return baseYm;
    return d < sDay ? shiftMonthKey(baseYm, -1) : baseYm;
  }

  // Seçili dönem (ym) için başlangıç-bitiş ISO tarihleri ve etiket
  function getPeriodRange(ym, startDay = null) {
    const rawDay = startDay || getPeriodStartDay();
    const sDay = Math.min(28, Math.max(1, Number(rawDay) || 1));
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
      const isStatementBill = t.category === 'Kredi Kartı' || Boolean(t._fromStatement) || Boolean(M && M.parse(t).hasStatementDetails);
      if (isStatementBill) return true;
      return !(t.payment_method === 'card' || Boolean(t.card_id));
    });
  }


  // Analiz Tarih Modu Dönüştürücüsü:
  // 'payment' -> Ekstre borçları son ödeme tarihinin düştüğü dönemde kalır (nakit çıkışı görünümü).
  // 'spend'   -> Ekstre altındaki peşin harcamalar kendi gerçek işlem tarihine, taksitler ise ekstrenin ait olduğu döneme açılır.
  function buildAnalyticsTransactions(transactions, dateMode = 'payment', startDay = null) {
    if (dateMode !== 'spend' || !Array.isArray(transactions) || !transactions.length) {
      return transactions;
    }
    const M = window.TxMeta;
    if (!M) return transactions;

    const sDay = Math.min(28, Math.max(1, Number(startDay || getPeriodStartDay()) || 1));
    const out = [];
    const rawStatements = [];

    transactions.forEach((tx) => {
      if (!tx || tx.type !== 'expense') {
        out.push(tx);
        return;
      }

      const meta = M.parse(tx);
      if (!meta.hasStatementDetails) {
        out.push(tx);
        return;
      }
      rawStatements.push(tx);

      const txAmount = Number(tx.amount || 0);
      if (txAmount <= 0) {
        out.push(tx);
        return;
      }

      const parentYm = getEffectivePeriodYm(tx, sDay);
      const prevYm = shiftMonthKey(parentYm, -1);
      const prevRange = getPeriodRange(prevYm, sDay);
      const tagOnlyNotes = meta.tags && meta.tags.length
        ? meta.tags.map((t) => `#${t}`).join(' ')
        : '';
      const partialRatio = (!tx.is_paid && meta.paidAmount > 0 && txAmount > 0)
        ? Math.min(1, meta.paidAmount / txAmount)
        : 0;
      const makeRowNotes = (amt, preserveShift = false) => {
        if (partialRatio <= 0 || amt <= 0) {
          return preserveShift && meta.periodShift
            ? M.compose({ cleanNotes: '', tags: meta.tags || [], periodShift: meta.periodShift })
            : tagOnlyNotes;
        }
        const pAmt = Number((amt * partialRatio).toFixed(2));
        return M.compose({
          cleanNotes: '',
          tags: meta.tags || [],
          paidAmount: pAmt,
          periodShift: preserveShift ? meta.periodShift : 0
        });
      };

      const expBuckets = [];
      const refunds = [];

      meta.statementItems.forEach((it, idx) => {
        const amt = Number(it.amount || 0);
        if (isNaN(amt) || amt <= 0) return;

        const hasValidDate = Boolean(it.date && /^\d{4}-\d{2}-\d{2}$/.test(it.date));
        let targetDate = prevRange.start;
        let targetYm = prevYm;

        if (it.instTot > 1) {
          // Taksitli işlemlerde banka ilk alışveriş tarihini yazar; taksit daima ekstrenin ait olduğu önceki döneme yazılır
          targetYm = prevYm;
          targetDate = (hasValidDate && getCurrentPeriodYm(it.date, sDay) === prevYm)
            ? it.date
            : prevRange.start;
        } else if (hasValidDate) {
          // Peşin harcamalar kendi gerçek işlem tarihinin düştüğü döneme yazılır
          targetDate = it.date;
          targetYm = getCurrentPeriodYm(it.date, sDay);
        }

        if (it.type === 'income') {
          refunds.push({
            amount: amt,
            category: it.category || 'Diğer Gelir',
            targetYm,
            targetDate
          });
        } else {
          expBuckets.push({
            idx,
            title: it.title || tx.title,
            category: it.category || 'Kredi Kartı',
            amount: amt,
            remaining: amt,
            targetYm,
            targetDate,
            instIdx: it.instIdx || 1,
            instTot: it.instTot || 1
          });
        }
      });

      if (!expBuckets.length) {
        // Ekstre kalemi sadece iade olsa bile ana ekstre borcu (>0) varsa kaybolmasın
        out.push({ ...tx, notes: makeRowNotes(txAmount, true), _fromStatement: true, _parentStatementId: tx.id });
        return;
      }

      // 1) İadeleri önce aynı dönem + aynı kategori harcamalarından düş
      const unmatchedRefunds = [];
      refunds.forEach((ref) => {
        let left = ref.amount;
        expBuckets.forEach((b) => {
          if (left <= 0.0001) return;
          if (b.targetYm === ref.targetYm && b.category === ref.category && b.remaining > 0) {
            const cut = Math.min(b.remaining, left);
            b.remaining -= cut;
            left -= cut;
          }
        });
        if (left > 0.005) {
          unmatchedRefunds.push({ ...ref, amount: left });
        }
      });

      // 2) Kalan iadeleri aynı dönemdeki diğer harcamalardan orantılı düş
      const crossPeriodRefunds = [];
      unmatchedRefunds.forEach((ref) => {
        const samePeriodSum = expBuckets
          .filter((b) => b.targetYm === ref.targetYm && b.remaining > 0)
          .reduce((acc, b) => acc + b.remaining, 0);
        if (samePeriodSum > 0.005) {
          const cutTotal = Math.min(samePeriodSum, ref.amount);
          const factor = (samePeriodSum - cutTotal) / samePeriodSum;
          expBuckets.forEach((b) => {
            if (b.targetYm === ref.targetYm && b.remaining > 0) {
              b.remaining *= factor;
            }
          });
          if (ref.amount - cutTotal > 0.005) {
            crossPeriodRefunds.push(ref.amount - cutTotal);
          }
        } else {
          crossPeriodRefunds.push(ref.amount);
        }
      });

      // 3) Hâlâ artan iade varsa ekstrenin kalan harcamalarından orantılı düş
      const extraRefundSum = crossPeriodRefunds.reduce((a, b) => a + b, 0);
      if (extraRefundSum > 0.005) {
        const allLeftSum = expBuckets.reduce((acc, b) => acc + b.remaining, 0);
        if (allLeftSum > 0.005) {
          const factor = Math.max(0, (allLeftSum - extraRefundSum) / allLeftSum);
          expBuckets.forEach((b) => { b.remaining *= factor; });
        }
      }

      const activeItems = expBuckets.filter((b) => b.remaining > 0.005);
      const activeSum = activeItems.reduce((acc, b) => acc + b.remaining, 0);

      if (activeSum <= 0.005) {
        out.push({ ...tx, notes: makeRowNotes(txAmount, true), _fromStatement: true, _parentStatementId: tx.id });
        return;
      }

      const scale = activeSum > txAmount + 0.5 ? (txAmount / activeSum) : 1;
      let allocated = 0;

      activeItems.forEach((b) => {
        const finalAmt = Number((b.remaining * scale).toFixed(2));
        if (finalAmt <= 0) return;
        allocated += finalAmt;
        out.push({
          id: `${tx.id}__sp_${b.idx}`,
          group_id: tx.group_id,
          series_id: null,
          card_id: tx.card_id || null,
          type: 'expense',
          title: b.title,
          amount: finalAmt,
          currency: tx.currency,
          category: b.category,
          subcategory: tx.title,
          payment_method: tx.payment_method,
          due_date: b.targetDate,
          is_paid: tx.is_paid,
          paid_at: tx.paid_at || null,
          recurrence: 'none',
          installment_index: b.instIdx,
          installment_total: b.instTot,
          notes: makeRowNotes(finalAmt),
          _fromStatement: true,
          _parentStatementId: tx.id,
          updated_at: tx.updated_at
        });
      });

      const remainder = Number((txAmount - allocated).toFixed(2));
      if (remainder > 0.5) {
        out.push({
          id: `${tx.id}__sp_rem`,
          group_id: tx.group_id,
          series_id: null,
          card_id: tx.card_id || null,
          type: 'expense',
          title: `${tx.title} (Diğer / Fark)`,
          amount: remainder,
          currency: tx.currency,
          category: tx.category || 'Kredi Kartı',
          subcategory: tx.title,
          payment_method: tx.payment_method,
          due_date: prevRange.start,
          is_paid: tx.is_paid,
          paid_at: tx.paid_at || null,
          recurrence: 'none',
          installment_index: 1,
          installment_total: 1,
          notes: makeRowNotes(remainder),
          _fromStatement: true,
          _parentStatementId: tx.id,
          updated_at: tx.updated_at
        });
      }
    });

    // Spend modunda projeksiyonların devam eden ekstre taksitlerini kaybetmemesi için ham ekstre referansını iliştir
    Object.defineProperty(out, '_rawStatements', { value: rawStatements, enumerable: false });
    return out;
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
          if (tx.due_date && tx.due_date < today) overdueCount++;
        }
      }
    });

    const remainingIncome = totalIncome - totalExpense;
    const paidRatio = totalExpense > 0 ? Math.max(0, Math.min(100, Math.round((paidExpense / totalExpense) * 100))) : 100;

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
      if (due <= cutoff) {
        dM += 1;
        if (dM > 11) { dM = 0; dY += 1; }
      }
      const dDate = clampDate(dY, dM, due);
      return { cycleStart: cStart, cycleEnd: cEnd, statementDueDate: dDate };
    };

    // En son kesilmiş dönem (cycleEnd <= todayStr) ve bir sonraki açık (biriken) dönem
    let closedY = ry, closedM = rm - 1;
    const thisMonthCutoff = clampDate(ry, rm - 1, cutoff);
    if (todayStr < thisMonthCutoff) {
      closedM -= 1;
      if (closedM < 0) { closedM = 11; closedY -= 1; }
    }
    const closedCycle = buildCycle(closedY, closedM);

    let openY = closedY, openM = closedM + 1;
    if (openM > 11) { openM = 0; openY += 1; }
    const openCycle = buildCycle(openY, openM);

    const cardCur = card.currency || window.CurrencyService.getBaseCurrency();
    const M = window.TxMeta;
    const isBillFn = (t) => {
      const m = M ? M.parse(t) : null;
      return t.category === 'Kredi Kartı' || Boolean(m && m.hasStatementDetails);
    };
    const cardAllTxs = transactions.filter((t) => t.card_id === card.id);
    const cardTxs = cardAllTxs.filter((t) => t.type === 'expense');
    const cardRefunds = cardAllTxs.filter((t) => t.type === 'income');

    const inClosedWindow = (t) => (
      (t.due_date >= closedCycle.cycleStart && t.due_date <= closedCycle.cycleEnd)
      || (isBillFn(t) && t.due_date > closedCycle.cycleEnd && t.due_date <= closedCycle.statementDueDate)
    );
    const hasUnpaidInClosed = cardTxs.some((t) => !t.is_paid && inClosedWindow(t));
    const hasPaidInClosed = cardTxs.some((t) => t.is_paid && inClosedWindow(t));

    // Kesilmiş ekstrenin ödenmemiş borcu varsa VEYA kesim-son ödeme penceresindeysek (ve ödenmemişse) kesilmiş dönemi baz al!
    const useClosedCycle = hasUnpaidInClosed || (todayStr <= closedCycle.statementDueDate && !hasPaidInClosed);
    const activeCycle = useClosedCycle ? closedCycle : openCycle;
    const cycleStart = activeCycle.cycleStart;
    const cycleEnd = activeCycle.cycleEnd;
    let statementDueDate = activeCycle.statementDueDate;

    let cycleTotal = 0, cycleUnpaid = 0, pastUnpaid = 0, totalUnpaidDebt = 0, cycleCount = 0;
    let earliestUnpaidBillDue = null;

    // Ekstre faturası olan dönemleri topla (çift sayımı aktif döngü dışında da önle)
    const stmtBillPeriods = new Set();
    cardTxs.forEach((t) => {
      if (isBillFn(t)) stmtBillPeriods.add(getEffectivePeriodYm(t));
    });

    const isBillInActiveCycle = (t) => {
      if (!useClosedCycle && t.due_date <= closedCycle.statementDueDate) return false;
      return (t.due_date >= cycleStart && t.due_date <= cycleEnd) || (t.due_date > cycleEnd && t.due_date <= statementDueDate);
    };

    const hasStmtInActiveCycle = cardTxs.some((t) => isBillFn(t) && isBillInActiveCycle(t));

    cardTxs.forEach((t) => {
      const val = window.CurrencyService.convert(t.amount, t.currency, cardCur);
      const meta = M ? M.parse(t) : null;
      const unpaidVal = t.is_paid ? 0 : (meta ? window.CurrencyService.convert(meta.remainingAmount, t.currency, cardCur) : val);
      const isStatementBill = isBillFn(t);

      const inActiveCycle = isStatementBill
        ? isBillInActiveCycle(t)
        : (t.due_date >= cycleStart && t.due_date <= cycleEnd);

      // Aynı dönemde hem ekstre faturası hem tekil kart harcaması varsa çift sayımı önle
      if (!isStatementBill && ((hasStmtInActiveCycle && inActiveCycle) || (!inActiveCycle && stmtBillPeriods.has(getEffectivePeriodYm(t))))) {
        return;
      }

      if (!t.is_paid) {
        totalUnpaidDebt += unpaidVal;
        if (isStatementBill && t.due_date >= closedCycle.cycleStart && (!earliestUnpaidBillDue || t.due_date < earliestUnpaidBillDue)) {
          earliestUnpaidBillDue = t.due_date;
        }
      }

      if (inActiveCycle) {
        cycleTotal += val;
        cycleCount++;
        if (!t.is_paid) cycleUnpaid += unpaidVal;
      } else if (t.due_date < cycleStart && !t.is_paid) {
        pastUnpaid += unpaidVal;
      }
    });

    // Kart iadelerini (type === 'income') dönem toplamı ve borçtan düş
    cardRefunds.forEach((t) => {
      const val = window.CurrencyService.convert(t.amount, t.currency, cardCur);
      if (val <= 0) return;
      const inActiveCycle = t.due_date >= cycleStart && t.due_date <= cycleEnd;
      if (inActiveCycle) {
        cycleTotal = Math.max(0, cycleTotal - val);
        if (!t.is_paid) cycleUnpaid = Math.max(0, cycleUnpaid - val);
      } else if (t.due_date < cycleStart && !t.is_paid) {
        pastUnpaid = Math.max(0, pastUnpaid - val);
      }
      if (!t.is_paid) {
        totalUnpaidDebt = Math.max(0, totalUnpaidDebt - val);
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

  // Ekstrelerdeki devam eden taksitleri (ör. 4/6 -> kalan 2 ay) gelecek aylara otomatik dağıtır (çift sayım korumalı)
  function buildStatementInstallmentProjections(transactions, baseCurrency) {
    const M = window.TxMeta;
    const C = window.CurrencyService;
    if (!M || !Array.isArray(transactions) || !transactions.length) {
      return { byYm: {}, seriesList: [], totalVirtualRemaining: 0 };
    }

    const foldTr = (str) => String(str || '')
      .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
      .replace(/[Şş]/g, 's').replace(/[Ğğ]/g, 'g')
      .replace(/[Üü]/g, 'u').replace(/[Öö]/g, 'o').replace(/[Çç]/g, 'c')
      .toLowerCase();

    const normInstKey = (title) => foldTr(title)
      .replace(/\(\s*[\d.,]+\s*tl[^)]*\)/gi, ' ')
      .replace(/\b\d{1,2}\s*\/\s*\d{1,2}\s*\.?\s*taksit[^\s]*/gi, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 36);

    const amtBucket = (amt) => {
      const a = Math.max(0, Number(amt) || 0);
      if (a <= 0) return '0';
      const step = Math.max(1, Math.round(a * 0.02));
      return String(Math.round(a / step) * step);
    };

    const isSpendMode = Array.isArray(transactions._rawStatements) && transactions._rawStatements.length > 0;
    const sourceForStmts = isSpendMode
      ? transactions._rawStatements
      : transactions;

    const statements = sourceForStmts
      .filter((t) => t.type === 'expense' && M.parse(t).hasStatementDetails)
      .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));

    // Hangi kartın hangi dönemde zaten aktarılmış ekstresi var? (çift sayım önlemi)
    const cardStmtPeriods = new Set();
    statements.forEach((st) => {
      if (st.card_id) {
        cardStmtPeriods.add(`${st.card_id}::${getEffectivePeriodYm(st)}`);
      }
    });

    const latestChains = new Map();
    statements.forEach((st) => {
      const meta = M.parse(st);
      const parentYm = getEffectivePeriodYm(st);
      const cid = st.card_id || '__unassigned__';
      const seenOccInStmt = {};
      meta.statementItems.forEach((it) => {
        if (it.type === 'income') return;
        const tot = parseInt(it.instTot, 10) || 1;
        const idx = parseInt(it.instIdx, 10) || 1;
        if (tot <= 1) return;
        const amtBase = C.convert(it.amount, st.currency || baseCurrency, baseCurrency);
        if (amtBase <= 0.01) return;

        const baseKey = `${cid}::${normInstKey(it.title)}::${tot}::${amtBucket(amtBase)}`;
        const occIdx = seenOccInStmt[baseKey] || 0;
        seenOccInStmt[baseKey] = occIdx + 1;
        const key = `${baseKey}::#${occIdx}`;
        const prev = latestChains.get(key);
        if (!prev || parentYm > prev.parentYm || (parentYm === prev.parentYm && idx >= prev.instIdx)) {
          latestChains.set(key, {
            key,
            cardId: st.card_id || null,
            cid,
            parentTxId: st.id,
            parentTitle: st.title,
            parentYm,
            parentPaid: Boolean(st.is_paid),
            title: it.title,
            category: it.category || 'Kredi Kartı',
            amountBase: Number(amtBase.toFixed(2)),
            instIdx: idx,
            instTot: tot
          });
        }
      });
    });

    const byYm = {};
    const seriesList = [];
    let totalVirtualRemaining = 0;

    latestChains.forEach((ch) => {
      const remSteps = ch.instTot - ch.instIdx;
      if (remSteps <= 0) {
        if (!ch.parentPaid) {
          seriesList.push({
            ...ch,
            futureYms: [],
            lastYm: ch.parentYm,
            remainingVirtualAmount: 0
          });
        }
        return;
      }

      const futureYms = [];
      for (let step = 1; step <= remSteps; step++) {
        // spend modunda bu ekstrenin kendi taksiti prevYm'e kaydırıldığından, sonraki taksitler parentYm'den başlayarak 1 aylık boşluk bırakmadan sıralanır
        const targetYm = isSpendMode
          ? shiftMonthKey(ch.parentYm, step - 1)
          : shiftMonthKey(ch.parentYm, step);
        const ownerStmtYm = isSpendMode ? shiftMonthKey(targetYm, 1) : targetYm;
        if (ch.cardId && cardStmtPeriods.has(`${ch.cardId}::${ownerStmtYm}`)) continue;
        byYm[targetYm] = (byYm[targetYm] || 0) + ch.amountBase;
        totalVirtualRemaining += ch.amountBase;
        futureYms.push(targetYm);
      }

      if (futureYms.length || !ch.parentPaid) {
        seriesList.push({
          ...ch,
          futureYms,
          lastYm: futureYms.length ? futureYms[futureYms.length - 1] : ch.parentYm,
          remainingVirtualAmount: Number((futureYms.length * ch.amountBase).toFixed(2))
        });
      }
    });

    return {
      byYm,
      seriesList,
      totalVirtualRemaining: Number(totalVirtualRemaining.toFixed(2))
    };
  }

  function getProjection(transactions, startYm, monthsCount = 12, baseCurrency, excludeCard = false) {
    const count = Math.min(60, Math.max(1, parseInt(monthsCount, 10) || 12));
    const labels = [], incomes = [], expenses = [], nets = [], cumulative = [], stmtInstallments = [];
    const stmtProj = buildStatementInstallmentProjections(transactions, baseCurrency);
    let runningNet = 0;
    let totalProjectedStmtInst = 0;

    for (let i = 0; i < count; i++) {
      const ym = shiftMonthKey(startYm, i);
      const sum = summarizeMonth(transactions, ym, baseCurrency, excludeCard);
      const extraStmt = Number((stmtProj.byYm[ym] || 0).toFixed(2));
      totalProjectedStmtInst += extraStmt;
      const totInc = Number(sum.totalIncome.toFixed(2));
      const totExp = Number((sum.totalExpense + extraStmt).toFixed(2));
      const netVal = Number((totInc - totExp).toFixed(2));

      labels.push(formatMonthLabel(ym, false));
      incomes.push(totInc);
      expenses.push(totExp);
      stmtInstallments.push(extraStmt);
      nets.push(netVal);
      runningNet += netVal;
      cumulative.push(Number(runningNet.toFixed(2)));
    }
    return {
      count,
      labels,
      incomes,
      expenses,
      stmtInstallments,
      totalProjectedStmtInst: Number(totalProjectedStmtInst.toFixed(2)),
      nets,
      cumulative
    };
  }

  // Özgürlüğe Kalan Süre, Kalan Borç Yüzdesi & Ödeme Gücü Değişimi (5 Yıla Kadar — Ekstre Taksitleri & Artı Güç Detayı Dahil)
  function getDebtFreedomSummary(transactions, currentYm, baseCurrency) {
    const C = window.CurrencyService;
    const conv = (tx) => C.convert(tx.amount, tx.currency, baseCurrency);
    const thr = (amt) => (C && typeof C.tryThreshold === 'function') ? C.tryThreshold(amt, baseCurrency) : amt;
    const eps1 = thr(1);
    const eps005 = thr(0.005);
    const eps001 = thr(0.01);
    const catDefs = window.StorageService.getAllCategories('expense');
    const colorMap = {};
    catDefs.forEach((c) => { colorMap[c.name] = c.color; });

    const allExpenses = transactions.filter((t) => t.type === 'expense');
    let totalDebt = 0, paidDebt = 0, remainingDebt = 0;
    const M = window.TxMeta;
    allExpenses.forEach((t) => {
      const val = conv(t);
      const meta = M ? M.parse(t) : { paidAmount: t.is_paid ? t.amount : 0 };
      const pVal = t.is_paid ? val : C.convert(meta.paidAmount, t.currency, baseCurrency);
      totalDebt += val;
      paidDebt += pVal;
      remainingDebt += Math.max(0, val - pVal);
    });

    const stmtProj = buildStatementInstallmentProjections(transactions, baseCurrency);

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
      list.sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));
      const unpaidAll = list.filter((t) => !t.is_paid);
      if (!unpaidAll.length) return;

      const futureOrCurrent = unpaidAll.filter((t) => getEffectivePeriodYm(t) >= currentYm);
      const firstUnpaidTx = unpaidAll[0];
      const lastTx = unpaidAll[unpaidAll.length - 1];
      const firstUnpaidYm = getEffectivePeriodYm(firstUnpaidTx);
      const lastYm = getEffectivePeriodYm(lastTx);
      const hasOverdueOnly = futureOrCurrent.length === 0;

      const totalCount = list.length;
      const paidCount = list.filter((t) => t.is_paid).length;
      const remainingCount = Math.max(1, totalCount - paidCount);
      const progressPct = totalCount > 0 ? Math.round((paidCount / totalCount) * 100) : 0;

      // Bu dönem zaten ödendiyse (firstUnpaidYm > currentYm), kalan ay sayısı currentYm..lastYm farkına eşittir (off-by-one düzeltmesi)
      const hasUnpaidInCurrent = firstUnpaidYm <= currentYm;
      const calendarMonths = hasOverdueOnly
        ? 1
        : Math.max(1, monthsBetweenYm(currentYm, lastYm) + (hasUnpaidInCurrent ? 1 : 0));
      const isNonMonthly = list.some((t) => t.recurrence === 'weekly' || t.recurrence === 'yearly');
      const monthsLeft = isNonMonthly ? calendarMonths : Math.min(remainingCount, calendarMonths);
      if (calendarMonths > maxMonthsLeft) maxMonthsLeft = calendarMonths;

      const firstMeta = M ? M.parse(firstUnpaidTx) : { isPendingAmount: false };
      let monthlyAmount = conv(firstUnpaidTx);
      let isPendingAmount = Boolean(firstMeta.isPendingAmount && Number(firstUnpaidTx.amount) <= 1);
      let lastKnownAmount = 0;
      if (isPendingAmount) {
        const refTx = [...list].reverse().find((x) => Number(x.amount) > 0);
        if (refTx) lastKnownAmount = conv(refTx);
      }

      activeDebts.push({
        key,
        title: lastTx.title,
        category: lastTx.category,
        color: colorMap[lastTx.category] || '#3b82f6',
        monthsLeft,
        calendarMonths,
        remainingCount,
        remainingLabel: hasOverdueOnly ? 'Gecikmiş / Bu Ay' : `${formatDurationTR(monthsLeft)} kaldı`,
        monthlyAmount,
        isPendingAmount,
        lastKnownAmount,
        paidCount,
        totalCount,
        progressPct,
        lastYm,
        sampleTxId: firstUnpaidTx.id,
        isStatementInstallment: false
      });
    });

    // Ekstre taksit zincirlerini de aktif borçlara & toplam kalan borca işle
    stmtProj.seriesList.forEach((ch) => {
      const futureActive = ch.futureYms.filter((ym) => ym >= currentYm);
      const hasCurrentUnpaidParent = !ch.parentPaid && ch.parentYm === currentYm;
      if (!futureActive.length && !hasCurrentUnpaidParent) return;

      const addRem = futureActive.length * ch.amountBase;
      remainingDebt += addRem;
      totalDebt += addRem;

      const lastYm = futureActive.length ? futureActive[futureActive.length - 1] : ch.parentYm;
      const remainingCount = Math.max(1, futureActive.length + (hasCurrentUnpaidParent && !futureActive.includes(currentYm) ? 1 : 0));
      const paidCount = Math.max(0, ch.instTot - remainingCount);
      const progressPct = ch.instTot > 0 ? Math.round((paidCount / ch.instTot) * 100) : 0;

      // Eğer ekstre bu ayda ve zaten ödendiyse kalan taksitler gelecek aydan başlar (+0), ödenmediyse bu ay da dahildir (+1)
      const hasUnpaidInCurrent = hasCurrentUnpaidParent || (futureActive.length > 0 && futureActive[0] <= currentYm);
      const calendarMonths = Math.max(1, monthsBetweenYm(currentYm, lastYm) + (hasUnpaidInCurrent ? 1 : 0));
      if (calendarMonths > maxMonthsLeft) maxMonthsLeft = calendarMonths;

      activeDebts.push({
        key: `stmt_${ch.key}`,
        title: ch.title,
        category: ch.category,
        color: colorMap[ch.category] || '#6366f1',
        monthsLeft: remainingCount,
        calendarMonths,
        remainingCount,
        remainingLabel: `${formatDurationTR(remainingCount)} kaldı`,
        monthlyAmount: ch.amountBase,
        isPendingAmount: false,
        lastKnownAmount: 0,
        paidCount,
        totalCount: ch.instTot,
        progressPct,
        lastYm,
        sampleTxId: ch.parentTxId,
        isStatementInstallment: true
      });
    });

    const remainingDebtPct = totalDebt > 0 ? Math.round((remainingDebt / totalDebt) * 100) : 0;

    activeDebts.sort((a, b) => a.monthsLeft - b.monthsLeft || b.monthlyAmount - a.monthlyAmount);

    // Ödeme Gücü Değişimi: her ayın toplam gideri + hangi kalemlerin o ayda yer aldığı (10 yıla kadar konut kredisi dahil)
    const horizon = Math.min(120, Math.max(12, maxMonthsLeft + 2));
    const monthlyTotals = [];
    const monthlyItemsByYm = {};

    const addMonthItem = (ym, itemKey, info) => {
      if (!monthlyItemsByYm[ym]) monthlyItemsByYm[ym] = {};
      if (!monthlyItemsByYm[ym][itemKey]) {
        monthlyItemsByYm[ym][itemKey] = { ...info, amount: 0 };
      }
      monthlyItemsByYm[ym][itemKey].amount = Number((monthlyItemsByYm[ym][itemKey].amount + info.amount).toFixed(2));
    };

    const horizonYms = [];
    for (let i = 0; i < horizon; i++) horizonYms.push(shiftMonthKey(currentYm, i));
    const horizonYmSet = new Set(horizonYms);

    allExpenses.forEach((t) => {
      const ym = getEffectivePeriodYm(t);
      if (!horizonYmSet.has(ym)) return;
      const val = conv(t);
      if (val <= eps005) return;
      const meta = M ? M.parse(t) : { hasStatementDetails: false };
      const itemKey = t.series_id
        ? `ser::${t.series_id}`
        : ((t.installment_total || 1) > 1
            ? `inst::${t.title}::${t.installment_total}`
            : `tx::${t.id}`);
      const kind = meta.hasStatementDetails
        ? 'statement'
        : (t.series_id || (t.installment_total || 1) > 1 ? 'series' : 'single');
      addMonthItem(ym, itemKey, {
        key: itemKey,
        title: t.title,
        category: t.category || 'Diğer Gider',
        color: colorMap[t.category] || '#64748b',
        amount: val,
        kind,
        sampleTxId: t.id
      });
    });

    stmtProj.seriesList.forEach((ch) => {
      ch.futureYms.forEach((ym) => {
        if (!horizonYmSet.has(ym)) return;
        addMonthItem(ym, `stmt::${ch.key}`, {
          key: `stmt::${ch.key}`,
          title: ch.title,
          category: ch.category || 'Kredi Kartı',
          color: colorMap[ch.category] || '#6366f1',
          amount: ch.amountBase,
          kind: 'stmt_inst',
          instTot: ch.instTot,
          sampleTxId: ch.parentTxId
        });
      });
    });

    horizonYms.forEach((ym, i) => {
      const itemsMap = monthlyItemsByYm[ym] || {};
      const tot = Object.values(itemsMap).reduce((acc, it) => acc + it.amount, 0);
      monthlyTotals.push({ ym, offset: i, expense: Number(tot.toFixed(2)) });
    });

    // Ardışık aynı giderli ayları tek dönemde birleştir (Dönemsel Ödeme Gücü Değişimi)
    const rawPeriods = [];
    monthlyTotals.forEach((m) => {
      if (m.expense <= 0 && rawPeriods.length > 0 && rawPeriods[rawPeriods.length - 1].expense <= 0) {
        rawPeriods[rawPeriods.length - 1].endYm = m.ym;
        rawPeriods[rawPeriods.length - 1].endOffset = m.offset;
        rawPeriods[rawPeriods.length - 1].monthCount += 1;
        return;
      }
      const prev = rawPeriods[rawPeriods.length - 1];
      if (prev && Math.abs(prev.expense - m.expense) < eps1) {
        prev.endYm = m.ym;
        prev.endOffset = m.offset;
        prev.monthCount += 1;
      } else {
        rawPeriods.push({
          startYm: m.ym,
          endYm: m.ym,
          startOffset: m.offset,
          endOffset: m.offset,
          monthCount: 1,
          expense: m.expense
        });
      }
    });

    // Her dönem için sonraki döneme geçişte tam olarak HANGİ borç/taksitlerin bittiğini hesapla
    const horizonEndYm = horizonYms[horizonYms.length - 1];
    const periods = [];
    rawPeriods.forEach((p, idx) => {
      if (p.expense <= 0) return;
      const nextRaw = idx + 1 < rawPeriods.length ? rawPeriods[idx + 1] : null;
      const hitsHorizonCap = p.endYm === horizonEndYm && maxMonthsLeft >= horizon;
      const nextExp = hitsHorizonCap ? p.expense : (nextRaw ? nextRaw.expense : 0);
      const nextYm = nextRaw ? nextRaw.startYm : shiftMonthKey(p.endYm, 1);
      const powerGain = Number(Math.max(0, p.expense - nextExp).toFixed(2));
      const powerDelta = Number((p.expense - nextExp).toFixed(2));

      const endItems = monthlyItemsByYm[p.endYm] || {};
      const nextItems = hitsHorizonCap ? endItems : (monthlyItemsByYm[nextYm] || {});
        const endingItems = [];
        const startingItems = [];

        Object.entries(endItems).forEach(([k, it]) => {
          const nxtAmt = nextItems[k] ? nextItems[k].amount : 0;
          const diff = Number((it.amount - nxtAmt).toFixed(2));
          if (diff >= eps001) {
            endingItems.push({
              ...it,
              endedAmount: diff,
              isFullEnd: nxtAmt < eps001
            });
          }
        });

        Object.entries(nextItems).forEach(([k, it]) => {
          const curAmt = endItems[k] ? endItems[k].amount : 0;
          const diff = Number((it.amount - curAmt).toFixed(2));
          if (diff >= eps001) {
            startingItems.push({
              ...it,
              addedAmount: diff,
              isBrandNew: curAmt < eps001
            });
          }
        });

        endingItems.sort((a, b) => b.endedAmount - a.endedAmount);
        startingItems.sort((a, b) => b.addedAmount - a.addedAmount);

        const endMonthLabel = formatMonthLabel(p.endYm, false);
        const periodLabel = p.startYm === p.endYm
          ? endMonthLabel
          : `${formatMonthLabel(p.startYm, false)} – ${endMonthLabel}`;
        const endOff = typeof p.endOffset === 'number' ? p.endOffset : p.startOffset;

        periods.push({
          ...p,
          nextYm,
          hasNextPeriod: Boolean(nextRaw && nextRaw.expense > 0),
          endMonthLabel,
          periodLabel,
          // Artı Güç bu dönemin BİTİŞİNDE (endYm) kazanıldığı için kalan süre endOffset'e göre gösterilir
          whenLabel: endOff === 0 ? 'Bu Ay' : `${formatDurationTR(endOff)} sonra`,
          powerGain,
          powerDelta,
          endingItems,
          startingItems
        });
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

    const C = window.CurrencyService;
    const thr = (amt) => (C && typeof C.tryThreshold === 'function') ? C.tryThreshold(amt, baseCurrency) : amt;
    const eps005 = thr(0.005);
    const eps05 = thr(0.5);
    const map = {};
    let total = 0;
    const M = window.TxMeta;
    const addEntry = (catName, amountVal, subName, countInc = 1) => {
      if (amountVal <= eps005) return;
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

        // 1. Geçiş: Önce tüm gider kalemlerini kategorilere topla (satır sırasından bağımsız)
        meta.statementItems.forEach((it) => {
          if (it.type === 'income') return;
          const itemVal = window.CurrencyService.convert(it.amount, tx.currency, baseCurrency);
          stmtCatNet[it.category] = (stmtCatNet[it.category] || 0) + itemVal;
          stmtCatCnt[it.category] = (stmtCatCnt[it.category] || 0) + 1;
        });

        // 2. Geçiş: İadeleri kendi kategorisinden düş, taşan kısmı genel iadeye aktar
        meta.statementItems.forEach((it) => {
          if (it.type !== 'income') return;
          const itemVal = window.CurrencyService.convert(it.amount, tx.currency, baseCurrency);
          const avail = stmtCatNet[it.category] || 0;
          if (avail > 0) {
            const used = Math.min(avail, itemVal);
            stmtCatNet[it.category] = avail - used;
            if (itemVal - used > eps005) totalRefundUnmatched += (itemVal - used);
          } else {
            totalRefundUnmatched += itemVal;
          }
        });

        let posEntries = Object.entries(stmtCatNet).filter(([, v]) => v > eps005);
        let posSum = posEntries.reduce((acc, [, v]) => acc + v, 0);

        // İade tutarları varsa orantılı düş
        if (totalRefundUnmatched > 0 && posSum > 0) {
          const netFactor = Math.max(0, (posSum - totalRefundUnmatched) / posSum);
          posEntries = posEntries.map(([k, v]) => [k, v * netFactor]).filter(([, v]) => v > eps005);
          posSum = posEntries.reduce((acc, [, v]) => acc + v, 0);
        }

        if (posSum > 0) {
          const scale = posSum > val + eps05 ? (val / posSum) : 1;
          let allocated = 0;
          posEntries.forEach(([catName, catAmt]) => {
            const finalAmt = catAmt * scale;
            allocated += finalAmt;
            addEntry(catName, finalAmt, tx.title, stmtCatCnt[catName] || 1);
          });
          const remainder = val - allocated;
          if (remainder > eps05) {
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

  function getPurchasingPowerAnalysis(transactions, annualInflationPct, baseCurrency, excludeCard = false, refYm = null) {
    const curPeriodYm = refYm || getCurrentPeriodYm();
    const safeInf = Number.isFinite(Number(annualInflationPct)) ? Math.max(0, Number(annualInflationPct)) : 0;
    const monthlyRate = Math.pow(1 + safeInf / 100, 1 / 12) - 1;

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
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const parsedStart = goal.start_date ? new Date(goal.start_date + 'T00:00:00') : todayStart;
    const rawStart = isNaN(parsedStart.getTime()) ? todayStart : parsedStart;
    // Simülasyon bugünden önceye düşerek geçmiş hedef tarih üretmesin
    const startDate = rawStart < todayStart ? todayStart : rawStart;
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

      const justReached = reachedMonth === null && balance >= nominalTarget;
      if (justReached) {
        reachedMonth = m;
      }

      if (m === 0 || m % 3 === 0 || m === reachedMonth || m === maxMonths) {
        seriesLabels.push(label);
        seriesRealBalance.push(Number(realBal.toFixed(0)));
        seriesNominalBalance.push(Number(balance.toFixed(0)));
        seriesNominalTarget.push(Number(nominalTarget.toFixed(0)));
      }

      if (justReached && m >= 6) break;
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
      : targetToday * Math.pow(1 + mInf, maxMonths);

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


  // ==================== YILLIK FİNANS KARNESİ (12 AYLIK ÖZET) ====================
  function getAvailableReportYears(transactions) {
    const curYear = Number(getCurrentPeriodYm().slice(0, 4)) || new Date().getFullYear();
    const years = new Set([curYear]);
    (transactions || []).forEach((t) => {
      const eff = getEffectivePeriodYm(t);
      const y = Number((eff || '').slice(0, 4));
      if (y >= 2020 && y <= 2099) years.add(y);
    });
    return Array.from(years).sort((a, b) => b - a);
  }

  function getAnnualReport(transactions, year, baseCurrency, excludeCard = false) {
    const yr = Number(year) || Number(getCurrentPeriodYm().slice(0, 4));
    const M = window.TxMeta;
    const C = window.CurrencyService;
    const months = [];
    const catMap = {};
    const tagMap = {};
    let totalIncome = 0;
    let totalExpense = 0;
    let activeMonths = 0;
    let peakExpenseMonth = null;
    let bestSavingsMonth = null;

    for (let m = 1; m <= 12; m++) {
      const ym = `${yr}-${String(m).padStart(2, '0')}`;
      const sum = summarizeMonth(transactions, ym, baseCurrency, excludeCard);
      const expBreak = getCategoryBreakdown(transactions, ym, 'expense', baseCurrency, excludeCard);
      const inc = Number(sum.totalIncome.toFixed(2));
      const exp = Number(sum.totalExpense.toFixed(2));
      const net = Number((inc - exp).toFixed(2));
      const hasData = inc > 0.01 || exp > 0.01;
      if (hasData) activeMonths++;

      totalIncome += inc;
      totalExpense += exp;

      const row = {
        ym,
        monthIndex: m,
        label: FULL_MONTH_NAMES[m - 1],
        shortLabel: MONTH_NAMES[m - 1],
        income: inc,
        expense: exp,
        net,
        savingsRate: inc > 0 ? Math.round((net / inc) * 100) : 0,
        hasData
      };
      months.push(row);

      if (exp > 0 && (!peakExpenseMonth || exp > peakExpenseMonth.expense)) {
        peakExpenseMonth = row;
      }
      if (hasData && (!bestSavingsMonth || net > bestSavingsMonth.net)) {
        bestSavingsMonth = row;
      }

      expBreak.list.forEach((c) => {
        if (!catMap[c.name]) {
          catMap[c.name] = {
            name: c.name,
            color: c.color || '#64748b',
            amount: 0,
            count: 0,
            activeMonths: 0
          };
        }
        catMap[c.name].amount += c.amount;
        catMap[c.name].count += c.count || 1;
        if (c.amount > 0.01) catMap[c.name].activeMonths += 1;
      });

      // Etiket Bazlı Yıllık Maliyet Kırılımı (#ev, #araç, #okul, #ortak vb.)
      if (M) {
        const seenMonthTags = new Set();
        sum.items.forEach((tx) => {
          if (tx.type !== 'expense') return;
          const valBase = C.convert(tx.amount, tx.currency, baseCurrency);
          if (valBase <= 0.005) return;
          const tags = M.parse(tx).tags || [];
          tags.forEach((tg) => {
            const key = tg.toLocaleLowerCase('tr');
            if (!tagMap[key]) {
              tagMap[key] = { key, name: tg, amount: 0, count: 0, activeMonths: 0 };
            }
            tagMap[key].amount += valBase;
            tagMap[key].count += 1;
            seenMonthTags.add(key);
          });
        });
        seenMonthTags.forEach((k) => { tagMap[k].activeMonths += 1; });
      }
    }

    const net = Number((totalIncome - totalExpense).toFixed(2));
    const savingsRate = totalIncome > 0 ? Math.round((net / totalIncome) * 100) : 0;
    const divActive = Math.max(1, activeMonths);
    const avgMonthlyIncome = Number((totalIncome / divActive).toFixed(2));
    const avgMonthlyExpense = Number((totalExpense / divActive).toFixed(2));

    const categories = Object.values(catMap)
      .sort((a, b) => b.amount - a.amount)
      .map((c) => ({
        ...c,
        amount: Number(c.amount.toFixed(2)),
        monthlyAvg: Number((c.amount / divActive).toFixed(2)),
        share: totalExpense > 0 ? (c.amount / totalExpense) * 100 : 0
      }));

    const tags = Object.values(tagMap)
      .sort((a, b) => b.amount - a.amount)
      .map((t) => ({
        ...t,
        amount: Number(t.amount.toFixed(2)),
        monthlyAvg: Number((t.amount / divActive).toFixed(2)),
        share: totalExpense > 0 ? (t.amount / totalExpense) * 100 : 0
      }));

    return {
      year: yr,
      totalIncome: Number(totalIncome.toFixed(2)),
      totalExpense: Number(totalExpense.toFixed(2)),
      net,
      savingsRate,
      activeMonths,
      avgMonthlyIncome,
      avgMonthlyExpense,
      peakExpenseMonth,
      bestSavingsMonth,
      categories,
      tags,
      months
    };
  }

  // ==================== ABONELİK & ZAM DEDEKTÖRÜ ====================
  function detectSubscriptionsAndHikes(transactions, baseCurrency) {
    const M = window.TxMeta;
    const C = window.CurrencyService;
    if (!Array.isArray(transactions) || !transactions.length) {
      return { items: [], monthlyTotal: 0, annualTotal: 0, hikedCount: 0 };
    }

    const KNOWN_SUB_RE = /(netflix|spotify|youtube|google\s*one|google\s*\*|apple\.com|icloud|amazon\s*prime|prime\s*video|disney|exxen|blutv|gain|tod\b|bein|mubi|turkcell|vodafone|turk\s*telekom|ttnet|superonline|turknet|kablonet|openai|chatgpt|claude|anthropic|cursor|github|vercel|supabase|suno|microsoft\s*365|xbox|playstation|ps\s*plus|nintendo|hepsiburada\s*premium|trendyol\s*pass|fatsecret|canva|adobe|dropbox|notion|linkedin|duolingo|audible|storytel|fizy|muud|tivibu|digiturk|d-smart)/i;

    const foldTr = (str) => String(str || '')
      .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
      .replace(/[Şş]/g, 's').replace(/[Ğğ]/g, 'g')
      .replace(/[Üü]/g, 'u').replace(/[Öö]/g, 'o').replace(/[Çç]/g, 'c')
      .toLowerCase();

    const cleanSubKey = (title) => {
      let s = foldTr(title);
      s = s.replace(/\b(iyzico|iyzi|paytr|param|sipay|craftgate|moka|esnekpos|pos|odeme)\s*[/\-*]+/gi, ' ');
      s = s.replace(/\b(istanbul|ankara|izmir|kirikkale|tr|irl|usa|lux|nld|gb|de)\b/gi, ' ');
      s = s.replace(/\d{2}[./-]\d{2}(?:[./-]\d{2,4})?/g, ' ');
      s = s.replace(/[^a-z\s]/g, ' ');
      s = s.replace(/\s+/g, ' ').trim();
      return s.split(' ').filter((w) => w.length >= 2).slice(0, 3).join(' ');
    };

    const groups = new Map();
    const minSubThreshold = (C && typeof C.tryThreshold === 'function')
      ? C.tryThreshold(5, baseCurrency)
      : Math.max(0.01, C.convert(5, 'TRY', baseCurrency));
    const currentYm = getCurrentPeriodYm();
    const recentCutoffYm = shiftMonthKey(currentYm, -4);
    const pushOcc = (key, occ) => {
      if (!key || key.length < 3) return;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(occ);
    };

    transactions.forEach((tx) => {
      if (!tx || tx.type !== 'expense') return;
      const meta = M ? M.parse(tx) : { hasStatementDetails: false, statementItems: [] };

      if (meta.hasStatementDetails) {
        meta.statementItems.forEach((it) => {
          if (it.type === 'income') return;
          if ((it.instTot || 1) > 1) return;
          const valBase = C.convert(it.amount, tx.currency || baseCurrency, baseCurrency);
          if (valBase < minSubThreshold) return;
          const hasItDate = Boolean(it.date && /^\d{4}-\d{2}-\d{2}$/.test(it.date));
          const dt = hasItDate ? it.date : tx.due_date;
          const ym = hasItDate ? getCurrentPeriodYm(dt) : getEffectivePeriodYm(tx);
          if (ym > currentYm) return;
          pushOcc(cleanSubKey(it.title), {
            title: it.title,
            category: it.category || 'Abonelik',
            ym,
            date: dt,
            amount: Number(valBase.toFixed(2)),
            source: 'statement',
            isMonthlyRecurrence: false
          });
        });
      } else {
        const isKnownSub = tx.category === 'Abonelikler' || tx.category === 'Abonelik' || tx.recurrence === 'monthly' || KNOWN_SUB_RE.test(tx.title);
        if (!isKnownSub || (tx.installment_total || 1) > 1) return;
        const valBase = C.convert(tx.amount, tx.currency || baseCurrency, baseCurrency);
        if (valBase < minSubThreshold) return;
        const ym = getEffectivePeriodYm(tx);
        if (ym > currentYm) return;
        pushOcc(cleanSubKey(tx.title), {
          title: tx.title,
          category: tx.category || 'Abonelik',
          ym,
          date: tx.due_date,
          amount: Number(valBase.toFixed(2)),
          source: 'direct',
          isMonthlyRecurrence: tx.recurrence === 'monthly'
        });
      }
    });

    const detected = [];

    groups.forEach((occs, key) => {
      const byYm = {};
      occs.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      occs.forEach((o) => {
        if (!byYm[o.ym]) {
          byYm[o.ym] = { ...o, amount: Number(o.amount.toFixed(2)) };
        } else {
          // Aynı aydaki aynı tutarlı mükerrer kaydı tek say, farklı ücretleri topla
          const isDup = Math.abs(byYm[o.ym].amount - o.amount) < Math.max(0.01, minSubThreshold * 0.2);
          byYm[o.ym] = {
            ...o,
            amount: isDup ? byYm[o.ym].amount : Number((byYm[o.ym].amount + o.amount).toFixed(2))
          };
        }
      });
      const monthEntries = Object.values(byYm).sort((a, b) => a.ym.localeCompare(b.ym));
      const latest = monthEntries[monthEntries.length - 1];
      if (!latest) return;
      // Son 4 aydan daha eski (iptal edilmiş) abonelikleri aktif listeden çıkar
      if (latest.ym < recentCutoffYm) return;

      const isKnownBrand = KNOWN_SUB_RE.test(latest.title) || latest.category === 'Abonelikler' || latest.category === 'Abonelik';
      if (monthEntries.length < 2 && !latest.isMonthlyRecurrence) return;

      if (!isKnownBrand) {
        const amts = monthEntries.map((x) => x.amount);
        const minA = Math.min(...amts);
        const maxA = Math.max(...amts);
        if (minA <= 0 || (maxA / minA) > 1.65) return;
        if (['Market & Gıda', 'Yeme & İçme', 'Ulaşım & Araç', 'Ulaşım & Yakıt', 'Alışveriş', 'Giyim & Kişisel', 'Konut & Kira', 'Kredi & Borç'].includes(latest.category)) {
          return;
        }
      }

      const prev = monthEntries.length >= 2 ? monthEntries[monthEntries.length - 2] : null;
      const latestAmt = latest.amount;
      const prevAmt = prev ? prev.amount : null;
      const hikeAmount = prevAmt !== null ? Number((latestAmt - prevAmt).toFixed(2)) : 0;
      const hikePct = prevAmt && prevAmt > 0 ? Math.round(((latestAmt - prevAmt) / prevAmt) * 100) : 0;
      const isHiked = prevAmt !== null && hikeAmount >= minSubThreshold && hikePct >= 3;
      const isDropped = prevAmt !== null && hikeAmount <= -minSubThreshold && hikePct <= -3;

      detected.push({
        key,
        title: latest.title,
        category: latest.category,
        monthsCount: monthEntries.length,
        lastDate: latest.date,
        lastYm: latest.ym,
        latestAmount: latestAmt,
        prevAmount: prevAmt,
        annualCost: Number((latestAmt * 12).toFixed(2)),
        hikeAmount,
        hikePct,
        isHiked,
        isDropped,
        isKnownBrand,
        history: monthEntries
      });
    });

    detected.sort((a, b) => (b.isHiked ? 1 : 0) - (a.isHiked ? 1 : 0) || b.latestAmount - a.latestAmount);

    const monthlyTotal = Number(detected.reduce((acc, d) => acc + d.latestAmount, 0).toFixed(2));
    const annualTotal = Number((monthlyTotal * 12).toFixed(2));
    const hikedCount = detected.filter((d) => d.isHiked).length;

    return {
      items: detected,
      monthlyTotal,
      annualTotal,
      hikedCount
    };
  }

  // ==================== GELECEK AYIN TAHMİNİ KART YÜKÜ HESAPLAYICI ====================
  function getNextMonthCardLoadEstimate(transactions, cards, currentYm, baseCurrency) {
    const M = window.TxMeta;
    const C = window.CurrencyService;
    const nextYm = shiftMonthKey(currentYm, 1);
    const nextRange = getPeriodRange(nextYm);
    const cardList = Array.isArray(cards) ? cards : [];
    const cardMap = {};
    cardList.forEach((c) => { cardMap[c.id] = c; });

    const foldTr = (str) => String(str || '')
      .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
      .replace(/[Şş]/g, 's').replace(/[Ğğ]/g, 'g')
      .replace(/[Üü]/g, 'u').replace(/[Öö]/g, 'o').replace(/[Çç]/g, 'c')
      .toLowerCase();

    const normInstKey = (title) => foldTr(title)
      .replace(/\(\s*[\d.,]+\s*tl[^)]*\)/gi, ' ')
      .replace(/\b\d{1,2}\s*\/\s*\d{1,2}\s*\.?\s*taksit[^\s]*/gi, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 36);

    const amtBucket = (amt) => {
      const a = Math.max(0, Number(amt) || 0);
      if (a <= 0) return '0';
      const step = Math.max(1, Math.round(a * 0.02));
      return String(Math.round(a / step) * step);
    };

    const perCard = {};
    const ensureBucket = (cid, fallbackName = 'Genel Kart', fallbackColor = '#334155', limitBase = 0) => {
      const key = cid || '__unassigned__';
      if (!perCard[key]) {
        const cObj = cid ? cardMap[cid] : null;
        perCard[key] = {
          cardId: cid || null,
          name: cObj ? cObj.name : fallbackName,
          last4: cObj ? (cObj.last4 || '') : '',
          color: cObj ? cObj.color : fallbackColor,
          limitBase: cObj ? C.convert(cObj.credit_limit || 0, cObj.currency || baseCurrency, baseCurrency) : limitBase,
          continuingInstallments: 0,
          scheduledNextMonth: 0,
          avgSpotSpend: 0,
          committedTotal: 0,
          projectedTotal: 0,
          nextLoadRatio: 0,
          items: []
        };
      }
      return perCard[key];
    };

    cardList.forEach((c) => ensureBucket(c.id));

    // 1) Ekstrelerdeki tüm taksit adımlarını (bitenler dahil!) dönemine göre tara ve sadece nextYm'e sarkanları al
    const bestStmtInstallments = new Map();
    const spotTotalsByCard = {};
    const cardHasStmtInNextYm = new Set();

    const sortedStmts = (transactions || [])
      .filter((t) => t.type === 'expense' && M && M.parse(t).hasStatementDetails)
      .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));

    sortedStmts.forEach((stTx) => {
      const meta = M.parse(stTx);
      const cid = stTx.card_id || '__unassigned__';
      const stmtYm = getEffectivePeriodYm(stTx);
      if (stTx.card_id && stmtYm === nextYm) {
        cardHasStmtInNextYm.add(stTx.card_id);
      }
      let spotSum = 0;
      const seenOccInStmt = {};

      meta.statementItems.forEach((it) => {
        const valBase = C.convert(it.amount, stTx.currency || baseCurrency, baseCurrency);
        if (valBase <= 0) return;
        if (it.type === 'income') {
          spotSum -= valBase;
          return;
        }

        if ((it.instTot || 1) > 1) {
          const baseKey = `${cid}::${normInstKey(it.title)}::${it.instTot}::${amtBucket(valBase)}`;
          const occIdx = seenOccInStmt[baseKey] || 0;
          seenOccInStmt[baseKey] = occIdx + 1;
          const k = `${baseKey}::#${occIdx}`;
          const prev = bestStmtInstallments.get(k);
          if (!prev || stmtYm > prev.stmtYm || (stmtYm === prev.stmtYm && it.instIdx >= prev.instIdx)) {
            bestStmtInstallments.set(k, {
              cardId: stTx.card_id || null,
              stmtYm,
              parentTitle: stTx.title,
              title: it.title,
              amountBase: valBase,
              instIdx: it.instIdx,
              instTot: it.instTot,
              category: it.category || 'Kredi Kartı'
            });
          }
        } else {
          spotSum += valBase;
        }
      });

      if (!spotTotalsByCard[cid]) spotTotalsByCard[cid] = [];
      spotTotalsByCard[cid].push(Math.max(0, spotSum));
    });

    bestStmtInstallments.forEach((inst) => {
      if (inst.cardId && cardHasStmtInNextYm.has(inst.cardId)) return;
      const delta = monthsBetweenYm(inst.stmtYm, nextYm);
      if (delta < 1) return;
      const projectedStep = inst.instIdx + delta;
      if (projectedStep > inst.instTot) return;
      const bucket = ensureBucket(inst.cardId, inst.parentTitle || 'Kredi Kartı');
      bucket.continuingInstallments += inst.amountBase;
      bucket.items.push({
        source: 'stmt_inst',
        title: inst.title,
        amountBase: Number(inst.amountBase.toFixed(2)),
        badge: `${projectedStep}/${inst.instTot} Taksit`,
        category: inst.category
      });
    });

    // 2) Gelecek aya (nextYm) planlanmış tekil kart ödemeleri, taksitler ve abonelikler
    (transactions || []).forEach((tx) => {
      if (tx.type !== 'expense' || tx.is_paid) return;
      if (getEffectivePeriodYm(tx) !== nextYm) return;
      if (!(tx.payment_method === 'card' || Boolean(tx.card_id))) return;

      const meta = M ? M.parse(tx) : { remainingAmount: tx.amount };
      const valBase = C.convert(meta.remainingAmount, tx.currency || baseCurrency, baseCurrency);
      if (valBase <= 0) return;

      const bucket = ensureBucket(tx.card_id || null);
      bucket.scheduledNextMonth += valBase;
      const badge = (tx.installment_total || 1) > 1
        ? `${tx.installment_index}/${tx.installment_total} Taksit`
        : (tx.recurrence && tx.recurrence !== 'none' ? 'Abonelik / Düzenli' : 'Planlı Kart');
      bucket.items.push({
        source: 'scheduled',
        title: tx.title,
        amountBase: Number(valBase.toFixed(2)),
        badge,
        category: tx.category || 'Kredi Kartı'
      });
    });

    // 3) Kart başına son 3 ekstreden peşin harcama ortalaması (nextYm ekstresi zaten girildiyse çift sayma)
    Object.entries(spotTotalsByCard).forEach(([cid, arr]) => {
      if (cid !== '__unassigned__' && cardHasStmtInNextYm.has(cid)) return;
      const recent = arr.slice(-3);
      if (!recent.length) return;
      const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
      const bucket = ensureBucket(cid === '__unassigned__' ? null : cid);
      bucket.avgSpotSpend = Number(avg.toFixed(2));
    });

    let totalContinuingInstallments = 0;
    let totalScheduledNextMonth = 0;
    let totalAvgSpotSpend = 0;

    const cardRows = Object.values(perCard)
      .map((b) => {
        b.continuingInstallments = Number(b.continuingInstallments.toFixed(2));
        b.scheduledNextMonth = Number(b.scheduledNextMonth.toFixed(2));
        b.avgSpotSpend = Number(b.avgSpotSpend.toFixed(2));
        b.committedTotal = Number((b.continuingInstallments + b.scheduledNextMonth).toFixed(2));
        b.projectedTotal = Number((b.committedTotal + b.avgSpotSpend).toFixed(2));
        b.nextLoadRatio = b.limitBase > 0 ? Math.min(100, Math.round((b.projectedTotal / b.limitBase) * 100)) : 0;
        b.items.sort((x, y) => y.amountBase - x.amountBase);

        totalContinuingInstallments += b.continuingInstallments;
        totalScheduledNextMonth += b.scheduledNextMonth;
        totalAvgSpotSpend += b.avgSpotSpend;
        return b;
      })
      .filter((b) => b.projectedTotal > 0 || b.cardId !== null)
      .sort((a, b) => b.projectedTotal - a.projectedTotal || b.committedTotal - a.committedTotal);

    const totalCommitted = Number((totalContinuingInstallments + totalScheduledNextMonth).toFixed(2));
    const totalProjected = Number((totalCommitted + totalAvgSpotSpend).toFixed(2));

    return {
      nextYm,
      nextRange,
      totalContinuingInstallments: Number(totalContinuingInstallments.toFixed(2)),
      totalScheduledNextMonth: Number(totalScheduledNextMonth.toFixed(2)),
      totalAvgSpotSpend: Number(totalAvgSpotSpend.toFixed(2)),
      totalCommitted,
      totalProjected,
      cards: cardRows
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
    buildAnalyticsTransactions,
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
    buildStatementInstallmentProjections,
    getAvailableReportYears,
    getAnnualReport,
    detectSubscriptionsAndHikes,
    getNextMonthCardLoadEstimate,
    calculateSavingsPlan
  };
})();
