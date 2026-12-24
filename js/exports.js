// Dışa Aktarma: CSV (Excel UTF-8), PDF (Türkçe pdfmake), iPhone Takvim (.ics) ve JSON Yedek
window.ExportService = (() => {
  function isIOSStandalonePWA() {
    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = Boolean(window.navigator.standalone) || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    return isIOS && isStandalone;
  }

  async function downloadBlob(blob, filename) {
    // iPhone Ana Ekran (Standalone PWA) modunda doğrudan Dosyalar / Paylaş menüsünü aç
    if (isIOSStandalonePWA() && typeof navigator.share === 'function' && typeof File === 'function') {
      try {
        const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: filename });
          return 'shared';
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
        // Paylaşım desteklenmiyorsa standart indirme yoluna düş
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 10000);
    return 'downloaded';
  }

  function cardNameMap() {
    const map = {};
    window.StorageService.getLocalCards().forEach((c) => {
      map[c.id] = c.last4 ? `${c.name} (*${c.last4})` : c.name;
    });
    return map;
  }

  function exportCSV(transactions, ym = null) {
    const filtered = (ym && ym !== 'ALL')
      ? window.AnalyticsService.filterByPeriod(transactions, ym)
      : (transactions || []).slice();
    const cards = cardNameMap();
    const M = window.TxMeta;
    const headers = ['Tarih', 'Tür', 'Başlık', 'Kategori', 'Alt Kategori', 'Tutar', 'Para Birimi', 'Ödeme Yöntemi', 'Kart', 'Durum', 'Taksit', 'Not'];
    // Excel / LibreOffice CSV Formül Enjeksiyonu (=, +, -, @, TAB, CR, LF ve baştaki boşluk sonrası) koruması
    const escape = (v, isNumeric = false) => {
      let s = String(v ?? '');
      if (!isNumeric && (/^\s*[=+\-@]/.test(s) || /^[\t\r\n]/.test(s))) {
        s = "'" + s;
      }
      return `"${s.replace(/"/g, '""')}"`;
    };

    const rows = filtered
      .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
      .map((t) => {
        let cleanNoteText = t.notes || '';
        if (M) {
          const meta = M.parse(t);
          const tagTxt = meta.tags && meta.tags.length ? meta.tags.map((tg) => `#${tg}`).join(' ') : '';
          cleanNoteText = [meta.cleanNotes, tagTxt].filter(Boolean).join(' ').trim();
        }
        const numAmt = Number(t.amount);
        const amtStr = Number.isFinite(numAmt) ? numAmt.toFixed(2).replace('.', ',') : '0,00';
        const cols = [
          [t.due_date || '', false],
          [t.type === 'income' ? 'Gelir' : 'Gider', false],
          [t.title || '', false],
          [t.category || '', false],
          [t.subcategory || '', false],
          [amtStr, true],
          [t.currency || 'TRY', false],
          [(window.PAYMENT_METHODS[t.payment_method] || {}).label || t.payment_method || '', false],
          [t.card_id ? (cards[t.card_id] || '') : '', false],
          [t.is_paid ? 'Ödendi' : 'Bekliyor', false],
          [t.installment_total > 1 ? `${t.installment_index}/${t.installment_total}` : '-', false],
          [cleanNoteText, false]
        ];
        return cols.map(([val, isNum]) => escape(val, isNum)).join(';');
      });

    const csv = '\uFEFF' + [headers.map((h) => escape(h, false)).join(';'), ...rows].join('\r\n');
    const name = (ym && ym !== 'ALL') ? `artieksi-rapor-${ym}.csv` : `artieksi-tum-kayitlar.csv`;
    return downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), name);
  }

  function exportPDF(transactions, ym, baseCurrency) {
    const isAll = ym === 'ALL';
    const settings = window.StorageService.getSettings ? window.StorageService.getSettings() : {};
    const excludeCard = Boolean(settings.excludeCardInAnalytics);
    const dateMode = settings.analyticsDateMode || 'spend';
    const sourceTxs = window.AnalyticsService.buildAnalyticsTransactions
      ? window.AnalyticsService.buildAnalyticsTransactions(transactions || [], dateMode)
      : (transactions || []);
    const sum = isAll
      ? window.AnalyticsService.summarizeAllTime(window.AnalyticsService.filterForAnalytics(sourceTxs, excludeCard), baseCurrency)
      : window.AnalyticsService.summarizeMonth(sourceTxs, ym, baseCurrency, excludeCard);
    const cats = window.AnalyticsService.getCategoryBreakdown(sourceTxs, ym, 'expense', baseCurrency, excludeCard);
    const grp = window.StorageService.getActiveGroup();
    const titleMonth = isAll ? 'Tüm Zamanlar' : window.AnalyticsService.getPeriodRange(ym).fullLabel;
    const fmt = (n, c) => window.CurrencyService.format(n, c || baseCurrency);
    const cards = cardNameMap();

    if (!window.pdfMake) {
      alert('PDF kütüphanesi henüz yüklenmedi (çevrimdışı olabilirsiniz). CSV veya yazdırma kullanabilirsiniz.');
      window.print();
      return;
    }

    const txBody = [
      [
        { text: 'Tarih', style: 'th' },
        { text: 'Açıklama', style: 'th' },
        { text: 'Kategori / Kart', style: 'th' },
        { text: 'Durum', style: 'th' },
        { text: 'Tutar', style: 'th', alignment: 'right' }
      ],
      ...sum.items.slice()
        .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
        .map((t) => [
          { text: t.due_date || '-', style: 'td' },
          { text: String(t.title || '-') + (t.installment_total > 1 ? ` (${t.installment_index}/${t.installment_total})` : ''), style: 'td' },
          { text: String(t.category || '-') + (t.subcategory ? ` / ${t.subcategory}` : '') + (t.card_id && cards[t.card_id] ? ` · ${cards[t.card_id]}` : ''), style: 'td' },
          { text: t.is_paid ? 'Ödendi' : 'Bekliyor', style: 'td', color: t.is_paid ? '#059669' : '#d97706' },
          { text: `${t.type === 'income' ? '+' : '-'}${fmt(t.amount, t.currency)}`, style: 'td', alignment: 'right', bold: true, color: t.type === 'income' ? '#059669' : '#dc2626' }
        ])
    ];

    const catBody = [
      [
        { text: 'Gider Kategorisi', style: 'th' },
        { text: 'İşlem', style: 'th', alignment: 'center' },
        { text: 'Pay (%)', style: 'th', alignment: 'right' },
        { text: 'Toplam', style: 'th', alignment: 'right' }
      ],
      ...cats.list.map((c) => [
        { text: c.name, style: 'td' },
        { text: String(c.count), style: 'td', alignment: 'center' },
        { text: `%${c.share.toFixed(1)}`, style: 'td', alignment: 'right' },
        { text: fmt(c.amount, baseCurrency), style: 'td', alignment: 'right', bold: true }
      ])
    ];

    const docDefinition = {
      pageSize: 'A4',
      pageMargins: [32, 36, 32, 36],
      content: [
        {
          columns: [
            { stack: [{ text: 'ARTIEKSİ — Bütçe Raporu', style: 'header' }, { text: `Grup: ${grp ? grp.name : 'Bütçem'}`, fontSize: 9.5, color: '#64748b' }] },
            { text: titleMonth, style: 'subHeader', alignment: 'right' }
          ],
          margin: [0, 0, 0, 14]
        },
        {
          table: {
            widths: ['*', '*', '*', '*'],
            body: [[
              { stack: [{ text: 'Toplam Gelir', style: 'kpiLabel' }, { text: fmt(sum.totalIncome), style: 'kpiVal', color: '#059669' }], fillColor: '#ecfdf5', margin: 8 },
              { stack: [{ text: 'Toplam Gider', style: 'kpiLabel' }, { text: fmt(sum.totalExpense), style: 'kpiVal', color: '#dc2626' }], fillColor: '#fef2f2', margin: 8 },
              { stack: [{ text: 'Ödenen Gider', style: 'kpiLabel' }, { text: fmt(sum.paidExpense), style: 'kpiVal', color: '#2563eb' }], fillColor: '#eff6ff', margin: 8 },
              { stack: [{ text: 'Kalan Net', style: 'kpiLabel' }, { text: fmt(sum.remainingIncome), style: 'kpiVal', color: sum.remainingIncome >= 0 ? '#059669' : '#dc2626' }], fillColor: '#f8fafc', margin: 8 }
            ]]
          },
          layout: 'noBorders',
          margin: [0, 0, 0, 18]
        },
        { text: 'Ödeme ve Gelir Listesi', style: 'sectionTitle', margin: [0, 0, 0, 6] },
        {
          table: { headerRows: 1, widths: [60, '*', 130, 48, 82], body: txBody },
          layout: 'lightHorizontalLines',
          margin: [0, 0, 0, 18]
        },
        ...(cats.list.length ? [
          { text: 'Kategori Dağılımı', style: 'sectionTitle', margin: [0, 0, 0, 6] },
          { table: { headerRows: 1, widths: ['*', 50, 60, 95], body: catBody }, layout: 'lightHorizontalLines' }
        ] : [])
      ],
      styles: {
        header: { fontSize: 16, bold: true, color: '#0f172a' },
        subHeader: { fontSize: 13, bold: true, color: '#059669' },
        sectionTitle: { fontSize: 11, bold: true, color: '#334155' },
        kpiLabel: { fontSize: 8, color: '#475569' },
        kpiVal: { fontSize: 11, bold: true, margin: [0, 3, 0, 0] },
        th: { fontSize: 9, bold: true, color: '#334155', fillColor: '#f1f5f9', margin: [0, 3, 0, 3] },
        td: { fontSize: 8.5, color: '#1e293b', margin: [0, 2, 0, 2] }
      }
    };

    const pdfFilename = `artieksi-rapor-${isAll ? 'tum-zamanlar' : ym}.pdf`;
    const pdfDoc = window.pdfMake.createPdf(docDefinition);
    if (typeof pdfDoc.getBlob === 'function') {
      pdfDoc.getBlob((blob) => downloadBlob(blob, pdfFilename));
    } else {
      pdfDoc.download(pdfFilename);
    }
  }

  function escapeIcsText(str) {
    return String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  function clampIcsDate(year, monthIndex, day) {
    const maxD = new Date(year, monthIndex + 1, 0).getDate();
    const safeD = Math.min(Math.max(1, day), maxD);
    return `${year}${String(monthIndex + 1).padStart(2, '0')}${String(safeD).padStart(2, '0')}`;
  }

  function nextIcsDay(ymd) {
    const y = parseInt(ymd.slice(0, 4), 10);
    const m = parseInt(ymd.slice(4, 6), 10) - 1;
    const d = parseInt(ymd.slice(6, 8), 10);
    const dt = new Date(y, m, d + 1);
    return `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}`;
  }

  function foldIcsLine(line) {
    // RFC 5545 §3.1: 75 oktetlik satır katlama
    const enc = new TextEncoder();
    if (enc.encode(line).length <= 75) return line;
    const chunks = [];
    let cur = '';
    let curBytes = 0;
    const limit = () => (chunks.length === 0 ? 75 : 74);
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (curBytes + b > limit() && cur.length > 0) {
        chunks.push(cur);
        cur = ch;
        curBytes = b;
      } else {
        cur += ch;
        curBytes += b;
      }
    }
    if (cur) chunks.push(cur);
    return chunks.join('\r\n ');
  }

  function exportICS(transactions) {
    const S = window.StorageService;
    const C = window.CurrencyService;
    const M = window.TxMeta;
    const EXT = window.ExtensionsService;
    const today = S.todayISO();
    const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

    const upcoming = (transactions || []).filter((t) => t.type === 'expense' && !t.is_paid && t.due_date >= today);
    const cards = S.getLocalCards ? S.getLocalCards() : [];
    const activeOverdrafts = (EXT && typeof EXT.getOverdraftAccounts === 'function')
      ? EXT.getOverdraftAccounts().filter((o) => Number(o.quantity) > 0.01)
      : [];

    if (!upcoming.length && !cards.length && !activeOverdrafts.length) {
      alert('Takvime aktarılacak yaklaşan ödeme, kredi kartı kesim/son ödeme günü veya aktif Ek Hesap bulunamadı.');
      return 0;
    }

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ArtiEksi PWA//TR',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:ArtıEksi Ödeme Hatırlatıcıları',
      'X-WR-TIMEZONE:Europe/Istanbul'
    ];

    let eventCount = 0;
    const pushAllDayEvent = (uid, ymd, summary, description, alarmDesc1Day, alarmDescSameDay) => {
      const ymdStr = String(ymd || '');
      if (!/^\d{8}$/.test(ymdStr)) return;
      const iy = Number(ymdStr.slice(0, 4));
      const im = Number(ymdStr.slice(4, 6));
      const iday = Number(ymdStr.slice(6, 8));
      const chk = new Date(iy, im - 1, iday);
      if (chk.getFullYear() !== iy || chk.getMonth() + 1 !== im || chk.getDate() !== iday) return;
      const safeUid = String(uid || '').replace(/[\r\n]/g, '').slice(0, 180);
      const endYmd = nextIcsDay(ymdStr);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${safeUid}`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;VALUE=DATE:${ymd}`,
        `DTEND;VALUE=DATE:${endYmd}`,
        `SUMMARY:${escapeIcsText(summary)}`,
        `DESCRIPTION:${escapeIcsText(description)}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT15H',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcsText(alarmDesc1Day)}`,
        'END:VALARM',
        'BEGIN:VALARM',
        'TRIGGER:PT9H',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcsText(alarmDescSameDay)}`,
        'END:VALARM',
        'END:VEVENT'
      );
      eventCount++;
    };

    // 1) Yaklaşan Ödenmemiş Giderler ve Ekstre Borçları
    upcoming.forEach((t) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(t.due_date || ''))) return;
      const ymd = t.due_date.replace(/-/g, '');
      const meta = M ? M.parse(t) : { isPendingAmount: false, remainingAmount: t.amount, isPartiallyPaid: false };
      const remAmt = meta.isPartiallyPaid ? meta.remainingAmount : t.amount;
      const amountTxt = (!t.is_paid && meta.isPendingAmount && Number(remAmt) <= 1)
        ? 'Tutar Bekleniyor'
        : C.format(remAmt, t.currency);
      const summary = `Ödeme: ${t.title} (${amountTxt})`;
      const desc = `Kategori: ${t.category}${t.subcategory ? ' / ' + t.subcategory : ''}\nTutar: ${amountTxt}`;
      pushAllDayEvent(
        `tx-${t.id}@artieksi.app`,
        ymd,
        summary,
        desc,
        `Yarın ödeme günü: ${summary}`,
        `Bugün son ödeme günü: ${summary}`
      );
    });

    // 2) Kredi Kartları: Önümüzdeki 6 ay için Hesap Kesim ve Son Ödeme Günleri
    const [ty, tm] = today.split('-').map(Number);
    const todayYmd = today.replace(/-/g, '');
    cards.forEach((c) => {
      const dueDay = Math.min(31, Math.max(1, parseInt(c.due_day || 25, 10)));
      const cutoffDay = Math.min(31, Math.max(1, parseInt(c.cutoff_day || 15, 10)));
      const last4Str = c.last4 ? ` (*${c.last4})` : '';

      for (let mOff = 0; mOff < 6; mOff++) {
        const dt = new Date(ty, (tm - 1) + mOff, 1);
        const y = dt.getFullYear();
        const mi = dt.getMonth();

        const dueYmd = clampIcsDate(y, mi, dueDay);
        if (dueYmd >= todayYmd) {
          const sumDue = `💳 ${c.name}${last4Str} Son Ödeme Günü`;
          pushAllDayEvent(
            `card-due-${c.id}-${dueYmd}@artieksi.app`,
            dueYmd,
            sumDue,
            `${c.name}${last4Str} kredi kartı son ödeme günü (Her ayın ${dueDay}'i).`,
            `Yarın kart son ödeme günü: ${sumDue}`,
            `Bugün kart son ödeme günü: ${sumDue}`
          );
        }

        const cutYmd = clampIcsDate(y, mi, cutoffDay);
        if (cutYmd >= todayYmd) {
          const sumCut = `✂️ ${c.name}${last4Str} Hesap Kesim Günü`;
          pushAllDayEvent(
            `card-cut-${c.id}-${cutYmd}@artieksi.app`,
            cutYmd,
            sumCut,
            `${c.name}${last4Str} kredi kartı hesap kesim günü (Her ayın ${cutoffDay}'i).`,
            `Yarın hesap kesim günü: ${sumCut}`,
            `Bugün hesap kesim günü: ${sumCut}`
          );
        }
      }
    });

    // 3) Aktif Ek Hesap / Avans (KMH): Önümüzdeki 3 ay için Faiz Kesim Günü Hatırlatıcısı
    activeOverdrafts.forEach((od) => {
      const bDay = Math.min(31, Math.max(1, parseInt(od.billing_day || 30, 10)));
      const stats = EXT.computeOverdraftStats(od);
      const cur = od.currency || C.getBaseCurrency();
      const debtStr = C.format(stats.used, cur);
      const estStr = C.format(stats.monthlyCost, cur);

      for (let mOff = 0; mOff < 3; mOff++) {
        const dt = new Date(ty, (tm - 1) + mOff, 1);
        const odYmd = clampIcsDate(dt.getFullYear(), dt.getMonth(), bDay);
        if (odYmd >= todayYmd) {
          const sumOd = `🔻 ${od.name} Ek Hesap Faiz Kesimi`;
          pushAllDayEvent(
            `od-bill-${od.id}-${odYmd}@artieksi.app`,
            odYmd,
            sumOd,
            `${od.name} eksi bakiye: -${debtStr}\nTahmini 30 günlük faiz (KKDF+BSMV dahil): ≈ ${estStr}`,
            `Yarın Ek Hesap faiz kesimi: ${sumOd}`,
            `Bugün Ek Hesap faiz kesimi: ${sumOd}`
          );
        }
      }
    });

    if (!eventCount) return 0;
    lines.push('END:VCALENDAR');
    const icsPayload = lines.map(foldIcsLine).join('\r\n') + '\r\n';
    downloadBlob(new Blob([icsPayload], { type: 'text/calendar;charset=utf-8;' }), `artieksi-hatirlaticilar-${today}.ics`).catch(() => {});
    return eventCount;
  }

  async function exportJSON() {
    const grp = window.StorageService.getActiveGroup();
    const fc = window.FinanceCoach;
    const ext = window.ExtensionsService;
    const roadmapVal = fc
      ? (typeof fc.getRoadmapState === 'function'
          ? fc.getRoadmapState()
          : (typeof fc.getRawState === 'function' ? (fc.getRawState().roadmap_state || {}) : {}))
      : {};

    const backup = {
      app: 'ArtiEksiPWA',
      version: 3,
      exportedAt: new Date().toISOString(),
      groupName: grp ? grp.name : 'Bütçem',
      transactions: window.StorageService.getLocalTransactions(),
      cards: window.StorageService.getLocalCards(),
      goals: window.StorageService.getLocalGoals(),
      customCategories: typeof window.StorageService.getCustomCategories === 'function' ? window.StorageService.getCustomCategories() : [],
      financeTestHistory: fc && typeof fc.getTestHistory === 'function' ? fc.getTestHistory() : [],
      roadmapState: roadmapVal,
      assets: ext && typeof ext.getAssets === 'function' ? ext.getAssets() : [],
      categoryLimits: ext && typeof ext.getCategoryLimits === 'function' ? ext.getCategoryLimits() : {},
      netWorthHistory: ext && typeof ext.getNetWorthHistory === 'function' ? ext.getNetWorthHistory() : [],
      merchantRules: ext && typeof ext.getMerchantRules === 'function' ? ext.getMerchantRules() : {},
      settings: window.StorageService.getSettings(),
      categoryOverrides: typeof window.StorageService.getCategoryOverrides === 'function' ? window.StorageService.getCategoryOverrides() : {},
      savingsHistory: typeof window.StorageService.getSavingsHistory === 'function' ? window.StorageService.getSavingsHistory() : [],
      rates: window.CurrencyService.getRates(),
      baseCurrency: window.CurrencyService.getBaseCurrency()
    };
    const jsonStr = JSON.stringify(backup, null, 2);
    return await downloadBlob(new Blob([jsonStr], { type: 'application/json;charset=utf-8' }), `artieksi-yedek-${window.StorageService.todayISO()}.json`);
  }

  function importJSON(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.transactions)) {
            throw new Error('Geçersiz yedek dosyası (transactions listesi bulunamadı).');
          }
          const res = await window.StorageService.importActiveGroupData({
            transactions: parsed.transactions,
            cards: Array.isArray(parsed.cards) ? parsed.cards : [],
            goals: Array.isArray(parsed.goals) ? parsed.goals : [],
            customCategories: Array.isArray(parsed.customCategories) ? parsed.customCategories : []
          });
          if (parsed.rates && typeof parsed.rates === 'object' && window.CurrencyService && typeof window.CurrencyService.setManualRate === 'function') {
            Object.entries(parsed.rates).forEach(([code, val]) => {
              if (code !== 'TRY' && Number.isFinite(Number(val)) && Number(val) > 0) {
                window.CurrencyService.setManualRate(code, val);
              }
            });
          }
          if (window.FinanceCoach && (Array.isArray(parsed.financeTestHistory) || parsed.roadmapState)) {
            const nowIso = new Date().toISOString();
            const cs = window.StorageService.getCloudState();
            const safeTestHist = Array.isArray(parsed.financeTestHistory)
              ? parsed.financeTestHistory
                  .filter((x) => x && typeof x === 'object' && Number.isFinite(Number(x.totalScore)))
                  .map((x) => {
                    const ms = Number(x.maxScore);
                    return {
                      ...x,
                      totalScore: Math.max(0, Number(x.totalScore)),
                      maxScore: (Number.isFinite(ms) && ms > 0) ? ms : 1600
                    };
                  })
              : window.FinanceCoach.getTestHistory();
            window.FinanceCoach.setRawState(
              safeTestHist,
              (parsed.roadmapState && typeof parsed.roadmapState === 'object' && !Array.isArray(parsed.roadmapState))
                ? parsed.roadmapState
                : (typeof window.FinanceCoach.getRoadmapState === 'function' ? window.FinanceCoach.getRoadmapState() : (window.FinanceCoach.getRawState().roadmap_state || {})),
              nowIso,
              cs && cs.user ? cs.user.id : null
            );
            await window.StorageService.pushCoachToCloud(window.FinanceCoach.getRawState());
          }
          if (parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)) {
            window.StorageService.saveSettings({ ...parsed.settings, updatedAt: new Date().toISOString() });
          }
          if (parsed.baseCurrency && typeof window.StorageService.updateGroupBaseCurrency === 'function') {
            await window.StorageService.updateGroupBaseCurrency(parsed.baseCurrency);
          }
          if (parsed.categoryOverrides && typeof parsed.categoryOverrides === 'object' && !Array.isArray(parsed.categoryOverrides) && typeof window.StorageService.applyCloudCategoryOverrides === 'function') {
            window.StorageService.applyCloudCategoryOverrides(parsed.categoryOverrides);
          }
          if (Array.isArray(parsed.savingsHistory) && typeof window.StorageService.applyCloudSavingsHistory === 'function') {
            const safeSavingsHist = parsed.savingsHistory
              .filter((x) => x && typeof x === 'object')
              .map((x) => ({
                id: String(x.id || window.StorageService.uuid()).replace(/[^a-zA-Z0-9_-]/g, ''),
                savedAt: String(x.savedAt || new Date().toISOString()).slice(0, 40),
                title: String(x.title || 'Birikim Hesabı').slice(0, 120),
                target_amount: Math.max(0, Number(x.target_amount) || 0),
                current_amount: Math.max(0, Number(x.current_amount) || 0),
                monthly_contribution: Math.max(0, Number(x.monthly_contribution) || 0),
                annual_inflation: Number.isFinite(Number(x.annual_inflation)) ? Number(x.annual_inflation) : 0,
                annual_return: Number.isFinite(Number(x.annual_return)) ? Number(x.annual_return) : 0,
                currency: String(x.currency || 'TRY').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'TRY',
                targetDateText: String(x.targetDateText || '').slice(0, 60)
              }))
              .slice(0, 15);
            window.StorageService.applyCloudSavingsHistory(safeSavingsHist);
          }
          if (window.ExtensionsService && parsed.merchantRules && typeof parsed.merchantRules === 'object' && !Array.isArray(parsed.merchantRules)) {
            if (typeof window.ExtensionsService.setMerchantRules === 'function' && typeof window.ExtensionsService.getMerchantRules === 'function') {
              window.ExtensionsService.setMerchantRules({ ...window.ExtensionsService.getMerchantRules(), ...parsed.merchantRules });
            }
          }
          if (typeof window.StorageService.pushUserSettingsToCloud === 'function') {
            await window.StorageService.pushUserSettingsToCloud();
          }
          if (window.ExtensionsService && (Array.isArray(parsed.assets) || parsed.categoryLimits || Array.isArray(parsed.netWorthHistory))) {
            const gid = window.StorageService.getActiveGroupId();
            const normAssets = Array.isArray(parsed.assets)
              ? parsed.assets.filter((a) => a && typeof a === 'object').map((a) => ({ ...a, group_id: gid }))
              : window.ExtensionsService.getAssets(gid);
            const normLimits = (parsed.categoryLimits && typeof parsed.categoryLimits === 'object' && !Array.isArray(parsed.categoryLimits))
              ? parsed.categoryLimits
              : window.ExtensionsService.getCategoryLimits(gid);
            window.ExtensionsService.setGroupRawState(gid, {
              assets: normAssets,
              category_limits: normLimits,
              net_worth_history: Array.isArray(parsed.netWorthHistory) ? parsed.netWorthHistory : window.ExtensionsService.getNetWorthHistory(gid),
              updated_at: new Date().toISOString()
            });
            await window.StorageService.pushExtensionsToCloud(gid, window.ExtensionsService.getGroupRawState(gid));
          }
          resolve(res);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('Dosya okunamadı'));
      reader.readAsText(file);
    });
  }

  return { exportCSV, exportPDF, exportICS, exportJSON, importJSON };
})();
