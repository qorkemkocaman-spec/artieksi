// Para Haritası (Orantılı Treemap Görünümü)
window.TreemapRenderer = (() => {
  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function safeColor(color, fallback = '#64748b') {
    const c = String(color || '').trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c)) return c;
    if (/^(?:rgb|hsl)a?\(\s*[0-9.,%\s/]+\)$/i.test(c)) return c;
    if (/^var\(--[a-z0-9_-]+\)$/i.test(c)) return c;
    return fallback;
  }

  // Dengeli ikili bölme (Binary Space Partitioning) Treemap algoritması
  function layoutRects(items, x, y, w, h) {
    if (!items.length || w <= 0 || h <= 0) return [];
    if (items.length === 1) {
      return [{ ...items[0], x, y, w, h }];
    }

    const total = items.reduce((acc, it) => acc + it.amount, 0) || 1;
    let half = 0;
    let splitIdx = 1;
    for (let i = 0; i < items.length - 1; i++) {
      half += items[i].amount;
      splitIdx = i + 1;
      if (half >= total / 2) break;
    }

    const leftItems = items.slice(0, splitIdx);
    const rightItems = items.slice(splitIdx);
    const leftSum = leftItems.reduce((acc, it) => acc + it.amount, 0);
    const ratio = Math.min(0.88, Math.max(0.12, leftSum / total));

    if (w >= h) {
      const w1 = w * ratio;
      return [
        ...layoutRects(leftItems, x, y, w1, h),
        ...layoutRects(rightItems, x + w1, y, w - w1, h)
      ];
    } else {
      const h1 = h * ratio;
      return [
        ...layoutRects(leftItems, x, y, w, h1),
        ...layoutRects(rightItems, x, y + h1, w, h - h1)
      ];
    }
  }

  function render(container, breakdown, baseCurrency) {
    if (!container) return;
    const items = Array.isArray(breakdown?.list)
      ? breakdown.list.filter((i) => i && Number(i.amount) > 0)
      : [];
    if (!items.length) {
      container.innerHTML = `<div class="empty-state" style="padding:18px;">Para haritası için bu dönemde gider kaydı bulunmalı.</div>`;
      return;
    }

    const C = window.CurrencyService;
    const totalSum = items.reduce((a, i) => a + Number(i.amount || 0), 0) || 1;
    const rects = layoutRects(items, 0, 0, 100, 100);

    const tilesHtml = rects.map((r, idx) => {
      const isTiny = r.w < 19 || r.h < 20;
      const isMedium = r.w < 30 || r.h < 30;
      const col = safeColor(r.color, '#64748b');
      const shareVal = Number.isFinite(Number(r.share)) ? Number(r.share) : ((Number(r.amount) / totalSum) * 100);
      return `
        <button type="button"
          class="treemap-tile"
          data-tm-idx="${idx}"
          style="left:${r.x.toFixed(2)}%; top:${r.y.toFixed(2)}%; width:${r.w.toFixed(2)}%; height:${r.h.toFixed(2)}%; background:${col};"
          title="${esc(r.name)}: ${esc(C.format(r.amount, baseCurrency))} (%${shareVal.toFixed(1)})">
          <span class="tm-inner">
            <span class="tm-name" style="font-size:${isTiny ? '10px' : isMedium ? '11.5px' : '13px'};">${esc(r.name)}</span>
            ${!isTiny ? `<span class="tm-val num num-mask">${esc(C.formatCompact(r.amount, baseCurrency))}</span>` : ''}
            <span class="tm-pct">%${shareVal.toFixed(0)}</span>
          </span>
        </button>
      `;
    }).join('');

    container.innerHTML = `
      <div class="treemap-canvas">${tilesHtml}</div>
      <div class="treemap-detail" data-tm-detail>
        <span>Detayını ve alt kategorilerini görmek için bir kutuya dokunun.</span>
      </div>
    `;

    const detailEl = container.querySelector('[data-tm-detail]');
    container.querySelectorAll('[data-tm-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        container.querySelectorAll('.treemap-tile').forEach((t) => t.classList.remove('active'));
        btn.classList.add('active');
        const item = rects[Number(btn.dataset.tmIdx)];
        if (!item || !detailEl) return;
        const col = safeColor(item.color, '#64748b');
        const shareVal = Number.isFinite(Number(item.share)) ? Number(item.share) : ((Number(item.amount) / totalSum) * 100);
        const subsTxt = (item.subList || [])
          .map((s) => `${esc(s.name)}: <strong class="num num-mask">${esc(C.formatCompact(s.amount, baseCurrency))}</strong>`)
          .join(' · ');
        detailEl.innerHTML = `
          <div>
            <strong><span style="color:${col}">●</span> ${esc(item.name)}</strong>
            — <strong class="num num-mask">${esc(C.format(item.amount, baseCurrency))}</strong>
            <span class="pill" style="margin-left:4px;">%${shareVal.toFixed(1)} · ${Number(item.count || 0)} işlem</span>
          </div>
          ${subsTxt ? `<div class="hint-text" style="margin-top:4px;">${subsTxt}</div>` : ''}
        `;
      });
    });
  }

  return { render };
})();
