// İşlem Üst Verisi Yardımcısı: Kısmi Ödeme, Tutar Bekleniyor & #Etiketler
// Supabase transactions.notes sütunu içinde geriye uyumlu olarak saklanır (ek SQL gerektirmez).
window.TxMeta = (() => {
  const PENDING_RE = /\[TutarBekleniyor\]/gi;
  const PARTIAL_RE = /\[Kismi:([0-9]+(?:\.[0-9]+)?)\]/i;
  const PARTIAL_LOG_RE = /\[KismiLog:([^\]]*)\]/i;
  const TAG_RE = /(?:^|\s)#([A-Za-zÇĞİÖŞÜçğıöşü0-9_-]{1,28})/g;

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
    if (isPaid && amount > 0) {
      paidAmount = amount;
    } else if (amount > 0 && paidAmount > amount) {
      paidAmount = amount;
    }

    const partialLogs = [];
    const lm = raw.match(PARTIAL_LOG_RE);
    if (lm && lm[1]) {
      lm[1].split('|').forEach((entry) => {
        const parts = entry.split(':');
        if (parts.length >= 2) {
          const dt = parts[0].trim();
          const val = parseFloat(parts[1]);
          if (dt && !isNaN(val) && val > 0) {
            partialLogs.push({ date: dt, amount: val });
          }
        }
      });
    }

    let stripped = raw
      .replace(PENDING_RE, ' ')
      .replace(PARTIAL_RE, ' ')
      .replace(PARTIAL_LOG_RE, ' ');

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
      partialLogs
    };
  }

  function compose({ cleanNotes = '', tags = [], isPendingAmount = false, paidAmount = 0, partialLogs = [] }) {
    const parts = [];
    const note = String(cleanNotes || '')
      .replace(PENDING_RE, ' ')
      .replace(PARTIAL_RE, ' ')
      .replace(PARTIAL_LOG_RE, ' ')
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

    return parts.join(' ').trim();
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
    parseTagList,
    normalizeTag,
    getAllTagsFromTransactions,
    hasTag
  };
})();
