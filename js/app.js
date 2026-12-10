// ArtıEksi PWA v2.0 — Ana Uygulama Denetleyicisi
(() => {
  const S = window.StorageService;
  const C = window.CurrencyService;
  const A = window.AnalyticsService;
  const SK = window.SankeyRenderer;
  const TM = window.TreemapRenderer;
  const FC = window.FinanceCoach;
  const E = window.ExportService;

  const now = new Date();
  let currentYm = A.getCurrentPeriodYm();
  let selectedDay = S.todayISO();
  let activeView = 'home';
  let homeSubTab = 'tx'; // 'tx' | 'cards'
  let txScope = 'month'; // 'month' | 'all'
  let activeFilter = 'all';
  let searchQuery = '';
  let currencySearchQuery = '';
  let modalTxType = 'expense';
  let authMode = 'login';
  let projectionMonths = 12;
  let freedomTab = 'periods';
  let savingsSubTab = 'planner';
  let catMgrType = 'expense';
  let collapsedGroups = { unpaid: false, paid: false };
  let quizStep = 0;
  let quizAnswers = {};

  let chart12Instance = null;
  let chartCatInstance = null;
  let goalCharts = {};

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2700);
  }


  function showAuthMsg(text, kind = 'error') {
    const box = $('authMsgBox');
    if (!text) {
      box.className = 'auth-msg';
      box.textContent = '';
      return;
    }
    box.className = `auth-msg ${kind}`;
    box.textContent = text;
  }

  function updateAuthVisibility() {
    const cs = S.getCloudState();
    const inRecovery = S.isRecoveryMode();
    const loggedIn = !inRecovery && Boolean(cs.connected && cs.user && cs.group);
    const splashEl = $('bootSplash');

    // Henüz oturum kontrolü bitmediyse ve önbellekte kayıtlı oturum yoksa giriş ekranını parlatma
    if (!loggedIn && !inRecovery && !S.isAuthChecked()) {
      if (splashEl) splashEl.classList.remove('app-hidden');
      $('authScreen').classList.add('app-hidden');
      $('appTopBar').classList.add('app-hidden');
      $('appMainShell').classList.add('app-hidden');
      $('appBottomNav').classList.add('app-hidden');
      return;
    }

    if (splashEl) splashEl.classList.add('app-hidden');
    $('authScreen').classList.toggle('app-hidden', loggedIn);
    $('appTopBar').classList.toggle('app-hidden', !loggedIn);
    $('appMainShell').classList.toggle('app-hidden', !loggedIn);
    $('appBottomNav').classList.toggle('app-hidden', !loggedIn);

    if (inRecovery && authMode !== 'recovery') {
      setAuthMode('recovery');
    } else if (!loggedIn) {
      const cfg = S.getSupabaseConfig();
      if (!cfg.url || !cfg.anonKey) {
        showAuthMsg('Kurulum eksik: js/config.js dosyasındaki SUPABASE_ANON_KEY alanına proje anahtarınızı yapıştırıp yayınlayın.', 'error');
      }
    }
  }

  function setAuthMode(mode) {
    authMode = mode;
    const isLogin = mode === 'login';
    const isSignup = mode === 'signup';
    const isReset = mode === 'reset';
    const isRecovery = mode === 'recovery';

    $('authModeControl').style.display = (isLogin || isSignup) ? 'grid' : 'none';
    document.querySelectorAll('#authModeControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.authmode === mode);
    });

    $('authNameGroup').style.display = isSignup ? 'block' : 'none';
    $('authEmailGroup').style.display = isRecovery ? 'none' : 'block';
    $('authInputEmail').required = !isRecovery;

    $('authPassGroup').style.display = isReset ? 'none' : 'block';
    $('authInputPass').required = !isReset;
    $('lblAuthPass').textContent = isRecovery ? 'Yeni Şifre' : 'Şifre';
    $('btnForgotPassword').style.display = isLogin ? 'inline-block' : 'none';
    $('authInputPass').setAttribute('autocomplete', (isSignup || isRecovery) ? 'new-password' : 'current-password');

    $('authPassConfirmGroup').style.display = isRecovery ? 'block' : 'none';
    $('authRememberGroup').style.display = (isLogin || isSignup) ? 'flex' : 'none';
    $('authInputPassConfirm').required = isRecovery;

    $('btnBackToLogin').style.display = (isReset || isRecovery) ? 'block' : 'none';

    if (isLogin) {
      $('authSubtitle').textContent = 'Gelir, Gider, Kart Ekstresi & Ortak Bütçe';
      $('btnAuthSubmit').textContent = 'Giriş Yap';
    } else if (isSignup) {
      $('authSubtitle').textContent = 'Yeni Hesap Oluştur';
      $('btnAuthSubmit').textContent = 'Hesap Oluştur';
    } else if (isReset) {
      $('authSubtitle').textContent = 'E-posta adresinize şifre sıfırlama bağlantısı gönderelim';
      $('btnAuthSubmit').textContent = 'Sıfırlama Bağlantısı Gönder';
    } else if (isRecovery) {
      $('authSubtitle').textContent = 'Hesabınız için yeni bir şifre belirleyin';
      $('btnAuthSubmit').textContent = 'Yeni Şifreyi Kaydet';
    }
    showAuthMsg('');
  }

  function applyTheme(mode) {
    let target = mode;
    if (mode === 'system') {
      target = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', target);
  }


  function applyAccentColor(hex) {
    if (!hex) return;
    document.documentElement.style.setProperty('--primary', hex);
  }

  function applyCompactLayout(enabled) {
    document.body.classList.toggle('compact-mode', Boolean(enabled));
  }

  function applyPrivacyMode(enabled) {
    document.body.classList.toggle('privacy-masked', Boolean(enabled));
    const btn = $('btnTogglePrivacy');
    if (btn) btn.textContent = enabled ? '🙈' : '👁️';
  }

  function registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW kayıt hatası:', err));
    }
  }


  function populateAllCurrencySelects() {
    const base = C.getBaseCurrency();
    // Hızlı üst seçici (kompakt)
    const quickSel = $('selQuickCurrency');
    quickSel.innerHTML = Object.entries(window.CURRENCY_META)
      .map(([code, m]) => `<option value="${code}" style="color:#000">${m.flag} ${code}</option>`)
      .join('');
    quickSel.value = base;

    const fullHtml = C.buildOptionsHtml(base);
    ['txCurrency', 'cardCurrency', 'goalCurrency', 'selNewGroupCurrency', 'selSettingsBaseCurrency'].forEach((id) => {
      const el = $(id);
      if (el) {
        const prev = el.value;
        el.innerHTML = fullHtml;
        if (prev && window.CURRENCY_META[prev]) el.value = prev;
        else el.value = base;
      }
    });
  }

  // ==================== GENEL RENDER ====================
  function renderAll() {
    updateAuthVisibility();
    if (S.isRecoveryMode() || !S.getCloudState().connected) return;
    const activeGrp = S.getActiveGroup();
    $('lblActiveGroupName').textContent = `${activeGrp.name} ▾`;
    const pRange = A.getPeriodRange(currentYm);
    $('lblCurrentMonth').textContent = pRange.shortLabel;
    $('lblCurrentMonth').title = `${pRange.fullLabel} (Güncel döneme dönmek için tıkla)`;
    $('selQuickCurrency').value = C.getBaseCurrency();
    renderSyncStatus();

    if (activeView === 'home') renderHome();
    else if (activeView === 'calendar') renderCalendar();
    else if (activeView === 'analytics') renderAnalytics();
    else if (activeView === 'savings') renderSavings();
    else if (activeView === 'settings') renderSettings();
  }

  function renderSyncStatus() {
    const cs = S.getCloudState();
    const badge = $('btnSyncBadge');
    const lbl = $('lblSyncStatus');
    const pill = $('settingsCloudPill');
    if (cs.connected && cs.group && cs.offlineCached) {
      badge.classList.remove('online');
      lbl.textContent = 'Çevrimdışı';
      pill.textContent = 'Çevrimdışı Önbellek';
      pill.className = 'pill pill-warning';
    } else if (cs.connected && cs.group) {
      badge.classList.add('online');
      lbl.textContent = cs.members.length > 1 ? `Ortak (${cs.members.length})` : 'Bulut';
      pill.textContent = 'Bulut Bağlı • Canlı';
      pill.className = 'pill pill-primary';
    } else {
      badge.classList.remove('online');
      lbl.textContent = 'Yerel';
      pill.textContent = 'Yerel Mod';
      pill.className = 'pill';
    }
  }

  // ==================== 1. ÖZET & KARTLAR ====================
  async function handleClearSampleData() {
    const info = S.hasSampleData();
    if (!info.hasAny) {
      showToast('Temizlenecek örnek veri bulunamadı.');
      return;
    }
    if (!confirm(`Yalnızca örnek veriler (${info.txCount} işlem, ${info.cardCount} kart, ${info.goalCount} hedef) silinsin mi? Kendi eklediğiniz gerçek kayıtlar korunur.`)) return;
    const removed = await S.clearSampleData();
    showToast(`${removed} örnek kayıt temizlendi!`);
  }

  function renderHome() {
    const txs = S.getLocalTransactions();
    const base = C.getBaseCurrency();
    const isAllScope = txScope === 'all';
    const sum = isAllScope ? A.summarizeAllTime(txs, base) : A.summarizeMonth(txs, currentYm, base);
    const today = S.todayISO();

    // Örnek veri deneme bandı (gerçek kayıtlara dokunmadan tek tıkla temizleme)
    const sampleInfo = S.hasSampleData();
    const sampleSlot = $('sampleBannerSlot');
    if (sampleInfo.hasAny) {
      sampleSlot.innerHTML = `
        <div class="sample-banner">
          <span>✨ <strong>Örnek veriler yüklü</strong> (${sampleInfo.txCount} işlem, ${sampleInfo.cardCount} kart, ${sampleInfo.goalCount} hedef). Gerçek kayıtlarınıza dokunmadan tek tıkla silebilirsiniz.</span>
          <button type="button" id="btnBannerClearSample" class="btn btn-primary btn-sm">🧹 Örnek Verileri Temizle</button>
        </div>
      `;
      $('btnBannerClearSample').onclick = handleClearSampleData;
    } else {
      sampleSlot.innerHTML = '';
    }

    // Geciken veya bugünkü uyarı bandı
    const overdue = txs.filter((t) => t.type === 'expense' && !t.is_paid && t.due_date < today);
    const dueToday = txs.filter((t) => t.type === 'expense' && !t.is_paid && t.due_date === today);
    const alertSlot = $('homeAlertSlot');
    if (overdue.length) {
      alertSlot.innerHTML = `<div class="alert-banner danger"><span>⚠️ <strong>${overdue.length} gecikmiş</strong> ödemeniz bulunuyor.</span><button class="btn btn-danger btn-sm" id="btnFilterOverdue">Göster</button></div>`;
      $('btnFilterOverdue').onclick = () => {
        homeSubTab = 'tx';
        txScope = 'all';
        activeFilter = 'unpaid';
        syncHomeSubTabs();
        syncTxScopeButtons();
        updateFilterChips();
        renderHome();
      };
    } else if (dueToday.length) {
      alertSlot.innerHTML = `<div class="alert-banner"><span>🔔 Bugün son ödeme günü olan <strong>${dueToday.length}</strong> ödemeniz var.</span></div>`;
    } else {
      alertSlot.innerHTML = '';
    }

    $('heroLabelText').textContent = isAllScope ? 'Tüm Zamanlar Kalan Net' : 'Aylık Kalan Gelir';
    $('heroRemaining').textContent = C.format(sum.remainingIncome, base);
    $('heroProgress').style.width = `${sum.paidRatio}%`;
    $('heroPaidPct').textContent = `%${sum.paidRatio} gider ödendi`;
    $('heroCountInfo').textContent = `${sum.items.length} işlem`;

    // Dinamik Üst Kart Rengi: Artıda Yeşil, Sınıra Yakınsa Sarı, Ekside Kırmızı
    const heroEl = $('heroCard');
    heroEl.classList.remove('hero-green', 'hero-amber', 'hero-red');
    if (sum.remainingIncome < 0) {
      heroEl.classList.add('hero-red');
    } else if (sum.totalIncome > 0 && (sum.remainingIncome / sum.totalIncome) < 0.15 && sum.totalExpense > 0) {
      heroEl.classList.add('hero-amber');
    } else {
      heroEl.classList.add('hero-green');
    }

    // Ay Sonu Devir Bandı (Seçili ayın tüm giderleri ödendiyse ve kalan bakiye varsa)
    const rolloverSlot = $('rolloverBannerSlot');
    const nextYm = A.shiftMonthKey(currentYm, 1);
    const rolloverTag = `[Devir:${currentYm}]`;
    const alreadyRolled = txs.some((t) => String(t.notes || '').includes(rolloverTag));
    const hasExpensesThisMonth = !isAllScope && sum.items.some((t) => t.type === 'expense');
    if (!isAllScope && hasExpensesThisMonth && sum.unpaidExpense === 0 && Math.abs(sum.remainingIncome) >= 1 && !alreadyRolled) {
      const isNeg = sum.remainingIncome < 0;
      const amtTxt = C.format(Math.abs(sum.remainingIncome), base);
      rolloverSlot.innerHTML = `
        <div class="rollover-banner ${isNeg ? 'negative' : ''}">
          <span>${isNeg ? '📉' : '🎉'} Bu ayın tüm ödemeleri tamamlandı! <strong>${isNeg ? '-' + amtTxt + ' eksi bakiyeyi' : '+' + amtTxt + ' kalan parayı'}</strong> ${A.formatMonthLabel(nextYm, true)} ayına devredeyim mi?</span>
          <button type="button" id="btnRolloverNextMonth" class="btn ${isNeg ? 'btn-danger' : 'btn-primary'} btn-sm">${isNeg ? 'Eksi Bakiyeyi Devret' : 'Sonraki Aya Devret'}</button>
        </div>
      `;
      $('btnRolloverNextMonth').onclick = async () => {
        const isNegVal = sum.remainingIncome < 0;
        await S.addTransaction({
          type: isNegVal ? 'expense' : 'income',
          title: isNegVal ? `${A.formatMonthLabel(currentYm, false)} Devreden Eksi Bakiye` : `${A.formatMonthLabel(currentYm, false)} Devreden Bakiye`,
          amount: Number(Math.abs(sum.remainingIncome).toFixed(2)),
          currency: base,
          category: isNegVal ? 'Diğer Gider' : 'Diğer Gelir',
          subcategory: '',
          due_date: `${nextYm}-01`,
          payment_method: 'bank',
          recurrence: 'none',
          installment_total: 1,
          notes: `${rolloverTag} Otomatik ay sonu devri`,
          is_paid: !isNegVal
        });
        showToast(`${A.formatMonthLabel(nextYm, true)} ayına devredildi!`);
      };
    } else {
      rolloverSlot.innerHTML = '';
    }

    // Özgürlüğe Kalan Süre & Kalan Borç Özeti Kartı
    const freedom = A.getDebtFreedomSummary(txs, currentYm, base);
    const freedomSlot = $('freedomStripSlot');
    freedomSlot.innerHTML = `
      <div class="freedom-strip" id="btnOpenFreedomModal">
        <div class="freedom-left">
          <span class="freedom-title">🕊️ Özgürlüğe</span>
          <span class="freedom-sub">Kalan Borç: <strong class="num num-mask">${C.formatCompact(freedom.remainingDebt, base)}</strong> (%${freedom.remainingDebtPct}) · Ödeme Gücü Değişimi</span>
        </div>
        <div class="freedom-right">
          <span>${freedom.freedomLabel}</span>
          <span style="color:var(--text-muted); font-size:18px;">›</span>
        </div>
      </div>
    `;
    $('btnOpenFreedomModal').onclick = openFreedomModal;

    $('kpiIncome').textContent = C.formatCompact(sum.totalIncome, base);
    $('kpiPaid').textContent = C.formatCompact(sum.paidExpense, base);
    $('kpiUnpaid').textContent = C.formatCompact(sum.unpaidExpense, base);

    if (homeSubTab === 'cards') {
      renderCardsPanel(txs);
      return;
    }

    // Ödemeler listesi filtreleme
    const cardsMap = {};
    S.getLocalCards().forEach((c) => { cardsMap[c.id] = c; });

    let filtered = sum.items.slice();
    if (activeFilter === 'unpaid') filtered = filtered.filter((t) => !t.is_paid);
    else if (activeFilter === 'paid') filtered = filtered.filter((t) => t.is_paid);
    else if (activeFilter === 'expense') filtered = filtered.filter((t) => t.type === 'expense');
    else if (activeFilter === 'income') filtered = filtered.filter((t) => t.type === 'income');
    else if (activeFilter === 'installment') filtered = filtered.filter((t) => t.installment_total > 1);
    else if (activeFilter === 'card') filtered = filtered.filter((t) => t.payment_method === 'card' || Boolean(t.card_id));

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLocaleLowerCase('tr');
      filtered = filtered.filter((t) => {
        const cName = t.card_id && cardsMap[t.card_id] ? cardsMap[t.card_id].name : '';
        return `${t.title} ${t.category} ${t.subcategory} ${cName} ${t.notes}`.toLocaleLowerCase('tr').includes(q);
      });
    }

    const container = $('txListContainer');
    if (!filtered.length) {
      const noDataAtAll = txs.length === 0;
      container.innerHTML = `
        <div class="card empty-state">
          <div style="font-size:34px;">📋</div>
          <h4>${noDataAtAll ? 'Henüz kayıt yok' : 'Bu görünümde kayıt bulunamadı'}</h4>
          <p style="font-size:13px; margin:0 0 14px;">${noDataAtAll ? 'İlk ödemenizi ekleyebilir veya tüm özellikleri (kartlar, Sankey, taksit, birikim) görmek için örnek verilerle keşfedebilirsiniz.' : 'Farklı bir filtre, ay veya "Tüm Zamanlar" görünümünü seçebilirsiniz.'}</p>
          ${noDataAtAll ? `<button id="btnEmptySample" class="btn btn-primary btn-sm">✨ Örnek Verilerle Keşfet</button>` : ''}
        </div>
      `;
      if (noDataAtAll && $('btnEmptySample')) {
        $('btnEmptySample').onclick = async () => {
          await S.loadSampleData();
          showToast('Örnek ödemeler, kredi kartları ve birikim hedefi yüklendi.');
        };
      }
      return;
    }

    if (isAllScope) {
      // Tüm zamanlar görünümünde aylara göre grupla (en yeni/yakın önce veya kronolojik)
      filtered.sort((a, b) => b.due_date.localeCompare(a.due_date));
      const grouped = {};
      filtered.forEach((tx) => {
        const ym = A.getMonthKey(tx.due_date);
        if (!grouped[ym]) grouped[ym] = [];
        grouped[ym].push(tx);
      });
      const htmlParts = [];
      Object.entries(grouped).forEach(([ym, list]) => {
        const mSum = A.summarizeList(list, base);
        htmlParts.push(`
          <div class="month-divider">
            <span>${A.formatMonthLabel(ym, true)} (${list.length})</span>
            <span class="num" style="color:${mSum.remainingIncome >= 0 ? 'var(--primary)' : 'var(--danger)'}">Net: ${C.formatCompact(mSum.remainingIncome, base)}</span>
          </div>
        `);
        list.forEach((tx) => htmlParts.push(renderTxRowHtml(tx, base, today, cardsMap)));
      });
      container.innerHTML = htmlParts.join('');
    } else {
      // Gelecek / Bekleyen ve Ödenen katlanabilir gruplar + kartla ödeme alt toplamı
      const unpaidList = filtered.filter((t) => !t.is_paid).sort((a, b) => a.due_date.localeCompare(b.due_date));
      const paidList = filtered.filter((t) => t.is_paid).sort((a, b) => a.due_date.localeCompare(b.due_date));

      const buildGroupSection = (key, title, list) => {
        if (!list.length) return '';
        const isCollapsed = Boolean(collapsedGroups[key]);
        let incomeTotal = 0;
        let expenseTotal = 0;
        let cardTotal = 0;

        list.forEach((t) => {
          const val = C.convert(t.amount, t.currency, base);
          if (t.type === 'income') {
            incomeTotal += val;
          } else {
            expenseTotal += val;
            if (t.payment_method === 'card' || Boolean(t.card_id)) cardTotal += val;
          }
        });

        const netTotal = incomeTotal - expenseTotal;
        const summaryParts = [];
        if (cardTotal > 0) {
          summaryParts.push(`<span class="tx-group-card-badge num num-mask">💳 ${C.formatCompact(cardTotal, base)} kartla</span>`);
        }
        if (incomeTotal > 0 && expenseTotal > 0) {
          summaryParts.push(`<span class="tx-group-pill income num num-mask">+${C.format(incomeTotal, base)}</span>`);
          summaryParts.push(`<span class="tx-group-pill expense num num-mask">-${C.format(expenseTotal, base)}</span>`);
          summaryParts.push(`<span class="tx-group-pill ${netTotal >= 0 ? 'net-pos' : 'net-neg'} num num-mask">Net: ${netTotal >= 0 ? '+' : ''}${C.format(netTotal, base)}</span>`);
        } else if (incomeTotal > 0) {
          summaryParts.push(`<span class="tx-group-pill income num num-mask">+${C.format(incomeTotal, base)}</span>`);
        } else if (expenseTotal > 0) {
          summaryParts.push(`<span class="tx-group-pill expense num num-mask">-${C.format(expenseTotal, base)}</span>`);
        }

        return `
          <div class="tx-group-wrap">
            <button type="button" class="tx-group-header" data-toggle-group="${key}">
              <span class="tx-group-header-left">
                <span>${isCollapsed ? '▸' : '▾'}</span>
                <span>${title}</span>
                <span class="pill">${list.length}</span>
              </span>
              <span class="tx-group-header-right">
                ${summaryParts.join('')}
              </span>
            </button>
            <div class="tx-group-body ${isCollapsed ? 'collapsed' : ''}">
              ${list.map((tx) => renderTxRowHtml(tx, base, today, cardsMap)).join('')}
            </div>
          </div>
        `;
      };

      container.innerHTML =
        buildGroupSection('unpaid', 'Gelecek / Bekleyen', unpaidList) +
        buildGroupSection('paid', 'Ödenen / Tamamlanan', paidList);

      container.querySelectorAll('[data-toggle-group]').forEach((hdr) => {
        hdr.addEventListener('click', () => {
          const k = hdr.dataset.toggleGroup;
          collapsedGroups[k] = !collapsedGroups[k];
          renderHome();
        });
      });
    }

    bindTxRowEvents(container);
  }

  function renderTxRowHtml(tx, base, today, cardsMap = {}) {
    const pm = window.PAYMENT_METHODS[tx.payment_method] || { icon: '💳', label: '' };
    const cardObj = tx.card_id ? cardsMap[tx.card_id] : null;
    const diffDays = Math.round((new Date(tx.due_date + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
    let datePill = `<span class="pill">${tx.due_date.slice(8, 10)}.${tx.due_date.slice(5, 7)}</span>`;
    if (!tx.is_paid && tx.type === 'expense') {
      if (diffDays < 0) datePill = `<span class="pill pill-danger">${Math.abs(diffDays)}g gecikti</span>`;
      else if (diffDays === 0) datePill = `<span class="pill pill-warning">Bugün</span>`;
      else if (diffDays <= 3) datePill = `<span class="pill pill-info">${diffDays} gün kaldı</span>`;
    }

    let instHtml = '';
    if (tx.installment_total > 1) {
      const pct = Math.round((tx.installment_index / tx.installment_total) * 100);
      const showBar = S.getSettings().showInstallmentProgress !== false;
      const barSpan = showBar ? ` <span class="installment-bar"><span style="width:${pct}%"></span></span>` : '';
      instHtml = `<span class="pill pill-info">${tx.installment_index}/${tx.installment_total} Taksit${barSpan}</span>`;
    } else if (tx.recurrence && tx.recurrence !== 'none') {
      const recMap = { monthly: 'Aylık', weekly: 'Haftalık', yearly: 'Yıllık' };
      instHtml = `<span class="pill">↻ ${recMap[tx.recurrence] || ''}</span>`;
    }

    const cardPill = cardObj
      ? `<span class="pill" style="border-color:${cardObj.color}; color:var(--text);">💳 ${escapeHtml(cardObj.name)}</span>`
      : '';

    const convertedNote = tx.currency !== base
      ? `<div class="tx-sub-amount num num-mask">≈ ${C.format(C.convert(tx.amount, tx.currency, base), base)}</div>`
      : '';

    return `
      <div class="tx-card ${tx.is_paid ? 'paid' : ''}" data-id="${tx.id}">
        <button type="button" class="tx-check ${tx.is_paid ? 'checked' : ''} ${tx.type === 'income' ? 'income-check' : ''}" data-toggle="${tx.id}" title="Ödendi / Bekliyor">${tx.is_paid ? '✓' : '−'}</button>
        <div class="tx-info">
          <div class="tx-title">${escapeHtml(tx.title)}</div>
          <div class="tx-meta">
            ${datePill}
            <span>${pm.icon} ${escapeHtml(tx.category)}${tx.subcategory ? ' · ' + escapeHtml(tx.subcategory) : ''}</span>
            ${cardPill}
            ${instHtml}
          </div>
        </div>
        <div class="tx-right">
          <div class="tx-amount num num-mask ${tx.type}">${tx.type === 'income' ? '+' : '-'}${C.format(tx.amount, tx.currency)}</div>
          ${convertedNote}
        </div>
      </div>
    `;
  }

  function bindTxRowEvents(container) {
    container.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        await S.togglePaid(btn.dataset.toggle);
        showToast('Ödeme durumu güncellendi');
      });
    });
    container.querySelectorAll('.tx-card').forEach((card) => {
      card.addEventListener('click', () => openEditTxModal(card.dataset.id));
    });
  }

  // ==================== 1B. KREDİ KARTLARI & EKSTRE PANELİ ====================
  function renderCardsPanel(txs) {
    const cards = S.getLocalCards();
    const container = $('cardsListContainer');

    if (!cards.length) {
      container.innerHTML = `
        <div class="card empty-state">
          <div style="font-size:34px;">💳</div>
          <h4>Henüz kredi kartı tanımlı değil</h4>
          <p style="font-size:13px;">Kartlarınızı ekleyerek hesap kesim günü, dönem içi harcama ve kalan limitinizi takip edin.</p>
          <button id="btnEmptyCard" class="btn btn-primary btn-sm">+ İlk Kartı Ekle</button>
        </div>
      `;
      $('btnEmptyCard').onclick = () => openCardModal();
      return;
    }

    container.innerHTML = cards.map((card) => {
      const cyc = A.getCardCycleSummary(card, txs);
      const cur = cyc.cardCur;
      const dueBadge = cyc.daysToDue < 0
        ? `Son ödeme geçti!`
        : cyc.daysToDue === 0
          ? `Son ödeme BUGÜN`
          : `Son ödemeye ${cyc.daysToDue} gün`;
      return `
        <div class="cc-card" style="background:linear-gradient(135deg, ${card.color} 0%, #0f172a 120%);">
          <div class="cc-top">
            <div>
              <div class="cc-name">💳 ${escapeHtml(card.name)}</div>
              <div class="cc-last4">${card.last4 ? `•••• ${escapeHtml(card.last4)} · ` : ''}Kesim: Her ayın ${card.cutoff_day}'i · Son Ödeme: ${card.due_day}'i</div>
            </div>
            <span class="pill" style="background:rgba(255,255,255,0.2); color:#fff; border:none;">${dueBadge}</span>
          </div>

          <div class="cc-grid">
            <div class="cc-stat">
              <div class="c-lbl">Dönem Ekstresi (${cyc.cycleStart.slice(5)} – ${cyc.cycleEnd.slice(5)})</div>
              <div class="c-val num">${C.format(cyc.payableNow, cur)}</div>
            </div>
            <div class="cc-stat">
              <div class="c-lbl">Kullanılabilir Limit</div>
              <div class="c-val num">${C.formatCompact(cyc.availableLimit, cur)} / ${C.formatCompact(cyc.limit, cur)}</div>
            </div>
          </div>

          <div class="progress-track" style="height:6px; margin-bottom:4px;">
            <div class="progress-fill" style="width:${cyc.usedRatio}%; background:${cyc.usedRatio > 80 ? '#fbbf24' : '#ffffff'};"></div>
          </div>
          <div class="hero-meta" style="font-size:11px;">
            <span>Toplam Açık Borç: ${C.format(cyc.totalUnpaidDebt, cur)} (%${cyc.usedRatio})</span>
            <span>${cyc.cycleCount} dönem işlemi</span>
          </div>

          <div class="cc-actions">
            <button type="button" class="cc-btn solid" data-pay-cycle="${card.id}" data-cycle-end="${cyc.cycleEnd}">✓ Ekstreyi Ödedim</button>
            <button type="button" class="cc-btn" data-card-txs="${card.id}">Harcamalar</button>
            <button type="button" class="cc-btn" data-edit-card="${card.id}">Düzenle</button>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('[data-pay-cycle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const count = await S.markCardCyclePaid(btn.dataset.payCycle, btn.dataset.cycleEnd);
        showToast(count ? `${count} ekstre işlemi ödendi işaretlendi!` : 'Bu dönem için bekleyen kart harcaması yok.');
      });
    });

    container.querySelectorAll('[data-card-txs]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const card = S.getLocalCards().find((c) => c.id === btn.dataset.cardTxs);
        homeSubTab = 'tx';
        txScope = 'all';
        activeFilter = 'card';
        searchQuery = card ? card.name : '';
        $('txtSearch').value = searchQuery;
        syncHomeSubTabs();
        syncTxScopeButtons();
        updateFilterChips();
        renderHome();
      });
    });

    container.querySelectorAll('[data-edit-card]').forEach((btn) => {
      btn.addEventListener('click', () => openCardModal(btn.dataset.editCard));
    });
  }


  function openFreedomModal() {
    const txs = S.getLocalTransactions();
    const base = C.getBaseCurrency();
    const f = A.getDebtFreedomSummary(txs, currentYm, base);

    $('freedomModalSummary').innerHTML = `
      <div class="goal-stats" style="margin:0;">
        <div class="goal-stat">
          <div class="g-lbl">Özgürlüğe Kalan Süre</div>
          <div class="g-val" style="color:var(--primary);">${f.freedomLabel}</div>
        </div>
        <div class="goal-stat">
          <div class="g-lbl">Kalan Borç (%${f.remainingDebtPct})</div>
          <div class="g-val num num-mask" style="color:var(--danger);">${C.formatCompact(f.remainingDebt, base)}</div>
        </div>
        <div class="goal-stat">
          <div class="g-lbl">Toplam Borç</div>
          <div class="g-val num num-mask">${C.formatCompact(f.totalDebt, base)}</div>
        </div>
        <div class="goal-stat">
          <div class="g-lbl">Ödenen Borç</div>
          <div class="g-val num num-mask" style="color:var(--primary);">${C.formatCompact(f.paidDebt, base)}</div>
        </div>
      </div>
    `;

    const periodsEl = $('freedomPeriodsPanel');
    if (!f.periods.length) {
      periodsEl.innerHTML = `<div class="empty-state" style="padding:18px;">Gelecek dönemler için planlanmış taksit veya düzenli gider bulunamadı.</div>`;
    } else {
      periodsEl.innerHTML = f.periods.map((p) => `
        <div class="power-card">
          <div class="power-card-top">
            <span>${p.periodLabel}</span>
            <span style="font-size:12.5px; color:var(--text-muted);">${p.whenLabel}</span>
          </div>
          <div class="power-card-bottom">
            <span><b style="color:var(--danger);">↘</b> Gider: <strong class="num num-mask">${C.format(p.expense, base)}</strong></span>
            ${p.powerGain > 0 ? `<span><b style="color:var(--primary);">↗</b> Artı Güç: <strong class="num num-mask" style="color:var(--primary);">+${C.format(p.powerGain, base)}</strong></span>` : `<span style="color:var(--primary); font-weight:700;">🎉 Borçlar bitiyor</span>`}
          </div>
        </div>
      `).join('');
    }

    const debtsEl = $('freedomDebtsPanel');
    if (!f.activeDebts.length) {
      debtsEl.innerHTML = `<div class="empty-state" style="padding:18px;">Aktif taksit veya tekrarlayan borç serisi bulunamadı.</div>`;
    } else {
      debtsEl.innerHTML = f.activeDebts.map((d) => `
        <div class="debt-item-card" data-jump-debt="${d.sampleTxId}">
          <div class="debt-item-top">
            <div>
              <strong>${escapeHtml(d.title)}</strong>
              <span style="font-size:12px; color:var(--text-muted); margin-left:6px;">${d.remainingLabel}</span>
            </div>
            <strong class="num num-mask">${C.format(d.monthlyAmount, base)}</strong>
          </div>
          <div class="debt-bar-bg">
            <div class="debt-bar-fg" style="width:${Math.max(6, d.progressPct)}%; background:${d.color};"></div>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:11px; color:var(--text-muted); margin-top:4px;">
            <span>${d.paidCount}/${d.totalCount} ödendi (%${d.progressPct})</span>
            <span>Bitiş: ${A.formatMonthLabel(d.lastYm, false)}</span>
          </div>
        </div>
      `).join('');

      debtsEl.querySelectorAll('[data-jump-debt]').forEach((card) => {
        card.addEventListener('click', () => {
          $('freedomModal').classList.remove('open');
          openEditTxModal(card.dataset.jumpDebt);
        });
      });
    }

    syncFreedomTabs();
    $('freedomModal').classList.add('open');
  }

  function syncFreedomTabs() {
    document.querySelectorAll('#freedomTabControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.ftab === freedomTab);
    });
    $('freedomPeriodsPanel').style.display = freedomTab === 'periods' ? 'block' : 'none';
    $('freedomDebtsPanel').style.display = freedomTab === 'debts' ? 'block' : 'none';
  }

  // ==================== 2. TAKVİM EKRANI ====================
  function renderCalendar() {
    const [y, m] = currentYm.split('-').map(Number);
    const firstDay = new Date(y, m - 1, 1);
    const daysInMonth = new Date(y, m, 0).getDate();
    const startOffset = (firstDay.getDay() + 6) % 7;
    const today = S.todayISO();

    if (!selectedDay.startsWith(currentYm)) {
      selectedDay = today.startsWith(currentYm) ? today : `${currentYm}-01`;
    }

    const monthTxs = S.getLocalTransactions().filter((t) => A.getMonthKey(t.due_date) === currentYm);
    const cards = S.getLocalCards();
    const cardsMap = {};
    cards.forEach((c) => { cardsMap[c.id] = c; });

    const byDate = {};
    monthTxs.forEach((t) => {
      if (!byDate[t.due_date]) byDate[t.due_date] = [];
      byDate[t.due_date].push(t);
    });

    const cardEventsByDay = {};
    cards.forEach((c) => {
      const cutD = Math.min(c.cutoff_day, daysInMonth);
      const dueD = Math.min(c.due_day, daysInMonth);
      const cutIso = `${currentYm}-${String(cutD).padStart(2, '0')}`;
      const dueIso = `${currentYm}-${String(dueD).padStart(2, '0')}`;
      if (!cardEventsByDay[cutIso]) cardEventsByDay[cutIso] = [];
      cardEventsByDay[cutIso].push(`💳 ${c.name} — Hesap Kesim Günü`);
      if (!cardEventsByDay[dueIso]) cardEventsByDay[dueIso] = [];
      cardEventsByDay[dueIso].push(`📅 ${c.name} — Ekstre Son Ödeme Günü`);
    });

    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(`<div class="cal-day empty"></div>`);

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${currentYm}-${String(d).padStart(2, '0')}`;
      const list = byDate[iso] || [];
      const cEvents = cardEventsByDay[iso] || [];
      const dots = list.slice(0, 3).map((t) => {
        const col = t.type === 'income' ? 'var(--info)' : (t.is_paid ? 'var(--primary)' : 'var(--danger)');
        return `<span class="cal-dot" style="background:${col}"></span>`;
      });
      if (cEvents.length) dots.push(`<span class="cal-dot cutoff" style="background:var(--warning)"></span>`);

      cells.push(`
        <button type="button" class="cal-day ${iso === today ? 'today' : ''} ${iso === selectedDay ? 'selected' : ''}" data-day="${iso}">
          <span class="num">${d}</span>
          <span class="cal-dots">${dots.join('')}</span>
        </button>
      `);
    }

    const grid = $('calendarGrid');
    grid.innerHTML = cells.join('');
    grid.querySelectorAll('[data-day]').forEach((el) => {
      el.addEventListener('click', () => {
        selectedDay = el.dataset.day;
        renderCalendar();
      });
    });

    const dayList = byDate[selectedDay] || [];
    const dayCardEvs = cardEventsByDay[selectedDay] || [];
    const [sy, sm, sd] = selectedDay.split('-').map(Number);
    $('lblSelectedDay').textContent = `${sd} ${A.FULL_MONTH_NAMES[sm - 1]} ${sy} (${dayList.length} kayıt)`;

    $('dayCardAlerts').innerHTML = dayCardEvs.length
      ? dayCardEvs.map((msg) => `<div class="alert-banner" style="margin-bottom:8px; padding:7px 10px; font-size:12.5px;"><span>${escapeHtml(msg)}</span></div>`).join('')
      : '';

    const dayContainer = $('dayTxList');
    if (!dayList.length) {
      dayContainer.innerHTML = `<div class="empty-state" style="padding:16px;">Bu tarihte kayıtlı ödeme veya gelir yok.</div>`;
    } else {
      dayContainer.innerHTML = dayList.map((tx) => renderTxRowHtml(tx, C.getBaseCurrency(), today, cardsMap)).join('');
      bindTxRowEvents(dayContainer);
    }
  }

  // ==================== 3. ANALİZ & SANKEY EKRANI ====================
  function renderAnalytics() {
    const txs = S.getLocalTransactions();
    const base = C.getBaseCurrency();
    const excludeCard = Boolean(S.getSettings().excludeCardInAnalytics);
    $('chkExcludeCardAnalytics').checked = excludeCard;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';

    // 1) 5 Yıla Kadar Projeksiyon
    const proj = A.getProjection(txs, currentYm, projectionMonths, base, excludeCard);
    if (chart12Instance) chart12Instance.destroy();
    if (window.Chart) {
      chart12Instance = new window.Chart($('chart12Months'), {
        type: 'bar',
        data: {
          labels: proj.labels,
          datasets: [
            { label: 'Gelir', data: proj.incomes, backgroundColor: 'rgba(16, 185, 129, 0.78)', borderRadius: 6 },
            { label: 'Gider', data: proj.expenses, backgroundColor: 'rgba(239, 68, 68, 0.75)', borderRadius: 6 },
            { label: 'Kalan Net', data: proj.nets, type: 'line', borderColor: '#3b82f6', backgroundColor: '#3b82f6', tension: 0.3, borderWidth: 2.5, pointRadius: 3 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: textColor, boxWidth: 12, font: { size: 11 } } } },
          scales: {
            x: { ticks: { color: textColor, font: { size: 10 } }, grid: { display: false } },
            y: { ticks: { color: textColor, font: { size: 10 } }, grid: { color: gridColor } }
          }
        }
      });
    }

    // 2) Gerçek SVG Sankey Akış Diyagramı
    const sankeyData = A.buildSankeyData(txs, currentYm, base, excludeCard);
    SK.render($('sankeyContainer'), sankeyData, base);

    // 3) Kategori & Alt Kategori Dağılımı
    const breakdown = A.getCategoryBreakdown(txs, currentYm, 'expense', base, excludeCard);
    TM.render($('treemapContainer'), breakdown, base);
    if (chartCatInstance) chartCatInstance.destroy();
    if (window.Chart && breakdown.list.length) {
      chartCatInstance = new window.Chart($('chartCategories'), {
        type: 'doughnut',
        data: {
          labels: breakdown.list.map((c) => c.name),
          datasets: [{
            data: breakdown.list.map((c) => Number(c.amount.toFixed(2))),
            backgroundColor: breakdown.list.map((c) => c.color),
            borderWidth: 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '62%',
          plugins: { legend: { position: 'right', labels: { color: textColor, boxWidth: 10, font: { size: 11 } } } }
        }
      });
    }

    $('categoryBreakdownList').innerHTML = breakdown.list.length
      ? breakdown.list.map((c) => `
          <div class="cat-row">
            <div class="cat-row-top">
              <span><span style="color:${c.color}">●</span> ${escapeHtml(c.name)} <small style="color:var(--text-muted)">(%${c.share.toFixed(1)})</small></span>
              <span class="num">${C.format(c.amount, base)}</span>
            </div>
            <div class="cat-bar-bg"><div class="cat-bar-fg" style="width:${c.share}%; background:${c.color}"></div></div>
            <div class="cat-subs">${c.subList.map((s) => `${escapeHtml(s.name)}: ${C.formatCompact(s.amount, base)}`).join(' · ')}</div>
          </div>
        `).join('')
      : `<div class="empty-state" style="padding:12px;">Bu ay gider kaydı yok.</div>`;

    // 4) Bugünün Parasıyla Alım Gücü
    const inf = parseFloat($('inpAnalysisInflation').value) || 0;
    const ppRows = A.getPurchasingPowerAnalysis(txs, inf, base, excludeCard);
    $('tblPurchasingPower').innerHTML = ppRows.map((r) => `
      <tr>
        <td><strong>${r.label}</strong></td>
        <td class="num">${C.formatCompact(r.nominalExpense, base)}</td>
        <td class="num" style="font-weight:700; color:var(--danger);">${C.formatCompact(r.realExpense, base)}</td>
        <td class="num" style="color:var(--primary);">${C.formatCompact(r.realIncome, base)}</td>
      </tr>
    `).join('');
  }

  // ==================== 4. BİRİKİM, FİNANS TESTİ & DENGE YOLCULUĞU ====================
  function syncSavingsSubTabs() {
    document.querySelectorAll('#savingsSubTabControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.stab === savingsSubTab);
    });
    $('savingsPlannerPanel').style.display = savingsSubTab === 'planner' ? 'block' : 'none';
    $('savingsCoachPanel').style.display = savingsSubTab === 'coach' ? 'block' : 'none';
  }

  function renderSavings() {
    syncSavingsSubTabs();
    if (savingsSubTab === 'coach') {
      renderFinanceCoachPanel();
      return;
    }

    const goals = S.getLocalGoals();
    const container = $('savingsGoalsContainer');
    Object.values(goalCharts).forEach((ch) => ch && ch.destroy());
    goalCharts = {};

    if (!goals.length) {
      container.innerHTML = `
        <div class="card empty-state">
          <div style="font-size:34px;">🎯</div>
          <h4>Henüz birikim hedefi eklenmedi</h4>
          <p style="font-size:13px;">Enflasyon ve getiri oranıyla gerçek hedef tarihinizi hesaplamak için ilk hedefinizi oluşturun.</p>
          <button id="btnEmptyGoal" class="btn btn-primary btn-sm">+ Birikim Hedefi Oluştur</button>
        </div>
      `;
      $('btnEmptyGoal').onclick = () => openGoalModal();
    } else {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const textColor = isDark ? '#cbd5e1' : '#334155';

      container.innerHTML = goals.map((g) => {
        const plan = A.calculateSavingsPlan(g);
        return `
          <div class="card goal-card">
            <div class="card-title">
              <span>🎯 ${escapeHtml(g.title)}</span>
              <button class="btn btn-secondary btn-sm" data-edit-goal="${g.id}">Düzenle</button>
            </div>
            <div class="goal-stats">
              <div class="goal-stat">
                <div class="g-lbl">Tahmini Hedef Tarihi</div>
                <div class="g-val" style="color:var(--primary);">${plan.targetDateText}</div>
              </div>
              <div class="goal-stat">
                <div class="g-lbl">Bugünkü Hedef / Enflasyonlu</div>
                <div class="g-val num num-mask">${C.formatCompact(g.target_amount, g.currency)} → ${C.formatCompact(plan.finalNominalTarget, g.currency)}</div>
              </div>
              <div class="goal-stat">
                <div class="g-lbl">Mevcut / Aylık Katkı</div>
                <div class="g-val num num-mask">${C.formatCompact(g.current_amount, g.currency)} / +${C.formatCompact(g.monthly_contribution, g.currency)}</div>
              </div>
              <div class="goal-stat">
                <div class="g-lbl">Enflasyon / Reel Getiri</div>
                <div class="g-val num">%${g.annual_inflation} / ${plan.realRateAnnual >= 0 ? '+' : ''}%${plan.realRateAnnual.toFixed(1)}</div>
              </div>
            </div>
            <div style="height:7px; background:var(--surface-2); border-radius:99px; overflow:hidden; margin-bottom:10px;">
              <div style="height:100%; width:${plan.realProgressPct}%; background:var(--primary);"></div>
            </div>
            <div class="chart-wrap" style="height:170px;">
              <canvas id="goalChart_${g.id}"></canvas>
            </div>
          </div>
        `;
      }).join('');

      goals.forEach((g) => {
        const plan = A.calculateSavingsPlan(g);
        const canvas = $(`goalChart_${g.id}`);
        if (window.Chart && canvas) {
          goalCharts[g.id] = new window.Chart(canvas, {
            type: 'line',
            data: {
              labels: plan.seriesLabels,
              datasets: [
                { label: 'Reel Alım Gücü', data: plan.seriesRealBalance, borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.12)', fill: true, tension: 0.25, borderWidth: 2.5 },
                { label: 'Nominal Birikim', data: plan.seriesNominalBalance, borderColor: '#3b82f6', borderDash: [5, 4], tension: 0.25, borderWidth: 2 },
                { label: 'Enflasyonlu Hedef', data: plan.seriesNominalTarget, borderColor: '#f59e0b', tension: 0.25, borderWidth: 1.8 }
              ]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { labels: { color: textColor, boxWidth: 10, font: { size: 10 } } } },
              scales: {
                x: { ticks: { color: textColor, font: { size: 9 } }, grid: { display: false } },
                y: { ticks: { color: textColor, font: { size: 9 } } }
              }
            }
          });
        }
      });

      container.querySelectorAll('[data-edit-goal]').forEach((btn) => {
        btn.addEventListener('click', () => openGoalModal(btn.dataset.editGoal));
      });
    }

    // Geçmiş Birikim Hesaplamaları
    const hist = S.getSavingsHistory();
    const histEl = $('savingsHistoryContainer');
    if (!hist.length) {
      histEl.innerHTML = `<div class="hint-text">Bir hedef kaydedip hesapladığınızda senaryo geçmişiniz burada saklanır.</div>`;
    } else {
      histEl.innerHTML = hist.map((h) => `
        <div class="hist-row">
          <div>
            <strong>${escapeHtml(h.title)}</strong> → <span style="color:var(--primary); font-weight:700;">${escapeHtml(h.targetDateText)}</span>
            <div class="hint-text" style="margin-top:2px;">
              Hedef: <span class="num num-mask">${C.formatCompact(h.target_amount, h.currency)}</span> · Aylık: <span class="num num-mask">${C.formatCompact(h.monthly_contribution, h.currency)}</span> · Enf %${h.annual_inflation} / Getiri %${h.annual_return}
            </div>
          </div>
          <div style="display:flex; gap:5px;">
            <button type="button" class="btn btn-secondary btn-sm" data-reload-hist="${h.id}" title="Formda Aç">↺</button>
            <button type="button" class="btn btn-danger btn-sm" data-del-hist="${h.id}" title="Sil">×</button>
          </div>
        </div>
      `).join('');

      histEl.querySelectorAll('[data-reload-hist]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = hist.find((x) => x.id === b.dataset.reloadHist);
          if (!item) return;
          openGoalModal(null, item);
        });
      });
      histEl.querySelectorAll('[data-del-hist]').forEach((b) => {
        b.addEventListener('click', () => S.deleteSavingsHistory(b.dataset.delHist));
      });
    }
  }

  function renderFinanceCoachPanel() {
    // Bulut senkronizasyon durumu göstergesi
    const st = FC.getSyncStatus();
    const syncPill = $('lblCoachSyncPill');
    const noticeSlot = $('coachSyncNoticeSlot');
    if (st.state === 'synced') {
      syncPill.textContent = '☁️ Bulut Senkron';
      syncPill.className = 'pill pill-primary';
      noticeSlot.innerHTML = '';
    } else if (st.state === 'syncing') {
      syncPill.textContent = '⏳ Eşitleniyor...';
      syncPill.className = 'pill pill-info';
      noticeSlot.innerHTML = '';
    } else if (st.state === 'table_missing') {
      syncPill.textContent = '⚠️ SQL Eksik';
      syncPill.className = 'pill pill-warning';
      noticeSlot.innerHTML = `<div class="alert-banner"><span>⚠️ Cihazlar arası test ve yolculuk senkronu için Supabase SQL Editor’de <strong>finance_coach_state</strong> tablosunu oluşturun. Şimdilik veriler cihazınızda güvenle saklanır.</span></div>`;
    } else if (st.state === 'error') {
      syncPill.textContent = '⚠️ Senkron Hatası';
      syncPill.className = 'pill pill-danger';
      noticeSlot.innerHTML = '';
    } else {
      syncPill.textContent = 'Yerel';
      syncPill.className = 'pill';
      noticeSlot.innerHTML = '';
    }

    // 1) Kişisel Finans Testi Özeti
    const latest = FC.getLatestTest();
    const hist = FC.getTestHistory();
    const box = $('financeTestSummaryBox');

    if (!latest) {
      $('btnStartFinanceTest').textContent = 'Testi Başlat';
      box.innerHTML = `
        <p class="hint-text" style="margin:0;">
          16 soruluk değerlendirmeyle Bütçe, Borç, Acil Durum, Yatırım ve Emeklilik alanlarındaki mevcut finansal sağlık skorunuzu (1600 üzerinden) ve güçlü/geliştirilebilir yönlerinizi ölçün.
        </p>
      `;
    } else {
      $('btnStartFinanceTest').textContent = 'Testi Yenile';
      const dtStr = new Date(latest.date).toLocaleDateString('tr-TR');
      const barsHtml = latest.breakdown.map((b) => `
        <div class="cat-row" style="padding:7px 0;">
          <div class="cat-row-top" style="font-size:12.5px;">
            <span><span style="color:${b.color}">●</span> ${escapeHtml(b.name)}</span>
            <span><span class="pill ${b.pct >= 75 ? 'pill-primary' : b.pct >= 50 ? 'pill-warning' : 'pill-danger'}">${b.status} · %${b.pct}</span></span>
          </div>
          <div class="cat-bar-bg"><div class="cat-bar-fg" style="width:${b.pct}%; background:${b.color};"></div></div>
        </div>
      `).join('');

      const prevNote = hist.length > 1
        ? `<div class="hint-text" style="margin-top:6px;">Önceki skorunuz: <strong>${hist[1].totalScore}</strong> (${latest.totalScore - hist[1].totalScore >= 0 ? '+' : ''}${latest.totalScore - hist[1].totalScore} puan değişim)</div>`
        : '';

      box.innerHTML = `
        <div class="score-hero">
          <div class="score-circle" style="background:${latest.level.color};">
            <span class="sc-num num">${latest.totalScore}</span>
            <span class="sc-max">/ ${latest.maxScore}</span>
          </div>
          <div>
            <div style="font-size:17px; font-weight:900; color:${latest.level.color};">${escapeHtml(latest.level.label)}</div>
            <div style="font-size:12.5px; color:var(--text-muted); margin-top:2px;">${escapeHtml(latest.level.desc)}</div>
            <div class="hint-text">Son test: ${dtStr}</div>
          </div>
        </div>
        ${barsHtml}
        ${prevNote}
      `;
    }

    // 2) 5 Adımlı Finansal Denge Yolculuğu
    const yp = FC.getRoadmapProgress();
    $('lblRoadmapOverallPill').textContent = `%${yp.overallPct} (${yp.doneTasks}/${yp.totalTasks})`;
    $('barRoadmapOverall').style.width = `${yp.overallPct}%`;

    const yEl = $('roadmapStepsContainer');
    yEl.innerHTML = yp.steps.map((s) => {
      const badge = s.completed
        ? `<span class="pill pill-primary">Tamamlandı ✓</span>`
        : s.step === yp.activeStepNum
          ? `<span class="pill pill-warning">Aktif Adım (${s.done}/${s.total})</span>`
          : `<span class="pill">${s.done}/${s.total}</span>`;
      return `
        <div class="roadmap-step-card" style="border-left-color:${s.color};">
          <div class="card-title" style="margin-bottom:4px;">
            <span>${s.icon} Adım ${s.step}: ${escapeHtml(s.title)}</span>
            ${badge}
          </div>
          <p class="hint-text" style="margin:0 0 8px;">${escapeHtml(s.summary)}</p>
          <div>
            ${s.tasks.map((t) => `
              <label class="roadmap-task-row ${t.checked ? 'done' : ''}">
                <input type="checkbox" data-roadmap-task="${t.id}" ${t.checked ? 'checked' : ''} />
                <span>${escapeHtml(t.label)}</span>
              </label>
            `).join('')}
          </div>
        </div>
      `;
    }).join('');

    yEl.querySelectorAll('[data-roadmap-task]').forEach((chk) => {
      chk.addEventListener('change', () => {
        FC.toggleRoadmapTask(chk.dataset.roadmapTask);
        renderFinanceCoachPanel();
      });
    });
  }

  function openFinanceTestModal() {
    quizStep = 0;
    quizAnswers = {};
    renderQuizStep();
    $('financeTestModal').classList.add('open');
  }

  function renderQuizStep() {
    const total = FC.QUESTIONS.length;
    const q = FC.QUESTIONS[quizStep];
    const catMeta = FC.CATEGORIES.find((c) => c.id === q.cat) || { name: '', color: 'var(--primary)' };
    $('lblQuizHeader').textContent = `Kişisel Finans Testi (${quizStep + 1}/${total})`;
    $('quizProgressBar').style.width = `${Math.round(((quizStep + 1) / total) * 100)}%`;

    const selectedPts = quizAnswers[q.id];
    $('quizBody').innerHTML = `
      <div style="margin-bottom:8px;"><span class="pill" style="border-color:${catMeta.color}; color:${catMeta.color};">${escapeHtml(catMeta.name)}</span></div>
      <div style="font-size:15.5px; font-weight:800; margin-bottom:14px; line-height:1.4;">${escapeHtml(q.text)}</div>
      <div>
        ${q.options.map((opt) => `
          <button type="button" class="quiz-option ${selectedPts === opt.pts ? 'selected' : ''}" data-qpts="${opt.pts}">
            ${escapeHtml(opt.label)}
          </button>
        `).join('')}
      </div>
    `;

    $('quizBody').querySelectorAll('[data-qpts]').forEach((btn) => {
      btn.addEventListener('click', () => {
        quizAnswers[q.id] = Number(btn.dataset.qpts);
        renderQuizStep();
      });
    });

    $('btnQuizPrev').style.visibility = quizStep === 0 ? 'hidden' : 'visible';
    $('btnQuizNext').textContent = quizStep === total - 1 ? 'Sonucu Hesapla ✓' : 'Sonraki →';
  }

  // ==================== 5. AYARLAR ====================
  async function renderSettings() {
    // Çoklu Grup Özeti
    const groups = S.getGroups();
    const activeGrp = S.getActiveGroup();
    $('settingsGroupsSummary').innerHTML = `
      Aktif Grup: <strong>${escapeHtml(activeGrp.name)}</strong> (${activeGrp.base_currency || 'TRY'}) · Toplam <strong>${groups.length}</strong> bütçe grubunuz var.
      <div class="hint-text">Üst soldaki <strong>${escapeHtml(activeGrp.name)} ▾</strong> butonundan her ekranda hızlıca geçiş yapabilirsiniz.</div>
    `;

    // Hesap & Ortak Bütçe
    const cs = S.getCloudState();
    if (cs.connected && cs.user && cs.group) {
      $('lblUserEmail').textContent = cs.user.email;
      $('lblGroupName').textContent = cs.group.name;
      $('lblInviteCode').textContent = cs.group.invite_code || '------';
      $('lblGroupMembers').textContent = `Grup Üyeleri (${cs.members.length}): ${cs.members.map((m) => m.display_name).join(', ')}`;
    }

    // 20+ Kur Listesi
    $('selSettingsBaseCurrency').value = C.getBaseCurrency();
    renderCurrencyRatesList();
    const upd = C.getUpdatedAt();
    $('lblRateUpdated').textContent = upd
      ? `Son kur güncellemesi: ${new Date(upd).toLocaleString('tr-TR')}`
      : 'Varsayılan kurlar yüklü. Anlık kur çekmek için "Anlık Güncelle" butonuna basın.';

    const settings = S.getSettings();
    $('selTheme').value = settings.theme || 'system';
    const curAccent = settings.accentColor || '#059669';
    $('inpCustomAccent').value = curAccent;
    const accentList = Array.isArray(window.ACCENT_THEMES) && window.ACCENT_THEMES.length
      ? window.ACCENT_THEMES
      : [
          { id: 'emerald', name: 'Zümrüt', color: '#059669' },
          { id: 'navy',    name: 'Lacivert', color: '#1d4ed8' },
          { id: 'indigo',  name: 'İndigo', color: '#4f46e5' },
          { id: 'teal',    name: 'Turkuaz', color: '#0d9488' },
          { id: 'purple',  name: 'Mor', color: '#7c3aed' },
          { id: 'rose',    name: 'Gül', color: '#e11d48' },
          { id: 'orange',  name: 'Turuncu', color: '#ea580c' },
          { id: 'slate',   name: 'Antrasit', color: '#334155' }
        ];
    const swEl = $('accentColorSwatches');
    swEl.innerHTML = accentList.map((t) =>
      `<button type="button" class="swatch ${t.color.toLowerCase() === curAccent.toLowerCase() ? 'active' : ''}" style="background:${t.color}" title="${t.name}" data-accent="${t.color}"></button>`
    ).join('');
    swEl.querySelectorAll('[data-accent]').forEach((b) => {
      b.addEventListener('click', () => {
        S.saveSettings({ accentColor: b.dataset.accent });
        applyAccentColor(b.dataset.accent);
        renderSettings();
        showToast('Vurgu rengi güncellendi');
      });
    });

    const pSel = $('selPeriodStartDay');
    if (!pSel.options.length) {
      let opts = '';
      for (let d = 1; d <= 28; d++) {
        opts += `<option value="${d}">Ayın ${d}. günü${d === 1 ? ' (Takvim Ayı)' : ''}</option>`;
      }
      pSel.innerHTML = opts;
    }
    pSel.value = String(settings.periodStartDay || 1);
    $('chkShowInstallmentBar').checked = settings.showInstallmentProgress !== false;
    $('chkCompactLayout').checked = Boolean(settings.compactLayout);
  }

  function renderCurrencyRatesList() {
    const rates = C.getRates();
    const q = currencySearchQuery.trim().toLocaleLowerCase('tr');
    const entries = Object.entries(window.CURRENCY_META).filter(([code, m]) => {
      if (code === 'TRY') return false;
      if (!q) return true;
      return `${code} ${m.name}`.toLocaleLowerCase('tr').includes(q);
    });

    $('ratesListBox').innerHTML = entries.map(([code, m]) => `
      <div class="rate-row">
        <span>${m.flag} <strong>${code}</strong> <small style="color:var(--text-muted)">${escapeHtml(m.name)}</small></span>
        <div style="display:flex; align-items:center; gap:5px;">
          <input type="number" step="0.0001" class="num" data-rate-code="${code}" value="${rates[code] ?? ''}" />
          <span style="font-size:12px; color:var(--text-muted);">₺</span>
        </div>
      </div>
    `).join('');
  }

  // ==================== MODALLAR ====================
  function populateCategorySelects(type, selectedCat = '', selectedSub = '') {
    const cats = S.getAllCategories(type);
    const catSel = $('txCategory');
    catSel.innerHTML = cats.map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
    if (selectedCat && cats.some((c) => c.name === selectedCat)) catSel.value = selectedCat;
    updateSubcategorySelect(type, catSel.value, selectedSub);
  }

  function updateSubcategorySelect(type, catName, selectedSub = '') {
    const cats = S.getAllCategories(type);
    const found = cats.find((c) => c.name === catName);
    const subs = found && found.subs ? found.subs : [];
    const subSel = $('txSubcategory');
    subSel.innerHTML = `<option value="">(Genel)</option>` + subs.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    if (selectedSub) subSel.value = selectedSub;
  }

  function populateCardSelect(selectedCardId = '') {
    const cards = S.getLocalCards();
    const sel = $('txCardId');
    sel.innerHTML = `<option value="">(Genel Kart / Belirtilmedi)</option>` + cards.map((c) =>
      `<option value="${c.id}">💳 ${escapeHtml(c.name)}${c.last4 ? ` (*${escapeHtml(c.last4)})` : ''} — Kesim: ${c.cutoff_day}</option>`
    ).join('');
    sel.value = selectedCardId || '';
    toggleCardPickerVisibility();
  }

  function toggleCardPickerVisibility() {
    const show = modalTxType === 'expense' && $('txMethod').value === 'card';
    $('txCardPickerBox').style.display = show ? 'block' : 'none';
  }

  function setModalTxType(type) {
    modalTxType = type;
    document.querySelectorAll('[data-txtype]').forEach((b) => b.classList.toggle('active', b.dataset.txtype === type));
    populateCategorySelects(type);
    toggleCardPickerVisibility();
  }


  function recalcInstallmentsFromDates() {
    const startVal = $('txDate').value;
    const endVal = $('txEndDate').value;
    const infoEl = $('lblAutoInstallmentInfo');
    if (!startVal || !endVal) {
      infoEl.textContent = 'Bitiş tarihi girerseniz taksit sayısı otomatik hesaplanır.';
      return;
    }
    if (endVal < startVal) {
      infoEl.textContent = 'Bitiş tarihi başlangıçtan önce olamaz.';
      return;
    }
    let rec = $('txRecurrence').value;
    if (rec === 'none') {
      rec = 'monthly';
      $('txRecurrence').value = 'monthly';
    }
    const [y1, m1, d1] = startVal.split('-').map(Number);
    const [y2, m2, d2] = endVal.split('-').map(Number);
    let count = 1;
    if (rec === 'weekly') {
      const diffDays = Math.floor((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 86400000);
      count = Math.max(1, Math.floor(diffDays / 7) + 1);
    } else if (rec === 'yearly') {
      count = Math.max(1, (y2 - y1) + 1);
    } else {
      count = Math.max(1, (y2 - y1) * 12 + (m2 - m1) + 1);
    }
    count = Math.min(120, count);
    $('txInstallments').value = count;
    infoEl.textContent = `Otomatik hesaplandı: ${count} taksit (${startVal} → ${endVal})`;
  }

  function openAddTxModal(opts = {}) {
    $('txForm').reset();
    $('txId').value = '';
    $('txSeriesId').value = '';
    $('txModalTitle').textContent = opts.instant ? '⚡ Anlık Ödeme Ekle' : 'Yeni Gelir / Gider';
    $('txRecurrenceBox').style.display = opts.instant ? 'none' : 'block';
    $('txEndDate').value = '';
    $('lblAutoInstallmentInfo').textContent = 'Bitiş tarihi girerseniz taksit sayısı otomatik hesaplanır.';
    $('txScopeBox').style.display = 'none';
    $('txSeriesHistoryBox').style.display = 'none';
    $('btnDeleteTx').style.display = 'none';

    setModalTxType(opts.type || 'expense');
    $('txCurrency').value = C.getBaseCurrency();
    $('txDate').value = opts.date || S.todayISO();
    $('txPaid').checked = Boolean(opts.instant);
    $('txInstallments').value = 1;
    $('txRecurrence').value = 'none';
    populateCardSelect('');
    $('txModal').classList.add('open');
    setTimeout(() => $('txTitle').focus(), 120);
  }

  function renderSeriesHistoryPanel(seriesId, currentTxId) {
    const box = $('txSeriesHistoryBox');
    if (!seriesId) {
      box.style.display = 'none';
      return;
    }
    const items = S.getSeriesTransactions(seriesId);
    if (items.length <= 1) {
      box.style.display = 'none';
      return;
    }
    box.style.display = 'block';
    const paidCount = items.filter((i) => i.is_paid).length;
    const paidTotal = items.filter((i) => i.is_paid).reduce((acc, i) => acc + i.amount, 0);
    const totalAmt = items.reduce((acc, i) => acc + i.amount, 0);
    const cur = items[0].currency;
    $('lblSeriesStats').textContent = `${paidCount}/${items.length} ödendi (${C.formatCompact(paidTotal, cur)} / ${C.formatCompact(totalAmt, cur)})`;

    const listEl = $('txSeriesHistoryList');
    listEl.innerHTML = items.map((it, idx) => `
      <div class="series-item ${it.id === currentTxId ? 'current' : ''}" data-jump-tx="${it.id}">
        <div style="display:flex; align-items:center; gap:7px;">
          <button type="button" class="tx-check ${it.is_paid ? 'checked' : ''}" style="width:22px; height:22px; min-width:22px; font-size:12px;" data-series-toggle="${it.id}">✓</button>
          <div>
            <strong>${it.due_date}</strong>
            <span style="color:var(--text-muted); margin-left:4px;">${it.installment_total > 1 ? `(${it.installment_index}/${it.installment_total})` : `#${idx + 1}`}</span>
          </div>
        </div>
        <strong class="num">${C.format(it.amount, it.currency)}</strong>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-series-toggle]').forEach((b) => {
      b.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        await S.togglePaid(b.dataset.seriesToggle);
        renderSeriesHistoryPanel(seriesId, currentTxId);
        // Eğer aktif kayıt değiştiyse checkbox'ı eşle
        if (b.dataset.seriesToggle === currentTxId) {
          const refreshed = S.getLocalTransactions().find((x) => x.id === currentTxId);
          if (refreshed) $('txPaid').checked = Boolean(refreshed.is_paid);
        }
      });
    });

    listEl.querySelectorAll('[data-jump-tx]').forEach((row) => {
      row.addEventListener('click', () => openEditTxModal(row.dataset.jumpTx));
    });
  }

  function openEditTxModal(id) {
    const tx = S.getLocalTransactions().find((t) => t.id === id);
    if (!tx) return;
    $('txForm').reset();
    $('txId').value = tx.id;
    $('txSeriesId').value = tx.series_id || '';
    $('txModalTitle').textContent = 'Kaydı Düzenle';
    $('txRecurrenceBox').style.display = 'none';
    $('txScopeBox').style.display = tx.series_id ? 'block' : 'none';
    $('btnDeleteTx').style.display = 'inline-flex';

    setModalTxType(tx.type);
    populateCategorySelects(tx.type, tx.category, tx.subcategory);
    $('txTitle').value = tx.title;
    $('txAmount').value = tx.amount;
    $('txCurrency').value = tx.currency;
    $('txDate').value = tx.due_date;
    $('txMethod').value = tx.payment_method;
    populateCardSelect(tx.card_id || '');
    $('txNotes').value = tx.notes || '';
    $('txPaid').checked = Boolean(tx.is_paid);
    $('txEditScope').value = 'single';

    renderSeriesHistoryPanel(tx.series_id, tx.id);
    $('txModal').classList.add('open');
  }

  function openCardModal(cardId = null) {
    $('cardForm').reset();
    const swatches = $('cardColorSwatches');
    let chosenColor = window.CARD_COLORS[0];

    if (cardId) {
      const c = S.getLocalCards().find((x) => x.id === cardId);
      if (!c) return;
      $('cardModalTitle').textContent = 'Kredi Kartını Düzenle';
      $('cardId').value = c.id;
      $('cardName').value = c.name;
      $('cardLast4').value = c.last4 || '';
      $('cardLimit').value = c.credit_limit;
      $('cardCurrency').value = c.currency || C.getBaseCurrency();
      $('cardCutoff').value = c.cutoff_day;
      $('cardDue').value = c.due_day;
      chosenColor = c.color || window.CARD_COLORS[0];
      $('btnDeleteCard').style.display = 'inline-flex';
    } else {
      $('cardModalTitle').textContent = 'Yeni Kredi Kartı';
      $('cardId').value = '';
      $('cardCurrency').value = C.getBaseCurrency();
      $('cardCutoff').value = 15;
      $('cardDue').value = 25;
      $('btnDeleteCard').style.display = 'none';
    }

    $('cardColor').value = chosenColor;
    swatches.innerHTML = window.CARD_COLORS.map((col) =>
      `<button type="button" class="swatch ${col === chosenColor ? 'active' : ''}" style="background:${col}" data-swatch="${col}"></button>`
    ).join('');
    swatches.querySelectorAll('[data-swatch]').forEach((b) => {
      b.addEventListener('click', () => {
        $('cardColor').value = b.dataset.swatch;
        swatches.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', s === b));
      });
    });

    $('cardModal').classList.add('open');
  }

  function openGroupModal() {
    const groups = S.getGroups();
    const activeId = S.getActiveGroupId();
    const allTxs = S.getLocalTransactions(true);

    const container = $('groupListContainer');
    container.innerHTML = groups.map((g) => {
      const count = allTxs.filter((t) => t.group_id === g.id).length;
      const isAct = g.id === activeId;
      return `
        <div class="group-item ${isAct ? 'active' : ''}" data-switch-group="${g.id}">
          <div>
            <div style="font-weight:800; font-size:14.5px;">${escapeHtml(g.name)} ${isAct ? '✓' : ''}</div>
            <div style="font-size:12px; color:var(--text-muted);">
              ${g.base_currency || 'TRY'} · ${count} kayıt ${g.invite_code ? `· Kod: <strong>${g.invite_code}</strong>` : '· Yerel'}
            </div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-rename-group="${g.id}">Adlandır</button>
        </div>
      `;
    }).join('');

    container.querySelectorAll('[data-switch-group]').forEach((row) => {
      row.addEventListener('click', async () => {
        await S.setActiveGroup(row.dataset.switchGroup);
        $('groupModal').classList.remove('open');
        showToast(`"${S.getActiveGroup().name}" grubuna geçildi`);
      });
    });

    container.querySelectorAll('[data-rename-group]').forEach((btn) => {
      btn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const grp = groups.find((x) => x.id === btn.dataset.renameGroup);
        const nextName = prompt('Yeni grup adı:', grp ? grp.name : '');
        if (nextName && nextName.trim()) {
          await S.renameGroup(btn.dataset.renameGroup, nextName.trim());
          openGroupModal();
          showToast('Grup adı güncellendi');
        }
      });
    });

    $('selNewGroupCurrency').value = C.getBaseCurrency();
    $('groupModal').classList.add('open');
  }

  function openGoalModal(id = null, preset = null) {
    $('goalForm').reset();
    if (id) {
      const g = S.getLocalGoals().find((x) => x.id === id);
      if (!g) return;
      $('goalModalTitle').textContent = 'Birikim Hedefini Düzenle';
      $('goalId').value = g.id;
      $('goalTitle').value = g.title;
      $('goalTarget').value = g.target_amount;
      $('goalCurrency').value = g.currency;
      $('goalCurrent').value = g.current_amount;
      $('goalMonthly').value = g.monthly_contribution;
      $('goalInflation').value = g.annual_inflation;
      $('goalReturn').value = g.annual_return;
      $('goalStartDate').value = g.start_date || S.todayISO();
      $('btnDeleteGoal').style.display = 'inline-flex';
    } else if (preset) {
      $('goalModalTitle').textContent = 'Geçmiş Senaryoyu Yeniden Hesapla';
      $('goalId').value = '';
      $('goalTitle').value = preset.title || '';
      $('goalTarget').value = preset.target_amount || '';
      $('goalCurrency').value = preset.currency || C.getBaseCurrency();
      $('goalCurrent').value = preset.current_amount || 0;
      $('goalMonthly').value = preset.monthly_contribution || '';
      $('goalInflation').value = preset.annual_inflation ?? 32;
      $('goalReturn').value = preset.annual_return ?? 40;
      $('goalStartDate').value = preset.start_date || S.todayISO();
      $('btnDeleteGoal').style.display = 'none';
    } else {
      $('goalModalTitle').textContent = 'Yeni Birikim Hedefi';
      $('goalId').value = '';
      $('goalCurrency').value = C.getBaseCurrency();
      $('goalInflation').value = S.getSettings().defaultInflation || 32;
      $('goalReturn').value = 40;
      $('goalStartDate').value = S.todayISO();
      $('btnDeleteGoal').style.display = 'none';
    }
    $('goalModal').classList.add('open');
  }

  function resetCatMgrForm() {
    $('catMgrEditId').value = '';
    $('catMgrEditIsCustom').value = '';
    $('catMgrName').value = '';
    $('catMgrSubs').value = '';
    $('catMgrColor').value = '#10b981';
    $('lblCatMgrFormTitle').textContent = 'Yeni Kategori Adı';
    $('btnCatMgrSave').textContent = '+ Kategori Ekle';
    $('btnCatMgrCancelEdit').style.display = 'none';
  }

  function openCategoryManagerModal() {
    resetCatMgrForm();
    renderCategoryManagerList();
    $('categoryManagerModal').classList.add('open');
  }

  function renderCategoryManagerList() {
    document.querySelectorAll('#catMgrTypeControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.cmtype === catMgrType);
    });
    const list = S.getAllCategories(catMgrType);
    const el = $('catMgrListContainer');
    el.innerHTML = list.map((c) => `
      <div class="cat-mgr-row">
        <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
          <span class="cat-mgr-dot" style="background:${c.color};"></span>
          <div style="min-width:0;">
            <div style="font-weight:700; font-size:13.5px;">${escapeHtml(c.name)}</div>
            <div class="hint-text" style="margin:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${(c.subs && c.subs.length) ? escapeHtml(c.subs.join(', ')) : 'Alt kategori yok'}</div>
          </div>
        </div>
        <div style="display:flex; gap:5px;">
          <button type="button" class="btn btn-secondary btn-sm" data-cm-edit="${escapeHtml(c.id)}" data-cm-custom="${c.isCustom ? '1' : '0'}">Düzenle</button>
          <button type="button" class="btn btn-danger btn-sm" data-cm-del="${escapeHtml(c.id)}" data-cm-custom="${c.isCustom ? '1' : '0'}">Sil</button>
        </div>
      </div>
    `).join('');

    el.querySelectorAll('[data-cm-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = list.find((x) => x.id === b.dataset.cmEdit);
        if (!item) return;
        $('catMgrEditId').value = item.id;
        $('catMgrEditIsCustom').value = item.isCustom ? '1' : '0';
        $('catMgrName').value = item.name;
        $('catMgrColor').value = item.color || '#10b981';
        $('catMgrSubs').value = (item.subs || []).join(', ');
        $('lblCatMgrFormTitle').textContent = 'Kategoriyi Düzenle';
        $('btnCatMgrSave').textContent = 'Değişiklikleri Kaydet';
        $('btnCatMgrCancelEdit').style.display = 'inline-flex';
        $('catMgrName').focus();
      });
    });

    el.querySelectorAll('[data-cm-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        const item = list.find((x) => x.id === b.dataset.cmDel);
        if (!confirm(`"${item ? item.name : 'Bu'}" kategorisi listeden silinsin mi?`)) return;
        await S.deleteCategory(catMgrType, b.dataset.cmDel, b.dataset.cmCustom === '1');
        renderCategoryManagerList();
        showToast('Kategori silindi');
      });
    });
  }

  function syncHomeSubTabs() {
    document.querySelectorAll('#homeSubTabControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.hometab === homeSubTab);
    });
    $('homeTxPanel').style.display = homeSubTab === 'tx' ? 'block' : 'none';
    $('homeCardsPanel').style.display = homeSubTab === 'cards' ? 'block' : 'none';
  }

  function syncTxScopeButtons() {
    document.querySelectorAll('#txScopeControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.scope === txScope);
    });
  }

  function updateFilterChips() {
    document.querySelectorAll('#homeFilters .chip').forEach((ch) => {
      ch.classList.toggle('active', ch.dataset.filter === activeFilter);
    });
  }

  // ==================== OLAY DİNLEYİCİLERİ ====================
  function bindEvents() {
    // Alt menü geçişleri
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeView = btn.dataset.view;
        document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.view-section').forEach((sec) => sec.classList.toggle('active', sec.id === `view-${activeView}`));
        renderAll();
      });
    });

    // Çoklu grup seçici
    $('btnOpenGroupSwitcher').addEventListener('click', openGroupModal);
    $('btnOpenGroupsFromSettings').addEventListener('click', openGroupModal);
    $('newGroupForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const grp = await S.createGroup($('inpNewGroupName').value, $('selNewGroupCurrency').value);
        $('inpNewGroupName').value = '';
        $('groupModal').classList.remove('open');
        showToast(`"${grp.name}" oluşturuldu ve seçildi`);
      } catch (err) {
        alert('Grup oluşturma hatası: ' + err.message);
      }
    });

    // Ay değiştirme
    $('btnPrevMonth').addEventListener('click', () => { currentYm = A.shiftMonthKey(currentYm, -1); renderAll(); });
    $('btnNextMonth').addEventListener('click', () => { currentYm = A.shiftMonthKey(currentYm, 1); renderAll(); });
    $('lblCurrentMonth').addEventListener('click', () => {
      currentYm = A.getCurrentPeriodYm();
      renderAll();
      showToast('Güncel döneme dönüldü');
    });

    $('btnSyncBadge').addEventListener('click', () => {
      document.querySelector('.nav-item[data-view="settings"]').click();
    });

    // Para birimi seçiciler
    $('selQuickCurrency').addEventListener('change', (e) => {
      C.setBaseCurrency(e.target.value);
      renderAll();
    });
    $('selSettingsBaseCurrency').addEventListener('change', (e) => {
      C.setBaseCurrency(e.target.value);
      renderAll();
      showToast(`Ana para birimi ${e.target.value} olarak güncellendi`);
    });

    // Özet alt sekmeler (Ödemeler vs Kartlar)
    document.querySelectorAll('#homeSubTabControl .seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        homeSubTab = b.dataset.hometab;
        syncHomeSubTabs();
        renderHome();
      });
    });

    // Seçili Ay vs Tüm Zamanlar
    document.querySelectorAll('#txScopeControl .seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        txScope = b.dataset.scope;
        syncTxScopeButtons();
        renderHome();
      });
    });

    $('btnOpenAdd').addEventListener('click', () => openAddTxModal({ instant: false }));
    $('btnOpenInstant').addEventListener('click', () => openAddTxModal({ instant: true }));
    $('btnOpenCardModal').addEventListener('click', () => openCardModal());
    $('btnAddOnSelectedDay').addEventListener('click', () => openAddTxModal({ date: selectedDay }));

    document.querySelectorAll('#homeFilters .chip').forEach((ch) => {
      ch.addEventListener('click', () => {
        activeFilter = ch.dataset.filter;
        updateFilterChips();
        renderHome();
      });
    });

    $('txtSearch').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderHome();
    });

    // Modal kapatma
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => $(btn.dataset.close).classList.remove('open'));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.remove('open'); });
    });

    // İşlem formu
    document.querySelectorAll('[data-txtype]').forEach((b) => {
      b.addEventListener('click', () => setModalTxType(b.dataset.txtype));
    });
    $('txCategory').addEventListener('change', (e) => updateSubcategorySelect(modalTxType, e.target.value));
    $('txMethod').addEventListener('change', toggleCardPickerVisibility);

    $('txForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('txId').value;
      const payload = {
        type: modalTxType,
        title: $('txTitle').value,
        amount: parseFloat($('txAmount').value),
        currency: $('txCurrency').value,
        category: $('txCategory').value,
        subcategory: $('txSubcategory').value,
        due_date: $('txDate').value,
        payment_method: $('txMethod').value,
        card_id: $('txMethod').value === 'card' ? ($('txCardId').value || null) : null,
        recurrence: $('txRecurrence').value,
        installment_total: parseInt($('txInstallments').value, 10) || 1,
        notes: $('txNotes').value,
        is_paid: $('txPaid').checked
      };

      if (id) {
        const scope = $('txSeriesId').value ? $('txEditScope').value : 'single';
        await S.updateTransaction(id, payload, scope);
        showToast('Kayıt güncellendi');
      } else {
        const created = await S.addTransaction(payload);
        showToast(created.length > 1 ? `${created.length} taksit/tekrar oluşturuldu` : 'Kayıt eklendi');
      }
      $('txModal').classList.remove('open');
    });

    $('btnDeleteTx').addEventListener('click', async () => {
      const id = $('txId').value;
      const hasSeries = Boolean($('txSeriesId').value);
      const scope = hasSeries ? $('txEditScope').value : 'single';
      if (!confirm(scope === 'future' ? 'Bu ve sonraki tüm bağlı kayıtlar silinsin mi?' : 'Bu kayıt silinsin mi?')) return;
      await S.deleteTransaction(id, scope);
      $('txModal').classList.remove('open');
      showToast('Kayıt silindi');
    });

    // Kredi Kartı formu
    $('cardForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await S.saveCard({
        id: $('cardId').value || null,
        name: $('cardName').value,
        last4: $('cardLast4').value,
        credit_limit: $('cardLimit').value,
        currency: $('cardCurrency').value,
        cutoff_day: $('cardCutoff').value,
        due_day: $('cardDue').value,
        color: $('cardColor').value
      });
      $('cardModal').classList.remove('open');
      showToast('Kredi kartı kaydedildi');
    });

    $('btnDeleteCard').addEventListener('click', async () => {
      const id = $('cardId').value;
      if (!id || !confirm('Bu kredi kartı silinsin mi? (Bağlı harcamalar silinmez)')) return;
      await S.deleteCard(id);
      $('cardModal').classList.remove('open');
      showToast('Kart silindi');
    });

    // Analiz enflasyon
    $('inpAnalysisInflation').addEventListener('input', () => renderAnalytics());

    // Birikim hedefi formu
    $('btnOpenGoalModal').addEventListener('click', () => openGoalModal());
    $('btnGoalMaxMonthly').addEventListener('click', () => {
      const base = C.getBaseCurrency();
      const targetCur = $('goalCurrency').value || base;
      const sum = A.summarizeMonth(S.getLocalTransactions(), currentYm, base);
      if (sum.remainingIncome <= 0) {
        showToast('Bu dönem için artı kalan gelir bulunmuyor.');
        return;
      }
      const converted = C.convert(sum.remainingIncome, base, targetCur);
      $('goalMonthly').value = Math.floor(converted);
      showToast(`Dönem kalan geliri (${C.format(converted, targetCur)}) aktarıldı`);
    });

    $('goalForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const saved = await S.saveGoal({
        id: $('goalId').value || null,
        title: $('goalTitle').value,
        target_amount: $('goalTarget').value,
        currency: $('goalCurrency').value,
        current_amount: $('goalCurrent').value,
        monthly_contribution: $('goalMonthly').value,
        annual_inflation: $('goalInflation').value,
        annual_return: $('goalReturn').value,
        start_date: $('goalStartDate').value
      });
      const plan = A.calculateSavingsPlan(saved);
      S.addSavingsHistory({
        title: saved.title,
        target_amount: saved.target_amount,
        current_amount: saved.current_amount,
        monthly_contribution: saved.monthly_contribution,
        currency: saved.currency,
        annual_inflation: saved.annual_inflation,
        annual_return: saved.annual_return,
        start_date: saved.start_date,
        targetDateText: plan.targetDateText
      });
      $('goalModal').classList.remove('open');
      showToast(`Birikim planı kaydedildi (${plan.targetDateText})`);
    });
    $('btnDeleteGoal').addEventListener('click', async () => {
      const id = $('goalId').value;
      if (!id || !confirm('Bu birikim hedefi silinsin mi?')) return;
      await S.deleteGoal(id);
      $('goalModal').classList.remove('open');
      showToast('Hedef silindi');
    });

    // Tam Ekran Giriş, Kayıt & Şifremi Unuttum
    document.querySelectorAll('#authModeControl .seg-btn').forEach((b) => {
      b.addEventListener('click', () => setAuthMode(b.dataset.authmode));
    });

    $('btnForgotPassword').addEventListener('click', () => {
      setAuthMode('reset');
      setTimeout(() => $('authInputEmail').focus(), 80);
    });

    $('btnBackToLogin').addEventListener('click', () => {
      if (S.isRecoveryMode()) S.exitRecoveryMode();
      setAuthMode('login');
    });

    $('authScreenForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = $('authInputEmail').value.trim();
      const pass = $('authInputPass').value;
      const passConfirm = $('authInputPassConfirm').value;
      const name = $('authInputName').value.trim();
      const btn = $('btnAuthSubmit');
      showAuthMsg('');

      if (authMode === 'recovery' && pass !== passConfirm) {
        showAuthMsg('Girdiğiniz yeni şifreler birbiriyle eşleşmiyor.', 'error');
        return;
      }

      btn.disabled = true;
      const loadingLabels = {
        login: 'Giriş yapılıyor...',
        signup: 'Hesap oluşturuluyor...',
        reset: 'Bağlantı gönderiliyor...',
        recovery: 'Şifre güncelleniyor...'
      };
      btn.textContent = loadingLabels[authMode] || 'İşleniyor...';

      try {
        if (authMode === 'signup') {
          const remember = Boolean($('chkRememberMe').checked);
          const res = await S.signUp(email, pass, name, remember);
          if (res.session) {
            showToast('Hesap oluşturuldu, hoş geldiniz!');
          } else {
            showAuthMsg('Kayıt başarılı! E-posta doğrulaması açıksa e-postanızı onaylayıp giriş yapın.', 'success');
            setAuthMode('login');
          }
        } else if (authMode === 'reset') {
          await S.resetPassword(email);
          showAuthMsg('Şifre sıfırlama bağlantısı e-posta adresinize gönderildi. Gelen kutunuzu ve spam klasörünü kontrol edin.', 'success');
        } else if (authMode === 'recovery') {
          await S.updatePassword(pass);
          $('authInputPass').value = '';
          $('authInputPassConfirm').value = '';
          setAuthMode('login');
          showToast('Şifreniz başarıyla güncellendi!');
        } else {
          const remember = Boolean($('chkRememberMe').checked);
          await S.signIn(email, pass, remember);
          showToast('Hoş geldiniz!');
        }
      } catch (err) {
        showAuthMsg(err.message || 'İşlem sırasında bir hata oluştu.', 'error');
      } finally {
        btn.disabled = false;
        const doneLabels = {
          login: 'Giriş Yap',
          signup: 'Hesap Oluştur',
          reset: 'Sıfırlama Bağlantısı Gönder',
          recovery: 'Yeni Şifreyi Kaydet'
        };
        btn.textContent = doneLabels[authMode] || 'Devam Et';
      }
    });

    // Hesap & Ortak Bütçe
    $('btnCopyInvite').addEventListener('click', () => {
      const code = $('lblInviteCode').textContent;
      if (navigator.clipboard) navigator.clipboard.writeText(code);
      showToast(`Davet kodu kopyalandı: ${code}`);
    });

    $('btnJoinGroup').addEventListener('click', async () => {
      const code = $('inpJoinCode').value.trim().toUpperCase();
      if (!code) return showToast('Lütfen davet kodu girin');
      try {
        const cs = S.getCloudState();
        const displayName = cs.user?.user_metadata?.display_name || cs.user?.email?.split('@')[0] || 'Üye';
        const grp = await S.joinSharedGroup(code, displayName);
        $('inpJoinCode').value = '';
        showToast(`"${grp.name}" ortak bütçesine katıldınız!`);
      } catch (err) {
        alert('Katılım hatası: ' + err.message);
      }
    });

    $('btnPullCloud').addEventListener('click', async () => {
      await S.pullFromCloud();
      showToast('Veriler buluttan yenilendi');
    });

    $('btnSignOut').addEventListener('click', async () => {
      await S.signOut();
      $('authInputPass').value = '';
      setAuthMode('login');
      showToast('Oturum kapatıldı');
    });

    // 20+ Kur arama & kaydetme
    $('txtCurrencySearch').addEventListener('input', (e) => {
      currencySearchQuery = e.target.value;
      renderCurrencyRatesList();
    });

    $('btnRefreshRates').addEventListener('click', async () => {
      const res = await C.fetchLiveRates();
      renderAll();
      showToast(res.ok ? 'Anlık döviz ve altın kurları güncellendi' : 'Kur güncellenemedi (çevrimdışı)');
    });

    $('btnSaveManualRates').addEventListener('click', () => {
      $('ratesListBox').querySelectorAll('[data-rate-code]').forEach((inp) => {
        C.setManualRate(inp.dataset.rateCode, inp.value);
      });
      renderAll();
      showToast('Kurlar kaydedildi');
    });


    // Gizlilik Modu (Tutarları Maskele)
    $('btnTogglePrivacy').addEventListener('click', () => {
      const next = !S.getSettings().privacyMode;
      S.saveSettings({ privacyMode: next });
      applyPrivacyMode(next);
      showToast(next ? 'Gizlilik modu açıldı' : 'Gizlilik modu kapatıldı');
    });

    // Ödeme Gücü Değişimi modal sekmeleri
    document.querySelectorAll('#freedomTabControl .seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        freedomTab = b.dataset.ftab;
        syncFreedomTabs();
      });
    });

    // 5 Yıllık Projeksiyon seçici
    $('selProjectionHorizon').addEventListener('change', (e) => {
      projectionMonths = parseInt(e.target.value, 10) || 12;
      renderAnalytics();
    });

    // Başlangıç + Bitiş tarihinden otomatik taksit hesaplama
    $('txDate').addEventListener('change', recalcInstallmentsFromDates);
    $('txEndDate').addEventListener('change', recalcInstallmentsFromDates);
    $('txRecurrence').addEventListener('change', recalcInstallmentsFromDates);

    // Analizde Kart Hariç Filtresi
    $('chkExcludeCardAnalytics').addEventListener('change', (e) => {
      S.saveSettings({ excludeCardInAnalytics: e.target.checked });
      renderAnalytics();
      showToast(e.target.checked ? 'Kredi kartı harcamaları analizden hariç tutuldu' : 'Tüm harcamalar analize dahil edildi');
    });

    // Birikim / Finansal Gelişim Alt Sekmeleri & 16 Soruluk Test
    document.querySelectorAll('#savingsSubTabControl .seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        savingsSubTab = b.dataset.stab;
        renderSavings();
      });
    });

    $('btnStartFinanceTest').addEventListener('click', openFinanceTestModal);
    $('btnQuizPrev').addEventListener('click', () => {
      if (quizStep > 0) { quizStep--; renderQuizStep(); }
    });
    $('btnQuizNext').addEventListener('click', () => {
      const q = FC.QUESTIONS[quizStep];
      if (quizAnswers[q.id] === undefined) {
        showToast('Lütfen bir seçenek işaretleyin');
        return;
      }
      if (quizStep < FC.QUESTIONS.length - 1) {
        quizStep++;
        renderQuizStep();
      } else {
        const res = FC.evaluateAnswers(quizAnswers);
        $('financeTestModal').classList.remove('open');
        renderFinanceCoachPanel();
        showToast(`Finans Skorunuz: ${res.totalScore} (${res.level.label})`);
      }
    });

    // Kategori Yönetimi Modalı
    $('btnOpenCategoryManager').addEventListener('click', openCategoryManagerModal);
    document.querySelectorAll('#catMgrTypeControl .seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        catMgrType = b.dataset.cmtype;
        resetCatMgrForm();
        renderCategoryManagerList();
      });
    });
    $('btnCatMgrCancelEdit').addEventListener('click', resetCatMgrForm);
    $('catMgrForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const editId = $('catMgrEditId').value;
      const isCustom = $('catMgrEditIsCustom').value === '1';
      const name = $('catMgrName').value.trim();
      if (!name) return;
      const subs = $('catMgrSubs').value.split(',').map((s) => s.trim()).filter(Boolean);
      const color = $('catMgrColor').value || '#10b981';

      if (editId) {
        await S.updateCategory(catMgrType, editId, isCustom, { name, subs, color });
        showToast(`"${name}" kategorisi güncellendi`);
      } else {
        await S.addCustomCategory(catMgrType, name, subs, color);
        showToast(`"${name}" kategorisi eklendi`);
      }
      resetCatMgrForm();
      renderCategoryManagerList();
    });
    $('btnResetDefaultCats').addEventListener('click', () => {
      if (!confirm('Varsayılan gelir/gider kategorileri ilk haline sıfırlansın mı?')) return;
      S.resetDefaultCategories();
      renderCategoryManagerList();
      showToast('Varsayılan kategoriler geri yüklendi');
    });

    // Özel Renk Seçici, Maaş Günü (Dönem Başlangıcı) & Liste Görünüm Anahtarları
    $('inpCustomAccent').addEventListener('input', (e) => {
      S.saveSettings({ accentColor: e.target.value });
      applyAccentColor(e.target.value);
    });
    $('inpCustomAccent').addEventListener('change', () => {
      renderSettings();
      showToast('Özel vurgu rengi kaydedildi');
    });

    $('selPeriodStartDay').addEventListener('change', (e) => {
      const day = parseInt(e.target.value, 10) || 1;
      S.saveSettings({ periodStartDay: day });
      currentYm = A.getCurrentPeriodYm();
      renderAll();
      showToast(day === 1 ? 'Takvim ayı görünümüne geçildi' : `Bütçe dönemi ayın ${day}. gününe ayarlandı`);
    });

    $('chkShowInstallmentBar').addEventListener('change', (e) => {
      S.saveSettings({ showInstallmentProgress: e.target.checked });
      renderAll();
    });

    $('chkCompactLayout').addEventListener('change', (e) => {
      S.saveSettings({ compactLayout: e.target.checked });
      applyCompactLayout(e.target.checked);
    });

    // Dönemler Arası Yatay Kaydırma (Swipe)
    let touchStartX = 0, touchStartY = 0, touchIgnore = false;
    const shellEl = $('appMainShell');
    shellEl.addEventListener('touchstart', (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      touchIgnore = Boolean(e.target.closest('.filter-bar, input, select, textarea, canvas, svg'));
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });
    shellEl.addEventListener('touchend', (e) => {
      if (touchIgnore || !e.changedTouches || !e.changedTouches.length) return;
      if (activeView !== 'home' && activeView !== 'calendar') return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 68 && Math.abs(dx) > Math.abs(dy) * 1.45) {
        currentYm = A.shiftMonthKey(currentYm, dx < 0 ? 1 : -1);
        renderAll();
        showToast(A.getPeriodRange(currentYm).shortLabel);
      }
    }, { passive: true });

    // Tema & Export / Import
    $('selTheme').addEventListener('change', (e) => {
      S.saveSettings({ theme: e.target.value });
      applyTheme(e.target.value);
      if (activeView === 'analytics') renderAnalytics();
      if (activeView === 'savings') renderSavings();
    });

    const getExportScope = () => (txScope === 'all' && activeView === 'home' ? 'ALL' : currentYm);
    const doPdf = () => E.exportPDF(S.getLocalTransactions(), getExportScope(), C.getBaseCurrency());
    const doCsv = () => E.exportCSV(S.getLocalTransactions(), getExportScope());
    $('btnExportPdf').addEventListener('click', doPdf);
    $('btnExportPdfTop').addEventListener('click', doPdf);
    $('btnExportCsv').addEventListener('click', doCsv);
    $('btnExportCsvTop').addEventListener('click', doCsv);

    $('btnExportJson').addEventListener('click', () => { E.exportJSON(); showToast('JSON yedeği indirildi'); });
    $('fileImportJson').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        showToast('Yedek aktarılıyor ve bulutla eşitleniyor...');
        const res = await E.importJSON(file);
        renderAll();
        showToast(`${res.txCount} işlem${res.cardCount ? `, ${res.cardCount} kart` : ''} başarıyla aktarıldı!`);
      } catch (err) {
        alert('Yedek yükleme hatası: ' + err.message);
      }
      e.target.value = '';
    });

    $('btnLoadSample').addEventListener('click', async () => {
      if (!confirm('Örnek veriler yüklensin mi? (Mevcut gerçek kayıtlarınız korunur, istediğiniz zaman tek tıkla örnek verileri temizleyebilirsiniz.)')) return;
      await S.loadSampleData();
      showToast('Örnek ödemeler, kredi kartları ve hedef yüklendi');
    });

    $('btnClearSample').addEventListener('click', handleClearSampleData);

    $('btnClearLocal').addEventListener('click', async () => {
      if (!confirm('DİKKAT: Aktif bütçe grubundaki TÜM gerçek ve örnek kayıtlar, kartlar ve hedefler hem cihazdan hem buluttan kalıcı olarak silinsin mi?')) return;
      await S.clearLocalData();
      showToast('Aktif grup tamamen temizlendi');
    });
  }

  // ==================== BAŞLATMA ====================
  async function boot() {
    const initSettings = S.getSettings();
    applyTheme(initSettings.theme || 'system');
    applyAccentColor(initSettings.accentColor || '#059669');
    applyPrivacyMode(Boolean(initSettings.privacyMode));
    applyCompactLayout(Boolean(initSettings.compactLayout));
    populateAllCurrencySelects();
    registerSW();
    bindEvents();

    // Beni Hatırla & kayıtlı e-posta tercihini forma uygula
    $('chkRememberMe').checked = S.getRememberMe();
    const savedEmail = S.getRememberedEmail();
    if (savedEmail) $('authInputEmail').value = savedEmail;

    S.onChange(() => renderAll());

    // Kayıtlı oturum varsa 0 ms içinde doğrudan uygulamayı aç (giriş ekranı gösterme)
    const restoredInstantly = S.restoreCachedSessionSync();
    renderAll();

    C.fetchLiveRates().then(() => renderAll());
    await S.initSupabase();
    if (!restoredInstantly || !S.getCloudState().connected) {
      renderAll();
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
