// İşlem Üst Verisi Yardımcısı: Kısmi Ödeme, Tutar Bekleniyor, #Etiketler & Kredi Kartı Ekstre Detayları
// Supabase transactions.notes sütunu içinde geriye uyumlu olarak saklanır (ek SQL gerektirmez).
window.TxMeta = (() => {
  const PENDING_RE = /\[TutarBekleniyor\]/gi;
  const PARTIAL_RE = /\[Kismi:([0-9]+(?:\.[0-9]+)?)\]/i;
  const PARTIAL_LOG_RE = /\[KismiLog:([^\]]*)\]/i;
  const STMT_DETAIL_RE = /\[EkstreDetay:([A-Za-z0-9+/=_-]+)\]/;
  const PERIOD_SHIFT_RE = /\[Donem:([+-]?1)\]/i;
  const OD_OFFSET_RE = /\[OdMahsup:([^\]]+)\]/i;
  const OD_DRAW_RE = /\[OdCekim:([^\]]+)\]/i;
  const TAG_RE = /(?:^|\s)#([A-Za-zÇĞİÖŞÜçğıöşü0-9_-]{1,28})/g;

  function toBase64Utf8(str) {
    try {
      const bytes = new TextEncoder().encode(str);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    } catch (e) {
      return '';
    }
  }

  function fromBase64Utf8(b64) {
    try {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8').decode(bytes);
    } catch (e) {
      return '';
    }
  }

  function normalizeTag(raw) {
    return String(raw || '')
      .trim()
      .replace(/^#+/, '')
      .replace(/[^A-Za-zÇĞİÖŞÜçğıöşü0-9_-]/g, '')
      .slice(0, 28);
  }

  function parseTagList(input) {
    if (!input) return [];
    const parts = Array.isArray(input) ? input : String(input).split(/[\s,;]+/);
    const seen = new Set();
    const out = [];
    parts.forEach((p) => {
      const clean = normalizeTag(p);
      if (!clean) return;
      const key = clean.toLocaleLowerCase('tr');
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    });
    return out;
  }

  function normalizeStatementItems(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    list.forEach((it) => {
      if (!it || typeof it !== 'object') return;
      const amt = Number(it.amount !== undefined ? it.amount : it.a);
      if (isNaN(amt) || amt <= 0) return;
      const rawType = it.type !== undefined ? it.type : it.y;
      const type = (rawType === 'income' || rawType === 'i') ? 'income' : 'expense';
      const instTot = Math.max(1, parseInt(it.instTot !== undefined ? it.instTot : (it.it || 1), 10) || 1);
      const instIdx = Math.min(instTot, Math.max(1, parseInt(it.instIdx !== undefined ? it.instIdx : (it.ii || 1), 10) || 1));
      out.push({
        date: String(it.date !== undefined ? it.date : (it.d || '')).slice(0, 10),
        title: String(it.title !== undefined ? it.title : (it.t || 'Harcama')).trim().slice(0, 85),
        amount: Number(amt.toFixed(2)),
        category: String(it.category !== undefined ? it.category : (it.c || (type === 'income' ? 'Diğer Gelir' : 'Kredi Kartı'))).trim(),
        type,
        instIdx,
        instTot
      });
    });
    return out;
  }

  function encodeStatementItems(list) {
    const clean = normalizeStatementItems(list);
    if (!clean.length) return '';
    const compact = clean.map((it) => {
      const o = {
        d: it.date,
        t: it.title,
        a: it.amount,
        c: it.category
      };
      if (it.type === 'income') o.y = 'i';
      if (it.instTot > 1) {
        o.ii = it.instIdx;
        o.it = it.instTot;
      }
      return o;
    });
    return toBase64Utf8(JSON.stringify(compact));
  }

  function decodeStatementItems(b64) {
    if (!b64) return [];
    const jsonStr = fromBase64Utf8(b64);
    if (!jsonStr) return [];
    try {
      return normalizeStatementItems(JSON.parse(jsonStr));
    } catch (e) {
      return [];
    }
  }

  function normalizeOverdraftOffsets(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    list.forEach((it) => {
      if (!it || typeof it !== 'object') return;
      const assetId = String(it.assetId || it.id || '').replace(/[=:|[\]\s]/g, '').trim();
      const amount = Number(it.amount);
      const currency = String(it.currency || 'TRY').replace(/[=:|[\]\s]/g, '').toUpperCase().trim() || 'TRY';
      if (!assetId || !Number.isFinite(amount) || amount <= 0.005) return;
      out.push({
        assetId,
        amount: Number(amount.toFixed(2)),
        currency
      });
    });
    return out;
  }

  function mergeOverdraftOffsets(listA, listB) {
    const map = new Map();
    const order = [];
    [...normalizeOverdraftOffsets(listA), ...normalizeOverdraftOffsets(listB)].forEach((it) => {
      const key = `${it.assetId}::${it.currency}`;
      if (!map.has(key)) {
        map.set(key, { assetId: it.assetId, amount: it.amount, currency: it.currency });
        order.push(key);
      } else {
        const cur = map.get(key);
        cur.amount = Number((cur.amount + it.amount).toFixed(2));
      }
    });
    return order
      .map((k) => map.get(k))
      .filter((it) => it.amount > 0.005);
  }

  function parse(txOrNotes) {
    const isObj = txOrNotes && typeof txOrNotes === 'object';
    const raw = String(isObj ? (txOrNotes.notes || '') : (txOrNotes || ''));
    const amount = isObj ? Number(txOrNotes.amount || 0) : 0;
    const isPaid = isObj ? Boolean(txOrNotes.is_paid) : false;

    const isPendingAmount = PENDING_RE.test(raw);
    PENDING_RE.lastIndex = 0;

    let paidAmount = 0;
    const pm = raw.match(PARTIAL_RE);
    if (pm) {
      paidAmount = Math.max(0, parseFloat(pm[1]) || 0);
    }
    if (isPaid) {
      paidAmount = amount > 0 ? amount : 0;
    } else if (isObj && amount <= 0) {
      paidAmount = 0;
    } else if (isObj && paidAmount > amount) {
      paidAmount = amount;
    }

    const partialLogs = [];
    const lm = raw.match(PARTIAL_LOG_RE);
    if (lm && lm[1]) {
      lm[1].split('|').forEach((entry) => {
        const lastCol = entry.lastIndexOf(':');
        if (lastCol > 0) {
          const dt = entry.slice(0, lastCol).trim();
          const val = parseFloat(entry.slice(lastCol + 1));
          if (dt && !isNaN(val) && val > 0) {
            partialLogs.push({ date: dt, amount: val });
          }
        }
      });
    }

    let statementItems = [];
    const sm = raw.match(STMT_DETAIL_RE);
    if (sm && sm[1]) {
      statementItems = decodeStatementItems(sm[1]);
    }

    let periodShift = 0;
    const psm = raw.match(PERIOD_SHIFT_RE);
    if (psm && psm[1]) {
      const sv = parseInt(psm[1], 10);
      if (sv === 1 || sv === -1) periodShift = sv;
    }

    const parseOdEntryList = (str) => {
      const rawList = [];
      String(str || '').split('|').forEach((entry) => {
        const eqIdx = entry.indexOf('=');
        if (eqIdx <= 0) return;
        const assetId = entry.slice(0, eqIdx).trim();
        const rest = entry.slice(eqIdx + 1).trim();
        const colIdx = rest.indexOf(':');
        const amtStr = colIdx >= 0 ? rest.slice(0, colIdx) : rest;
        const curStr = colIdx >= 0 ? rest.slice(colIdx + 1) : 'TRY';
        const val = parseFloat(amtStr);
        if (assetId && Number.isFinite(val) && val > 0) {
          rawList.push({ assetId, amount: val, currency: curStr || 'TRY' });
        }
      });
      return normalizeOverdraftOffsets(rawList);
    };

    let overdraftOffsets = [];
    const odm = raw.match(OD_OFFSET_RE);
    if (odm && odm[1]) {
      overdraftOffsets = parseOdEntryList(odm[1]);
    }

    let overdraftDraw = null;
    const oddm = raw.match(OD_DRAW_RE);
    if (oddm && oddm[1]) {
      const parsedDraws = parseOdEntryList(oddm[1]);
      if (parsedDraws.length > 0) overdraftDraw = parsedDraws[0];
    }

    // Metadata bloklarını çıkarıp etiketleri ve temiz notu ayır
    const stripped = raw
      .replace(new RegExp(STMT_DETAIL_RE.source, 'g'), ' ')
      .replace(new RegExp(PERIOD_SHIFT_RE.source, 'gi'), ' ')
      .replace(new RegExp(OD_OFFSET_RE.source, 'gi'), ' ')
      .replace(new RegExp(OD_DRAW_RE.source, 'gi'), ' ')
      .replace(PENDING_RE, ' ')
      .replace(new RegExp(PARTIAL_RE.source, 'gi'), ' ')
      .replace(new RegExp(PARTIAL_LOG_RE.source, 'gi'), ' ');

    const tags = [];
    const seenTags = new Set();
    let m;
    TAG_RE.lastIndex = 0;
    while ((m = TAG_RE.exec(stripped)) !== null) {
      const clean = normalizeTag(m[1]);
      if (clean) {
        const key = clean.toLocaleLowerCase('tr');
        if (!seenTags.has(key)) {
          seenTags.add(key);
          tags.push(clean);
        }
      }
    }

    const cleanNotes = stripped
      .replace(/(?:^|\s)#[A-Za-zÇĞİÖŞÜçğıöşü0-9_-]{1,28}/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();

    const remainingAmount = isPaid ? 0 : Math.max(0, Number((amount - paidAmount).toFixed(2)));
    const isPartiallyPaid = !isPaid && paidAmount > 0 && amount > 0 && paidAmount < amount;

    return {
      cleanNotes,
      tags,
      isPendingAmount,
      paidAmount: Number(paidAmount.toFixed(2)),
      remainingAmount,
      isPartiallyPaid,
      partialLogs,
      statementItems,
      hasStatementDetails: statementItems.length > 0,
      periodShift,
      overdraftOffsets,
      hasOverdraftOffset: overdraftOffsets.length > 0,
      overdraftDraw
    };
  }

  function compose({ cleanNotes = '', tags = [], isPendingAmount = false, paidAmount = 0, partialLogs = [], statementItems = [], periodShift = 0, overdraftOffsets = [], overdraftDraw = null }) {
    const parts = [];
    const note = String(cleanNotes || '')
      .replace(new RegExp(STMT_DETAIL_RE.source, 'g'), ' ')
      .replace(new RegExp(PERIOD_SHIFT_RE.source, 'gi'), ' ')
      .replace(new RegExp(OD_OFFSET_RE.source, 'gi'), ' ')
      .replace(new RegExp(OD_DRAW_RE.source, 'gi'), ' ')
      .replace(PENDING_RE, ' ')
      .replace(new RegExp(PARTIAL_RE.source, 'gi'), ' ')
      .replace(new RegExp(PARTIAL_LOG_RE.source, 'gi'), ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (note) parts.push(note);

    const tagList = parseTagList(tags);
    if (tagList.length) {
      parts.push(tagList.map((t) => `#${t}`).join(' '));
    }

    if (isPendingAmount) {
      parts.push('[TutarBekleniyor]');
    }

    const pAmt = Number(paidAmount || 0);
    if (pAmt > 0) {
      parts.push(`[Kismi:${Number(pAmt.toFixed(2))}]`);
    }

    if (Array.isArray(partialLogs) && partialLogs.length) {
      const logStr = partialLogs
        .slice(-12)
        .map((l) => `${l.date}:${Number(Number(l.amount || 0).toFixed(2))}`)
        .join('|');
      if (logStr) parts.push(`[KismiLog:${logStr}]`);
    }

    const shiftVal = parseInt(periodShift, 10) || 0;
    if (shiftVal === 1) parts.push('[Donem:+1]');
    else if (shiftVal === -1) parts.push('[Donem:-1]');

    const normOffsets = normalizeOverdraftOffsets(overdraftOffsets);
    if (normOffsets.length) {
      const odStr = normOffsets
        .map((o) => `${o.assetId}=${Number(o.amount.toFixed(2))}:${o.currency}`)
        .join('|');
      if (odStr) parts.push(`[OdMahsup:${odStr}]`);
    }

    const normDraw = overdraftDraw ? normalizeOverdraftOffsets([overdraftDraw]) : [];
    if (normDraw.length) {
      const d = normDraw[0];
      parts.push(`[OdCekim:${d.assetId}=${Number(d.amount.toFixed(2))}:${d.currency}]`);
    }

    if (Array.isArray(statementItems) && statementItems.length) {
      const b64 = encodeStatementItems(statementItems);
      if (b64) parts.push(`[EkstreDetay:${b64}]`);
    }

    return parts.join(' ').trim();
  }

  function summarizeStatementItems(statementItems) {
    const items = normalizeStatementItems(statementItems);
    const catDefs = window.StorageService ? window.StorageService.getAllCategories('expense') : [];
    const colorMap = {};
    catDefs.forEach((c) => { colorMap[c.name] = c.color; });

    const catMap = {};
    let totalExpense = 0;
    let totalRefund = 0;

    // 1. Geçiş: Gider kalemlerini topla
    items.forEach((it) => {
      if (it.type === 'income') {
        totalRefund += it.amount;
        return;
      }
      totalExpense += it.amount;
      if (!catMap[it.category]) {
        catMap[it.category] = {
          name: it.category,
          amount: 0,
          count: 0,
          color: colorMap[it.category] || '#64748b'
        };
      }
      catMap[it.category].amount += it.amount;
      catMap[it.category].count += 1;
    });

    // 2. Geçiş: İadeleri kendi kategorisinden netleştir (AnalyticsService.getCategoryBreakdown ile uyumlu)
    items.forEach((it) => {
      if (it.type !== 'income') return;
      if (catMap[it.category]) {
        catMap[it.category].amount = Math.max(0, catMap[it.category].amount - it.amount);
      }
    });

    const netCatTotal = Object.values(catMap).reduce((acc, c) => acc + c.amount, 0);
    const categories = Object.values(catMap)
      .filter((c) => c.amount > 0.005)
      .sort((a, b) => b.amount - a.amount)
      .map((c) => ({
        ...c,
        amount: Number(c.amount.toFixed(2)),
        share: netCatTotal > 0 ? (c.amount / netCatTotal) * 100 : 0
      }));

    return {
      count: items.length,
      totalExpense: Number(totalExpense.toFixed(2)),
      totalRefund: Number(totalRefund.toFixed(2)),
      netTotal: Number((totalExpense - totalRefund).toFixed(2)),
      categories
    };
  }

  function getAllTagsFromTransactions(transactions) {
    const counts = {};
    const displayMap = {};
    (transactions || []).forEach((tx) => {
      const meta = parse(tx);
      meta.tags.forEach((t) => {
        const k = t.toLocaleLowerCase('tr');
        if (!displayMap[k]) displayMap[k] = t;
        counts[k] = (counts[k] || 0) + 1;
      });
    });
    return Object.keys(counts)
      .map((k) => ({ key: k, name: displayMap[k], count: counts[k] }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'tr'));
  }

  function hasTag(tx, tagKey) {
    if (!tagKey || tagKey === 'all') return true;
    const target = String(tagKey).toLocaleLowerCase('tr').replace(/^#+/, '');
    return parse(tx).tags.some((t) => t.toLocaleLowerCase('tr') === target);
  }

  return {
    parse,
    compose,
    normalizeStatementItems,
    summarizeStatementItems,
    normalizeOverdraftOffsets,
    mergeOverdraftOffsets,
    parseTagList,
    normalizeTag,
    getAllTagsFromTransactions,
    hasTag
  };
})();
