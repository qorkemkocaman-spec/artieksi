// Gerçek Responsive SVG Sankey Nakit Akış Diyagramı (Gelirler -> Havuz -> Giderler & Birikim)
window.SankeyRenderer = (() => {
  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function render(container, data, baseCurrency) {
    if (!container) return;
    if (!data || data.totalFlow <= 0 || (!data.sources.length && !data.targets.length)) {
      container.innerHTML = `<div class="empty-state" style="padding:18px;">Sankey akış diyagramı için bu ayda gelir veya gider kaydı bulunmalı.</div>`;
      return;
    }

    const C = window.CurrencyService;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textMain = isDark ? '#f8fafc' : '#0f172a';
    const textSub = isDark ? '#94a3b8' : '#64748b';
    const hubColor = isDark ? '#334155' : '#0f172a';

    const W = 680;
    const rowCount = Math.max(data.sources.length, data.targets.length, 3);
    const H = Math.max(245, rowCount * 42 + 44);
    const padTop = 20;
    const padBot = 20;
    const usableH = H - padTop - padBot;

    const colW = 14;
    const xLeft = 142;
    const xMid = 333;
    const xRight = 524;

    const gapLeft = Math.min(14, Math.max(6, Math.floor(60 / Math.max(1, data.sources.length))));
    const gapRight = Math.min(12, Math.max(5, Math.floor(60 / Math.max(1, data.targets.length))));

    const totalSrcVal = data.sources.reduce((a, s) => a + s.value, 0) || 1;
    const totalTgtVal = data.targets.reduce((a, t) => a + t.value, 0) || 1;

    const availSrcH = usableH - gapLeft * Math.max(0, data.sources.length - 1);
    const availTgtH = usableH - gapRight * Math.max(0, data.targets.length - 1);

    // Sol düğümleri konumlandır
    let yCursor = padTop;
    const srcNodes = data.sources.map((s) => {
      const h = Math.max(14, (s.value / totalSrcVal) * availSrcH);
      const node = { ...s, x: xLeft, y: yCursor, h };
      yCursor += h + gapLeft;
      return node;
    });
    const srcBlockH = yCursor - gapLeft - padTop;

    // Sağ düğümleri konumlandır
    yCursor = padTop;
    const tgtNodes = data.targets.map((t) => {
      const h = Math.max(14, (t.value / totalTgtVal) * availTgtH);
      const node = { ...t, x: xRight, y: yCursor, h };
      yCursor += h + gapRight;
      return node;
    });
    const tgtBlockH = yCursor - gapRight - padTop;

    const finalH = Math.max(H, padTop + Math.max(srcBlockH, tgtBlockH) + padBot);
    const hubH = Math.max(80, Math.min(srcBlockH, tgtBlockH) * 0.85);
    const hubY = padTop + (Math.max(srcBlockH, tgtBlockH) - hubH) / 2;

    const defs = [];
    const ribbons = [];
    const nodesSvg = [];

    // Sol -> Merkez şeritler
    let midInY = hubY;
    srcNodes.forEach((s, idx) => {
      const segH = (s.value / totalSrcVal) * hubH;
      const x0 = s.x + colW;
      const x1 = xMid;
      const cx = (x0 + x1) / 2;
      const d = [
        `M ${x0} ${s.y}`,
        `C ${cx} ${s.y}, ${cx} ${midInY}, ${x1} ${midInY}`,
        `L ${x1} ${midInY + segH}`,
        `C ${cx} ${midInY + segH}, ${cx} ${s.y + s.h}, ${x0} ${s.y + s.h}`,
        'Z'
      ].join(' ');
      defs.push(`<linearGradient id="sgL_${idx}" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="${s.color}" stop-opacity="0.52"/><stop offset="100%" stop-color="${s.color}" stop-opacity="0.22"/></linearGradient>`);
      ribbons.push(`<path d="${d}" fill="url(#sgL_${idx})"><title>${esc(s.name)}: ${esc(C.format(s.value, baseCurrency))}</title></path>`);
      midInY += segH;

      const midY = s.y + s.h / 2;
      const pct = ((s.value / data.totalFlow) * 100).toFixed(0);
      nodesSvg.push(`
        <rect x="${s.x}" y="${s.y}" width="${colW}" height="${s.h}" rx="4" fill="${s.color}"/>
        <text x="${s.x - 8}" y="${midY - 3}" text-anchor="end" fill="${textMain}" font-size="11.5" font-weight="700">${esc(s.name.slice(0, 17))}</text>
        <text x="${s.x - 8}" y="${midY + 11}" text-anchor="end" fill="${textSub}" font-size="10.5" font-weight="600">${esc(C.formatCompact(s.value, baseCurrency))} (%${pct})</text>
      `);
    });

    // Merkez -> Sağ şeritler
    let midOutY = hubY;
    tgtNodes.forEach((t, idx) => {
      const segH = (t.value / totalTgtVal) * hubH;
      const x0 = xMid + colW;
      const x1 = t.x;
      const cx = (x0 + x1) / 2;
      const d = [
        `M ${x0} ${midOutY}`,
        `C ${cx} ${midOutY}, ${cx} ${t.y}, ${x1} ${t.y}`,
        `L ${x1} ${t.y + t.h}`,
        `C ${cx} ${t.y + t.h}, ${cx} ${midOutY + segH}, ${x0} ${midOutY + segH}`,
        'Z'
      ].join(' ');
      defs.push(`<linearGradient id="sgR_${idx}" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="${t.color}" stop-opacity="0.24"/><stop offset="100%" stop-color="${t.color}" stop-opacity="0.54"/></linearGradient>`);
      ribbons.push(`<path d="${d}" fill="url(#sgR_${idx})"><title>${esc(t.name)}: ${esc(C.format(t.value, baseCurrency))}</title></path>`);
      midOutY += segH;

      const midY = t.y + t.h / 2;
      const pct = ((t.value / data.totalFlow) * 100).toFixed(0);
      nodesSvg.push(`
        <rect x="${t.x}" y="${t.y}" width="${colW}" height="${t.h}" rx="4" fill="${t.color}"/>
        <text x="${t.x + colW + 8}" y="${midY - 3}" text-anchor="start" fill="${textMain}" font-size="11.5" font-weight="700">${esc(t.name.slice(0, 17))}</text>
        <text x="${t.x + colW + 8}" y="${midY + 11}" text-anchor="start" fill="${textSub}" font-size="10.5" font-weight="600">${esc(C.formatCompact(t.value, baseCurrency))} (%${pct})</text>
      `);
    });

    // Merkez Havuz Düğümü
    nodesSvg.push(`
      <rect x="${xMid}" y="${hubY}" width="${colW}" height="${hubH}" rx="5" fill="${hubColor}"/>
      <text x="${xMid + colW / 2}" y="${hubY - 7}" text-anchor="middle" fill="${textMain}" font-size="11" font-weight="800">Bütçe Akışı</text>
    `);

    const savingRate = data.totalIncome > 0 ? Math.max(0, (data.net / data.totalIncome) * 100).toFixed(1) : '0.0';

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; font-size:12px; margin-bottom:8px;">
        <span>Toplam Gelir: <strong class="num" style="color:var(--primary)">${C.format(data.totalIncome, baseCurrency)}</strong></span>
        <span>Toplam Gider: <strong class="num" style="color:var(--danger)">${C.format(data.totalExpense, baseCurrency)}</strong></span>
        <span>Tasarruf: <strong class="num" style="color:${data.net >= 0 ? 'var(--primary)' : 'var(--danger)'}">%${savingRate}</strong></span>
      </div>
      <div style="width:100%; overflow-x:auto;">
        <svg viewBox="0 0 ${W} ${finalH}" style="width:100%; min-width:340px; height:auto; display:block;" role="img" aria-label="Sankey Nakit Akışı Diyagramı">
          <defs>${defs.join('')}</defs>
          ${ribbons.join('')}
          ${nodesSvg.join('')}
        </svg>
      </div>
    `;
  }

  return { render };
})();
