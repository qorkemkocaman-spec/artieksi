// ArtıEksi — Tüm Dönemler & Ekstre İçi Derin Arama Motoru
window.DeepSearch = (() => {
  function highlightSearchMatch(text, rawQuery) {
    const { escapeHtml, normalizeTrSearchText } = window.UiHelpers;
    const safe = escapeHtml(text || '');
    const tokens = String(rawQuery || '').trim().split(/\s+/).filter((t) => t.length >= 2);
    if (!tokens.length) return safe;
    const normSrc = normalizeTrSearchText(text || '');
    const ranges = [];
    tokens.forEach((tk) => {
      const ntk = normalizeTrSearchText(tk);
      if (!ntk) return;
      let start = 0;
      while (start < normSrc.length) {
        const idx = normSrc.indexOf(ntk, start);
        if (idx < 0) break;
        ranges.push([idx, idx + ntk.length]);
        start = idx + ntk.length;
      }
    });
    if (!ranges.length) return safe;
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    ranges.forEach(([s, e]) => {
      if (!merged.length || s > merged[merged.length - 1][1]) merged.push([s, e]);
      else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
    });
    const rawStr = String(text || '');
    if (normSrc.length !== rawStr.trim().replace(/\s+/g, ' ').length) return safe;
    const cleanStr = rawStr.trim().replace(/\s+/g, ' ');
    let out = '';
    let cursor = 0;
    merged.forEach(([s, e]) => {
      if (s > cursor) out += escapeHtml(cleanStr.slice(cursor, s));
      out += `<mark class="search-hl">${escapeHtml(cleanStr.slice(s, e))}</mark>`;
      cursor = e;
    });
    if (cursor < cleanStr.length) out += escapeHtml(cleanStr.slice(cursor));
    return out;
  }

  function collectDeepSearchResults(sourceTxs, cardsMap, rawQuery, base, { activeFilter = 'all', activeTagFilter = 'all' } = {}) {
    const { normalizeTrSearchText } = window.UiHelpers;
    const M = window.TxMeta;
    const C = window.CurrencyService;
    const A = window.AnalyticsService;
    const normQuery = normalizeTrSearchText(rawQuery);
    const tokens = normQuery ? normQuery.split(' ').filter(Boolean) : [];
    const results = [];
    if (!tokens.length) {
      return { results, totalExpense: 0, totalIncome: 0, bySource: [], byMonth: [], directTxIds: [] };
    }

    let totalExpense = 0;
    let totalIncome = 0;
    const sourceMap = {};
    const monthMap = {};
    const directTxIds = [];

    const addSummary = (ym, srcLabel, srcColor, amountBase, isIncome) => {
      if (isIncome) totalIncome += amountBase;
      else totalExpense += amountBase;

      if (!sourceMap[srcLabel]) {
        sourceMap[srcLabel] = { label: srcLabel, color: srcColor || '#64748b', expense: 0, income: 0, count: 0 };
      }
      if (isIncome) sourceMap[srcLabel].income += amountBase;
      else sourceMap[srcLabel].expense += amountBase;
      sourceMap[srcLabel].count += 1;

      if (ym) {
        if (!monthMap[ym]) monthMap[ym] = { ym, expense: 0, income: 0, count: 0 };
        if (isIncome) monthMap[ym].income += amountBase;
        else monthMap[ym].expense += amountBase;
        monthMap[ym].count += 1;
      }
    };

    sourceTxs.forEach((tx) => {
      if (activeFilter === 'unpaid' && tx.is_paid) return;
      if (activeFilter === 'paid' && !tx.is_paid) return;
      if (activeFilter === 'card' && !(tx.payment_method === 'card' || Boolean(tx.card_id))) return;
      if (activeFilter === 'pending_amt' && !(!tx.is_paid && (M.parse(tx).isPendingAmount || Number(tx.amount) === 1))) return;
      if (activeFilter === 'partial' && !M.parse(tx).isPartiallyPaid) return;
      if (activeTagFilter !== 'all' && !M.hasTag(tx, activeTagFilter)) return;

      const meta = M.parse(tx);
      const cardObj = tx.card_id ? cardsMap[tx.card_id] : null;
      const cardName = cardObj ? cardObj.name : '';
      const pm = window.PAYMENT_METHODS[tx.payment_method] || { icon: '💳', label: 'Genel' };
      const srcLabel = cardObj ? `💳 ${cardObj.name}` : `${pm.icon} ${pm.label}`;
      const srcColor = cardObj ? cardObj.color : '#64748b';
      const parentDtFmt = tx.due_date && tx.due_date.length >= 10
        ? `${tx.due_date.slice(8, 10)}.${tx.due_date.slice(5, 7)}.${tx.due_date.slice(0, 4)}`
        : '';

      const parentHay = normalizeTrSearchText(
        `${tx.title} ${tx.category} ${tx.subcategory || ''} ${cardName} ${meta.cleanNotes} ${meta.tags.map((t) => '#' + t).join(' ')} ${parentDtFmt}`
      );
      const parentMatchesQuery = tokens.every((tk) => parentHay.includes(tk));

      if (meta.hasStatementDetails) {
        const matchedSubs = [];
        meta.statementItems.forEach((it, origIdx) => {
          if (activeFilter === 'expense' && it.type !== 'expense') return;
          if (activeFilter === 'income' && it.type !== 'income') return;
          if (activeFilter === 'installment' && !(it.instTot > 1)) return;

          const subDtFmt = it.date && it.date.length >= 10
            ? `${it.date.slice(8, 10)}.${it.date.slice(5, 7)}.${it.date.slice(0, 4)}`
            : '';
          const instStr = it.instTot > 1 ? `taksit ${it.instIdx}/${it.instTot}` : '';
          const subHay = normalizeTrSearchText(
            `${it.title} ${it.category} ${cardName} ${tx.title} ${subDtFmt} ${instStr}`
          );
          if (tokens.every((tk) => subHay.includes(tk))) {
            matchedSubs.push({ it, origIdx });
          }
        });

        const parentMatchFull = parentMatchesQuery
          && (matchedSubs.length === 0 || (matchedSubs.length === meta.statementItems.length && activeFilter !== 'income' && activeFilter !== 'installment'));
        if (parentMatchFull && !(matchedSubs.length === 0 && (activeFilter === 'income' || activeFilter === 'installment'))) {
          const typeOk = (activeFilter !== 'expense' || tx.type === 'expense')
            && (activeFilter !== 'income' || tx.type === 'income')
            && (activeFilter !== 'installment' || tx.installment_total > 1);
          if (typeOk) {
            const valBase = C.convert(tx.amount, tx.currency, base);
            const ym = A.getEffectivePeriodYm ? A.getEffectivePeriodYm(tx) : A.getMonthKey(tx.due_date);
            results.push({ kind: 'tx', date: tx.due_date, ym, tx });
            directTxIds.push(tx.id);
            addSummary(ym, srcLabel, srcColor, valBase, tx.type === 'income');
          }
          return;
        }

        if (matchedSubs.length > 0) {
          matchedSubs.forEach(({ it, origIdx }) => {
            const itemDate = it.date || tx.due_date;
            const ym = (it.date && A.getCurrentPeriodYm) ? A.getCurrentPeriodYm(it.date) : (A.getEffectivePeriodYm ? A.getEffectivePeriodYm(tx) : A.getMonthKey(itemDate));
            const valBase = C.convert(it.amount, tx.currency, base);
            results.push({
              kind: 'stmt_item',
              date: itemDate,
              ym,
              item: it,
              origIdx,
              parentTx: tx,
              cardName: cardObj ? cardObj.name : (tx.title || 'Kredi Kartı'),
              cardColor: srcColor
            });
            addSummary(ym, srcLabel, srcColor, valBase, it.type === 'income');
          });
          return;
        }
        return;
      }

      if (!parentMatchesQuery) return;
      if (activeFilter === 'expense' && tx.type !== 'expense') return;
      if (activeFilter === 'income' && tx.type !== 'income') return;
      if (activeFilter === 'installment' && !(tx.installment_total > 1)) return;

      const valBase = C.convert(tx.amount, tx.currency, base);
      const ym = A.getEffectivePeriodYm ? A.getEffectivePeriodYm(tx) : A.getMonthKey(tx.due_date);
      results.push({ kind: 'tx', date: tx.due_date, ym, tx });
      directTxIds.push(tx.id);
      addSummary(ym, srcLabel, srcColor, valBase, tx.type === 'income');
    });

    results.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const bySource = Object.values(sourceMap).sort((a, b) => (b.expense + b.income) - (a.expense + a.income));
    const byMonth = Object.values(monthMap).sort((a, b) => b.ym.localeCompare(a.ym));

    return {
      results,
      totalExpense: Number(totalExpense.toFixed(2)),
      totalIncome: Number(totalIncome.toFixed(2)),
      bySource,
      byMonth,
      directTxIds
    };
  }

  function renderDeepHitCardHtml(hit, rawQuery, base) {
    const { escapeHtml, safeColor } = window.UiHelpers;
    const S = window.StorageService;
    const A = window.AnalyticsService;
    const C = window.CurrencyService;
    const it = hit.item;
    const tx = hit.parentTx;
    const expCats = S.getAllCategories('expense');
    const incCats = S.getAllCategories('income');
    const catList = it.type === 'income' ? incCats : expCats;
    const hasCurCat = catList.some((c) => c.name === it.category);
    const catOpts = (hasCurCat ? '' : `<option value="${escapeHtml(it.category || '')}" selected>${escapeHtml(it.category || 'Diğer')}</option>`)
      + catList.map((c) => `<option value="${escapeHtml(c.name)}" ${c.name === it.category ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
    const dtFmt = hit.date && hit.date.length >= 10 ? `${hit.date.slice(8, 10)}.${hit.date.slice(5, 7)}.${hit.date.slice(0, 4)}` : '';
    const instPill = it.instTot > 1 ? `<span class="pill pill-info">${it.instIdx}/${it.instTot} Taksit</span>` : '';
    const refPill = it.type === 'income' ? `<span class="pill" style="color:var(--primary); border-color:var(--primary);">İade</span>` : '';
    const parentMonth = A.formatMonthLabel(A.getEffectivePeriodYm ? A.getEffectivePeriodYm(tx) : A.getMonthKey(tx.due_date), true);

    return `
      <div class="deep-hit-card" data-jump-stmt-tx="${escapeHtml(tx.id)}" data-jump-stmt-query="${escapeHtml(it.title)}">
        <div class="deep-hit-badge">📑</div>
        <div class="tx-info">
          <div class="tx-title">${highlightSearchMatch(it.title, rawQuery)}</div>
          <div class="tx-meta" style="margin-top:4px;">
            <span class="pill">${dtFmt}</span>
            <select class="stmt-item-cat-select" data-stmt-cat-tx="${tx.id}" data-stmt-cat-idx="${hit.origIdx}" title="Kategoriyi değiştir">
              ${catOpts}
            </select>
            <span class="pill" style="border-color:${safeColor(hit.cardColor)}; color:var(--text);">💳 ${escapeHtml(hit.cardName)} · ${escapeHtml(parentMonth)}</span>
            ${instPill}${refPill}
          </div>
        </div>
        <div class="tx-right">
          <div class="tx-amount num num-mask ${it.type}">${it.type === 'income' ? '+' : '-'}${C.format(it.amount, tx.currency || base)}</div>
          <div class="tx-sub-amount" style="color:var(--primary); font-weight:700;">Ekstreye git ↗</div>
        </div>
      </div>
    `;
  }

  return {
    highlightSearchMatch,
    collectDeepSearchResults,
    renderDeepHitCardHtml
  };
})();
