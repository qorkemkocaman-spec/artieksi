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
    PIN_SETTINGS: 'artieksi_pin_settings_v36',
    MERCHANT_RULES: 'artieksi_merchant_rules_v38'
  };

  const ASSET_TYPES = [
    { id: 'cash',      label: 'Nakit / Banka',             icon: '🏦', color: '#10b981' },
    { id: 'gold',      label: 'Altın / Gümüş',             icon: '🪙', color: '#f59e0b' },
    { id: 'fx',        label: 'Döviz',                     icon: '💱', color: '#3b82f6' },
    { id: 'fund',      label: 'Fon / Hisse',               icon: '📈', color: '#8b5cf6' },
    { id: 'bes',       label: 'BES / Emeklilik',           icon: '🛡️', color: '#06b6d4' },
    { id: 'estate',    label: 'Gayrimenkul / Araç',        icon: '🏠', color: '#ec4899' },
    { id: 'other',     label: 'Diğer Varlık',              icon: '💎', color: '#64748b' },
    { id: 'overdraft', label: 'Ek Hesap / Avans (KMH)',    icon: '🔻', color: '#be123c', isLiability: true }
  ];

  let extSyncStatus = { state: 'local', message: '' };

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch (e) { return fallback; }
  }
  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { console.warn('Extensions storage warning:', e); }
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
    const isOverdraft = asset.asset_type === 'overdraft';
    const record = {
      id,
      group_id: gid,
      name: String(asset.name || (isOverdraft ? 'Ek Hesap' : 'Varlık')).trim(),
      asset_type: asset.asset_type || 'cash',
      quantity: Math.max(0, Number(asset.quantity) || 0),
      currency: asset.currency || window.CurrencyService.getBaseCurrency(),
      notes: String(asset.notes || '').trim(),
      updated_at: new Date().toISOString()
    };
    if (isOverdraft) {
      record.credit_limit = Math.max(0, Number(asset.credit_limit) || 0);
      const rateNum = parseFloat(String(asset.monthly_rate ?? '4.25').replace(',', '.'));
      record.monthly_rate = isNaN(rateNum) ? 4.25 : Math.min(30, Math.max(0, Number(rateNum.toFixed(2))));
      record.billing_day = Math.min(31, Math.max(1, parseInt(asset.billing_day || 30, 10) || 30));
    }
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

  function getOverdraftAccounts(gid = null) {
    return getAssets(gid).filter((a) => a.asset_type === 'overdraft');
  }

  // Türkiye KMH / Ek Hesap günlük ve 30 günlük tahmini faiz maliyeti (KKDF %15 + BSMV %15 = x1.30 dahil)
  function computeOverdraftStats(account) {
    const used = Math.max(0, Number(account?.quantity) || 0);
    const limit = Math.max(0, Number(account?.credit_limit) || 0);
    const available = Math.max(0, limit - used);
    const usedRatio = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : (used > 0 ? 100 : 0);
    const rawRate = (account?.monthly_rate === '' || account?.monthly_rate === null || account?.monthly_rate === undefined)
      ? 4.25
      : parseFloat(String(account.monthly_rate).replace(',', '.'));
    const rate = Math.max(0, Number.isFinite(rawRate) ? rawRate : 4.25);
    const taxMultiplier = 1.30; // %15 KKDF + %15 BSMV
    const monthlyCost = Number(((used * (rate / 100)) * taxMultiplier).toFixed(2));
    const dailyCost = Number((((used * (rate / 100)) * taxMultiplier) / 30).toFixed(2));
    return {
      used: Number(used.toFixed(2)),
      limit: Number(limit.toFixed(2)),
      available: Number(available.toFixed(2)),
      usedRatio,
      monthlyRate: rate,
      dailyCost,
      monthlyCost
    };
  }

  function adjustOverdraftBalance(assetId, deltaAmount) {
    const gid = getGid();
    const list = getAssets(gid);
    const idx = list.findIndex((a) => a.id === assetId && a.asset_type === 'overdraft');
    if (idx < 0) return null;
    const prev = Number(list[idx].quantity) || 0;
    const nextQty = Math.max(0, Number((prev + Number(deltaAmount || 0)).toFixed(2)));
    list[idx] = {
      ...list[idx],
      quantity: nextQty,
      updated_at: new Date().toISOString()
    };
    setGroupAssets(gid, list);
    return list[idx];
  }

  function normalizeOffsetsFallback(list) {
    if (window.TxMeta && window.TxMeta.normalizeOverdraftOffsets) {
      return window.TxMeta.normalizeOverdraftOffsets(list);
    }
    if (!Array.isArray(list)) return [];
    return list
      .filter((it) => it && it.assetId && Number.isFinite(Number(it.amount)) && Number(it.amount) > 0.005)
      .map((it) => ({
        assetId: String(it.assetId).trim(),
        amount: Number(Number(it.amount).toFixed(2)),
        currency: String(it.currency || 'TRY').toUpperCase().trim() || 'TRY'
      }));
  }

  function applyIncomeToOverdrafts(incomeAmount, incomeCurrency, opts = {}) {
    const C = window.CurrencyService;
    const baseCurrency = C ? C.getBaseCurrency() : 'TRY';
    const incCur = String(incomeCurrency || baseCurrency).toUpperCase();
    const rawIncome = Math.max(0, Number(Number(incomeAmount || 0).toFixed(2)));
    const targetGid = opts.gid || getGid();
    const preferredAssetId = opts.preferredAssetId || null;

    if (rawIncome <= 0.005) {
      return {
        appliedOffsets: [],
        totalAppliedInIncomeCur: 0,
        remainingIncome: rawIncome,
        totalRemainingOdDebtInBase: 0
      };
    }

    const list = getAssets(targetGid);
    let activeIndices = [];
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.asset_type === 'overdraft' && Number(a.quantity) > 0.005) {
        activeIndices.push(i);
      }
    }

    if (preferredAssetId && preferredAssetId !== '__ALL__') {
      activeIndices = activeIndices.filter((i) => list[i].id === preferredAssetId);
    } else {
      // Yüksek faizli Ek Hesabı önce kapat (KKDF/BSMV dahil faiz yükünü en aza indir)
      activeIndices.sort((iA, iB) => {
        const a = list[iA];
        const b = list[iB];
        const rateDiff = computeOverdraftStats(b).monthlyRate - computeOverdraftStats(a).monthlyRate;
        if (Math.abs(rateDiff) > 0.001) return rateDiff;
        const valA = C ? C.convert(a.quantity, a.currency || baseCurrency, baseCurrency) : Number(a.quantity);
        const valB = C ? C.convert(b.quantity, b.currency || baseCurrency, baseCurrency) : Number(b.quantity);
        return valB - valA;
      });
    }

    let remaining = rawIncome;
    const appliedOffsets = [];
    const nowIso = new Date().toISOString();

    for (const idx of activeIndices) {
      if (remaining <= 0.005) break;
      const od = list[idx];
      const odCur = String(od.currency || baseCurrency).toUpperCase();
      const odUsed = Math.max(0, Number(od.quantity) || 0);
      if (odUsed <= 0.005) continue;

      const availInOdCur = (incCur === odCur || !C)
        ? remaining
        : C.convert(remaining, incCur, odCur);
      const deductInOdCur = Math.min(odUsed, Number(Number(availInOdCur).toFixed(2)));
      if (deductInOdCur <= 0.005) continue;

      const nextQty = Math.max(0, Number((odUsed - deductInOdCur).toFixed(2)));
      list[idx] = {
        ...od,
        quantity: nextQty,
        updated_at: nowIso
      };

      appliedOffsets.push({
        assetId: od.id,
        name: od.name,
        amount: Number(deductInOdCur.toFixed(2)),
        currency: odCur
      });

      const usedInIncCur = (incCur === odCur || !C)
        ? deductInOdCur
        : C.convert(deductInOdCur, odCur, incCur);
      remaining = Math.max(0, Number((remaining - usedInIncCur).toFixed(2)));
    }

    if (appliedOffsets.length > 0) {
      setGroupAssets(targetGid, list);
    }

    const totalRemainingOdDebtInBase = Number(
      list
        .filter((a) => a.asset_type === 'overdraft' && Number(a.quantity) > 0.005)
        .reduce((acc, a) => {
          const cur = a.currency || baseCurrency;
          return acc + (C ? C.convert(a.quantity, cur, baseCurrency) : Number(a.quantity));
        }, 0)
        .toFixed(2)
    );

    const totalAppliedInIncomeCur = Number(Math.max(0, rawIncome - remaining).toFixed(2));
    return {
      appliedOffsets,
      totalAppliedInIncomeCur,
      remainingIncome: remaining,
      totalRemainingOdDebtInBase
    };
  }

  function reverseOverdraftOffsets(offsets, gid = null) {
    const norm = normalizeOffsetsFallback(offsets);
    if (!norm.length) {
      return { reversedCount: 0, totalReversedInBase: 0 };
    }

    const C = window.CurrencyService;
    const baseCurrency = C ? C.getBaseCurrency() : 'TRY';
    const targetGid = gid || getGid();
    const list = getAssets(targetGid);
    const nowIso = new Date().toISOString();
    let reversedCount = 0;
    let totalReversedInBase = 0;

    norm.forEach((off) => {
      const idx = list.findIndex((a) => a.id === off.assetId && a.asset_type === 'overdraft');
      if (idx < 0) return;
      const od = list[idx];
      const odCur = String(od.currency || baseCurrency).toUpperCase();
      const offCur = String(off.currency || odCur).toUpperCase();
      const addAmt = (offCur === odCur || !C) ? off.amount : C.convert(off.amount, offCur, odCur);
      const prev = Math.max(0, Number(od.quantity) || 0);
      const nextQty = Math.max(0, Number((prev + addAmt).toFixed(2)));
      list[idx] = {
        ...od,
        quantity: nextQty,
        updated_at: nowIso
      };
      reversedCount++;
      totalReversedInBase += C ? C.convert(off.amount, offCur, baseCurrency) : off.amount;
    });

    if (reversedCount > 0) {
      setGroupAssets(targetGid, list);
    }

    return {
      reversedCount,
      totalReversedInBase: Number(totalReversedInBase.toFixed(2))
    };
  }

  function computePeriodOffsetStats(periodItems, baseCurrency) {
    const C = window.CurrencyService;
    const M = window.TxMeta;
    let totalOdOffset = 0;
    let offsetIncomeGross = 0;
    let paidOdExpenses = 0;
    let alreadyAccountedOdOutflow = 0;
    let totalPaidExpenses = 0;

    (periodItems || []).forEach((tx) => {
      const val = C ? C.convert(tx.amount, tx.currency, baseCurrency) : Number(tx.amount || 0);
      const meta = M ? M.parse(tx) : { paidAmount: tx.is_paid ? tx.amount : 0, overdraftOffsets: [] };
      const paidVal = tx.is_paid ? val : (C ? C.convert(meta.paidAmount, tx.currency, baseCurrency) : Number(meta.paidAmount || 0));
      const notesStr = String(tx.notes || '');

      if (tx.type === 'income') {
        if ((tx.is_paid || meta.paidAmount > 0.005) && Array.isArray(meta.overdraftOffsets) && meta.overdraftOffsets.length > 0) {
          meta.overdraftOffsets.forEach((off) => {
            totalOdOffset += C ? C.convert(off.amount, off.currency, baseCurrency) : Number(off.amount || 0);
          });
          offsetIncomeGross += paidVal;
        }
      } else if (tx.type === 'expense') {
        totalPaidExpenses += paidVal;
        if (tx.payment_method === 'overdraft') {
          paidOdExpenses += paidVal;
          alreadyAccountedOdOutflow += paidVal;
        } else if (notesStr.includes('[Devir:') || notesStr.includes('Ek Hesap (KMH) geri ödemesi')) {
          alreadyAccountedOdOutflow += val;
        }
      }
    });

    const paidNonOdExpense = Math.max(0, Number((totalPaidExpenses - paidOdExpenses).toFixed(2)));
    const priorOdSettled = Math.max(0, Number((totalOdOffset - alreadyAccountedOdOutflow).toFixed(2)));

    return {
      totalOdOffset: Number(totalOdOffset.toFixed(2)),
      offsetIncomeGross: Number(offsetIncomeGross.toFixed(2)),
      paidOdExpenses: Number(paidOdExpenses.toFixed(2)),
      alreadyAccountedOdOutflow: Number(alreadyAccountedOdOutflow.toFixed(2)),
      explicitOdExpenses: Number(alreadyAccountedOdOutflow.toFixed(2)),
      paidNonOdExpense,
      priorOdSettled
    };
  }

  function computePeriodBalanceWithOverdraft(transactions, ym, baseCurrency, opts = {}) {
    const A = window.AnalyticsService;
    const C = window.CurrencyService;
    const M = window.TxMeta;
    const activePeriodYm = opts.activePeriodYm || (A ? A.getCurrentPeriodYm() : ym);
    const isAllScope = ym === 'ALL';

    const sum = isAllScope
      ? A.summarizeAllTime(transactions, baseCurrency)
      : A.summarizeMonth(transactions, ym, baseCurrency);
    const nw = computeNetWorth(transactions, baseCurrency, opts.gid || null);
    const odDebt = nw.totalOverdraftDebt > 0.01 ? nw.totalOverdraftDebt : 0;

    const isCurrentPeriod = !isAllScope && ym === activePeriodYm;
    const isFuturePeriod = !isAllScope && ym > activePeriodYm;
    const isPastPeriod = !isAllScope && ym < activePeriodYm;

    const offsetStats = isAllScope
      ? { totalOdOffset: 0, offsetIncomeGross: 0, paidOdExpenses: 0, alreadyAccountedOdOutflow: 0, explicitOdExpenses: 0, paidNonOdExpense: 0, priorOdSettled: 0 }
      : computePeriodOffsetStats(sum.items, baseCurrency);

    const calcImplicitDeficit = (periodSum, periodOffsetTotal) => {
      const netIncExclOffset = periodSum.totalIncome - periodOffsetTotal;
      return Math.max(0, Number((periodSum.totalExpense - netIncExclOffset).toFixed(2)));
    };

    // Aktif dönemin TEKİL ve SÜREKLİ Ek Hesap denklemi (odDebt > 0 ↔ odDebt === 0 geçişinde formül değişmez!)
    const activeSum = isCurrentPeriod ? sum : A.summarizeMonth(transactions, activePeriodYm, baseCurrency);
    const activeOffsetStats = isCurrentPeriod ? offsetStats : computePeriodOffsetStats(activeSum.items, baseCurrency);
    let futureOffsetsAfterActive = 0;
    if (!isAllScope) {
      (transactions || []).forEach((tx) => {
        if (!tx || tx.type !== 'income') return;
        const meta = M ? M.parse(tx) : { paidAmount: tx.is_paid ? tx.amount : 0, overdraftOffsets: [] };
        if ((!tx.is_paid && meta.paidAmount <= 0.005) || !Array.isArray(meta.overdraftOffsets) || !meta.overdraftOffsets.length) return;
        const effYm = A.getEffectivePeriodYm(tx);
        if (effYm > activePeriodYm) {
          meta.overdraftOffsets.forEach((off) => {
            futureOffsetsAfterActive += C ? C.convert(off.amount, off.currency, baseCurrency) : Number(off.amount || 0);
          });
        }
      });
      futureOffsetsAfterActive = Number(futureOffsetsAfterActive.toFixed(2));
    }

    const odGrossActive = Number((odDebt + activeOffsetStats.totalOdOffset + futureOffsetsAfterActive).toFixed(2));
    const activeImplicitDeficit = calcImplicitDeficit(activeSum, activeOffsetStats.totalOdOffset);
    const activeAlreadyAccounted = Math.max(activeOffsetStats.alreadyAccountedOdOutflow, activeImplicitDeficit);
    const priorOdBurdenActive = Math.max(0, Number((odGrossActive - activeAlreadyAccounted).toFixed(2)));
    const activeEndNet = Number((activeSum.remainingIncome - priorOdBurdenActive).toFixed(2));

    let heroLabel = isAllScope ? 'Tüm Zamanlar Kalan Net' : 'Aylık Kalan Gelir';
    let effectiveRemaining = Number(sum.remainingIncome.toFixed(2));
    let heroOdNoteHtml = '';
    let priorOdBurden = 0;
    const rawSign = sum.remainingIncome >= 0 ? '+' : '';

    if (isCurrentPeriod) {
      priorOdBurden = priorOdBurdenActive;
      effectiveRemaining = activeEndNet;
      if (odDebt > 0.01) {
        heroLabel = 'Güncel Kalan (Ek Hesap Dahil)';
        if (activeOffsetStats.totalOdOffset > 0.01 && futureOffsetsAfterActive > 0.01) {
          heroOdNoteHtml = `🔻 Ek Hesap: -${C.format(odDebt, baseCurrency)} (${C.format(activeOffsetStats.totalOdOffset, baseCurrency)} bu dönem + ${C.format(futureOffsetsAfterActive, baseCurrency)} sonraki dönem mahsup)`;
        } else if (activeOffsetStats.totalOdOffset > 0.01) {
          heroOdNoteHtml = `🔻 Kalan Ek Hesap: -${C.format(odDebt, baseCurrency)} · ${C.format(activeOffsetStats.totalOdOffset, baseCurrency)} gelirden düşüldü`;
        } else if (futureOffsetsAfterActive > 0.01) {
          heroOdNoteHtml = `🔻 Güncel Ek Hesap: -${C.format(odDebt, baseCurrency)} (sonraki dönemden ${C.format(futureOffsetsAfterActive, baseCurrency)} erken mahsup)`;
        } else if (priorOdBurdenActive > 0.01) {
          heroOdNoteHtml = `🔻 Ek Hesap (-${C.format(priorOdBurdenActive, baseCurrency)}) dahil · Dönem içi net: ${rawSign}${C.format(sum.remainingIncome, baseCurrency)}`;
        } else {
          heroOdNoteHtml = `🔻 Güncel Ek Hesap: -${C.format(odDebt, baseCurrency)} (bu dönem giderlerine dahil)`;
        }
      } else {
        if (priorOdBurdenActive > 0.01) {
          heroLabel = 'Aylık Kalan (Ek Hesap Düşüldü)';
          heroOdNoteHtml = `✅ ${C.format(priorOdBurdenActive, baseCurrency)} Ek Hesap borcu gelirden düşüldü (Dönem içi net: ${rawSign}${C.format(sum.remainingIncome, baseCurrency)})`;
        } else if (activeOffsetStats.totalOdOffset > 0.01) {
          heroOdNoteHtml = `✅ ${C.format(activeOffsetStats.totalOdOffset, baseCurrency)} Ek Hesap borcu gelirden kapandı (mükerrer düşülmedi)`;
        }
      }
    } else if (isFuturePeriod) {
      if (odGrossActive > 0.01) {
        // Güncel dönem sonu netinden (odDebt=0 olmuş olsa bile!) seçili gelecek döneme kümülatif ilerle ([Devir:] çift sayılmaz)
        let carryIn = activeEndNet;
        let stepYm = A.shiftMonthKey(activePeriodYm, 1);
        let guard = 0;
        while (stepYm < ym && guard < 60) {
          const midSum = A.summarizeMonth(transactions, stepYm, baseCurrency);
          const midFlow = midSum.items
            .filter((t) => !String(t.notes || '').includes('[Devir:'))
            .reduce((acc, t) => acc + (t.type === 'income' ? 1 : -1) * C.convert(t.amount, t.currency, baseCurrency), 0);
          carryIn = Number((carryIn + midFlow).toFixed(2));
          stepYm = A.shiftMonthKey(stepYm, 1);
          guard++;
        }
        const curFlowNoDevir = sum.items
          .filter((t) => !String(t.notes || '').includes('[Devir:'))
          .reduce((acc, t) => acc + (t.type === 'income' ? 1 : -1) * C.convert(t.amount, t.currency, baseCurrency), 0);

        if (carryIn < -0.01) {
          priorOdBurden = Number(Math.abs(carryIn).toFixed(2));
          effectiveRemaining = Number((carryIn + curFlowNoDevir).toFixed(2));
          heroLabel = odDebt > 0.01 ? 'Aylık Kalan Gelir (Ek Hesap Dahil)' : 'Aylık Kalan (Ek Hesap Düşüldü)';
          const offNote = offsetStats.totalOdOffset > 0.01 ? ` · ${C.format(offsetStats.totalOdOffset, baseCurrency)} mahsup edildi` : '';
          heroOdNoteHtml = `${odDebt > 0.01 ? '🔻' : '✅'} Devreden Ek Hesap (${C.format(carryIn, baseCurrency)}) dahil${offNote} · Dönem neti: ${rawSign}${C.format(sum.remainingIncome, baseCurrency)}`;
        } else {
          priorOdBurden = 0;
          effectiveRemaining = Number(sum.remainingIncome.toFixed(2));
          if (odDebt > 0.01) {
            heroOdNoteHtml = `✅ Ek Hesap önceki dönemde kapanıyor · Dönem neti: ${rawSign}${C.format(sum.remainingIncome, baseCurrency)}`;
          } else if (offsetStats.totalOdOffset > 0.01) {
            heroOdNoteHtml = `✅ ${C.format(offsetStats.totalOdOffset, baseCurrency)} Ek Hesap borcu kapandı (mükerrer düşülmedi)`;
          }
        }
      }
    } else if (isPastPeriod) {
      const pastImplicitDeficit = calcImplicitDeficit(sum, offsetStats.totalOdOffset);
      const pastAlreadyAccounted = Math.max(offsetStats.alreadyAccountedOdOutflow, pastImplicitDeficit);
      priorOdBurden = Math.max(0, Number((offsetStats.totalOdOffset - pastAlreadyAccounted).toFixed(2)));
      if (priorOdBurden > 0.01) {
        heroLabel = 'Aylık Kalan (Ek Hesap Düşüldü)';
        effectiveRemaining = Number((sum.remainingIncome - priorOdBurden).toFixed(2));
        heroOdNoteHtml = `✅ ${C.format(priorOdBurden, baseCurrency)} Ek Hesap borcu gelirden düşüldü · Dönem neti: ${rawSign}${C.format(sum.remainingIncome, baseCurrency)}`;
      }
    } else if (isAllScope) {
      priorOdBurden = 0;
      effectiveRemaining = Number(sum.remainingIncome.toFixed(2));
      if (odDebt > 0.01) {
        heroOdNoteHtml = `🔻 Güncel Ek Hesap: -${C.format(odDebt, baseCurrency)}`;
      }
    }

    return {
      sum,
      nw,
      odDebt,
      offsetStats,
      priorOdBurden,
      futureOffsetsAfterActive,
      effectiveRemaining,
      heroLabel,
      heroOdNoteHtml,
      isCurrentPeriod,
      isFuturePeriod,
      isPastPeriod
    };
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
    const allItems = getAssets(gid);

    let totalAssets = 0;
    let totalOverdraftDebt = 0;
    let totalOverdraftLimit = 0;
    let totalOverdraftDailyCost = 0;
    const byType = {};
    const enrichedAssets = [];
    const enrichedOverdrafts = [];

    allItems.forEach((a) => {
      const valueInBase = C.convert(a.quantity, a.currency, baseCurrency);
      if (a.asset_type === 'overdraft') {
        const stats = computeOverdraftStats(a);
        const limitInBase = C.convert(stats.limit, a.currency, baseCurrency);
        const dailyInBase = C.convert(stats.dailyCost, a.currency, baseCurrency);
        const monthlyInBase = C.convert(stats.monthlyCost, a.currency, baseCurrency);
        totalOverdraftDebt += valueInBase;
        totalOverdraftLimit += limitInBase;
        totalOverdraftDailyCost += dailyInBase;
        enrichedOverdrafts.push({
          ...a,
          ...stats,
          valueInBase,
          limitInBase,
          dailyInBase,
          monthlyInBase
        });
      } else {
        totalAssets += valueInBase;
        byType[a.asset_type] = (byType[a.asset_type] || 0) + valueInBase;
        enrichedAssets.push({ ...a, valueInBase });
      }
    });

    enrichedAssets.sort((a, b) => b.valueInBase - a.valueInBase);
    enrichedOverdrafts.sort((a, b) => b.valueInBase - a.valueInBase);

    let txRemainingDebt = 0;
    (transactions || []).forEach((t) => {
      if (t.type !== 'expense' || t.is_paid) return;
      const meta = M ? M.parse(t) : { remainingAmount: Number(t.amount || 0) };
      txRemainingDebt += C.convert(meta.remainingAmount, t.currency, baseCurrency);
    });

    const totalRemainingDebt = txRemainingDebt + totalOverdraftDebt;
    const netWorth = totalAssets - totalRemainingDebt;
    return {
      assets: enrichedAssets,
      overdrafts: enrichedOverdrafts,
      byType,
      totalAssets: Number(totalAssets.toFixed(2)),
      txRemainingDebt: Number(txRemainingDebt.toFixed(2)),
      totalOverdraftDebt: Number(totalOverdraftDebt.toFixed(2)),
      totalOverdraftLimit: Number(totalOverdraftLimit.toFixed(2)),
      totalOverdraftDailyCost: Number(totalOverdraftDailyCost.toFixed(2)),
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
    const raw = all[targetGid] && typeof all[targetGid] === 'object' ? all[targetGid] : {};
    const clean = {};
    Object.entries(raw).forEach(([k, v]) => {
      if (k.startsWith('__')) return;
      const num = Number(v);
      if (!isNaN(num) && num > 0) clean[k] = num;
    });
    return clean;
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
      const ym = A.getEffectivePeriodYm(t);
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
        const periodStartDate = A.getPeriodRange(ym).start;
        simTxs.push({
          id: `whatif_i_${i}`,
          series_id: virtualSeries,
          type: 'expense',
          title: 'Yeni Senaryo Taksidi',
          amount: newInstAmount,
          currency: baseCurrency,
          category: 'Diğer Gider',
          due_date: periodStartDate,
          is_paid: false,
          installment_index: i + 1,
          installment_total: newInstMonths,
          notes: ''
        });
      }
    }

    for (let i = 0; i < months; i++) {
      const ym = A.shiftMonthKey(currentYm, i);
      const periodStartDate = A.getPeriodRange(ym).start;
      if (extraMonthlyIncome !== 0 && i >= raiseStartOffset) {
        simTxs.push({
          id: `whatif_inc_${i}`,
          series_id: null,
          type: extraMonthlyIncome > 0 ? 'income' : 'expense',
          title: 'Senaryo Gelir Farkı',
          amount: Math.abs(extraMonthlyIncome),
          currency: baseCurrency,
          category: extraMonthlyIncome > 0 ? 'Ek Gelir' : 'Diğer Gider',
          due_date: periodStartDate,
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
          due_date: periodStartDate,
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
  // Sabit taksitli (faiz dahil) borç serisinin kalan brüt toplamından bugünkü anaparasını (PV) hesaplar
  function calcAmortizedPrincipal(monthlyPayment, remainingMonths, monthlyRatePct, grossRemaining) {
    const pmt = Math.max(0, Number(monthlyPayment) || 0);
    const n = Math.max(1, parseInt(remainingMonths, 10) || 1);
    const r = Math.max(0, Number(monthlyRatePct) || 0) / 100;
    const gross = Math.max(0, Number(grossRemaining) || (pmt * n));
    if (r <= 0.00001 || pmt <= 0) return Number(gross.toFixed(2));
    const pv = pmt * ((1 - Math.pow(1 + r, -n)) / r);
    return Number(Math.min(gross, pv).toFixed(2));
  }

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
      list.sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));
      const unpaid = list.filter((t) => !t.is_paid && A.getEffectivePeriodYm(t) >= currentYm);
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
      const grossRemaining = Number(remainingPrincipal.toFixed(2));
      const presentPrincipal = calcAmortizedPrincipal(monthlyPayment, unpaid.length, defaultRate, grossRemaining);

      debts.push({
        key,
        title: first.title,
        category: first.category,
        balance: presentPrincipal,
        grossBalance: grossRemaining,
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

    const items = debtsInput.map((d) => {
      const rawOv = rateOverrides[d.key] !== undefined ? rateOverrides[d.key] : d.monthlyRatePct;
      const parsedPct = parseFloat(String(rawOv ?? 0).replace(',', '.'));
      const ratePct = Math.max(0, Number.isFinite(parsedPct) ? parsedPct : 0);
      const bal = (d.grossBalance !== undefined && d.remainingMonths)
        ? calcAmortizedPrincipal(d.monthlyPayment, d.remainingMonths, ratePct, d.grossBalance)
        : Number(d.balance);
      return {
        key: d.key,
        title: d.title,
        balance: bal,
        minPay: Number(d.monthlyPayment),
        rate: ratePct / 100,
        closedMonth: null
      };
    });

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
    const validateIso = (yrStr, moNum, dyNum) => {
      const y = parseInt(yrStr, 10);
      if (!Number.isFinite(y) || moNum < 1 || moNum > 12 || dyNum < 1 || dyNum > 31) return null;
      const dt = new Date(y, moNum - 1, dyNum);
      if (dt.getFullYear() !== y || dt.getMonth() !== moNum - 1 || dt.getDate() !== dyNum) return null;
      return `${String(y).padStart(4, '0')}-${String(moNum).padStart(2, '0')}-${String(dyNum).padStart(2, '0')}`;
    };
    const firstTok = s.split(/\s+/)[0];
    let m = firstTok.match(/^(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})$/);
    if (m) {
      return validateIso(m[1], Number(m[2]), Number(m[3]));
    }
    m = firstTok.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})$/);
    if (m) {
      const dy = Number(m[1]), mo = Number(m[2]);
      const y = m[3].length === 2 ? `20${m[3]}` : m[3];
      return validateIso(y, mo, dy);
    }
    // DD.MM (yıl belirtilmemişse ekstre yılı kullanılır)
    m = firstTok.match(/^(\d{1,2})[.\/-](\d{1,2})$/);
    if (m && fallbackYear) {
      return validateIso(String(fallbackYear), Number(m[2]), Number(m[1]));
    }
    // "15 Ara 2026" veya "15 Aralık 2026"
    m = s.match(/^(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)(?:\s+(\d{4}))?/);
    if (m) {
      const key = m[2].toLocaleLowerCase('tr').slice(0, 3);
      const mo = TR_MONTHS[m[2].toLocaleLowerCase('tr')] || TR_MONTHS[key];
      const yr = m[3] || fallbackYear;
      if (mo && yr) {
        return validateIso(String(yr), Number(mo), Number(m[1]));
      }
    }
    return null;
  }

  function parseTurkishNumber(raw) {
    let s = String(raw || '').trim();
    if (!s) return NaN;
    let negative = false;
    if (/\(-\)\s*$/.test(s)) {
      negative = true;
      s = s.replace(/\(-\)\s*$/, '').trim();
    }
    if (s.startsWith('(') && s.endsWith(')')) {
      negative = true;
      s = s.slice(1, -1);
    }
    if (s.startsWith('-') || s.endsWith('-')) negative = true;
    s = s.replace(/[^\d.,]/g, '');
    if (!s) return NaN;

    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    const commaCount = (s.match(/,/g) || []).length;
    const dotCount = (s.match(/\./g) || []).length;

    if (lastComma >= 0 && lastDot >= 0) {
      if (lastComma > lastDot) {
        // Türkçe: 1.250,50
        s = s.replace(/\./g, '').replace(',', '.');
      } else {
        // İngilizce/QNB: 1,250.50
        s = s.replace(/,/g, '');
      }
    } else if (lastComma >= 0) {
      const afterComma = s.slice(lastComma + 1);
      // Birden fazla virgül (1,250,000) veya tam 3 haneli İngilizce binlik (50,000)
      if (commaCount > 1 || (afterComma.length === 3 && /^\d{1,3},/.test(s))) {
        s = s.replace(/,/g, '');
      } else {
        s = s.replace(',', '.');
      }
    } else if (lastDot >= 0) {
      const afterDot = s.slice(lastDot + 1);
      if (dotCount > 1 && afterDot.length === 2) {
        // 1.250.00 -> son nokta ondalık, öncekiler binlik
        s = s.slice(0, lastDot).replace(/\./g, '') + '.' + afterDot;
      } else if (dotCount > 1 || (afterDot.length === 3 && /^\d{1,3}\./.test(s))) {
        s = s.replace(/\./g, '');
      }
    }
    const val = parseFloat(s);
    if (isNaN(val)) return NaN;
    return negative ? -Math.abs(val) : val;
  }

  // Türkiye bankaları PDF & HTML ekstre ayrıştırıcısı (v3.8)
  // (İş Bankası Maximum, Ziraat Bankkart PDF & HTML, Yapı Kredi World/Eko/Hepsiburada, Kuveyt Türk Sağlam Kart, Enpara, Garanti, Akbank, QNB, VakıfBank, Halkbank)
  const TR_MONTH_PAT = '(?:Ocak|Şubat|Subat|Mart|Nisan|Mayıs|Mayis|Haziran|Temmuz|Ağustos|Agustos|Eylül|Eylul|Ekim|Kasım|Kasim|Aralık|Aralik|Oca|Şub|Sub|Mar|Nis|May|Haz|Tem|Ağu|Agu|Eyl|Eki|Kas|Ara)';
  const ANY_DATE_RE = new RegExp(
    '(\\d{1,2}[.\\/-]\\d{1,2}[.\\/-](?:20\\d{2}|\\d{2})|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\s+' + TR_MONTH_PAT + '\\s+20\\d{2})',
    'i'
  );
  const MONTH_NAMES_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

  function buildDefaultStatementTitle(parsed, cardObj = null) {
    const refDate = (parsed && (parsed.statementCutoffDate || parsed.statementDueDate)) || window.StorageService.todayISO();
    let monthLabel = '';
    if (refDate && /^\d{4}-\d{2}/.test(refDate)) {
      const yr = refDate.slice(0, 4);
      const moIdx = parseInt(refDate.slice(5, 7), 10) - 1;
      if (moIdx >= 0 && moIdx < 12) {
        monthLabel = `${MONTH_NAMES_TR[moIdx]} ${yr}`;
      }
    }
    const prefix = cardObj && cardObj.name
      ? cardObj.name
      : (parsed && parsed.statementCardName
          ? parsed.statementCardName
          : (parsed && parsed.bankName ? `${parsed.bankName} Kredi Kartı` : 'Kredi Kartı'));
    return monthLabel ? `${prefix} ${monthLabel} Ekstre Borcu` : `${prefix} Ekstre Borcu`;
  }

  const UNIVERSAL_DATE_START_RE = new RegExp(
    '^(\\d{1,2}[.\\/-]\\d{1,2}[.\\/-](?:20\\d{2}|\\d{2})|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\s+' + TR_MONTH_PAT + '\\s+20\\d{2}|\\d{1,2}[.\\/-]\\d{1,2}(?![.\\/,\\d-]))',
    'i'
  );
  // Hem Türkçe (2.659,96) hem İngilizce/QNB (2,659.96) kuruşlu tutar biçimlerini eşleştirir
  const ANY_AMT_STR = '(?:\\d{1,3}(?:\\.\\d{3})+,\\d{2}|\\d{1,3}(?:,\\d{3})+\\.\\d{2}|\\d+[.,]\\d{2})(?![.,\\d])';
  const ANY_AMT_RE = new RegExp('(' + ANY_AMT_STR + ')');
  const SIGNED_AMT_RE = new RegExp('([+-]?\\s*' + ANY_AMT_STR + '(?:\\s*\\([+-]\\))?)');

  const REPAYMENT_ONLY_RE = /(hesaptan\s*aktarım|hesaptan\s*aktarim|hesaptan\s*ödeme|hesaptan\s*odeme|kredi\s*kartı\s*borç\s*ödeme|kredi\s*karti\s*borc\s*odeme|borç\s*ödeme|borc\s*odeme|ödeme\s*[-–]\s*enpara|odeme\s*[-–]\s*enpara|ödeme\s*[-–]\s*internet|odeme\s*[-–]\s*internet|otomatik\s*ödeme|kart\s*ödeme|şube[- ]*hesaptan|sube[- ]*hesaptan|teşekkür\s*ederiz|tesekkur\s*ederiz|tesekk[üu\s]?r\s*ederiz|deme\s*[-–]\s*tesekk|ödemeniz\s*için\s*te[şs]ekkür|odemeniz\s*icin\s*tesekkur|eft.*kart|havale.*kart|atm.*ödeme|gişe.*ödeme)/i;
  const REFUND_ONLY_RE = /(iade|iptal|satis\s*iade|satış\s*iade|nakit\s*iade|ücret\s*iptal|ucret\s*iptal|hediye\s*para|al[şs\s]?v\s*ind|kazan[ıi]lan\s+indirim|chip-para\s+ile\s+ödeme)/i;
  // Pozitif (borç artıran) puan/indirim iptalleri gider sayılır (ör. Akbank "Chip-Para ile Ödeme İptali")
  const REVERSAL_EXPENSE_RE = /(chip-para\s+ile\s+ödeme\s+iptal|indirim\s+iptal|iade\s+iptal|puan\s+ile\s+ödeme\s+iptal)/i;

  function repairBrokenBankText(str) {
    let s = String(str || '');
    s = s.replace(/\b[öo]?deme\s*[-–]\s*tesekk[üu\s]?r\s+ederiz/gi, 'Ödeme - Teşekkür Ederiz');
    s = s.replace(/\bal[şs\s]?v\s+ind\b/gi, 'alşv ind');
    s = s.replace(/PARAM\/\s+\/N11/g, 'PARAM//N11');
    return s.replace(/\s{2,}/g, ' ').trim();
  }

  function detectBankName(textLower) {
    if (textLower.includes('enpara')) return 'Enpara';
    if (textLower.includes('kuveyt') || textLower.includes('altınpuan') || textLower.includes('altın puan')) return 'Kuveyt Türk';
    if (textLower.includes('yapı ve kredi') || textLower.includes('yapı kredi') || textLower.includes('worldpuan') || textLower.includes('worldcard')) return 'Yapı Kredi';
    if (textLower.includes('ziraat') || textLower.includes('bankkart')) return 'Ziraat Bankası';
    if (textLower.includes('isbank') || textLower.includes('maxipuan') || textLower.includes('maximum')) return 'İş Bankası';
    if (textLower.includes('garanti') || textLower.includes('bonus')) return 'Garanti BBVA';
    if (textLower.includes('akbank') || textLower.includes('axess') || textLower.includes('axe ss') || textLower.includes('wings') || textLower.includes('chip-para') || textLower.includes('chip para') || textLower.includes('juzdan')) return 'Akbank';
    if (textLower.includes('qnb') || textLower.includes('cardfinans') || textLower.includes('parapuan')) return 'QNB';
    if (textLower.includes('vakıf') || textLower.includes('world')) return 'VakıfBank';
    if (textLower.includes('halkbank') || textLower.includes('paraf')) return 'Halkbank';
    return '';
  }

  function detectCardProductName(textLower, bankName) {
    const tl = String(textLower || '');
    if (bankName === 'İş Bankası') {
      if (tl.includes('maximiles')) return 'İş Bankası Maximiles';
      if (tl.includes('maximum')) return 'İş Bankası Maximum';
      return 'İş Bankası Kredi Kartı';
    }
    if (bankName === 'Ziraat Bankası') return 'Ziraat Bankkart';
    if (bankName === 'Yapı Kredi') {
      if (tl.includes('hepsiburada')) return 'Yapı Kredi Hepsiburada World';
      if (tl.includes('world eko')) return 'Yapı Kredi World Eko';
      if (tl.includes('world')) return 'Yapı Kredi World';
      return 'Yapı Kredi Kredi Kartı';
    }
    if (bankName === 'Kuveyt Türk') return 'Kuveyt Türk Sağlam Kart';
    if (bankName === 'Enpara') return 'Enpara Kredi Kartı';
    if (bankName === 'Garanti BBVA') return tl.includes('bonus') ? 'Garanti Bonus' : 'Garanti BBVA Kart';
    if (bankName === 'Akbank') {
      const hasAxess = tl.includes('axess') || tl.includes('axe ss');
      if (hasAxess && (tl.includes('platinum') || tl.includes('platinu m'))) return 'Akbank Axess Platinum';
      if (hasAxess) return 'Akbank Axess';
      if (tl.includes('wings')) return 'Akbank Wings';
      return 'Akbank Kart';
    }
    if (bankName === 'QNB') {
      if (tl.includes('qnb go')) return 'QNB GO';
      return tl.includes('cardfinans') ? 'QNB CardFinans' : 'QNB Kredi Kartı';
    }
    if (bankName === 'VakıfBank') return tl.includes('world') ? 'VakıfBank World' : 'VakıfBank Kart';
    if (bankName === 'Halkbank') return tl.includes('paraf') ? 'Halkbank Paraf' : 'Halkbank Kart';
    return bankName ? `${bankName} Kredi Kartı` : 'Yeni Kredi Kartı';
  }

  function getBankDefaultCardColor(bankName) {
    const colorMap = {
      'İş Bankası': '#2563eb',
      'Ziraat Bankası': '#dc2626',
      'Yapı Kredi': '#0f172a',
      'Kuveyt Türk': '#059669',
      'Enpara': '#7c3aed',
      'Garanti BBVA': '#059669',
      'Akbank': '#dc2626',
      'QNB': '#7c3aed',
      'VakıfBank': '#d97706',
      'Halkbank': '#0891b2'
    };
    return colorMap[bankName] || '#0f172a';
  }

  function extractMaskedCardLast4(text) {
    const t = String(text || '');
    const mFull = t.match(/\b\d{4}[\s-]*(?:\d{2})?(?:\*|#){2,}[\s-]*(?:\*|#)*[\s-]*(\d{4})\b/);
    if (mFull) return mFull[1];
    const mHash = t.match(/#{3,4}-(\d{4})\b/);
    if (mHash) return mHash[1];
    return null;
  }

  function extractCardLimitFromText(text) {
    const tl = String(text || '').toLocaleLowerCase('tr');
    const re = /\bkart[ıi]?\s+limit[a-zçğıöşü]*\b/gi;
    const limValRe = new RegExp('^[^0-9]{0,25}?(' + ANY_AMT_STR + '|\\d{1,3}(?:[.,]\\d{3})+|\\d+)');
    let m;
    while ((m = re.exec(tl)) !== null) {
      const before = tl.slice(Math.max(0, m.index - 20), m.index);
      if (/kullan[ıi]labilir\s*$|nakit\s*$/i.test(before)) continue;
      const tail = tl.slice(m.index + m[0].length);
      const mVal = tail.match(limValRe);
      if (mVal) {
        const v = parseTurkishNumber(mVal[1]);
        if (!isNaN(v) && v >= 500) return v;
      }
      return 'LABEL_ONLY';
    }
    return null;
  }

  // ==================== AKBANK AXESS EBCDIC (TYPE3 AFP) PDF ÇÖZÜCÜ ====================
  const CP037_TABLE = ["\u0000", "\u0001", "\u0002", "\u0003", "\u009c", "\t", "\u0086", "\u007f", "\u0097", "\u008d", "\u008e", "\u000b", "\f", "\r", "\u000e", "\u000f", "\u0010", "\u0011", "\u0012", "\u0013", "\u009d", "\u0085", "\b", "\u0087", "\u0018", "\u0019", "\u0092", "\u008f", "\u001c", "\u001d", "\u001e", "\u001f", "\u0080", "\u0081", "\u0082", "\u0083", "\u0084", "\n", "\u0017", "\u001b", "\u0088", "\u0089", "\u008a", "\u008b", "\u008c", "\u0005", "\u0006", "\u0007", "\u0090", "\u0091", "\u0016", "\u0093", "\u0094", "\u0095", "\u0096", "\u0004", "\u0098", "\u0099", "\u009a", "\u009b", "\u0014", "\u0015", "\u009e", "\u001a", " ", "\u00a0", "\u00e2", "\u00e4", "\u00e0", "\u00e1", "\u00e3", "\u00e5", "\u00e7", "\u00f1", "\u00a2", ".", "<", "(", "+", "|", "&", "\u00e9", "\u00ea", "\u00eb", "\u00e8", "\u00ed", "\u00ee", "\u00ef", "\u00ec", "\u00df", "!", "$", "*", ")", ";", "\u00ac", "-", "/", "\u00c2", "\u00c4", "\u00c0", "\u00c1", "\u00c3", "\u00c5", "\u00c7", "\u00d1", "\u00a6", ",", "%", "_", ">", "?", "\u00f8", "\u00c9", "\u00ca", "\u00cb", "\u00c8", "\u00cd", "\u00ce", "\u00cf", "\u00cc", "`", ":", "#", "@", "'", "=", "\"", "\u00d8", "a", "b", "c", "d", "e", "f", "g", "h", "i", "\u00ab", "\u00bb", "\u00f0", "\u00fd", "\u00fe", "\u00b1", "\u00b0", "j", "k", "l", "m", "n", "o", "p", "q", "r", "\u00aa", "\u00ba", "\u00e6", "\u00b8", "\u00c6", "\u00a4", "\u00b5", "~", "s", "t", "u", "v", "w", "x", "y", "z", "\u00a1", "\u00bf", "\u00d0", "\u00dd", "\u00de", "\u00ae", "^", "\u00a3", "\u00a5", "\u00b7", "\u00a9", "\u00a7", "\u00b6", "\u00bc", "\u00bd", "\u00be", "[", "]", "\u00af", "\u00a8", "\u00b4", "\u00d7", "{", "A", "B", "C", "D", "E", "F", "G", "H", "I", "\u00ad", "\u00f4", "\u00f6", "\u00f2", "\u00f3", "\u00f5", "}", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "\u00b9", "\u00fb", "\u00fc", "\u00f9", "\u00fa", "\u00ff", "\\", "\u00f7", "S", "T", "U", "V", "W", "X", "Y", "Z", "\u00b2", "\u00d4", "\u00d6", "\u00d2", "\u00d3", "\u00d5", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "\u00b3", "\u00db", "\u00dc", "\u00d9", "\u00da", "\u009f"];
  const AKBANK_SUPP_TR_MAP = {
    0x3D: 'ş',
    0xA4: 'İ', 0xA5: 'ı', 0xA6: 'ş', 0xA7: 'ğ', 0xA8: 'ı', 0xA9: 'Ş',
    0xAA: 'İ', 0xAB: 'ş', 0xAC: 'ı', 0xAD: 'Ş', 0xAE: 'Ğ', 0xAF: 'ş',
    0xB0: 'ı', 0xB1: 'ğ', 0xB3: 'ı', 0xB4: 'ğ', 0xB5: 'ş', 0xB6: 'İ',
    0xB7: 'ğ', 0xB8: 'ı', 0xB9: 'ğ', 0xBA: 'ş', 0xBB: 'İ',
    0xBC: 'ı', 0xBD: 'ğ', 0xBE: 'ş', 0xBF: 'İ', 0xC0: 'Ş', 0xC1: 'Ğ',
    0xC7: 'Ş', 0xCC: 'Ş'
  };

  function needsEbcdicFallback(lines) {
    if (!Array.isArray(lines) || !lines.length) return true;
    const txt = lines.map((l) => l.text.toLocaleLowerCase('tr')).join('\n');
    const hasYear = /\b20\d{2}\b/.test(txt);
    const hasKw = (
      txt.includes('dönem borcu') ||
      /d[öo\s]?nem\s+borcu/.test(txt) ||
      txt.includes('hesap kesim') ||
      txt.includes('son ödeme') ||
      /son\s+[öo\s]?deme/.test(txt) ||
      txt.includes('kart limiti') ||
      txt.includes('işlem tarihi') ||
      txt.includes('lem tarihi') ||
      txt.includes('genel toplam')
    );
    if (hasYear && hasKw) return false;
    let atCount = 0;
    for (let i = 0; i < txt.length; i++) {
      if (txt.charCodeAt(i) === 64) atCount++;
    }
    return !hasYear || (atCount > 20 && !hasKw);
  }

  function isReadableBankStatementLines(lines) {
    if (!Array.isArray(lines) || !lines.length) return false;
    const txt = lines.map((l) => l.text.toLocaleLowerCase('tr')).join('\n');
    const hasYear = /\b20\d{2}\b/.test(txt);
    const hasKw = (
      txt.includes('dönem borcu') ||
      txt.includes('kart limiti') ||
      txt.includes('hesap kesim') ||
      txt.includes('son ödeme') ||
      txt.includes('genel toplam') ||
      txt.includes('axess') ||
      txt.includes('axe ss') ||
      txt.includes('akbank')
    );
    return hasYear && hasKw;
  }

  function mulPdfMat(m1, m2) {
    return [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
    ];
  }

  function getPdfJsGlyphByte(g) {
    if (!g || typeof g !== 'object') return -1;
    if (typeof g.originalCharCode === 'number' && g.originalCharCode >= 0 && g.originalCharCode <= 255) {
      return g.originalCharCode;
    }
    if (typeof g.fontChar === 'string') {
      const m = g.fontChar.match(/^\/?C([0-9a-f]{1,2})$/i);
      if (m) return parseInt(m[1], 16);
      if (g.fontChar.length === 1) {
        const cc = g.fontChar.charCodeAt(0);
        if (cc >= 0 && cc <= 255) return cc;
      }
    }
    if (typeof g.unicode === 'string' && g.unicode.length === 1) {
      const cc = g.unicode.charCodeAt(0);
      if (cc >= 0 && cc <= 255) return cc;
    }
    return -1;
  }

  function groupEbcdicRunsIntoLines(pageNum, rawRuns, fontCodesMap) {
    const suppFonts = new Set();
    fontCodesMap.forEach((codes, fnt) => {
      let hasStd = codes.has(0x40);
      if (!hasStd) {
        for (let c = 0xF0; c <= 0xF9; c++) if (codes.has(c)) { hasStd = true; break; }
      }
      if (!hasStd) {
        for (let c = 0x81; c <= 0x89; c++) if (codes.has(c)) { hasStd = true; break; }
      }
      if (!hasStd) suppFonts.add(fnt);
    });

    const rowBuckets = [];
    rawRuns.forEach((run) => {
      const isSupp = suppFonts.has(run.font);
      let txt = '';
      for (let i = 0; i < run.bytes.length; i++) {
        const b = run.bytes[i];
        if (isSupp) {
          txt += AKBANK_SUPP_TR_MAP[b] || '';
        } else if (b >= 0x40 && b <= 0xFF) {
          txt += CP037_TABLE[b] || '';
        }
      }
      if (!txt) return;
      const w = run.width > 0 ? run.width : Math.max(3.5, txt.length * 4.3);
      const isSpace = !txt.trim();

      let bucket = rowBuckets.find((b) => Math.abs(b.y - run.y) <= 3.2);
      if (!bucket) {
        bucket = { y: run.y, page: pageNum, items: [] };
        rowBuckets.push(bucket);
      }
      bucket.items.push({ str: txt, isSpace, x: run.x, x1: run.x + w, fs: run.fs || 8 });
    });

    rowBuckets.sort((a, b) => b.y - a.y);

    const pageLines = [];
    rowBuckets.forEach((b) => {
      b.items.sort((a, c) => a.x - c.x);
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

        if (gap > refFs * 1.4) {
          cells.push({ text: it.str, x0: it.x, x1: it.x1, fs: it.fs });
        } else if (pendingSpace || gap > refFs * 0.45) {
          const needsSpace = !/\s$/.test(prev.text) && !/^\s/.test(it.str);
          prev.text += (needsSpace ? ' ' : '') + it.str;
          prev.x1 = Math.max(prev.x1, it.x1);
        } else {
          prev.text += it.str;
          prev.x1 = Math.max(prev.x1, it.x1);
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
      pageLines.push({ page: pageNum, y: b.y, cells: cleanCells, text: joined });
    });
    return pageLines;
  }

  async function extractEbcdicLinesViaOperatorList(pdf, pdfjsLib) {
    const OPS = pdfjsLib.OPS || {};
    const allLines = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const opList = await page.getOperatorList();
      const fnArr = opList.fnArray || [];
      const argsArr = opList.argsArray || [];

      const ctmStack = [[1, 0, 0, 1, 0, 0]];
      let ctm = [1, 0, 0, 1, 0, 0];
      let tm = [1, 0, 0, 1, 0, 0];
      let tlm = [1, 0, 0, 1, 0, 0];
      let curFont = '';
      let curFontSize = 8;
      let leading = 0;

      const fontCodesMap = new Map();
      const rawRuns = [];

      for (let i = 0; i < fnArr.length; i++) {
        const fn = fnArr[i];
        const args = argsArr[i];

        if (fn === OPS.save) {
          ctmStack.push([...ctm]);
        } else if (fn === OPS.restore) {
          ctm = ctmStack.length > 1 ? ctmStack.pop() : [1, 0, 0, 1, 0, 0];
        } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
          ctm = mulPdfMat(ctm, args);
        } else if (fn === OPS.beginText) {
          tm = [1, 0, 0, 1, 0, 0];
          tlm = [1, 0, 0, 1, 0, 0];
        } else if (fn === OPS.endText) {
          tm = [1, 0, 0, 1, 0, 0];
          tlm = [1, 0, 0, 1, 0, 0];
        } else if (fn === OPS.setFont && Array.isArray(args)) {
          curFont = String(args[0] || '');
          const sz = Math.abs(Number(args[1]) || 8);
          curFontSize = sz;
        } else if (fn === OPS.setLeading && Array.isArray(args)) {
          leading = Number(args[0]) || 0;
        } else if (fn === OPS.setTextMatrix && Array.isArray(args) && args.length >= 6) {
          tm = [args[0], args[1], args[2], args[3], args[4], args[5]];
          tlm = [...tm];
        } else if ((fn === OPS.moveText || fn === OPS.setLeadingMoveText) && Array.isArray(args) && args.length >= 2) {
          if (fn === OPS.setLeadingMoveText) leading = -Number(args[1] || 0);
          tlm = mulPdfMat(tlm, [1, 0, 0, 1, Number(args[0]) || 0, Number(args[1]) || 0]);
          tm = [...tlm];
        } else if (fn === OPS.nextLine) {
          tlm = mulPdfMat(tlm, [1, 0, 0, 1, 0, -leading]);
          tm = [...tlm];
        } else if ((fn === OPS.showText || fn === OPS.showSpacedText) && Array.isArray(args) && Array.isArray(args[0])) {
          const glyphs = args[0];
          const bytes = [];
          for (let gIdx = 0; gIdx < glyphs.length; gIdx++) {
            const g = glyphs[gIdx];
            if (!g || typeof g !== 'object') continue;
            const code = getPdfJsGlyphByte(g);
            if (code >= 0 && code <= 255) bytes.push(code);
          }
          if (bytes.length) {
            const combined = mulPdfMat(ctm, tm);
            if (Math.abs(combined[1]) <= 0.05 && Math.abs(combined[2]) <= 0.05) {
              let set = fontCodesMap.get(curFont);
              if (!set) {
                set = new Set();
                fontCodesMap.set(curFont, set);
              }
              bytes.forEach((b) => set.add(b));
              const effFs = curFontSize < 1 ? 8 : Math.max(5, Math.min(24, curFontSize));
              rawRuns.push({
                font: curFont,
                fs: effFs,
                x: combined[4],
                y: combined[5],
                width: Math.max(3.5, bytes.length * 4.3),
                bytes
              });
            }
          }
        }
      }

      allLines.push(...groupEbcdicRunsIntoLines(p, rawRuns, fontCodesMap));
    }

    return allLines;
  }

  function unescapePdfLiteralBytes(latinStr) {
    const out = [];
    for (let i = 0; i < latinStr.length; i++) {
      const ch = latinStr.charCodeAt(i);
      if (ch === 0x5C && i + 1 < latinStr.length) {
        const nxt = latinStr.charCodeAt(i + 1);
        if (nxt >= 0x30 && nxt <= 0x37) {
          let oct = latinStr[i + 1];
          i += 1;
          for (let k = 0; k < 2 && i + 1 < latinStr.length; k++) {
            const d = latinStr.charCodeAt(i + 1);
            if (d >= 0x30 && d <= 0x37) {
              oct += latinStr[i + 1];
              i += 1;
            } else break;
          }
          out.push(parseInt(oct, 8) & 0xFF);
          continue;
        }
        i += 1;
        if (nxt === 110) out.push(10);
        else if (nxt === 114) out.push(13);
        else if (nxt === 116) out.push(9);
        else if (nxt === 98) out.push(8);
        else if (nxt === 102) out.push(12);
        else out.push(nxt & 0xFF);
        continue;
      }
      out.push(ch & 0xFF);
    }
    return out;
  }

  async function inflateZlibChunk(u8) {
    if (typeof DecompressionStream === 'undefined') return null;
    try {
      const ds = new DecompressionStream('deflate');
      const writer = ds.writable.getWriter();
      const writePromise = writer.write(u8).then(() => writer.close()).catch(() => {});
      const ab = await new Response(ds.readable).arrayBuffer();
      await writePromise;
      return new Uint8Array(ab);
    } catch (e) {
      return null;
    }
  }

  function bytesToLatin1(u8) {
    let out = '';
    const CHUNK = 16384;
    for (let i = 0; i < u8.length; i += CHUNK) {
      out += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + CHUNK)));
    }
    return out;
  }

  async function extractEbcdicLinesFromRawPdfBytes(u8) {
    const latin = bytesToLatin1(u8);
    const streams = [];
    let pos = 0;
    while (pos < latin.length) {
      const sIdx = latin.indexOf('stream', pos);
      if (sIdx < 0) break;
      const prevCh = sIdx > 0 ? latin[sIdx - 1] : ' ';
      if (prevCh !== ' ' && prevCh !== '\t' && prevCh !== '\r' && prevCh !== '\n' && prevCh !== '>') {
        pos = sIdx + 6;
        continue;
      }
      let start = sIdx + 6;
      if (latin[start] === '\r' && latin[start + 1] === '\n') start += 2;
      else if (latin[start] === '\n' || latin[start] === '\r') start += 1;
      else { pos = sIdx + 6; continue; }

      const eIdx = latin.indexOf('endstream', start);
      if (eIdx < 0) break;
      let end = eIdx;
      while (end > start && (latin[end - 1] === '\r' || latin[end - 1] === '\n')) end--;
      pos = eIdx + 9;

      const slice = u8.subarray(start, end);
      let textStream = null;
      if (slice.length >= 2 && slice[0] === 0x78) {
        const inflated = await inflateZlibChunk(slice);
        if (inflated) textStream = bytesToLatin1(inflated);
      }
      if (!textStream) {
        const rawTry = latin.slice(start, end);
        if (rawTry.includes('BT') && (rawTry.includes('TJ') || rawTry.includes('Tj'))) textStream = rawTry;
      }
      if (textStream && textStream.includes('BT') && (textStream.includes('TJ') || textStream.includes('Tj'))) {
        streams.push(textStream);
      }
    }

    if (!streams.length) return [];

    const allLines = [];
    const btRe = /BT\b([\s\S]*?)\bET\b/g;
    const tokRe = /(\/[^\s\/\[\]()<>]+)\s+([0-9.-]+)\s+Tf|([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+Tm|([0-9.-]+)\s+([0-9.-]+)\s+Td|\[([\s\S]*?)\]\s*TJ|\(([^()]*(?:\\.[^()]*)*)\)\s*Tj/g;
    const strRe = /\(([^()]*(?:\\.[^()]*)*)\)/g;

    streams.forEach((strm, sIdx) => {
      const fontCodesMap = new Map();
      const rawRuns = [];
      btRe.lastIndex = 0;
      let bm;
      while ((bm = btRe.exec(strm)) !== null) {
        const block = bm[1];
        let curFont = '';
        let curFs = 8;
        let curX = 0;
        let curY = 0;
        tokRe.lastIndex = 0;
        let tm;
        while ((tm = tokRe.exec(block)) !== null) {
          if (tm[1]) {
            curFont = tm[1];
            const fv = Math.abs(parseFloat(tm[2]) || 8);
            curFs = fv < 1 ? 8 : Math.max(5, Math.min(24, fv));
          } else if (tm[3]) {
            curX = parseFloat(tm[7]) || 0;
            curY = parseFloat(tm[8]) || 0;
          } else if (tm[9]) {
            curX += parseFloat(tm[9]) || 0;
            curY += parseFloat(tm[10]) || 0;
          } else if (tm[11] !== undefined || tm[12] !== undefined) {
            const bytes = [];
            if (tm[11] !== undefined) {
              strRe.lastIndex = 0;
              let sm;
              while ((sm = strRe.exec(tm[11])) !== null) {
                bytes.push(...unescapePdfLiteralBytes(sm[1]));
              }
            } else {
              bytes.push(...unescapePdfLiteralBytes(tm[12]));
            }
            if (bytes.length) {
              let set = fontCodesMap.get(curFont);
              if (!set) {
                set = new Set();
                fontCodesMap.set(curFont, set);
              }
              bytes.forEach((b) => set.add(b));
              rawRuns.push({ font: curFont, fs: curFs, x: curX, y: curY, width: Math.max(3.5, bytes.length * 4.3), bytes });
            }
          }
        }
      }
      allLines.push(...groupEbcdicRunsIntoLines(sIdx + 1, rawRuns, fontCodesMap));
    });
    return allLines;
  }

  async function extractPdfVisualLines(file, password = null) {
    const pdfjsLib = await ensurePdfJs();
    const buf = await file.arrayBuffer();
    const loadParams = { data: new Uint8Array(buf) };
    if (password) loadParams.password = password;

    const pdf = await pdfjsLib.getDocument(loadParams).promise;
    const allLines = [];
    const seenPageSigs = new Set();

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const rowBuckets = [];

      tc.items.forEach((item) => {
        const rawStr = String(item.str || '').replace(/\u00AD/g, '-').replace(/[\u0000-\u001F\u007F\uFFFD]/g, '');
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

      rowBuckets.sort((a, b) => b.y - a.y);

      const pageLines = [];
      rowBuckets.forEach((b) => {
        b.items.sort((a, c) => a.x - c.x);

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

          if (gap > refFs * 0.55) {
            cells.push({ text: it.str, x0: it.x, x1: it.x1, fs: it.fs });
          } else if (pendingSpace || gap > refFs * 0.16) {
            const needsSpace = !/\s$/.test(prev.text) && !/^\s/.test(it.str);
            prev.text += (needsSpace ? ' ' : '') + it.str;
            prev.x1 = Math.max(prev.x1, it.x1);
            prev.fs = Math.max(prev.fs, it.fs);
          } else {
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
        pageLines.push({ page: p, y: b.y, cells: cleanCells, text: joined });
      });

      // Ziraat Bankası (ExpertPdf) gibi tüm belgeyi her sayfaya klonlayıp kırpan PDF'lerde mükerrer sayfaları atla
      const sig = pageLines
        .map((l) => l.text.toLocaleLowerCase('tr').replace(/sayfa\s*\d+\s*\/\s*\d+/g, '').trim())
        .filter(Boolean)
        .join('\n');
      if (sig && seenPageSigs.has(sig)) {
        continue;
      }
      if (sig) seenPageSigs.add(sig);
      allLines.push(...pageLines);
    }

    // Akbank Axess gibi EBCDIC / Type3 (ToUnicode'suz) PDF'lerde otomatik EBCDIC çözücüyü devreye al
    if (needsEbcdicFallback(allLines)) {
      try {
        let ebcdicLines = await extractEbcdicLinesViaOperatorList(pdf, pdfjsLib);
        if (!isReadableBankStatementLines(ebcdicLines)) {
          const rawLines = await extractEbcdicLinesFromRawPdfBytes(new Uint8Array(buf));
          if (isReadableBankStatementLines(rawLines)) {
            ebcdicLines = rawLines;
          }
        }
        if (isReadableBankStatementLines(ebcdicLines)) {
          return { numPages: pdf.numPages, lines: ebcdicLines };
        }
      } catch (ebErr) {
        console.warn('EBCDIC PDF decode fallback skipped:', ebErr);
      }
    }

    return { numPages: pdf.numPages, lines: allLines };
  }

  function parsePdfVisualLines(lines, docTypeHint = 'auto') {
    const fullTextLower = lines.map((l) => l.text.toLocaleLowerCase('tr')).join('\n');
    const bankName = detectBankName(fullTextLower);

    let statementYear = new Date().getFullYear();
    const yearMatches = fullTextLower.match(/\b(20\d{2})\b/g);
    if (yearMatches && yearMatches.length) {
      const freq = {};
      yearMatches.forEach((y) => { freq[y] = (freq[y] || 0) + 1; });
      statementYear = Number(Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0]);
    }

    const isCardDoc = docTypeHint === 'card'
      ? true
      : docTypeHint === 'bank'
        ? false
        : (
            fullTextLower.includes('kredi kart') ||
            fullTextLower.includes('hesap özeti') ||
            fullTextLower.includes('maximum') ||
            fullTextLower.includes('bankkart') ||
            fullTextLower.includes('kuveyt') ||
            fullTextLower.includes('enpara') ||
            fullTextLower.includes('world') ||
            fullTextLower.includes('bonus') ||
            fullTextLower.includes('axess') ||
            fullTextLower.includes('axe ss') ||
            fullTextLower.includes('akbank') ||
            fullTextLower.includes('chip-para') ||
            fullTextLower.includes('en az ödeme') ||
            fullTextLower.includes('paraf') ||
            fullTextLower.includes('qnb') ||
            fullTextLower.includes('parapuan') ||
            fullTextLower.includes('dönem borcu') ||
            /d[öo\s]?nem\s+borcu/.test(fullTextLower) ||
            fullTextLower.includes('ekstre borcu') ||
            fullTextLower.includes('asgari ödeme') ||
            fullTextLower.includes('hesap kesim')
          );

    // Ekstre Dönem Borcu, Dönem İçi Harcama, Son Ödeme Tarihi, Hesap Kesim Tarihi ve Kart Son 4 Hanesini yakala
    let statementTotal = null;
    let statementSpending = null;
    let statementDueDate = null;
    let statementCutoffDate = null;
    let statementCardLast4 = null;
    let statementCardLimit = null;
    const statementCardName = detectCardProductName(fullTextLower, bankName);
    const statementCardColor = getBankDefaultCardColor(bankName);

    const DUE_INLINE_RE = new RegExp('son\\s+[öo\\s]?deme\\s+tarihi[^0-9]*?' + ANY_DATE_RE.source, 'i');
    const CUTOFF_INLINE_RE = new RegExp('(?:hesap\\s+kesim|ekstre)\\s+tarihi[^0-9]*?' + ANY_DATE_RE.source, 'i');
    const LIMIT_AMT_RE = ANY_AMT_RE;

    for (let idx = 0; idx < lines.length; idx++) {
      const ln0 = lines[idx];
      const tl0 = ln0.text.toLocaleLowerCase('tr');
      const isNextLine = tl0.includes('sonraki');

      if (!statementCardLast4 && !tl0.includes('sanal') && !tl0.includes('dijital')) {
        const l4 = extractMaskedCardLast4(ln0.text);
        if (l4) statementCardLast4 = l4;
      }

      if (statementCardLimit === null) {
        const limRes = extractCardLimitFromText(ln0.text);
        if (typeof limRes === 'number') {
          statementCardLimit = limRes;
        } else if (limRes === 'LABEL_ONLY') {
          for (const adj of [idx - 1, idx + 1]) {
            if (adj >= 0 && adj < lines.length && lines[adj].page === ln0.page && Math.abs(lines[adj].y - ln0.y) <= 8.5) {
              const mAdj = lines[adj].text.match(LIMIT_AMT_RE);
              if (mAdj) {
                const vAdj = parseTurkishNumber(mAdj[1]);
                if (!isNaN(vAdj) && vAdj >= 500) {
                  statementCardLimit = vAdj;
                  break;
                }
              }
            }
          }
        }
      }

      if (!statementDueDate && !isNextLine) {
        const md = ln0.text.match(DUE_INLINE_RE);
        if (md) statementDueDate = parseTurkishDate(md[1], statementYear);
        // Ziraat gibi 3 satıra bölünmüş "Son Ödeme" / ": 15.12.2026" / "Tarihi"
        if (!statementDueDate && /son\s+[öo\s]?deme/.test(tl0)) {
          for (const adj of [idx + 1, idx - 1]) {
            if (adj >= 0 && adj < lines.length && lines[adj].page === ln0.page && Math.abs(lines[adj].y - ln0.y) <= 8) {
              const md2 = lines[adj].text.match(ANY_DATE_RE);
              if (md2) {
                statementDueDate = parseTurkishDate(md2[1], statementYear);
                break;
              }
            }
          }
        }
      }

      if (!statementCutoffDate && !isNextLine && (tl0.includes('hesap kesim tarihi') || tl0.includes('ekstre tarihi'))) {
        const mc = ln0.text.match(CUTOFF_INLINE_RE);
        if (mc) statementCutoffDate = parseTurkishDate(mc[1], statementYear);
      }
    }

    for (let idx = 0; idx < lines.length; idx++) {
      const ln = lines[idx];
      const tl = ln.text.toLocaleLowerCase('tr');

      if (tl.includes('dönem içi harcamalar') || tl.includes('dönem harcamaları') || tl.includes('harcamalar ve yansıyan')) {
        const ms = ln.text.match(SIGNED_AMT_RE);
        if (ms) {
          const vs = parseTurkishNumber(ms[1]);
          if (!isNaN(vs)) {
            statementSpending = ms[1].includes('+') ? -Math.abs(vs) : Math.abs(vs);
          }
        }
      }

      if (statementTotal === null) {
        const eqMatch = tl.match(new RegExp('=\\s*(' + ANY_AMT_STR + ')(?:\\s*tl)?'));
        if (eqMatch) {
          const v = parseTurkishNumber(eqMatch[1]);
          if (!isNaN(v) && v > 0) statementTotal = v;
        } else if (
          (/(?:hesap\s+özeti\s+borcu|d[öo\s]?nem\s+borcu|ekstre\s+borcu|genel\s+toplam|^toplam\b)/.test(tl)) &&
          !tl.includes('önceki') && !tl.includes('nceki')
        ) {
          const m = ln.text.match(ANY_AMT_RE);
          if (m) {
            const v = parseTurkishNumber(m[1]);
            if (!isNaN(v) && (v > 0 || (v === 0 && /d[öo\s]?nem\s+borcu/.test(tl)))) statementTotal = v;
          } else {
            for (const adj of [idx - 1, idx + 1]) {
              if (adj >= 0 && adj < lines.length && lines[adj].page === ln.page && Math.abs(lines[adj].y - ln.y) <= 8) {
                const m2 = lines[adj].text.match(ANY_AMT_RE);
                if (m2) {
                  const v2 = parseTurkishNumber(m2[1]);
                  if (!isNaN(v2) && v2 > 0) { statementTotal = v2; break; }
                }
              }
            }
          }
        }
      }
    }

    // Tablo başlık satırını ve sütun koordinatlarını tespit et (çok kartlı/çok tablolu PDF'lerde her başlıkta güncellenir)
    const detectHeaderCols = (idx) => {
      const ln = lines[idx];
      if (!ln) return null;
      const tl = ln.text.toLocaleLowerCase('tr');
      if (!((tl.includes('tarih') || tl.includes('açıklama') || tl.includes('aıklama') || tl.includes('işlem')) && (tl.includes('tutar') || tl.includes('borç')))) {
        return null;
      }
      if (tl.includes('asgari') || tl.includes('önceki') || tl.includes('nceki') || tl.includes('minimum') || tl.includes('hesap kesim') || /son\s+[öo\s]?deme/.test(tl)) {
        return null;
      }

      const hdrCells = [...(ln.cells || [])];
      for (const adj of [idx - 1, idx + 1]) {
        if (adj >= 0 && adj < lines.length && lines[adj].page === ln.page && Math.abs(lines[adj].y - ln.y) <= 12) {
          const al = lines[adj].text.toLocaleLowerCase('tr');
          if (al.includes('bankkart') || al.includes('lira') || al.includes('puan') || al.includes('chip') || al.includes('taksit') || al.includes('tutar') || al.includes('tarih')) {
            hdrCells.push(...(lines[adj].cells || []));
          }
        }
      }

      const cols = { date: null, tutar: null, fx: null, taksit: null, puan: null, balance: null };
      hdrCells.forEach((c) => {
        const cl = c.text.toLocaleLowerCase('tr');
        if (cl.includes('tarih') && !cols.date) cols.date = c;
        if ((cl.includes('usd') || cl.includes('eur') || cl.includes('döviz')) && cl.includes('tutar')) {
          cols.fx = c;
        } else if (cl.includes('taksit') || (cl.includes('kalan') && cl.includes('tutar'))) {
          cols.taksit = c;
        } else if (cl.includes('maxipuan') || cl.includes('bankkart') || cl.includes('altınpuan') || cl.includes('altın puan') || cl.includes('puan') || cl.includes('chip') || cl.includes('lira') || cl.includes('bonus') || cl.includes('parafpara')) {
          if (!cols.puan) cols.puan = c;
        } else if (cl.includes('bakiye')) {
          cols.balance = c;
        } else if (
          (cl.includes('tl') && cl.includes('tutar')) ||
          cl === 'tutar' || cl === 'tutar(tl)' || cl === 'borç' || cl === 'işlem tutarı' ||
          (cl.includes('tutar') && !cl.includes('kalan') && !cl.includes('asgari') && !cl.includes('toplam') && !cl.includes('usd') && !cl.includes('eur'))
        ) {
          if (!cols.tutar) cols.tutar = c;
        }
      });
      return cols.tutar ? cols : null;
    };

    let firstHdrIdx = -1;
    let firstCols = null;
    for (let idx = 0; idx < lines.length; idx++) {
      const c = detectHeaderCols(idx);
      if (c) {
        firstHdrIdx = idx;
        firstCols = c;
        break;
      }
    }

    const lineCols = {};
    const headerIdxSet = new Set();
    let curCols = firstCols;
    for (let idx = Math.max(0, firstHdrIdx); idx < lines.length; idx++) {
      const nc = detectHeaderCols(idx);
      if (nc) {
        curCols = nc;
        headerIdxSet.add(idx);
      }
      lineCols[idx] = curCols;
    }

    const SKIP_RE = /(bir\s+önceki|önceki\s+hesap|önceki\s+aydan|önceki\s+dönem|nceki\s+d[öo\s]?nem|donem\s+borcu|d[öo\s]?nem\s+borcu|hesap\s+özeti\s+borcu|ekstre\s+borcu|asgari\s+[öo\s]?deme|en\s+az\s+[öo\s]?deme|minimum\s+[öo\s]?deme|son\s+[öo\s]?deme\s+tarihi|hesap\s+kesim\s+tarihi|kullanılabilir\s+limit|kullanılabilir\s+kart\s+limiti|kart\s+limiti|toplam\s+limit|toplam\s+harcama|toplam\s+borç|genel\s+toplam|aylık\s+taksitli|kalan\s+taksitli|kalan\s+toplam\s+taksit|devreden\s+bakiye|açılış\s+bakiyesi|kapanış\s+bakiyesi|sanal\s+kart|asıl\s+kart|asil\s+kart|\*{4}\s+\d{4}.*harcamalar|kart\s+no\s*:|kart\s+numarası|ile\s+yapılan\s+işlemler|numaralı\s+sanal|ödemeleriniz\s+için|odemeleriniz\s+icin|sözleşme\s+değişikliği|sayfa\s*\d|mersis|vergi\s+dairesi|büyük\s+mükellefler|müşteri\s+hizmetleri|çağrı\s+merkezi|www\.isbank|maximum\.com|www\.kuveytturk|www\.yapikredi|www\.worldcard|www\.qnb|www\.axess|www\.akbank|iban\s*:|hesap\s+no\s*:|akdi\s+faiz|gecikme\s+faiz|kkdf|bsmv\s+oran|puan\s+özeti|worldpuan\s+bilgileri|belirli\s+üye|harcama\s+dağılımı|bir\s+sonraki\s+ekstrenizin|bir\s+sonraki\s+hesap|güncel\s+akdi\s+faiz|faiz\s+ve\s+ücretler|yapacağınız\s+alışverişlerde|bankamıza\s+ulaşan|temassız\s+işlem|ekstre\s+ile\s+ilgili|bu\s+i[şs\s]?leminizi.*taksitlendirdiniz|ekstrenizden\s+silinen|chip-para\s+ile\s+ödediniz|sanalkartınız\s+ile)/i;
    const PUAN_DESC_RE = /(maxipuan|parapuan|bankkart\s+lira\s+ile\s+ödeme|puan\s+yükleme|puan\s+yukleme|puan\s+kazan|kampanya\s+puan|worldpuan|bonus\s+yükleme)/i;
    const CELL_AMOUNT_RE = new RegExp('^([+-]?\\s*' + ANY_AMT_STR + '\\s*(?:\\([+-]\\)|[+-])?(?:\\s*(?:TL|TRY|USD|EUR|GBP|B|A))?)$', 'i');
    const INLINE_AMOUNT_RE = new RegExp('([+-]?\\s*' + ANY_AMT_STR + '\\s*(?:\\([+-]\\)|[+-])?(?:\\s*(?:TL|TRY|USD|EUR|GBP|B|A))?)', 'gi');

    const lineHasTutar = (ln, cc) => {
      if (!cc || !cc.tutar || !ln.cells) return false;
      return ln.cells.some((c) => CELL_AMOUNT_RE.test(c.text) && Math.abs(c.cx - cc.tutar.cx) <= 45);
    };

    const isDateTxLine = (idx) => {
      if (headerIdxSet.has(idx)) return false;
      const ln = lines[idx];
      if (SKIP_RE.test(ln.text)) return false;
      const dm = ln.text.match(UNIVERSAL_DATE_START_RE);
      if (!dm) return false;
      if (!parseTurkishDate(dm[1], statementYear)) return false;
      const cc = lineCols[idx];
      const firstX0 = ln.cells && ln.cells.length ? ln.cells[0].x0 : 0;
      if (cc && cc.date && firstX0 > cc.date.x0 + 25 && !lineHasTutar(ln, cc)) {
        return false;
      }
      return true;
    };

    const isAuxWrapLine = (idx) => {
      if (headerIdxSet.has(idx)) return false;
      const ln = lines[idx];
      if (SKIP_RE.test(ln.text)) return false;
      if (isDateTxLine(idx)) return false;
      const cc = lineCols[idx];
      if (lineHasTutar(ln, cc)) return false;
      const tl = ln.text.toLocaleLowerCase('tr');
      if (tl.startsWith('toplam') || tl.startsWith('genel toplam') || tl.startsWith('mesajınız') || tl.startsWith('puan özeti') || tl.startsWith('faiz ve') || tl.startsWith('devreden') || tl.startsWith('hesap ')) {
        return false;
      }
      if (ln.text.includes('=') && ln.text.includes('+')) return false;
      return true;
    };

    const startIdx = firstHdrIdx >= 0 ? firstHdrIdx + 1 : 0;
    const dateIndices = [];
    for (let i = startIdx; i < lines.length; i++) {
      if (isDateTxLine(i)) dateIndices.push(i);
    }

    // Sarmalanmış üst/alt satırları (Ziraat ≤ 6.5pt, Yapı Kredi taksit alt satırı ≤ 11.5pt) ilgili işlem satırına bağla
    const aboveMap = {};
    const belowMap = {};
    for (let pos = 0; pos < dateIndices.length; pos++) {
      const i = dateIndices[pos];
      const ln = lines[i];
      const prevD = pos > 0 ? dateIndices[pos - 1] : -1;
      const nextD = pos + 1 < dateIndices.length ? dateIndices[pos + 1] : lines.length;

      if (i - 1 > firstHdrIdx && i - 1 !== prevD && lines[i - 1].page === ln.page) {
        const dy = Math.abs(lines[i - 1].y - ln.y);
        if (dy <= 6.5 && isAuxWrapLine(i - 1)) {
          aboveMap[i] = lines[i - 1].cells || [];
        }
      }
      if (i + 1 < lines.length && i + 1 !== nextD && lines[i + 1].page === ln.page) {
        const dy = Math.abs(ln.y - lines[i + 1].y);
        const dyNext = (nextD < lines.length && lines[nextD].page === ln.page)
          ? Math.abs(lines[i + 1].y - lines[nextD].y)
          : 999;
        if (dy <= 11.5 && dyNext > 6.5 && isAuxWrapLine(i + 1)) {
          belowMap[i] = lines[i + 1].cells || [];
        }
      }
    }

    const rows = [];
    let skippedPointsCount = 0;

    for (let pos = 0; pos < dateIndices.length; pos++) {
      const i = dateIndices[pos];
      const ln = lines[i];
      const cc = lineCols[i] || {};
      const dm = ln.text.match(UNIVERSAL_DATE_START_RE);
      // Yılsız DD.MM tarihlerinde Ocak/Şubat ekstresindeki Kasım/Aralık işlemleri bir önceki yıla aittir
      let effYear = statementYear;
      const isYearlessToken = /^\d{1,2}[.\/-]\d{1,2}$/.test(dm[1].trim());
      if (isYearlessToken) {
        const refStmtDate = statementCutoffDate || statementDueDate;
        if (refStmtDate && /^\d{4}-\d{2}/.test(refStmtDate)) {
          const refYr = parseInt(refStmtDate.slice(0, 4), 10);
          const refMo = parseInt(refStmtDate.slice(5, 7), 10);
          const tokMo = parseInt(dm[1].trim().split(/[.\/-]/)[1], 10);
          effYear = (refMo <= 2 && tokMo >= 11) ? (refYr - 1) : refYr;
        }
      }
      const isoDate = parseTurkishDate(dm[1], effYear);
      if (!isoDate) continue;

      const tutarCol = cc.tutar || null;
      const taksitCol = cc.taksit || null;
      const puanCol = cc.puan || null;
      const fxCol = cc.fx || null;
      const balanceCol = cc.balance || null;

      const namedCols = [
        ['tutar', tutarCol],
        ['taksit', taksitCol],
        ['puan', puanCol],
        ['fx', fxCol],
        ['balance', balanceCol]
      ].filter((kv) => kv[1] !== null);
      const minRightX = namedCols.length
        ? Math.min(...namedCols.map((kv) => kv[1].x0)) - 35
        : 9999;

      const cells = ln.cells && ln.cells.length ? ln.cells : [{ text: ln.text, x0: 0, x1: 0, cx: 0 }];
      const amountCandidates = [];
      const taksitParts = [];
      const descParts = [];
      let sawPointsOnlyCell = false;
      let sawZeroTutar = false;

      // Üst sarmalanmış satırlar
      (aboveMap[i] || []).forEach((c) => {
        const cTxt = c.text.trim();
        if (!cTxt) return;
        if (puanCol && c.x0 >= puanCol.x0 - 14) return;
        const cl = cTxt.toLocaleLowerCase('tr');
        if (cl.includes('işlemin') || cl.includes('iadenin') || cl.includes('taksid') || (taksitCol && Math.abs(c.cx - taksitCol.cx) <= 35)) {
          taksitParts.push(cTxt);
        } else {
          descParts.push(cTxt);
        }
      });

      // Ana satır hücreleri (en yakın sütun eşleştirmesi)
      cells.forEach((c) => {
        const cTxt = c.text.trim();
        if (!cTxt) return;

        // Kuveyt Türk satır içi taksit metni ("5.700,00 TL İşlemin 6 / 6 Taksidi")
        if (/(?:işlemin|iadenin)\s+\d{1,2}\s*\/\s*\d{1,2}\s*taksid/i.test(cTxt)) {
          taksitParts.push(cTxt);
          return;
        }

        let nearestCol = null;
        if (namedCols.length && c.x1 >= minRightX && c.x0 >= minRightX - 35) {
          nearestCol = namedCols.reduce((best, cur) =>
            Math.abs(c.cx - cur[1].cx) < Math.abs(c.cx - best[1].cx) ? cur : best
          )[0];
        }

        if (nearestCol === 'puan') {
          if (CELL_AMOUNT_RE.test(cTxt) || /^[+-]?\d+[.,]\d{2}$/.test(cTxt)) sawPointsOnlyCell = true;
          return;
        }
        if (nearestCol === 'fx') return;
        if (nearestCol === 'balance' && !isCardDoc) return;
        if (nearestCol === 'taksit') {
          taksitParts.push(cTxt);
          return;
        }

        if (/^\([^)]*\)$/.test(cTxt)) {
          if (/\d\s*\/\s*\d/.test(cTxt)) taksitParts.push(cTxt);
          return;
        }

        const am = cTxt.match(CELL_AMOUNT_RE);
        if (am) {
          const num = parseTurkishNumber(am[1]);
          if (tutarCol && Math.abs(c.cx - tutarCol.cx) > 65) {
            sawPointsOnlyCell = true;
            return;
          }
          if (!isNaN(num) && Math.abs(num) < 0.01) {
            sawZeroTutar = true;
            return;
          }
          if (!isNaN(num) && Math.abs(num) >= 0.01 && Math.abs(num) < 50000000) {
            amountCandidates.push({
              raw: am[1].trim(),
              val: num,
              cx: c.cx,
              hasPlus: am[1].includes('+'),
              hasMinus: am[1].includes('-'),
              hasA: /\bA$/i.test(am[1].trim()),
              hasB: /\bB$/i.test(am[1].trim())
            });
            return;
          }
        }

        descParts.push(cTxt);
      });

      // Alt sarmalanmış satırlar (Yapı Kredi taksit alt satırı, Ziraat devam satırı)
      (belowMap[i] || []).forEach((c) => {
        const cTxt = c.text.trim();
        if (!cTxt) return;
        if (puanCol && c.x0 >= puanCol.x0 - 14) return;
        const cl = cTxt.toLocaleLowerCase('tr');
        if (cl.includes('işlemin') || cl.includes('iadenin') || cl.includes('taksid') || (taksitCol && Math.abs(c.cx - taksitCol.cx) <= 35)) {
          taksitParts.push(cTxt);
        } else {
          descParts.push(cTxt);
        }
      });

      // Fallback: Başlık yakalanmadıysa satır içi tutar tara
      if (!amountCandidates.length && !tutarCol && !sawPointsOnlyCell && !sawZeroTutar) {
        let m;
        INLINE_AMOUNT_RE.lastIndex = 0;
        const strippedParens = ln.text.replace(/\([^)]*\)/g, ' ');
        while ((m = INLINE_AMOUNT_RE.exec(strippedParens)) !== null) {
          const rawStr = m[1].trim();
          const num = parseTurkishNumber(rawStr);
          if (!isNaN(num) && Math.abs(num) >= 0.01 && Math.abs(num) < 50000000) {
            amountCandidates.push({
              raw: rawStr,
              val: num,
              cx: 0,
              hasPlus: rawStr.includes('+'),
              hasMinus: rawStr.includes('-'),
              hasA: /\bA$/i.test(rawStr),
              hasB: /\bB$/i.test(rawStr)
            });
          }
        }
      }

      if (!amountCandidates.length) {
        if (sawPointsOnlyCell || sawZeroTutar) skippedPointsCount++;
        continue;
      }

      let chosen = amountCandidates[amountCandidates.length - 1];
      if (amountCandidates.length >= 2) {
        if (tutarCol) {
          chosen = amountCandidates.reduce((best, cur) =>
            Math.abs(cur.cx - tutarCol.cx) < Math.abs(best.cx - tutarCol.cx) ? cur : best
          );
        } else if (!isCardDoc) {
          chosen = amountCandidates[amountCandidates.length - 2];
        }
      }

      // Açıklamayı temizle
      let dateStripped = false;
      const cleanedDescParts = [];
      descParts.forEach((dp) => {
        if (!dateStripped && dp.startsWith(dm[1])) {
          const rest = dp.slice(dm[1].length).trim();
          dateStripped = true;
          if (rest) cleanedDescParts.push(rest);
        } else {
          cleanedDescParts.push(dp);
        }
      });

      let desc = cleanedDescParts.join(' ').trim();
      desc = desc.replace(/^\d{2}:\d{2}(?::\d{2})?\s+/, '');
      if (!tutarCol) {
        const idx = desc.lastIndexOf(chosen.raw);
        if (idx >= 0) desc = (desc.slice(0, idx) + ' ' + desc.slice(idx + chosen.raw.length)).trim();
      }
      desc = repairBrokenBankText(desc.replace(/\b(?:TL|TRY|USD|EUR|GBP)\b\s*$/i, ''));
      if (!desc || desc.length < 2) continue;

      if (!tutarCol && isCardDoc && PUAN_DESC_RE.test(desc)) {
        skippedPointsCount++;
        continue;
      }

      // Taksit bilgisi çıkarımı (Akbank ters "6/4.taksit", Yapı Kredi "7 / 9 taksidi", Enpara "4/6", Ziraat & Kuveyt Türk "İşlemin 1/9 Taksidi")
      let instIdx = 1, instTot = 1;
      const taksitJoined = taksitParts.join(' ');
      const tjl = taksitJoined.toLocaleLowerCase('tr');
      const dl = desc.toLocaleLowerCase('tr');
      const imAkb = dl.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\.\s*taksit/);
      if (imAkb) {
        const a = parseInt(imAkb[1], 10), b = parseInt(imAkb[2], 10);
        if (a >= b && a >= 2 && a <= 36 && b >= 1) {
          instIdx = b;
          instTot = a;
        } else if (b >= a && b >= 2 && b <= 36 && a >= 1) {
          instIdx = a;
          instTot = b;
        }
      } else {
        let im = tjl.match(/(?:işlemin|iadenin)\s+(\d{1,2})\s*\/\s*(\d{1,2})/)
          || tjl.match(/(?:^|\s)(\d{1,2})\s*\/\s*(\d{1,2})(?:\s|$|taksid)/);
        if (!im) {
          im = dl.match(/(?:işlemin|iadenin|taksit)\s+(\d{1,2})\s*\/\s*(\d{1,2})/)
            || dl.match(/(\d{1,2})\s*\/\s*(\d{1,2})\s*\.?\s*taksid/);
        }
        if (im) {
          const a = parseInt(im[1], 10), b = parseInt(im[2], 10);
          if (b >= 2 && b <= 36 && a >= 1 && a <= b) {
            instIdx = a;
            instTot = b;
          }
        }
      }

      // Yön & Kart Borç Ödemesi vs İade ayrımı
      const isCreditSign = chosen.hasA || chosen.hasMinus || chosen.hasPlus || chosen.val < 0;
      const isRepayment = isCardDoc && REPAYMENT_ONLY_RE.test(desc);
      const isReversalExpense = isCardDoc && !isCreditSign && REVERSAL_EXPENSE_RE.test(desc);
      const isRefund = isCardDoc && !isReversalExpense && (REFUND_ONLY_RE.test(desc) || REFUND_ONLY_RE.test(taksitJoined));

      let direction = 'Gider';
      let preUnchecked = false;
      let rowKind = 'expense';

      if (isCardDoc) {
        if (isRepayment) {
          direction = 'Gelir';
          preUnchecked = true;
          rowKind = 'repayment';
        } else if (isReversalExpense) {
          direction = 'Gider';
          rowKind = 'expense';
        } else if (isRefund || isCreditSign) {
          direction = 'Gelir';
          preUnchecked = false;
          rowKind = 'refund';
        } else {
          direction = 'Gider';
          rowKind = 'expense';
        }
      } else {
        if (chosen.hasMinus || chosen.hasB || chosen.val < 0) {
          direction = 'Gider';
          rowKind = 'expense';
        } else {
          direction = 'Gelir';
          rowKind = 'income';
        }
      }

      const signedAmt = direction === 'Gider' ? -Math.abs(chosen.val) : Math.abs(chosen.val);

      rows.push({
        row: [isoDate, desc, signedAmt.toFixed(2).replace('.', ','), direction],
        flag: {
          preUnchecked,
          rowKind,
          instIdx,
          instTot
        }
      });
    }

    return {
      sourceKind: 'pdf',
      bankName,
      docType: isCardDoc ? 'card' : 'bank',
      statementTotal,
      statementSpending,
      statementDueDate,
      statementCutoffDate,
      statementCardLast4,
      statementCardLimit,
      statementCardName,
      statementCardColor,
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
      throw new Error('Bu PDF metin içermiyor (taranmış görsel PDF olabilir). Bankanızın metin tabanlı PDF, HTML veya Excel ekstresini kullanın.');
    }
    const parsed = parsePdfVisualLines(extracted.lines, docTypeHint);
    parsed.numPages = extracted.numPages;
    parsed.rawLines = extracted.lines;
    return parsed;
  }

  // HTML Banka Ekstresi Ayrıştırıcısı (Ziraat Bankası e-ekstre HTML vb.)
  function parseHtmlStatementText(htmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(String(htmlText || ''), 'text/html');
    const bodyTextLower = (doc.body ? doc.body.textContent : htmlText).toLocaleLowerCase('tr');
    const bankName = detectBankName(bodyTextLower);
    let htmlFallbackYear = new Date().getFullYear();
    const hYears = bodyTextLower.match(/\b(20\d{2})\b/g);
    if (hYears && hYears.length) {
      const freq = {};
      hYears.forEach((y) => { freq[y] = (freq[y] || 0) + 1; });
      htmlFallbackYear = Number(Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0]);
    }
    const isCardDoc = bodyTextLower.includes('kredi kart') || bodyTextLower.includes('hesap özeti') || bodyTextLower.includes('bankkart') || bodyTextLower.includes('dönem borcu');

    let statementTotal = null;
    let statementSpending = null;
    let statementDueDate = null;
    let statementCutoffDate = null;
    let statementCardLast4 = null;
    let statementCardLimit = null;
    const statementCardName = detectCardProductName(bodyTextLower, bankName);
    const statementCardColor = getBankDefaultCardColor(bankName);
    let skippedPointsCount = 0;
    const rows = [];

    const CELL_AMT_RE = new RegExp('^([+-]?\\s*' + ANY_AMT_STR + '\\s*[+-]?(?:\\s*(?:TL|TRY|USD|EUR|GBP|B|A))?)$', 'i');
    const trList = Array.from(doc.querySelectorAll('tr'));

    trList.forEach((tr) => {
      if (tr.querySelector('table')) return; // İç içe sarmalayıcı satırları atla
      const cells = Array.from(tr.querySelectorAll('td, th')).map((c) => c.textContent.replace(/\u00AD/g, '-').replace(/\s+/g, ' ').trim());
      if (!cells.some(Boolean)) return;

      const joined = cells.join(' ');
      const joinedLower = joined.toLocaleLowerCase('tr');
      if (!statementCardLast4 && !joinedLower.includes('sanal') && !joinedLower.includes('dijital')) {
        const l4 = extractMaskedCardLast4(joined);
        if (l4) statementCardLast4 = l4;
      }
      if (statementCardLimit === null) {
        const limRes = extractCardLimitFromText(joined);
        if (typeof limRes === 'number') statementCardLimit = limRes;
      }
      if (!statementDueDate && (joinedLower.includes('son ödeme tarihi') || joinedLower.includes('son odeme tarihi')) && !joinedLower.includes('sonraki')) {
        const md = joined.match(new RegExp('son\\s+[öo]deme\\s+tarihi[^0-9]*?' + ANY_DATE_RE.source, 'i'));
        if (md) statementDueDate = parseTurkishDate(md[1], htmlFallbackYear);
      }
      if (!statementCutoffDate && (joinedLower.includes('hesap kesim tarihi') || joinedLower.includes('ekstre tarihi')) && !joinedLower.includes('sonraki')) {
        const mc = joined.match(new RegExp('(?:hesap\\s+kesim|ekstre)\\s+tarihi[^0-9]*?' + ANY_DATE_RE.source, 'i'));
        if (mc) statementCutoffDate = parseTurkishDate(mc[1], htmlFallbackYear);
      }
      if (statementTotal === null && (joinedLower.includes('dönem borcu tl') || joinedLower.includes('hesap özeti borcu') || joinedLower.includes('ekstre borcu'))) {
        for (const c of cells) {
          const m = c.match(ANY_AMT_RE);
          if (m) {
            const v = parseTurkishNumber(m[1]);
            if (!isNaN(v) && v > 0) { statementTotal = v; break; }
          }
        }
      }
      if (joinedLower.includes('=') && joinedLower.includes('+') && cells.length >= 7) {
        const ms = cells[2].match(ANY_AMT_RE);
        if (ms) statementSpending = parseTurkishNumber(ms[1]);
        return;
      }

      const isoDate = parseTurkishDate(cells[0], htmlFallbackYear);
      if (!isoDate) return;

      const desc = (cells[1] || '').trim();
      if (!desc || desc.length < 2) return;
      const taksitStr = (cells[2] || '').trim();

      let amtStr = cells[3] && CELL_AMT_RE.test(cells[3]) ? cells[3] : '';
      if (!amtStr) {
        for (let ci = 2; ci < cells.length; ci++) {
          if (CELL_AMT_RE.test(cells[ci])) { amtStr = cells[ci]; break; }
        }
      }

      const val = parseTurkishNumber(amtStr);
      if (isNaN(val) || Math.abs(val) < 0.01) {
        skippedPointsCount++;
        return;
      }

      const isCreditSign = amtStr.includes('+') || amtStr.includes('-') || val < 0;
      const isRepayment = isCardDoc && REPAYMENT_ONLY_RE.test(desc);
      const isReversalExpense = isCardDoc && !isCreditSign && REVERSAL_EXPENSE_RE.test(desc);
      const isRefund = isCardDoc && !isReversalExpense && (REFUND_ONLY_RE.test(desc) || REFUND_ONLY_RE.test(taksitStr));

      let direction = 'Gider';
      let preUnchecked = false;
      let rowKind = 'expense';

      if (isCardDoc) {
        if (isRepayment) {
          direction = 'Gelir';
          preUnchecked = true;
          rowKind = 'repayment';
        } else if (isReversalExpense) {
          direction = 'Gider';
          rowKind = 'expense';
        } else if (isRefund || isCreditSign) {
          direction = 'Gelir';
          preUnchecked = false;
          rowKind = 'refund';
        }
      } else {
        direction = (amtStr.includes('-') || val < 0) ? 'Gider' : 'Gelir';
        rowKind = direction === 'Gider' ? 'expense' : 'income';
      }

      let instIdx = 1, instTot = 1;
      const im = taksitStr.match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
      if (im) {
        const a = parseInt(im[1], 10), b = parseInt(im[2], 10);
        if (b >= 2 && b <= 36 && a >= 1 && a <= b) {
          instIdx = a;
          instTot = b;
        }
      }

      const signedAmt = direction === 'Gider' ? -Math.abs(val) : Math.abs(val);
      rows.push({
        row: [isoDate, desc, signedAmt.toFixed(2).replace('.', ','), direction],
        flag: { preUnchecked, rowKind, instIdx, instTot }
      });
    });

    if (!rows.length) {
      throw new Error('Bu HTML dosyasında okunabilir ekstre işlem satırı bulunamadı.');
    }

    return {
      sourceKind: 'html',
      bankName,
      docType: isCardDoc ? 'card' : 'bank',
      statementTotal,
      statementSpending,
      statementDueDate,
      statementCutoffDate,
      statementCardLast4,
      statementCardLimit,
      statementCardName,
      statementCardColor,
      skippedPointsCount,
      headers: ['Tarih', 'Açıklama', 'Tutar', 'Tür'],
      dataRows: rows.map((r) => r.row),
      rowFlags: rows.map((r) => r.flag),
      suggested: { dateCol: 0, descCol: 1, amountCol: 2, typeCol: 3 }
    };
  }

  // ==================== ÖĞRENEN İŞYERİ -> KATEGORİ MOTORU ====================
  function normalizeMerchantKey(title) {
    let s = String(title || '').toLocaleLowerCase('tr');
    // Başlangıçtaki tarih/taksit/kart ön eklerini temizle ("06/11 s/trendyol 01.tak istanbul" -> "trendyol")
    s = s.replace(/^\d{2}\/\d{2}\s+/, '')
      .replace(/^\d{8}\s+/, '')
      .replace(/^sonradan\s+taksit\s+/, '')
      .replace(/\bs\//g, '')
      .replace(/\(\s*[\d.,]+\s*tl[^)]*\)/gi, ' ')
      .replace(/\b\d{1,2}\.?\s*tak(?:sidi|sit)?\b/gi, ' ')
      .replace(/\b(?:satis|satış)\s*iade\b/gi, ' ')
      .replace(/\b(?:istanbul|ankara|kırıkkale|kirikkale|izmir|aksaray|eskişehir|eskisehir|trtr|tr|tu)\b/gi, ' ')
      .replace(/[^a-zçğıöşü0-9\s]/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return s.slice(0, 42);
  }

  function getMerchantRules() {
    return readJson(KEYS.MERCHANT_RULES, {});
  }

  function setMerchantRules(map, silent = false) {
    if (map && typeof map === 'object') {
      writeJson(KEYS.MERCHANT_RULES, map);
      if (!silent) {
        const gid = getGid();
        touchGroup(gid);
        triggerCloudPush(gid);
      }
    }
  }

  function foldTrText(str) {
    return String(str || '')
      .toLocaleLowerCase('tr')
      .replace(/ç/g, 'c')
      .replace(/ğ/g, 'g')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ş/g, 's')
      .replace(/ü/g, 'u')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function saveMerchantRule(titleOrKey, type, category) {
    const key = normalizeMerchantKey(titleOrKey);
    if (!key || !category) return '';
    const safeType = type === 'income' ? 'income' : 'expense';
    const map = getMerchantRules();
    map[`${safeType}::${key}`] = category;
    writeJson(KEYS.MERCHANT_RULES, map);
    const gid = getGid();
    touchGroup(gid);
    triggerCloudPush(gid);
    return key;
  }

  function listMerchantRules() {
    const map = getMerchantRules();
    return Object.entries(map)
      .map(([fullKey, category]) => {
        const sep = fullKey.indexOf('::');
        const type = sep > 0 ? fullKey.slice(0, sep) : 'expense';
        const merchantKey = sep > 0 ? fullKey.slice(sep + 2) : fullKey;
        return {
          fullKey,
          type: type === 'income' ? 'income' : 'expense',
          merchantKey,
          category: String(category || '')
        };
      })
      .filter((r) => r.merchantKey && r.category)
      .sort((a, b) => a.merchantKey.localeCompare(b.merchantKey, 'tr'));
  }

  function updateMerchantRule(oldFullKey, { merchantKey, type, category }) {
    const map = getMerchantRules();
    const sep = String(oldFullKey || '').indexOf('::');
    const prevType = sep > 0 ? oldFullKey.slice(0, sep) : 'expense';
    const prevKey = sep > 0 ? oldFullKey.slice(sep + 2) : String(oldFullKey || '');
    const nextType = (type || prevType) === 'income' ? 'income' : 'expense';
    const nextKey = normalizeMerchantKey(merchantKey !== undefined ? merchantKey : prevKey);
    const nextCat = String(category || map[oldFullKey] || '').trim();
    if (!nextKey || !nextCat) return null;

    const newFullKey = `${nextType}::${nextKey}`;
    if (oldFullKey && oldFullKey !== newFullKey) {
      delete map[oldFullKey];
    }
    map[newFullKey] = nextCat;
    writeJson(KEYS.MERCHANT_RULES, map);
    const gid = getGid();
    touchGroup(gid);
    triggerCloudPush(gid);
    return { fullKey: newFullKey, type: nextType, merchantKey: nextKey, category: nextCat };
  }

  function deleteMerchantRule(fullKey) {
    const map = getMerchantRules();
    if (fullKey && Object.prototype.hasOwnProperty.call(map, fullKey)) {
      delete map[fullKey];
      writeJson(KEYS.MERCHANT_RULES, map);
      const gid = getGid();
      touchGroup(gid);
      triggerCloudPush(gid);
      return true;
    }
    return false;
  }

  function clearMerchantRules() {
    writeJson(KEYS.MERCHANT_RULES, {});
    const gid = getGid();
    touchGroup(gid);
    triggerCloudPush(gid);
  }

  function classifyTransactionTitle(title, type, fallbackCat) {
    const merchantKey = normalizeMerchantKey(title);
    const l = String(title || '').toLocaleLowerCase('tr');
    const foldedKey = foldTrText(merchantKey);
    const foldedTitle = foldTrText(title);
    const availableCats = new Set(window.StorageService.getAllCategories(type).map((c) => c.name));

    // 1) Kullanıcının öğrettiği işyeri kuralları (önce tam eşleşme, ardından en uzun kısmi eşleşme)
    const learned = getMerchantRules();
    const exactCat = learned[`${type}::${merchantKey}`];
    if (exactCat && availableCats.has(exactCat)) {
      return { category: exactCat, uncertain: false, merchantKey };
    }

    let bestSubCat = '';
    let bestSubLen = 0;
    Object.entries(learned).forEach(([fullKey, cat]) => {
      if (!cat || !availableCats.has(cat)) return;
      const sep = fullKey.indexOf('::');
      const rType = sep > 0 ? fullKey.slice(0, sep) : 'expense';
      if (rType !== type) return;
      const rKey = sep > 0 ? fullKey.slice(sep + 2) : fullKey;
      const rFolded = foldTrText(rKey);
      if (rFolded.length < 3) return;
      if (foldedKey === rFolded || foldedKey.includes(rFolded) || foldedTitle.includes(rFolded)) {
        if (rFolded.length > bestSubLen) {
          bestSubLen = rFolded.length;
          bestSubCat = cat;
        }
      }
    });
    if (bestSubCat) {
      return { category: bestSubCat, uncertain: false, merchantKey };
    }

    if (type === 'income') {
      if (l.includes('maaş') || l.includes('maas') || l.includes('ek ders')) {
        return { category: availableCats.has('Maaş') ? 'Maaş' : (fallbackCat || 'Diğer Gelir'), uncertain: false, merchantKey };
      }
      if (l.includes('kira') || l.includes('temettü') || l.includes('faiz')) {
        return { category: availableCats.has('Kira & Yatırım') ? 'Kira & Yatırım' : (fallbackCat || 'Diğer Gelir'), uncertain: false, merchantKey };
      }
      if (REFUND_ONLY_RE.test(l) || REPAYMENT_ONLY_RE.test(l)) {
        return { category: fallbackCat || 'Diğer Gelir', uncertain: false, merchantKey };
      }
      return { category: fallbackCat || 'Diğer Gelir', uncertain: true, merchantKey };
    }

    const rules = [
      { cat: 'Market & Gıda', keys: [
        'migros', 'bim ', ' bim', 'bima.s', 'a101', '9931-f060', '9931 f060', 'şok', 'sok market', 'carrefour',
        'file market', 'file ', 'file', 'tarım kredi', 'macrocenter', 'getir', 'yemeksepeti', 'trendyol yemek',
        'starbucks', 'kahve', 'coffee', 'fırın', 'firin', 'kasap', 'manav', 'market', 'gıda', 'gida',
        'restoran', 'lokanta', 'kebap', 'köfteci', 'kofteci', 'döner', 'doner', 'pasta', 'şekerleme', 'sekerleme',
        'fırıncı', 'firinci', 'çitlekçi', 'citlekci', 'gross', 'oba gıda', 'abone gıda', 'yufka', 'aspava',
        'burger', 'pizza', 'cafe', 'kafe', 'kajun', 'dondurma', 'komagene', 'chiken', 'chicken', 'tavuk', 'seç market', 'bora market'
      ] },
      { cat: 'Ulaşım & Araç', keys: [
        'opet', 'shell', 'petrol ofisi', 'poaş', 'poas', 'total', 'aytemiz', 'tp petrol', 'akaryakıt', 'akaryakit',
        'yakıt', 'motolux', 'oto yıkam', 'lpg', 'hgs', 'ogs', 'otopark', 'tüvtürk', 'lastik', 'oto ', 'servis',
        'uber', 'taksi', 'thy', 'pegasus', 'ajet', 'tcdd', 'metro', 'motorlu taşıtlar', 'mtv'
      ] },
      { cat: 'Faturalar', keys: [
        'turkcell', 'vodafone', 'türk telekom', 'turk telekom', 'superonline', 'turknet', 'enerjisa',
        'başkent elektrik', 'başkentgaz', 'igdaş', 'iski', 'aski', 'elektrik', 'doğalgaz', 'su fatur',
        'belediye', 'gib ve', 'vergi', 'aidat', 'fatura'
      ] },
      { cat: 'Sağlık', keys: [
        'eczane', 'eczanes', 'hastane', 'poliklinik', 'sağlık', 'saglik', 'diş ', 'optik', 'gözlük',
        'medikal', 'tıp merkezi', 'agesa', 'hepiyi sigo', 'sigorta'
      ] },
      { cat: 'Eğitim & Çocuk', keys: [
        'anaokulu', 'kreş', 'okul', 'kırtasiye', 'kitap', 'd&r', 'oyuncak', 'toyzz', 'toypa',
        'mimardan', 'çocuk', 'ebek', 'ebebek', 'civil', 'kurs', 'üniversite'
      ] },
      { cat: 'Abonelikler', keys: [
        'netflix', 'spotify', 'youtube', 'apple.com', 'icloud', 'google *', 'google one',
        'amazon prime', 'trendyol plus', 'disney', 'exxen', 'blutv', 'tod ', 'gain',
        'chatgpt', 'openai', 'adobe', 'microsoft', 'gym', 'macfit'
      ] },
      { cat: 'Giyim & Kişisel', keys: [
        'lc waikiki', 'lcwaikiki', 'lcw', 'defacto', 'koton', 'zara', 'mango', 'mavi ', 'mavi jeans',
        'armine', 'nivo', 'n i v o', 'zena aksesuar', 'boyner', 'flo ', 'decathlon', 'gratis',
        'watsons', 'rossmann', 'kuaför', 'berber', 'giyim', 'ayakkabı'
      ] },
      { cat: 'Kredi & Borç', keys: ['kredi taksit', 'konut kredisi', 'ihtiyaç kredisi', 'taşıt kredisi', 'taksitli nakit', 'tak. nak.'] },
      { cat: 'Konut & Kira', keys: ['kira', 'koçtaş', 'bauhaus', 'ikea', 'tekzen', 'nalbur', 'mobilya', 'demirbaş', 'inşaat', 'insaat', 'inş.', 'mrdiy'] }
    ];

    for (const r of rules) {
      if (availableCats.has(r.cat) && r.keys.some((k) => l.includes(k))) {
        return { category: r.cat, uncertain: false, merchantKey };
      }
    }

    return { category: fallbackCat || 'Kredi Kartı', uncertain: true, merchantKey };
  }

  function guessCategoryFromTitle(title, type, fallbackCat) {
    return classifyTransactionTitle(title, type, fallbackCat).category;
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

      let finalCat = baseCat;
      let categoryUncertain = true;
      let merchantKey = normalizeMerchantKey(title);
      if (defaults.autoCategory) {
        const cls = classifyTransactionTitle(title, type, baseCat);
        finalCat = cls.category;
        categoryUncertain = cls.uncertain;
        merchantKey = cls.merchantKey;
      }

      const flag = (parsed.rowFlags && parsed.rowFlags[idx]) ? parsed.rowFlags[idx] : {};

      let instIdx = flag.instIdx || 1;
      let instTot = flag.instTot || 1;
      if (instTot <= 1 && parsed.sourceKind !== 'pdf' && parsed.sourceKind !== 'html') {
        const im = title.match(/(?:\(\s*|taksit\s*|işlemin\s+)(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\)|\s|$)/i);
        if (im) {
          const a = parseInt(im[1], 10), b = parseInt(im[2], 10);
          if (b >= 2 && b <= 36 && a >= 1 && a <= b) {
            instIdx = a;
            instTot = b;
          }
        }
      }

      const bankTag = parsed.bankName ? `${parsed.bankName} ` : '';
      const sourceNote = parsed.sourceKind === 'pdf'
        ? `${bankTag}PDF ekstreden aktarıldı`
        : parsed.sourceKind === 'html'
          ? `${bankTag}HTML ekstreden aktarıldı`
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
        _rowKind: flag.rowKind || (type === 'income' ? 'income' : 'expense'),
        _categoryUncertain: Boolean(categoryUncertain && !flag.preUnchecked && type === 'expense'),
        _merchantKey: merchantKey,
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
  function buildSyncMetaEnvelope() {
    const S = window.StorageService;
    const C = window.CurrencyService;
    const settingsObj = S && typeof S.getSettings === 'function' ? S.getSettings() : {};
    const catOverrides = S && typeof S.getCategoryOverrides === 'function' ? S.getCategoryOverrides() : {};
    const savingsHist = S && typeof S.getSavingsHistory === 'function' ? S.getSavingsHistory() : [];
    const baseCur = C && typeof C.getBaseCurrency === 'function' ? C.getBaseCurrency() : 'TRY';
    return {
      v: 1,
      settings: { ...settingsObj, baseCurrency: baseCur },
      merchantRules: getMerchantRules(),
      categoryOverrides: catOverrides,
      savingsHistory: savingsHist,
      updatedAt: settingsObj.updatedAt || new Date().toISOString()
    };
  }

  function hasLocalMetaData() {
    const S = window.StorageService;
    const hasRules = Object.keys(getMerchantRules()).length > 0;
    const hasOverrides = S && typeof S.getCategoryOverrides === 'function' && Object.keys(S.getCategoryOverrides()).length > 0;
    const hasSavHist = S && typeof S.getSavingsHistory === 'function' && S.getSavingsHistory().length > 0;
    const hasCustomSettings = S && typeof S.hasCustomizedSettings === 'function' && S.hasCustomizedSettings();
    return hasRules || hasOverrides || hasSavHist || hasCustomSettings;
  }

  function getGroupRawState(gid = null) {
    const targetGid = gid || getGid();
    const updMap = getUpdatedMap();
    const cleanLimits = getCategoryLimits(targetGid);
    return {
      assets: getAssets(targetGid),
      category_limits: {
        ...cleanLimits,
        __artieksi_meta__: buildSyncMetaEnvelope()
      },
      net_worth_history: getNetWorthHistory(targetGid),
      updated_at: updMap[targetGid] || null
    };
  }

  function setGroupRawState(gid, data) {
    if (!gid || !data) return { hadCloudMeta: false };
    if (Array.isArray(data.assets)) setGroupAssets(gid, data.assets, true);

    let hadCloudMeta = false;
    if (data.category_limits && typeof data.category_limits === 'object') {
      const meta = data.category_limits.__artieksi_meta__;
      saveCategoryLimits(data.category_limits, gid, true);

      if (meta && typeof meta === 'object') {
        hadCloudMeta = true;
        const S = window.StorageService;
        const C = window.CurrencyService;

        if (meta.settings && typeof meta.settings === 'object' && S && typeof S.applyCloudSettings === 'function') {
          S.applyCloudSettings(meta.settings, meta.updatedAt || data.updated_at);
        }
        if (meta.settings && meta.settings.baseCurrency && C && typeof C.setBaseCurrency === 'function') {
          C.setBaseCurrency(meta.settings.baseCurrency);
        }
        if (meta.merchantRules && typeof meta.merchantRules === 'object') {
          writeJson(KEYS.MERCHANT_RULES, meta.merchantRules);
        }
        if (meta.categoryOverrides && typeof meta.categoryOverrides === 'object' && S && typeof S.applyCloudCategoryOverrides === 'function') {
          S.applyCloudCategoryOverrides(meta.categoryOverrides);
        }
        if (Array.isArray(meta.savingsHistory) && S && typeof S.applyCloudSavingsHistory === 'function') {
          S.applyCloudSavingsHistory(meta.savingsHistory);
        }
      }
    }

    if (Array.isArray(data.net_worth_history)) setGroupNetWorthHistory(gid, data.net_worth_history, true);
    if (data.updated_at) touchGroup(gid, data.updated_at);
    return { hadCloudMeta };
  }

  function hasLocalGroupData(gid = null) {
    const targetGid = gid || getGid();
    return (
      getAssets(targetGid).length > 0 ||
      Object.keys(getCategoryLimits(targetGid)).length > 0 ||
      getNetWorthHistory(targetGid).length > 0 ||
      hasLocalMetaData()
    );
  }

  function setSyncStatus(state, message = '') {
    extSyncStatus = { state, message };
  }

  function getSyncStatus() {
    return { ...extSyncStatus };
  }

  function clearLocalUserData() {
    try {
      [KEYS.ASSETS, KEYS.CAT_LIMITS, KEYS.NET_WORTH_HIST, KEYS.EXT_UPDATED, KEYS.MERCHANT_RULES].forEach((k) => {
        localStorage.removeItem(k);
      });
    } catch (e) {}
    extSyncStatus = { state: 'local', message: '' };
  }

  function renameCategoryReferences(oldName, newName, type = 'expense', gid = null) {
    if (!oldName || !newName || oldName === newName) return;
    const targetGid = gid || getGid();
    let touched = false;
    if (type === 'expense') {
      const allLimits = readJson(KEYS.CAT_LIMITS, {});
      const cur = allLimits[targetGid];
      if (cur && typeof cur === 'object' && Object.prototype.hasOwnProperty.call(cur, oldName)) {
        cur[newName] = cur[oldName];
        delete cur[oldName];
        allLimits[targetGid] = cur;
        writeJson(KEYS.CAT_LIMITS, allLimits);
        touched = true;
      }
    }
    const rules = getMerchantRules();
    let rulesChanged = false;
    Object.keys(rules).forEach((k) => {
      const sep = k.indexOf('::');
      const rType = sep > 0 ? k.slice(0, sep) : 'expense';
      if (rType === type && rules[k] === oldName) {
        rules[k] = newName;
        rulesChanged = true;
      }
    });
    if (rulesChanged) {
      writeJson(KEYS.MERCHANT_RULES, rules);
      touched = true;
    }
    if (touched) {
      touchGroup(targetGid);
      triggerCloudPush(targetGid);
    }
  }

  return {
    ASSET_TYPES,
    getAssets,
    saveAsset,
    deleteAsset,
    getOverdraftAccounts,
    computeOverdraftStats,
    adjustOverdraftBalance,
    applyIncomeToOverdrafts,
    reverseOverdraftOffsets,
    computePeriodOffsetStats,
    computePeriodBalanceWithOverdraft,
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
    parseHtmlStatementText,
    buildDefaultStatementTitle,
    detectCardProductName,
    getBankDefaultCardColor,
    normalizeMerchantKey,
    getMerchantRules,
    setMerchantRules,
    saveMerchantRule,
    listMerchantRules,
    updateMerchantRule,
    deleteMerchantRule,
    clearMerchantRules,
    classifyTransactionTitle,
    guessCategoryFromTitle,
    buildStatementTransactions,
    readFileSmartEncoding,
    isPinEnabled,
    getPinSettings,
    savePinSettings,
    setPin,
    verifyPin,
    clearPin,
    touchGroup,
    getGroupRawState,
    setGroupRawState,
    hasLocalGroupData,
    hasLocalMetaData,
    setSyncStatus,
    getSyncStatus,
    clearLocalUserData,
    renameCategoryReferences
  };
})();
