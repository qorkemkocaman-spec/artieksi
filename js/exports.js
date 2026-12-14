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
      : transactions;
    const cards = cardNameMap();
    const headers = ['Tarih', 'Tür', 'Başlık', 'Kategori', 'Alt Kategori', 'Tutar', 'Para Birimi', 'Ödeme Yöntemi', 'Kart', 'Durum', 'Taksit', 'Not'];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

    const rows = filtered
      .sort((a, b) => a.due_date.localeCompare(b.due_date))
      .map((t) => [
        t.due_date,
        t.type === 'income' ? 'Gelir' : 'Gider',
        t.title,
        t.category,
        t.subcategory || '',
        String(t.amount).replace('.', ','),
        t.currency,
        (window.PAYMENT_METHODS[t.payment_method] || {}).label || t.payment_method,
        t.card_id ? (cards[t.card_id] || '') : '',
        t.is_paid ? 'Ödendi' : 'Bekliyor',
        t.installment_total > 1 ? `${t.installment_index}/${t.installment_total}` : '-',
        t.notes || ''
      ].map(escape).join(';'));

    const csv = '\uFEFF' + [headers.map(escape).join(';'), ...rows].join('\r\n');
    const name = (ym && ym !== 'ALL') ? `artieksi-rapor-${ym}.csv` : `artieksi-tum-kayitlar.csv`;
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), name);
  }

  function exportPDF(transactions, ym, baseCurrency) {
    const isAll = ym === 'ALL';
    const sum = isAll
      ? window.AnalyticsService.summarizeAllTime(transactions, baseCurrency)
      : window.AnalyticsService.summarizeMonth(transactions, ym, baseCurrency);
    const cats = window.AnalyticsService.getCategoryBreakdown(transactions, ym, 'expense', baseCurrency);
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
      ...sum.items
        .sort((a, b) => a.due_date.localeCompare(b.due_date))
        .map((t) => [
          { text: t.due_date, style: 'td' },
          { text: t.title + (t.installment_total > 1 ? ` (${t.installment_index}/${t.installment_total})` : ''), style: 'td' },
          { text: t.category + (t.subcategory ? ` / ${t.subcategory}` : '') + (t.card_id && cards[t.card_id] ? ` · ${cards[t.card_id]}` : ''), style: 'td' },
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

    window.pdfMake.createPdf(docDefinition).download(`artieksi-rapor-${isAll ? 'tum-zamanlar' : ym}.pdf`);
  }

  function exportICS(transactions) {
    const today = window.StorageService.todayISO();
    const upcoming = transactions.filter((t) => t.type === 'expense' && !t.is_paid && t.due_date >= today);
    if (!upcoming.length) {
      alert('Takvime aktarılacak yaklaşan ödenmemiş gider bulunamadı.');
      return;
    }

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ArtiEksi PWA//TR',
      'CALSCALE:GREGORIAN',
      'X-WR-CALNAME:ArtıEksi Hatırlatıcıları'
    ];

    upcoming.forEach((t) => {
      const ymd = t.due_date.replace(/-/g, '');
      const amountTxt = window.CurrencyService.format(t.amount, t.currency);
      const summary = `Ödeme: ${t.title} (${amountTxt})`;
      const desc = `Kategori: ${t.category}${t.subcategory ? ' / ' + t.subcategory : ''}\\nTutar: ${amountTxt}`;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${t.id}@artieksi.app`,
        `DTSTART;VALUE=DATE:${ymd}`,
        `DTEND;VALUE=DATE:${ymd}`,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${desc}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT15H',
        'ACTION:DISPLAY',
        `DESCRIPTION:Yarın ödeme günü: ${summary}`,
        'END:VALARM',
        'BEGIN:VALARM',
        'TRIGGER:PT9H',
        'ACTION:DISPLAY',
        `DESCRIPTION:Bugün son ödeme günü: ${summary}`,
        'END:VALARM',
        'END:VEVENT'
      );
    });

    lines.push('END:VCALENDAR');
    downloadBlob(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8;' }), 'artieksi-hatirlaticilar.ics');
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
          if (!Array.isArray(parsed.transactions)) throw new Error('Geçersiz yedek dosyası (transactions listesi bulunamadı).');
          const res = await window.StorageService.importActiveGroupData({
            transactions: parsed.transactions,
            cards: Array.isArray(parsed.cards) ? parsed.cards : [],
            goals: Array.isArray(parsed.goals) ? parsed.goals : []
          });
          if (window.FinanceCoach && (Array.isArray(parsed.financeTestHistory) || parsed.roadmapState)) {
            const nowIso = new Date().toISOString();
            const cs = window.StorageService.getCloudState();
            window.FinanceCoach.setRawState(
              Array.isArray(parsed.financeTestHistory) ? parsed.financeTestHistory : window.FinanceCoach.getTestHistory(),
              parsed.roadmapState || (typeof window.FinanceCoach.getRoadmapState === 'function' ? window.FinanceCoach.getRoadmapState() : (window.FinanceCoach.getRawState().roadmap_state || {})),
              nowIso,
              cs && cs.user ? cs.user.id : null
            );
            await window.StorageService.pushCoachToCloud(window.FinanceCoach.getRawState());
          }
          if (parsed.settings && typeof parsed.settings === 'object') {
            window.StorageService.saveSettings(parsed.settings);
          }
          if (parsed.baseCurrency && typeof window.StorageService.updateGroupBaseCurrency === 'function') {
            await window.StorageService.updateGroupBaseCurrency(parsed.baseCurrency);
          }
          if (parsed.categoryOverrides && typeof parsed.categoryOverrides === 'object' && typeof window.StorageService.applyCloudCategoryOverrides === 'function') {
            window.StorageService.applyCloudCategoryOverrides(parsed.categoryOverrides);
          }
          if (Array.isArray(parsed.savingsHistory) && typeof window.StorageService.applyCloudSavingsHistory === 'function') {
            window.StorageService.applyCloudSavingsHistory(parsed.savingsHistory);
          }
          if (window.ExtensionsService && parsed.merchantRules && typeof parsed.merchantRules === 'object') {
            if (typeof window.ExtensionsService.setMerchantRules === 'function' && typeof window.ExtensionsService.getMerchantRules === 'function') {
              window.ExtensionsService.setMerchantRules({ ...window.ExtensionsService.getMerchantRules(), ...parsed.merchantRules });
            }
          }
          if (typeof window.StorageService.pushUserSettingsToCloud === 'function') {
            await window.StorageService.pushUserSettingsToCloud();
          }
          if (window.ExtensionsService && (Array.isArray(parsed.assets) || parsed.categoryLimits || Array.isArray(parsed.netWorthHistory))) {
            const gid = window.StorageService.getActiveGroupId();
            window.ExtensionsService.setGroupRawState(gid, {
              assets: Array.isArray(parsed.assets) ? parsed.assets : window.ExtensionsService.getAssets(gid),
              category_limits: parsed.categoryLimits || window.ExtensionsService.getCategoryLimits(gid),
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
