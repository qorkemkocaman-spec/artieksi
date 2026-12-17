// ArtıEksi PWA v3.9.22 — Ana Uygulama Denetleyicisi
(() => {
  if (window.PAYMENT_METHODS && !window.PAYMENT_METHODS.overdraft) {
    window.PAYMENT_METHODS.overdraft = { label: 'Ek Hesap / KMH', icon: '🔻' };
  }
  const S = window.StorageService;
  const C = window.CurrencyService;
  const A = window.AnalyticsService;
  const SK = window.SankeyRenderer;
  const TM = window.TreemapRenderer;
  const FC = window.FinanceCoach;
  const M = window.TxMeta;
  const X = window.ExtensionsService;
  const E = window.ExportService;

  const now = new Date();
  let lastAppliedPeriodStartDay = S.getSettings().periodStartDay || 1;
  let currentYm = A.getCurrentPeriodYm();
  let selectedDay = S.todayISO();
  let activeView = 'home';
  let homeSubTab = 'tx'; // 'tx' | 'cards' | 'assets'
  let txScope = 'month'; // 'month' | 'all'
  let activeFilter = 'all';
  let activeTagFilter = 'all';
  let analyticsTagFilter = 'all';
  let cmpMode = 'prev'; // 'prev' | 'avg6'
  let searchQuery = '';
  let globalSearchMode = false;
  let searchScopeAll = true;
  let bulkSelectMode = false;
  let bulkSelectedIds = new Set();
  let lastFilteredTxIds = [];
  let currencySearchQuery = '';
  let modalTxType = 'expense';
  let authMode = 'login';
  let projectionMonths = 12;
  let freedomTab = 'periods'; // 'periods' | 'debts' | 'payoff'
  let savingsSubTab = 'planner';
  let catMgrType = 'expense';
  let collapsedGroups = { unpaid: false, paid: false };
  let quizStep = 0;
  let quizAnswers = {};

  // Kartopu/Çığ & CSV & PIN geçici durumları
  let payoffState = { extraMonthly: 0, lumpSum: 0, rolloverPower: true, rateOverrides: {} };
  let csvParsedData = null;
  let csvPreviewTxs = [];
  let csvPreviewChecked = [];
  let csvPreviewFilter = 'all';
  const expandedStatementIds = new Set();
  const stmtDrawerCatFilter = {};
  const stmtDrawerSearch = {};
  let merchantRuleSearchQuery = '';
  let merchantRuleTypeFilter = 'all';
  let pendingModalScope = 'month';
  let csvAllowDuplicateOnce = false;
  let stmtSplitTotalAmt = 0;
  let annualReportYear = Number(currentYm.slice(0, 4)) || new Date().getFullYear();
  let annualShowAllCats = false;
  let nextCardLoadExpanded = false;
  let csvImportQueue = [];
  let csvQueueIndex = 0;
  let csvQueueImportedCount = 0;
  const APP_VERSION = 'v3.9.22';
  let helpActiveTab = 'guide';
  let helpSearchQuery = '';
  let pinUnlocked = false;
  let pinFlowMode = 'unlock'; // 'unlock' | 'setup1' | 'setup2' | 'disable'
  let pinBuffer = '';
  let pinFirstEntry = '';
  let pinFailCount = 0;
  let pinLockedUntil = 0;
  let lastHiddenAt = 0;

  let chart12Instance = null;
  let chartCatInstance = null;
  let chartNetWorthInstance = null;
  let chartWhatIfInstance = null;
  let goalCharts = {};

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function safeColor(color, fallback = '#64748b') {
    const c = String(color || '').trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c)) return c;
    if (/^(?:rgb|hsl)a?\(\s*[0-9.,%\s/]+\)$/i.test(c)) return c;
    if (/^var\(--[a-z0-9_-]+\)$/i.test(c)) return c;
    return fallback;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2700);
  }

  let globalLoadingDepth = 0;
  let globalProgressVal = 0;
  let globalProgressTicker = null;
  let globalProgressHideTimer = null;

  function startGlobalLoading(message = 'Kaydediliyor...') {
    const bar = $('globalProgressBar');
    const fill = $('globalProgressFill');
    const pill = $('globalLoadingPill');
    const txt = $('globalLoadingText');
    if (globalProgressHideTimer) {
      clearTimeout(globalProgressHideTimer);
      globalProgressHideTimer = null;
    }
    globalLoadingDepth++;
    if (txt && message) txt.textContent = message;
    if (pill && message) pill.classList.add('active');
    if (bar && fill) {
      bar.classList.add('active');
      if (globalLoadingDepth === 1) {
        globalProgressVal = 18;
        fill.style.width = `${globalProgressVal}%`;
      }
      if (!globalProgressTicker) {
        globalProgressTicker = setInterval(() => {
          if (globalProgressVal < 88) {
            globalProgressVal = Math.min(88, globalProgressVal + Math.max(2, (90 - globalProgressVal) * 0.14));
            if ($('globalProgressFill')) $('globalProgressFill').style.width = `${globalProgressVal.toFixed(0)}%`;
          }
        }, 180);
      }
    }
  }

  function updateGlobalLoading(pct, message = null) {
    if (typeof pct === 'number' && !isNaN(pct)) {
      globalProgressVal = Math.max(globalProgressVal, Math.min(96, pct));
      if ($('globalProgressFill')) $('globalProgressFill').style.width = `${globalProgressVal}%`;
    }
    if (message && $('globalLoadingText')) $('globalLoadingText').textContent = message;
  }

  function stopGlobalLoading() {
    globalLoadingDepth = Math.max(0, globalLoadingDepth - 1);
    if (globalLoadingDepth > 0) return;
    if (globalProgressTicker) {
      clearInterval(globalProgressTicker);
      globalProgressTicker = null;
    }
    const bar = $('globalProgressBar');
    const fill = $('globalProgressFill');
    const pill = $('globalLoadingPill');
    if (fill) fill.style.width = '100%';
    globalProgressHideTimer = setTimeout(() => {
      if (bar) bar.classList.remove('active');
      if (pill) pill.classList.remove('active');
      if (fill) fill.style.width = '0%';
      globalProgressVal = 0;
    }, 240);
  }

  async function runWithLoading(message, asyncFn, btnEl = null) {
    if (btnEl && btnEl.dataset.busy === '1') return;
    let prevHtml = '';
    if (btnEl) {
      btnEl.dataset.busy = '1';
      prevHtml = btnEl.innerHTML;
      btnEl.disabled = true;
      btnEl.classList.add('is-loading');
      btnEl.innerHTML = `<span class="mini-spinner"></span> <span>${escapeHtml(message)}</span>`;
    }
    startGlobalLoading(message);
    try {
      return await asyncFn();
    } finally {
      stopGlobalLoading();
      if (btnEl) {
        delete btnEl.dataset.busy;
        btnEl.disabled = false;
        btnEl.classList.remove('is-loading');
        btnEl.innerHTML = prevHtml;
      }
    }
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
    ['txCurrency', 'cardCurrency', 'goalCurrency', 'assetCurrency', 'selNewGroupCurrency', 'selSettingsBaseCurrency'].forEach((id) => {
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
  function switchView(viewName, skipRender = false) {
    if (!viewName) return;
    activeView = viewName;
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === activeView));
    document.querySelectorAll('.view-section').forEach((sec) => sec.classList.toggle('active', sec.id === `view-${activeView}`));
    if (!skipRender) renderAll();
  }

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

  function highlightSearchMatch(text, rawQuery) {
    const safe = escapeHtml(text || '');
    const tokens = String(rawQuery || '').trim().split(/\s+/).filter((t) => t.length >= 2);
    if (!tokens.length) return safe;
    // Türkçe karakter duyarsız vurgulama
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
    // normalizeTrSearchText uzunluğu koruyorsa (tekil harf değişimi) indeks bazlı kes, yoksa doğrudan dön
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

  function collectDeepSearchResults(sourceTxs, cardsMap, rawQuery, base) {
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
      // Filtre (ödenmemiş/ödenmiş/kart/etiket) kontrolü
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

      // Ekstre detayı olan bir işlemde alt kalemleri de tara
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

        // Eğer kullanıcı ana ekstre kaydının adını/kartını arıyorsa (ör. "Ziraat") ve bu sorgu tüm satırlara uyuyorsa ana ekstre kartını göster (çift sayım olmasın)
        if (parentMatchesQuery && (matchedSubs.length === 0 || matchedSubs.length === meta.statementItems.length)) {
          const typeOk = (activeFilter !== 'expense' || tx.type === 'expense')
            && (activeFilter !== 'income' || tx.type === 'income')
            && (activeFilter !== 'installment' || tx.installment_total > 1);
          if (typeOk) {
            const valBase = C.convert(tx.amount, tx.currency, base);
            const ym = A.getMonthKey(tx.due_date);
            results.push({ kind: 'tx', date: tx.due_date, ym, tx });
            directTxIds.push(tx.id);
            addSummary(ym, srcLabel, srcColor, valBase, tx.type === 'income');
          }
          return;
        }

        // Aksi halde (ör. "Migros", "Trendyol", "Eczane", "Ziraat File") eşleşen ekstre alt kalemlerini doğrudan listele
        if (matchedSubs.length > 0) {
          matchedSubs.forEach(({ it, origIdx }) => {
            const itemDate = it.date || tx.due_date;
            const ym = A.getMonthKey(itemDate);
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

      // Normal tekil işlem
      if (!parentMatchesQuery) return;
      if (activeFilter === 'expense' && tx.type !== 'expense') return;
      if (activeFilter === 'income' && tx.type !== 'income') return;
      if (activeFilter === 'installment' && !(tx.installment_total > 1)) return;

      const valBase = C.convert(tx.amount, tx.currency, base);
      const ym = A.getMonthKey(tx.due_date);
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
    const it = hit.item;
    const tx = hit.parentTx;
    const expCats = S.getAllCategories('expense');
    const incCats = S.getAllCategories('income');
    const catList = it.type === 'income' ? incCats : expCats;
    const catOpts = catList.map((c) => `<option value="${escapeHtml(c.name)}" ${c.name === it.category ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
    const dtFmt = hit.date && hit.date.length >= 10 ? `${hit.date.slice(8, 10)}.${hit.date.slice(5, 7)}.${hit.date.slice(0, 4)}` : '';
    const instPill = it.instTot > 1 ? `<span class="pill pill-info">${it.instIdx}/${it.instTot} Taksit</span>` : '';
    const refPill = it.type === 'income' ? `<span class="pill" style="color:var(--primary); border-color:var(--primary);">İade</span>` : '';
    const parentMonth = A.formatMonthLabel(A.getMonthKey(tx.due_date), true);

    return `
      <div class="deep-hit-card" data-jump-stmt-tx="${tx.id}" data-jump-stmt-query="${escapeHtml(it.title)}">
        <div class="deep-hit-badge">📑</div>
        <div class="tx-info">
          <div class="tx-title">${highlightSearchMatch(it.title, rawQuery)}</div>
          <div class="tx-meta" style="margin-top:4px;">
            <span class="pill">${dtFmt}</span>
            <select class="stmt-item-cat-select" data-stmt-cat-tx="${tx.id}" data-stmt-cat-idx="${hit.origIdx}" title="Kategoriyi değiştir">
              ${catOpts}
            </select>
            <span class="pill" style="border-color:${hit.cardColor}; color:var(--text);">💳 ${escapeHtml(hit.cardName)} · ${escapeHtml(parentMonth)}</span>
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

    // Ek Hesap / Avans (KMH) bakiyesini ÇİFT SAYIM YAPMADAN güncel ve gelecek dönemlere yansıt:
    // Kullanıcının girdiği Ek Hesap bakiyesi, bugüne kadar ödenmiş işlemler sonrası eldeki GERÇEK güncel eksi bakiyedir.
    const nwHome = X.computeNetWorth(txs, base);
    const odDebt = nwHome.totalOverdraftDebt > 0.01 ? nwHome.totalOverdraftDebt : 0;
    const activePeriodYm = A.getCurrentPeriodYm();
    const isCurrentPeriod = !isAllScope && currentYm === activePeriodYm;
    const isFuturePeriod = !isAllScope && currentYm > activePeriodYm;

    const calcPendingIncome = (periodSum) => {
      if (periodSum.receivedIncome > 0.01 || periodSum.paidExpense <= 0.01) {
        return Math.max(0, periodSum.totalIncome - periodSum.receivedIncome);
      }
      // Giderler ödendi işaretlenip bugünkü/geçmiş gelirler tiklenmediyse yalnızca gelecek tarihli gelirleri bekliyor say
      return periodSum.items
        .filter((t) => t.type === 'income' && !t.is_paid && t.due_date > today)
        .reduce((acc, t) => acc + C.convert(t.amount, t.currency, base), 0);
    };

    let heroLabel = isAllScope ? 'Tüm Zamanlar Kalan Net' : 'Aylık Kalan Gelir';
    let effectiveRemaining = Number(sum.remainingIncome.toFixed(2));
    let heroOdNoteHtml = '';

    if (odDebt > 0) {
      const activeSum = isCurrentPeriod ? sum : A.summarizeMonth(txs, activePeriodYm, base);
      const activePendingInc = calcPendingIncome(activeSum);
      const activeEndCash = Number((-odDebt + activePendingInc - activeSum.unpaidExpense).toFixed(2));
      const rawSign = sum.remainingIncome >= 0 ? '+' : '';

      if (isCurrentPeriod) {
        heroLabel = 'Güncel Kalan (Ek Hesap Dahil)';
        effectiveRemaining = activeEndCash;
        const pendingDelta = Number((activePendingInc - activeSum.unpaidExpense).toFixed(2));
        if (Math.abs(pendingDelta) >= 0.01) {
          const pSign = pendingDelta >= 0 ? '+' : '';
          heroOdNoteHtml = `🔻 Ek Hesap (-${C.format(odDebt, base)}) ${pSign}${C.format(pendingDelta, base)} bekleyen · Dönem neti: ${rawSign}${C.format(sum.remainingIncome, base)}`;
        } else {
          heroOdNoteHtml = `🔻 Güncel Ek Hesap: -${C.format(odDebt, base)} · Bu dönem neti: ${rawSign}${C.format(sum.remainingIncome, base)}`;
        }
      } else if (isFuturePeriod) {
        // Güncel dönem sonu tahmini bakiyesinden seçili gelecek döneme kadar kümülatif ilerle ([Devir:] çift sayılmaz)
        let carryIn = activeEndCash;
        let stepYm = A.shiftMonthKey(activePeriodYm, 1);
        let guard = 0;
        while (stepYm < currentYm && guard < 60) {
          const midSum = A.summarizeMonth(txs, stepYm, base);
          const midFlow = midSum.items
            .filter((t) => !String(t.notes || '').includes('[Devir:'))
            .reduce((acc, t) => acc + (t.type === 'income' ? 1 : -1) * C.convert(t.amount, t.currency, base), 0);
          carryIn = Number((carryIn + midFlow).toFixed(2));
          stepYm = A.shiftMonthKey(stepYm, 1);
          guard++;
        }
        const curFlowNoDevir = sum.items
          .filter((t) => !String(t.notes || '').includes('[Devir:'))
          .reduce((acc, t) => acc + (t.type === 'income' ? 1 : -1) * C.convert(t.amount, t.currency, base), 0);

        if (carryIn < -0.01) {
          heroLabel = 'Aylık Kalan Gelir (Ek Hesap Dahil)';
          effectiveRemaining = Number((carryIn + curFlowNoDevir).toFixed(2));
          heroOdNoteHtml = `🔻 Devreden Ek Hesap (${C.format(carryIn, base)}) dahil · Dönem neti: ${rawSign}${C.format(sum.remainingIncome, base)}`;
        } else {
          heroOdNoteHtml = `✅ Ek Hesap önceki dönemde kapanıyor · Dönem neti: ${rawSign}${C.format(sum.remainingIncome, base)}`;
        }
      } else if (isAllScope) {
        heroOdNoteHtml = `🔻 Güncel Ek Hesap: -${C.format(odDebt, base)}`;
      }
    }

    $('heroLabelText').textContent = heroLabel;
    $('heroRemaining').textContent = C.format(effectiveRemaining, base);
    $('heroProgress').style.width = `${sum.paidRatio}%`;
    $('heroPaidPct').textContent = `%${sum.paidRatio} gider ödendi`;
    $('heroCountInfo').textContent = `${sum.items.length} işlem`;

    const heroOdNote = $('heroOverdraftNote');
    if (heroOdNote) {
      if (heroOdNoteHtml) {
        heroOdNote.innerHTML = heroOdNoteHtml;
        heroOdNote.style.display = 'inline-flex';
        heroOdNote.onclick = () => {
          homeSubTab = 'assets';
          syncHomeSubTabs();
          renderHome();
        };
      } else {
        heroOdNote.style.display = 'none';
        heroOdNote.innerHTML = '';
      }
    }

    // Dinamik Üst Kart Rengi: Artıda Yeşil, Sınıra Yakınsa Sarı, Ekside Kırmızı (Ek Hesap dahil gerçek durum)
    const heroEl = $('heroCard');
    heroEl.classList.remove('hero-green', 'hero-amber', 'hero-red');
    if (effectiveRemaining < 0) {
      heroEl.classList.add('hero-red');
    } else if (sum.totalIncome > 0 && (effectiveRemaining / sum.totalIncome) < 0.15 && sum.totalExpense > 0) {
      heroEl.classList.add('hero-amber');
    } else {
      heroEl.classList.add('hero-green');
    }

    // Dönem Kapalı Durumu & Ay Sonu Devir Bandı (bakiye aktarımı yapılmasa bile bulutta saklanır)
    const rolloverSlot = $('rolloverBannerSlot');
    const nextYm = A.shiftMonthKey(currentYm, 1);
    const rolloverTag = `[Devir:${currentYm}]`;
    const alreadyRolled = txs.some((t) => String(t.notes || '').includes(rolloverTag));
    const isPeriodClosed = !isAllScope && (alreadyRolled || S.isPeriodClosed(currentYm));

    if ($('btnOpenPeriodClose')) {
      $('btnOpenPeriodClose').style.display = isAllScope ? 'none' : 'inline-flex';
      $('btnOpenPeriodClose').textContent = isPeriodClosed ? '✓ Dönem Kapalı' : '📦 Dönemi Kapat';
      $('btnOpenPeriodClose').style.opacity = isPeriodClosed ? '0.78' : '1';
    }

    const hasExpensesThisMonth = !isAllScope && sum.items.some((t) => t.type === 'expense');
    if (!isAllScope && hasExpensesThisMonth && sum.unpaidExpense === 0 && !isPeriodClosed && (Math.abs(sum.remainingIncome) >= 1 || odDebt > 0)) {
      const isNeg = effectiveRemaining < 0;
      const amtTxt = C.format(Math.abs(effectiveRemaining), base);
      const descTxt = odDebt > 0 && isCurrentPeriod
        ? `Bu dönemin tüm ödemeleri tamamlandı! Güncel Ek Hesap durumunuz <strong>${effectiveRemaining < 0 ? '-' + amtTxt : '+' + amtTxt}</strong> (dönem neti ${sum.remainingIncome >= 0 ? '+' : ''}${C.format(sum.remainingIncome, base)}). Dönemi kapatıp sonraki döneme geçebilirsiniz.`
        : `Bu dönemin tüm ödemeleri tamamlandı! <strong>${isNeg ? '-' + amtTxt + ' eksi bakiye' : '+' + amtTxt + ' net kalan'}</strong> için dönemi kapatıp birikime veya ${A.formatMonthLabel(nextYm, true)} dönemine aktarabilirsiniz.`;
      rolloverSlot.innerHTML = `
        <div class="rollover-banner ${isNeg ? 'negative' : ''}">
          <span>${isNeg ? '📉' : '🎉'} ${descTxt}</span>
          <button type="button" id="btnRolloverNextMonth" class="btn ${isNeg ? 'btn-danger' : 'btn-primary'} btn-sm">📦 Dönemi Kapat</button>
        </div>
      `;
      $('btnRolloverNextMonth').onclick = () => openPeriodCloseModal();
    } else {
      rolloverSlot.innerHTML = '';
    }

    // Tutar Bekleniyor & 1 ₺ Hızlı Güncelleme Bandı
    const pendingSlot = $('pendingAmountBannerSlot');
    const periodItems = isAllScope ? txs : sum.items;
    const pendingFlagged = periodItems.filter((t) => !t.is_paid && M.parse(t).isPendingAmount);
    const oneTlCandidates = periodItems.filter((t) => !t.is_paid && Number(t.amount) === 1 && !M.parse(t).isPendingAmount);
    if (pendingFlagged.length || oneTlCandidates.length) {
      const pTxt = pendingFlagged.length
        ? `<strong>${pendingFlagged.length}</strong> “Tutar Bekleniyor”` + (oneTlCandidates.length ? ` ve <strong>${oneTlCandidates.length}</strong> geçici 1 ₺` : '')
        : `<strong>${oneTlCandidates.length}</strong> adet 1 ₺ (geçici)`;
      pendingSlot.innerHTML = `
        <div class="alert-banner" style="background:rgba(245,158,11,0.12); border-color:rgba(245,158,11,0.35);">
          <span>⏳ Bu dönemde ${pTxt} kaydınız var.</span>
          <button type="button" id="btnOpenPendingModal" class="btn btn-warning btn-sm">Hızlı Güncelle</button>
        </div>
      `;
      $('btnOpenPendingModal').onclick = openPendingAmountModal;
    } else {
      pendingSlot.innerHTML = '';
    }

    // Kategori Harcama Limiti Uyarı Bandı (%80+ veya Aşım)
    const budgetSlot = $('budgetAlertSlot');
    const homeDateMode = S.getSettings().analyticsDateMode || 'spend';
    const lims = !isAllScope ? X.evaluateCategoryLimits(A.buildAnalyticsTransactions(txs, homeDateMode), currentYm, base, false) : [];
    const riskyLims = lims.filter((l) => l.status === 'over' || l.status === 'warn');
    if (riskyLims.length) {
      const top = riskyLims[0];
      const isOver = top.status === 'over';
      budgetSlot.innerHTML = `
        <div class="alert-banner ${isOver ? 'danger' : ''}">
          <span>${isOver ? '🚨' : '⚠️'} <strong>${escapeHtml(top.category)}</strong> limitinin %${top.pct}’ine ulaştınız (${C.formatCompact(top.spent, base)} / ${C.formatCompact(top.limit, base)})${riskyLims.length > 1 ? ` +${riskyLims.length - 1} kategori` : ''}.</span>
          <button type="button" id="btnJumpBudgetLimits" class="btn ${isOver ? 'btn-danger' : 'btn-secondary'} btn-sm">Limitler</button>
        </div>
      `;
      $('btnJumpBudgetLimits').onclick = () => switchView('analytics');
    } else {
      budgetSlot.innerHTML = '';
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

    // Ek Hesap / Avans (KMH) Eksi Bakiye Şeridi
    const odSlot = $('overdraftStripSlot');
    if (odSlot) {
      if (nwHome.totalOverdraftDebt > 0.01) {
        const activeCount = nwHome.overdrafts.filter((o) => o.used > 0.01).length;
        const dailyTxt = nwHome.totalOverdraftDailyCost > 0.01
          ? ` · Günlük faiz ≈ ${C.format(nwHome.totalOverdraftDailyCost, base)}`
          : '';
        odSlot.innerHTML = `
          <div class="od-strip" id="btnJumpOverdrafts">
            <div style="min-width:0;">
              <div style="font-size:13px; font-weight:800; color:var(--expense-color);">🔻 Ek Hesap (Eksi Bakiye) · ${activeCount} hesap</div>
              <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">Kullanılan: <strong class="num num-mask" style="color:var(--expense-color);">-${C.format(nwHome.totalOverdraftDebt, base)}</strong>${dailyTxt}</div>
            </div>
            <div style="font-size:12.5px; font-weight:800; color:var(--expense-color); white-space:nowrap;">Yönet ›</div>
          </div>
        `;
        $('btnJumpOverdrafts').onclick = () => {
          homeSubTab = 'assets';
          syncHomeSubTabs();
          renderHome();
        };
      } else {
        odSlot.innerHTML = '';
      }
    }

    // Gelecek Ay Tahmini Kart Yükü Özeti Şeridi
    const nextLoadSlot = $('nextMonthCardStripSlot');
    if (nextLoadSlot) {
      const cardsList = S.getLocalCards();
      const loadEst = A.getNextMonthCardLoadEstimate(txs, cardsList, currentYm, base);
      if (loadEst.totalProjected > 0.01) {
        const nextLbl = A.formatMonthLabel(loadEst.nextYm, false);
        const fixedTxt = loadEst.totalCommitted > 0
          ? `Kesinleşen taksit/abonelik: <strong class="num num-mask">${C.formatCompact(loadEst.totalCommitted, base)}</strong> · `
          : '';
        nextLoadSlot.innerHTML = `
          <div class="card-load-strip" id="btnJumpNextCardLoad">
            <div style="min-width:0;">
              <div style="font-size:13px; font-weight:800; color:var(--income-color);">🔮 ${escapeHtml(nextLbl)} Tahmini Kart Yükü</div>
              <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">${fixedTxt}Toplam tahmin: <strong class="num num-mask" style="color:var(--income-color);">≈ ${C.format(loadEst.totalProjected, base)}</strong></div>
            </div>
            <div style="font-size:12.5px; font-weight:800; color:var(--income-color); white-space:nowrap;">Detay ›</div>
          </div>
        `;
        $('btnJumpNextCardLoad').onclick = () => {
          homeSubTab = 'cards';
          nextCardLoadExpanded = true;
          syncHomeSubTabs();
          renderHome();
        };
      } else {
        nextLoadSlot.innerHTML = '';
      }
    }

    $('kpiIncome').textContent = C.formatCompact(sum.totalIncome, base);
    $('kpiPaid').textContent = C.formatCompact(sum.paidExpense, base);
    $('kpiUnpaid').textContent = C.formatCompact(sum.unpaidExpense, base);

    if (homeSubTab === 'cards') {
      renderCardsPanel(txs);
      return;
    }
    if (homeSubTab === 'assets') {
      renderAssetsPanel(txs);
      return;
    }

    // Ödemeler listesi filtreleme
    const cardsMap = {};
    S.getLocalCards().forEach((c) => { cardsMap[c.id] = c; });

    // Etiket filtre çubuğunu oluştur
    const allTags = M.getAllTagsFromTransactions(txs);
    const tagBar = $('homeTagFilterBar');
    if (allTags.length) {
      tagBar.style.display = 'flex';
      if (activeTagFilter !== 'all' && !allTags.some((t) => t.key === activeTagFilter)) {
        activeTagFilter = 'all';
      }
      tagBar.innerHTML = [
        `<button type="button" class="chip ${activeTagFilter === 'all' ? 'active' : ''}" data-tagchip="all">🏷️ Tümü</button>`,
        ...allTags.map((tg) => `<button type="button" class="chip ${activeTagFilter === tg.key ? 'active' : ''}" data-tagchip="${escapeHtml(tg.key)}">#${escapeHtml(tg.name)} (${tg.count})</button>`)
      ].join('');
      tagBar.querySelectorAll('[data-tagchip]').forEach((b) => {
        b.addEventListener('click', () => {
          activeTagFilter = b.dataset.tagchip;
          renderHome();
        });
      });
    } else {
      activeTagFilter = 'all';
      tagBar.style.display = 'none';
      tagBar.innerHTML = '';
    }

    const trimmedQuery = searchQuery.trim();
    const isSearching = trimmedQuery.length > 0;
    const activeSearchAll = isAllScope || globalSearchMode || searchScopeAll;

    // Küresel arama aktifse veya arama kutusu doluyken tüm dönemler taranır
    const effectiveAllScope = isAllScope || globalSearchMode || (isSearching && searchScopeAll);
    const globalBtnActive = isSearching ? activeSearchAll : globalSearchMode;
    $('btnToggleGlobalSearch').classList.toggle('btn-primary', globalBtnActive);
    $('btnToggleGlobalSearch').classList.toggle('btn-secondary', !globalBtnActive);
    $('btnToggleBulkMode').classList.toggle('btn-primary', bulkSelectMode);
    $('btnToggleBulkMode').classList.toggle('btn-secondary', !bulkSelectMode);

    const container = $('txListContainer');

    // ========== ARAMA MODU: TÜM DÖNEMLER + EKSTRE İÇİ DERİN HARCAMA ARAMA ==========
    if (isSearching) {
      const allTimeRes = collectDeepSearchResults(txs, cardsMap, trimmedQuery, base);
      const monthRes = collectDeepSearchResults(sum.items, cardsMap, trimmedQuery, base);
      const activeRes = activeSearchAll ? allTimeRes : monthRes;

      lastFilteredTxIds = activeRes.directTxIds;
      updateBulkActionBar();

      const netDiff = Number((activeRes.totalExpense - activeRes.totalIncome).toFixed(2));
      const periodShort = A.getPeriodRange(currentYm).shortLabel;
      const monthCount = activeRes.byMonth.length;

      const sourcePillsHtml = activeRes.bySource.length > 1
        ? `<div class="global-search-breakdown">${activeRes.bySource.map((s) => {
            const amt = s.expense > 0 ? s.expense : s.income;
            return `<span class="global-search-pill"><span class="stmt-cat-dot" style="background:${s.color};"></span>${escapeHtml(s.label)}: <strong class="num num-mask">${C.formatCompact(amt, base)}</strong> (${s.count})</span>`;
          }).join('')}</div>`
        : '';

      const monthPillsHtml = activeRes.byMonth.length > 1
        ? `<div class="global-search-breakdown">${activeRes.byMonth.slice(0, 8).map((m) => {
            const amt = m.expense > 0 ? m.expense : m.income;
            return `<span class="global-search-pill">📅 ${escapeHtml(A.formatMonthLabel(m.ym, true))}: <strong class="num num-mask">${C.formatCompact(amt, base)}</strong></span>`;
          }).join('')}</div>`
        : '';

      const summaryCardHtml = `
        <div class="global-search-summary">
          <div class="global-search-head">
            <strong style="font-size:13px;">🔍 "${escapeHtml(trimmedQuery)}" için sonuçlar</strong>
            <button type="button" id="btnClearGlobalSearch" class="btn btn-secondary btn-sm" style="padding:3px 9px; font-size:11px;">✕ Temizle</button>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:9px;">
            <button type="button" id="btnSearchScopeAll" class="chip ${activeSearchAll ? 'active' : ''}" style="padding:4px 10px; font-size:11.5px;">🌐 Tüm Dönemler (${allTimeRes.results.length})</button>
            <button type="button" id="btnSearchScopeMonth" class="chip ${!activeSearchAll ? 'active' : ''}" style="padding:4px 10px; font-size:11.5px;">📅 ${escapeHtml(periodShort)} (${monthRes.results.length})</button>
          </div>
          <div class="global-search-kpis">
            <div class="global-search-kpi">
              <div class="k-lbl">Toplam Harcama</div>
              <div class="k-val num num-mask" style="color:var(--danger);">-${C.format(activeRes.totalExpense, base)}</div>
            </div>
            ${activeRes.totalIncome > 0 ? `
              <div class="global-search-kpi">
                <div class="k-lbl">İade / Gelir</div>
                <div class="k-val num num-mask" style="color:var(--primary);">+${C.format(activeRes.totalIncome, base)}</div>
              </div>
              <div class="global-search-kpi">
                <div class="k-lbl">Net Harcama</div>
                <div class="k-val num num-mask">${C.format(netDiff, base)}</div>
              </div>
            ` : ''}
            <div class="global-search-kpi">
              <div class="k-lbl">Eşleşme</div>
              <div class="k-val num">${activeRes.results.length} işlem${monthCount > 1 ? ` · ${monthCount} ay` : ''}</div>
            </div>
          </div>
          ${sourcePillsHtml}
          ${monthPillsHtml}
        </div>
      `;

      if (!activeRes.results.length) {
        container.innerHTML = summaryCardHtml + `
          <div class="card empty-state">
            <div style="font-size:32px;">🔍</div>
            <h4>"${escapeHtml(trimmedQuery)}" ile eşleşen harcama bulunamadı</h4>
            <p style="font-size:13px; margin:0;">${(!activeSearchAll && allTimeRes.results.length > 0) ? `Diğer dönemlerde ${allTimeRes.results.length} eşleşme var. Yukarıdan "🌐 Tüm Dönemler" seçeneğine dokunabilirsiniz.` : 'Farklı bir işyeri adı, kategori, kart veya #etiket deneyebilirsiniz.'}</p>
          </div>
        `;
      } else {
        const grouped = {};
        activeRes.results.forEach((entry) => {
          const ym = entry.ym || A.getMonthKey(entry.date || today);
          if (!grouped[ym]) grouped[ym] = [];
          grouped[ym].push(entry);
        });

        const htmlParts = [summaryCardHtml];
        Object.entries(grouped)
          .sort((a, b) => b[0].localeCompare(a[0]))
          .forEach(([ym, entries]) => {
            let mExp = 0, mInc = 0;
            entries.forEach((e) => {
              if (e.kind === 'stmt_item') {
                const v = C.convert(e.item.amount, e.parentTx.currency || base, base);
                if (e.item.type === 'income') mInc += v;
                else mExp += v;
              } else {
                const v = C.convert(e.tx.amount, e.tx.currency || base, base);
                if (e.tx.type === 'income') mInc += v;
                else mExp += v;
              }
            });
            const mAmtText = mExp > 0
              ? `Harcama: -${C.formatCompact(mExp, base)}${mInc > 0 ? ' · İade: +' + C.formatCompact(mInc, base) : ''}`
              : `Gelir: +${C.formatCompact(mInc, base)}`;

            htmlParts.push(`
              <div class="month-divider">
                <span>${A.formatMonthLabel(ym, true)} (${entries.length})</span>
                <span class="num num-mask" style="color:${mExp > 0 ? 'var(--danger)' : 'var(--primary)'};">${mAmtText}</span>
              </div>
            `);

            entries.forEach((e) => {
              if (e.kind === 'stmt_item') {
                htmlParts.push(renderDeepHitCardHtml(e, trimmedQuery, base));
              } else {
                htmlParts.push(renderTxRowHtml(e.tx, base, today, cardsMap));
              }
            });
          });

        container.innerHTML = htmlParts.join('');
      }

      // Arama özeti butonlarını ve kart olaylarını bağla
      if ($('btnClearGlobalSearch')) {
        $('btnClearGlobalSearch').addEventListener('click', () => {
          searchQuery = '';
          $('txtSearch').value = '';
          renderHome();
        });
      }
      if ($('btnSearchScopeAll')) {
        $('btnSearchScopeAll').addEventListener('click', () => {
          searchScopeAll = true;
          renderHome();
        });
      }
      if ($('btnSearchScopeMonth')) {
        $('btnSearchScopeMonth').addEventListener('click', () => {
          searchScopeAll = false;
          globalSearchMode = false;
          if (txScope === 'all') {
            txScope = 'month';
            syncTxScopeButtons();
          }
          renderHome();
        });
      }

      container.querySelectorAll('[data-jump-stmt-tx]').forEach((card) => {
        card.addEventListener('click', () => {
          const parentId = card.dataset.jumpStmtTx;
          const parentTx = S.getLocalTransactions().find((t) => t.id === parentId);
          if (!parentTx) return;
          currentYm = A.getCurrentPeriodYm(parentTx.due_date);
          txScope = 'month';
          globalSearchMode = false;
          searchQuery = '';
          $('txtSearch').value = '';
          expandedStatementIds.add(parentId);
          stmtDrawerCatFilter[parentId] = 'all';
          stmtDrawerSearch[parentId] = trimmedQuery;
          syncTxScopeButtons();
          renderAll();
          setTimeout(() => {
            const targetEl = document.querySelector(`.tx-card[data-id="${parentId}"]`);
            if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 80);
        });
      });

      bindTxRowEvents(container);
      return;
    }

    let filtered = (effectiveAllScope ? txs : sum.items).slice();
    if (activeFilter === 'unpaid') filtered = filtered.filter((t) => !t.is_paid);
    else if (activeFilter === 'paid') filtered = filtered.filter((t) => t.is_paid);
    else if (activeFilter === 'expense') filtered = filtered.filter((t) => t.type === 'expense');
    else if (activeFilter === 'income') filtered = filtered.filter((t) => t.type === 'income');
    else if (activeFilter === 'installment') filtered = filtered.filter((t) => t.installment_total > 1);
    else if (activeFilter === 'card') filtered = filtered.filter((t) => t.payment_method === 'card' || Boolean(t.card_id));
    else if (activeFilter === 'pending_amt') filtered = filtered.filter((t) => !t.is_paid && (M.parse(t).isPendingAmount || Number(t.amount) === 1));
    else if (activeFilter === 'partial') filtered = filtered.filter((t) => M.parse(t).isPartiallyPaid);

    if (activeTagFilter !== 'all') {
      filtered = filtered.filter((t) => M.hasTag(t, activeTagFilter));
    }

    lastFilteredTxIds = filtered.map((t) => t.id);
    updateBulkActionBar();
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

    if (effectiveAllScope) {
      // Tüm zamanlar veya küresel arama görünümünde aylara göre grupla (en yeni/yakın önce veya kronolojik)
      filtered.sort((a, b) => b.due_date.localeCompare(a.due_date));
      const grouped = {};
      filtered.forEach((tx) => {
        const ym = A.getEffectivePeriodYm(tx);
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

  function updateBulkActionBar() {
    const bar = $('bulkActionBar');
    if (!bar) return;
    bar.classList.toggle('active', bulkSelectMode);
    if (bulkSelectMode) {
      $('lblBulkCount').textContent = `${bulkSelectedIds.size} kayıt seçildi`;
    }
  }

  function normalizeTrSearchText(str) {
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

  function getFilteredStatementItems(tx, meta) {
    const activeCat = stmtDrawerCatFilter[tx.id] || 'all';
    const rawQuery = (stmtDrawerSearch[tx.id] || '').trim();
    const normQuery = normalizeTrSearchText(rawQuery);
    const tokens = normQuery ? normQuery.split(' ').filter(Boolean) : [];

    const indexed = [];
    let filteredExpense = 0;
    let filteredRefund = 0;

    meta.statementItems.forEach((it, origIdx) => {
      if (activeCat !== 'all' && it.category !== activeCat) return;
      if (tokens.length) {
        const dtFmt = it.date && it.date.length >= 10 ? `${it.date.slice(8, 10)}.${it.date.slice(5, 7)}.${it.date.slice(0, 4)}` : '';
        const hay = normalizeTrSearchText(`${it.title} ${it.category} ${dtFmt}`);
        if (!tokens.every((tk) => hay.includes(tk))) return;
      }
      indexed.push({ it, origIdx });
      if (it.type === 'income') filteredRefund += it.amount;
      else filteredExpense += it.amount;
    });

    return {
      activeCat,
      rawQuery,
      isFiltered: activeCat !== 'all' || Boolean(rawQuery),
      indexed,
      filteredExpense: Number(filteredExpense.toFixed(2)),
      filteredRefund: Number(filteredRefund.toFixed(2))
    };
  }

  function renderStatementItemsHtml(tx, indexedItems, rawQuery = '') {
    if (!indexedItems.length) {
      const msg = rawQuery
        ? `"${escapeHtml(rawQuery)}" ile eşleşen harcama bulunamadı.`
        : 'Bu kategoride işlem yok.';
      return `<div class="hint-text" style="padding:10px; text-align:center;">${msg}</div>`;
    }

    const expCats = S.getAllCategories('expense');
    const incCats = S.getAllCategories('income');

    return indexedItems.map(({ it, origIdx }) => {
      const catList = it.type === 'income' ? incCats : expCats;
      const catOpts = catList.map((c) => `<option value="${escapeHtml(c.name)}" ${c.name === it.category ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
      const dtFmt = it.date && it.date.length >= 10 ? `${it.date.slice(8, 10)}.${it.date.slice(5, 7)}` : '';
      const instPill = it.instTot > 1 ? `<span class="pill pill-info" style="font-size:10px; padding:1px 6px;">${it.instIdx}/${it.instTot}</span>` : '';
      const refPill = it.type === 'income' ? `<span class="pill" style="font-size:10px; padding:1px 6px; color:var(--primary);">İade</span>` : '';

      return `
        <div class="stmt-item-row">
          <span class="stmt-item-date">${dtFmt}</span>
          <div class="stmt-item-main">
            <div class="stmt-item-title" title="${escapeHtml(it.title)}">${escapeHtml(it.title)}</div>
            <div class="stmt-item-meta">
              <select class="stmt-item-cat-select" data-stmt-cat-tx="${tx.id}" data-stmt-cat-idx="${origIdx}" title="Kategoriyi değiştir">
                ${catOpts}
              </select>
              ${instPill}${refPill}
            </div>
          </div>
          <div class="stmt-item-right">
            <strong class="num num-mask" style="white-space:nowrap; color:${it.type === 'income' ? 'var(--income-color)' : 'var(--expense-color)'};">
              ${it.type === 'income' ? '+' : '-'}${C.format(it.amount, tx.currency)}
            </strong>
            <div class="stmt-item-actions">
              ${it.type === 'expense' && it.amount >= 1 ? `<button type="button" class="stmt-mini-btn" data-stmt-split-tx="${tx.id}" data-stmt-split-idx="${origIdx}" title="İki kategoriye böl">✂️</button>` : ''}
              <button type="button" class="stmt-mini-btn" data-stmt-edit-item-tx="${tx.id}" data-stmt-edit-item-idx="${origIdx}" title="Harcamayı düzenle">✏️</button>
              <button type="button" class="stmt-mini-btn danger" data-stmt-del-item-tx="${tx.id}" data-stmt-del-item-idx="${origIdx}" title="Harcamayı sil">🗑️</button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function formatStatementFilterSummaryText(tx, filtered) {
    if (!filtered.isFiltered) return '';
    const parts = [`🔍 ${filtered.indexed.length} eşleşme`];
    if (filtered.filteredExpense > 0) parts.push(`Harcama: ${C.format(filtered.filteredExpense, tx.currency)}`);
    if (filtered.filteredRefund > 0) parts.push(`İade: +${C.format(filtered.filteredRefund, tx.currency)}`);
    return parts.join(' · ');
  }

  function renderStatementDrawerHtml(tx, meta) {
    const sum = M.summarizeStatementItems(meta.statementItems);
    const filtered = getFilteredStatementItems(tx, meta);
    const activeCat = filtered.activeCat;

    const stackedBarHtml = sum.categories.length
      ? `<div class="stmt-stacked-bar">${sum.categories.map((c) =>
          `<div class="stmt-stacked-seg" style="width:${Math.max(2, c.share).toFixed(1)}%; background:${c.color};" title="${escapeHtml(c.name)}: ${C.format(c.amount, tx.currency)} (%${c.share.toFixed(0)})"></div>`
        ).join('')}</div>`
      : '';

    const chipsHtml = `
      <div class="stmt-cat-chips">
        <button type="button" class="stmt-cat-chip ${activeCat === 'all' ? 'active' : ''}" data-stmt-filter-tx="${tx.id}" data-stmt-filter-cat="all">
          Tümü (${sum.count})
        </button>
        ${sum.categories.map((c) => `
          <button type="button" class="stmt-cat-chip ${activeCat === c.name ? 'active' : ''}" data-stmt-filter-tx="${tx.id}" data-stmt-filter-cat="${escapeHtml(c.name)}">
            <span class="stmt-cat-dot" style="background:${activeCat === c.name ? '#fff' : c.color};"></span>
            <span>${escapeHtml(c.name)}</span>
            <strong class="num num-mask">${C.formatCompact(c.amount, tx.currency)}</strong>
            <span style="opacity:.8;">%${Math.round(c.share)}</span>
          </button>
        `).join('')}
      </div>
    `;

    const summaryText = formatStatementFilterSummaryText(tx, filtered);
    const itemsHtml = renderStatementItemsHtml(tx, filtered.indexed, filtered.rawQuery);

    const refundNote = sum.totalRefund > 0
      ? ` · İade: +${C.format(sum.totalRefund, tx.currency)}`
      : '';

    return `
      <div class="stmt-drawer" data-stmt-drawer="${tx.id}">
        <div class="stmt-drawer-header">
          <strong style="font-size:12px;">📊 Dönem Harcama Dağılımı (${sum.count} kalem)</strong>
          <span class="num num-mask" style="font-size:11.5px; color:var(--text-muted); font-weight:600;">
            Harcama: ${C.format(sum.totalExpense, tx.currency)}${refundNote}
          </span>
        </div>
        ${stackedBarHtml}
        ${chipsHtml}
        <div class="stmt-search-wrap">
          <span class="stmt-search-icon">🔍</span>
          <input type="text" class="stmt-search-input" data-stmt-search-tx="${tx.id}" value="${escapeHtml(filtered.rawQuery)}" placeholder="İşyeri adına göre hızlı ara (ör. Migros, File, Trendyol)..." autocomplete="off" />
          <button type="button" class="stmt-search-clear" data-stmt-search-clear="${tx.id}" title="Aramayı temizle" style="display:${filtered.rawQuery ? 'inline-flex' : 'none'};">×</button>
        </div>
        <div class="stmt-search-summary num-mask" data-stmt-summary-tx="${tx.id}" style="display:${summaryText ? 'flex' : 'none'};">
          ${escapeHtml(summaryText)}
        </div>
        <div class="stmt-item-list" data-stmt-list-tx="${tx.id}">
          ${itemsHtml}
        </div>
        <div class="stmt-drawer-footer" style="flex-wrap:wrap;">
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" data-stmt-add-item="${tx.id}" style="padding:5px 10px; font-size:11.5px;">+ Kalem Ekle</button>
            <button type="button" class="btn btn-secondary btn-sm" data-stmt-edit="${tx.id}" style="padding:5px 10px; font-size:11.5px;">✏️ Ekstreyi Düzenle / Öde</button>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-stmt-close="${tx.id}" style="padding:5px 10px; font-size:11.5px;">▲ Kapat</button>
        </div>
      </div>
    `;
  }

  function renderTxRowHtml(tx, base, today, cardsMap = {}) {
    const pm = window.PAYMENT_METHODS[tx.payment_method] || { icon: '💳', label: '' };
    const cardObj = tx.card_id ? cardsMap[tx.card_id] : null;
    const meta = M.parse(tx);
    const hasStmt = Boolean(meta.hasStatementDetails);
    const isStmtOpen = hasStmt && expandedStatementIds.has(tx.id);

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

    const stmtPill = hasStmt
      ? `<span class="pill pill-stmt">📑 ${meta.statementItems.length} harcama ${isStmtOpen ? '▴' : '▾'}</span>`
      : '';

    const pendingPill = (!tx.is_paid && meta.isPendingAmount)
      ? `<span class="pill pill-pending-amt">⏳ Tutar Bekleniyor</span>`
      : '';

    const shiftPill = meta.periodShift === 1
      ? `<span class="pill pill-info">⏭️ Sonraki dönem</span>`
      : meta.periodShift === -1
        ? `<span class="pill pill-info">⏮️ Önceki dönem</span>`
        : '';

    let partialPill = '';
    if (meta.isPartiallyPaid) {
      const pPct = Math.min(99, Math.round((meta.paidAmount / tx.amount) * 100));
      partialPill = `<span class="pill pill-partial">½ Ödenen: ${C.formatCompact(meta.paidAmount, tx.currency)}<span class="partial-mini-bar"><span style="width:${pPct}%"></span></span></span>`;
    }

    const tagsHtml = meta.tags.map((t) => `<span class="pill pill-tag">#${escapeHtml(t)}</span>`).join('');

    const cardPill = cardObj
      ? `<span class="pill" style="border-color:${cardObj.color}; color:var(--text);">💳 ${escapeHtml(cardObj.name)}</span>`
      : '';

    const subLines = [];
    if (meta.isPartiallyPaid) {
      subLines.push(`<div class="tx-sub-amount num num-mask" style="color:var(--info); font-weight:700;">Kalan: ${C.format(meta.remainingAmount, tx.currency)}</div>`);
    }
    if (tx.currency !== base) {
      subLines.push(`<div class="tx-sub-amount num num-mask">≈ ${C.format(C.convert(tx.amount, tx.currency, base), base)}</div>`);
    }

    const leftControl = bulkSelectMode
      ? `<input type="checkbox" class="tx-bulk-chk" data-bulk-id="${tx.id}" ${bulkSelectedIds.has(tx.id) ? 'checked' : ''} />`
      : `<button type="button" class="tx-check ${tx.is_paid ? 'checked' : ''} ${tx.type === 'income' ? 'income-check' : ''}" data-toggle="${tx.id}" title="Ödendi / Bekliyor">${tx.is_paid ? '✓' : '−'}</button>`;

    const amtDisplay = (!tx.is_paid && meta.isPendingAmount && Number(tx.amount) <= 1)
      ? `<div class="tx-amount" style="color:#d97706; font-size:12.5px;">Bekleniyor</div>`
      : `<div class="tx-amount num num-mask ${tx.type}">${tx.type === 'income' ? '+' : '-'}${C.format(tx.amount, tx.currency)}</div>`;

    const cardHtml = `
      <div class="tx-card tx-${tx.type} ${tx.is_paid ? 'paid' : ''} ${isStmtOpen ? 'stmt-open' : ''}" data-id="${tx.id}" data-has-stmt="${hasStmt ? '1' : '0'}">
        ${leftControl}
        <div class="tx-info">
          <div class="tx-title">${escapeHtml(tx.title)}</div>
          <div class="tx-meta">
            ${datePill}
            <span>${pm.icon} ${escapeHtml(tx.category)}${tx.subcategory ? ' · ' + escapeHtml(tx.subcategory) : ''}</span>
            ${cardPill}
            ${stmtPill}
            ${instHtml}
            ${pendingPill}
            ${shiftPill}
            ${partialPill}
            ${tagsHtml}
          </div>
        </div>
        <div class="tx-right">
          ${amtDisplay}
          ${subLines.join('')}
        </div>
      </div>
    `;

    if (!hasStmt) return cardHtml;
    return `
      <div class="tx-stmt-group">
        ${cardHtml}
        ${isStmtOpen ? renderStatementDrawerHtml(tx, meta) : ''}
      </div>
    `;
  }

  function populateStmtItemCategorySelect(selId, type, selectedCat = '') {
    const cats = S.getAllCategories(type === 'income' ? 'income' : 'expense');
    const el = $(selId);
    if (!el) return;
    const hasCur = selectedCat && cats.some((c) => c.name === selectedCat);
    el.innerHTML = (hasCur || !selectedCat ? '' : `<option value="${escapeHtml(selectedCat)}">${escapeHtml(selectedCat)}</option>`)
      + cats.map((c) => `<option value="${escapeHtml(c.name)}" ${c.name === selectedCat ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
    if (selectedCat) el.value = selectedCat;
  }

  function openStmtItemModal(txId, mode = 'add', itemIdx = -1) {
    const tx = S.getLocalTransactions().find((t) => t.id === txId);
    if (!tx) return;
    const meta = M.parse(tx);
    const cur = tx.currency || C.getBaseCurrency();

    $('stmtItemForm').reset();
    $('stmtItemParentId').value = txId;
    $('stmtItemIndex').value = String(itemIdx);
    $('stmtItemMode').value = mode;
    $('stmtItemSyncParentAmt').checked = false;

    if (mode === 'split') {
      const target = meta.statementItems[itemIdx];
      if (!target) return;
      stmtSplitTotalAmt = Number(target.amount || 0);
      $('stmtItemModalTitle').textContent = '✂️ Harcamayı İki Kategoriye Böl';
      $('stmtItemEditFields').style.display = 'none';
      $('stmtItemSplitFields').style.display = 'block';
      $('btnSaveStmtItem').textContent = '✂️ İkiye Böl ve Kaydet';
      $('stmtSplitSummaryBox').innerHTML = `
        <strong>${escapeHtml(target.title)}</strong>
        <div class="hint-text" style="margin:3px 0 0;">Toplam Tutar: <strong class="num">${C.format(stmtSplitTotalAmt, cur)}</strong> · Ana ekstre borcu değişmez.</div>
      `;
      const half = Number((stmtSplitTotalAmt / 2).toFixed(2));
      const rem = Number((stmtSplitTotalAmt - half).toFixed(2));
      const splitType = target.type === 'income' ? 'income' : 'expense';
      const splitCats = S.getAllCategories(splitType);
      const fallbackSplitCat = splitType === 'income' ? 'Diğer Gelir' : 'Diğer Gider';
      const altCat = (splitCats.find((c) => c.name !== target.category) || splitCats[0] || { name: fallbackSplitCat }).name;

      populateStmtItemCategorySelect('stmtSplitCat1', splitType, target.category);
      populateStmtItemCategorySelect('stmtSplitCat2', splitType, altCat);
      $('stmtSplitAmt1').value = half.toFixed(2);
      $('stmtSplitAmt2').value = rem.toFixed(2);
      $('stmtSplitTitle1').value = `${target.title} (1)`;
      $('stmtSplitTitle2').value = `${target.title} (2)`;
    } else if (mode === 'edit') {
      const target = meta.statementItems[itemIdx];
      if (!target) return;
      $('stmtItemModalTitle').textContent = '✏️ Ekstre Harcamasını Düzenle';
      $('stmtItemEditFields').style.display = 'block';
      $('stmtItemSplitFields').style.display = 'none';
      $('btnSaveStmtItem').textContent = '✓ Değişiklikleri Kaydet';
      $('stmtItemTitle').value = target.title;
      $('stmtItemDate').value = target.date || tx.due_date;
      $('stmtItemAmount').value = Number(target.amount || 0).toFixed(2);
      $('stmtItemType').value = target.type === 'income' ? 'income' : 'expense';
      populateStmtItemCategorySelect('stmtItemCategory', target.type, target.category);
      $('stmtItemInstIdx').value = String(target.instIdx || 1);
      $('stmtItemInstTot').value = String(target.instTot || 1);
    } else {
      $('stmtItemModalTitle').textContent = '➕ Ekstreye Yeni Harcama Ekle';
      $('stmtItemEditFields').style.display = 'block';
      $('stmtItemSplitFields').style.display = 'none';
      $('btnSaveStmtItem').textContent = '✓ Kalemi Ekle';
      $('stmtItemTitle').value = '';
      $('stmtItemDate').value = tx.due_date || S.todayISO();
      $('stmtItemAmount').value = '';
      $('stmtItemType').value = 'expense';
      populateStmtItemCategorySelect('stmtItemCategory', 'expense', 'Market & Gıda');
      $('stmtItemInstIdx').value = '1';
      $('stmtItemInstTot').value = '1';
    }

    $('stmtItemModal').classList.add('open');
  }

  async function handleDeleteStatementItem(txId, itemIdx) {
    const tx = S.getLocalTransactions().find((t) => t.id === txId);
    if (!tx) return;
    const meta = M.parse(tx);
    const target = meta.statementItems[itemIdx];
    if (!target) return;
    if (!confirm(`"${target.title}" (${C.format(target.amount, tx.currency)}) harcamasını ekstre detayından silmek istiyor musunuz?\n\n(Ana ekstre dönem borcu değişmez; dilerseniz Ekstreyi Düzenle'den tutarı güncelleyebilirsiniz.)`)) {
      return;
    }

    const items = meta.statementItems.filter((_, idx) => idx !== itemIdx);
    const nextNotes = M.compose({
      cleanNotes: meta.cleanNotes,
      tags: meta.tags,
      isPendingAmount: meta.isPendingAmount,
      paidAmount: meta.paidAmount,
      partialLogs: meta.partialLogs,
      statementItems: items,
      periodShift: meta.periodShift
    });

    startGlobalLoading('Kalem siliniyor...');
    try {
      await S.updateTransaction(txId, { notes: nextNotes });
      showToast('Harcama ekstre detayından silindi');
    } finally {
      stopGlobalLoading();
    }
  }

  function bindStatementItemSelectEvents(scopeEl) {
    if (!scopeEl) return;
    scopeEl.querySelectorAll('[data-stmt-cat-tx]').forEach((sel) => {
      sel.addEventListener('click', (ev) => ev.stopPropagation());
      sel.addEventListener('change', async (ev) => {
        ev.stopPropagation();
        const txId = sel.dataset.stmtCatTx;
        const itemIdx = Number(sel.dataset.stmtCatIdx);
        const newCat = sel.value;
        const tx = S.getLocalTransactions().find((t) => t.id === txId);
        if (!tx) return;
        const meta = M.parse(tx);
        const items = meta.statementItems.map((it) => ({ ...it }));
        const target = items[itemIdx];
        if (!target) return;

        const targetKey = X.normalizeMerchantKey(target.title);
        let updatedCount = 0;
        items.forEach((it, idx) => {
          if (idx === itemIdx || (targetKey && it.type === target.type && X.normalizeMerchantKey(it.title) === targetKey)) {
            it.category = newCat;
            updatedCount++;
          }
        });

        X.saveMerchantRule(target.title, target.type, newCat);

        const nextNotes = M.compose({
          cleanNotes: meta.cleanNotes,
          tags: meta.tags,
          isPendingAmount: meta.isPendingAmount,
          paidAmount: meta.paidAmount,
          partialLogs: meta.partialLogs,
          statementItems: items,
          periodShift: meta.periodShift
        });

        startGlobalLoading('Kategori güncelleniyor...');
        try {
          await S.updateTransaction(txId, { notes: nextNotes });
        } finally {
          stopGlobalLoading();
        }
        showToast(updatedCount > 1
          ? `Aynı işyerinden ${updatedCount} harcama → "${newCat}" güncellendi`
          : `Harcama kategorisi "${newCat}" olarak güncellendi`);
      });
    });

    scopeEl.querySelectorAll('[data-stmt-split-tx]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openStmtItemModal(btn.dataset.stmtSplitTx, 'split', Number(btn.dataset.stmtSplitIdx));
      });
    });

    scopeEl.querySelectorAll('[data-stmt-edit-item-tx]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openStmtItemModal(btn.dataset.stmtEditItemTx, 'edit', Number(btn.dataset.stmtEditItemIdx));
      });
    });

    scopeEl.querySelectorAll('[data-stmt-del-item-tx]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        handleDeleteStatementItem(btn.dataset.stmtDelItemTx, Number(btn.dataset.stmtDelItemIdx));
      });
    });
  }

  function updateStatementDrawerInPlace(drawerEl, txId) {
    if (!drawerEl) return;
    const tx = S.getLocalTransactions().find((t) => t.id === txId);
    if (!tx) return;
    const meta = M.parse(tx);
    const filtered = getFilteredStatementItems(tx, meta);

    const listEl = drawerEl.querySelector(`[data-stmt-list-tx="${txId}"]`);
    if (listEl) {
      listEl.innerHTML = renderStatementItemsHtml(tx, filtered.indexed, filtered.rawQuery);
      bindStatementItemSelectEvents(listEl);
    }

    const summaryEl = drawerEl.querySelector(`[data-stmt-summary-tx="${txId}"]`);
    if (summaryEl) {
      const txt = formatStatementFilterSummaryText(tx, filtered);
      summaryEl.textContent = txt;
      summaryEl.style.display = txt ? 'flex' : 'none';
    }

    const clearBtn = drawerEl.querySelector(`[data-stmt-search-clear="${txId}"]`);
    if (clearBtn) {
      clearBtn.style.display = filtered.rawQuery ? 'inline-flex' : 'none';
    }
  }

  function bindTxRowEvents(container) {
    if (bulkSelectMode) {
      container.querySelectorAll('[data-bulk-id]').forEach((chk) => {
        chk.addEventListener('click', (ev) => ev.stopPropagation());
        chk.addEventListener('change', () => {
          if (chk.checked) bulkSelectedIds.add(chk.dataset.bulkId);
          else bulkSelectedIds.delete(chk.dataset.bulkId);
          updateBulkActionBar();
        });
      });
      container.querySelectorAll('.tx-card').forEach((card) => {
        card.addEventListener('click', () => {
          const id = card.dataset.id;
          if (bulkSelectedIds.has(id)) bulkSelectedIds.delete(id);
          else bulkSelectedIds.add(id);
          const chk = card.querySelector('[data-bulk-id]');
          if (chk) chk.checked = bulkSelectedIds.has(id);
          updateBulkActionBar();
        });
      });
      return;
    }

    container.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        if (btn.dataset.busy === '1') return;
        btn.dataset.busy = '1';
        startGlobalLoading('Durum güncelleniyor...');
        try {
          await S.togglePaid(btn.dataset.toggle);
          showToast('Ödeme durumu güncellendi');
        } finally {
          delete btn.dataset.busy;
          stopGlobalLoading();
        }
      });
    });

    container.querySelectorAll('.tx-card').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.id;
        if (card.dataset.hasStmt === '1') {
          if (expandedStatementIds.has(id)) expandedStatementIds.delete(id);
          else expandedStatementIds.add(id);
          renderHome();
        } else {
          openEditTxModal(id);
        }
      });
    });

    // Ekstre detay çekmecesi kategori filtre butonları
    container.querySelectorAll('[data-stmt-filter-tx]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        stmtDrawerCatFilter[btn.dataset.stmtFilterTx] = btn.dataset.stmtFilterCat;
        renderHome();
      });
    });

    // Ekstre detay çekmecesi işyeri hızlı arama kutusu (odak kaybetmeden anında süzme)
    container.querySelectorAll('[data-stmt-search-tx]').forEach((inp) => {
      inp.addEventListener('click', (ev) => ev.stopPropagation());
      inp.addEventListener('input', (ev) => {
        ev.stopPropagation();
        const txId = inp.dataset.stmtSearchTx;
        stmtDrawerSearch[txId] = inp.value;
        updateStatementDrawerInPlace(inp.closest('.stmt-drawer'), txId);
      });
    });

    container.querySelectorAll('[data-stmt-search-clear]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const txId = btn.dataset.stmtSearchClear;
        stmtDrawerSearch[txId] = '';
        const drawer = btn.closest('.stmt-drawer');
        const inp = drawer ? drawer.querySelector(`[data-stmt-search-tx="${txId}"]`) : null;
        if (inp) {
          inp.value = '';
          inp.focus();
        }
        updateStatementDrawerInPlace(drawer, txId);
      });
    });

    // Ekstre detay çekmecesi satır içi kategori değiştirme
    bindStatementItemSelectEvents(container);

    // Ekstre çekmecesi altındaki "Düzenle" ve "Kapat" butonları
    container.querySelectorAll('[data-stmt-add-item]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openStmtItemModal(btn.dataset.stmtAddItem, 'add', -1);
      });
    });
    container.querySelectorAll('[data-stmt-edit]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openEditTxModal(btn.dataset.stmtEdit);
      });
    });
    container.querySelectorAll('[data-stmt-close]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        expandedStatementIds.delete(btn.dataset.stmtClose);
        renderHome();
      });
    });
  }

  // ==================== 1B. KREDİ KARTLARI & EKSTRE PANELİ ====================
  function renderNextMonthCardLoadBox(txs, cards) {
    const slot = $('nextMonthCardLoadSlot');
    if (!slot) return;
    const base = C.getBaseCurrency();
    const est = A.getNextMonthCardLoadEstimate(txs, cards, currentYm, base);

    if (est.totalProjected <= 0.01) {
      slot.innerHTML = '';
      return;
    }

    const nextFullLabel = A.formatMonthLabel(est.nextYm, true);
    const allItems = [];
    est.cards.forEach((c) => {
      c.items.forEach((it) => {
        allItems.push({ ...it, cardName: c.name, cardColor: c.color });
      });
    });
    allItems.sort((a, b) => b.amountBase - a.amountBase);

    const cardRowsHtml = est.cards
      .filter((c) => c.projectedTotal > 0.01)
      .map((c) => `
        <div class="next-load-card-row">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <strong style="font-size:13px;"><span style="color:${c.color};">●</span> ${escapeHtml(c.name)}${c.last4 ? ` <small style="color:var(--text-muted);">(*${escapeHtml(c.last4)})</small>` : ''}</strong>
            <strong class="num num-mask" style="font-size:14px; color:var(--expense-color);">≈ ${C.format(c.projectedTotal, base)}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; font-size:11px; color:var(--text-muted); margin-top:3px;">
            <span>Kesinleşen: <strong class="num num-mask">${C.formatCompact(c.committedTotal, base)}</strong> · Ort. peşin: <strong class="num num-mask">${C.formatCompact(c.avgSpotSpend, base)}</strong></span>
            ${c.limitBase > 0 ? `<span>Limit oranı: <strong>%${c.nextLoadRatio}</strong></span>` : ''}
          </div>
        </div>
      `).join('');

    const itemsDetailHtml = nextCardLoadExpanded && allItems.length
      ? `<div class="next-load-items-box">
          <div style="font-size:11.5px; font-weight:800; color:var(--text-muted); margin-bottom:2px;">Gelecek Aya Aktarılan Kesin Taksit &amp; Sabit Ödemeler (${allItems.length})</div>
          ${allItems.map((it) => `
            <div class="next-load-subrow">
              <span style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                <strong>${escapeHtml(it.title)}</strong> <span class="pill pill-info" style="font-size:9.5px; padding:1px 5px;">${escapeHtml(it.badge)}</span>
              </span>
              <span class="num num-mask" style="font-weight:800; white-space:nowrap;">${C.format(it.amountBase, base)}</span>
            </div>
          `).join('')}
        </div>`
      : '';

    slot.innerHTML = `
      <div class="card next-load-card">
        <div class="card-title">
          <span>🔮 ${escapeHtml(nextFullLabel)} Tahmini Kart Yükü</span>
          ${allItems.length ? `<button type="button" id="btnToggleNextLoadItems" class="btn btn-secondary btn-sm" style="padding:4px 9px; font-size:11px;">${nextCardLoadExpanded ? '▲ Gizle' : `▾ Taksitler (${allItems.length})`}</button>` : ''}
        </div>
        <div class="next-load-kpis">
          <div class="next-load-kpi">
            <div class="nl-lbl">Devam Eden Taksit</div>
            <div class="nl-val num num-mask">${C.formatCompact(est.totalContinuingInstallments, base)}</div>
          </div>
          <div class="next-load-kpi">
            <div class="nl-lbl">Planlı / Abonelik</div>
            <div class="nl-val num num-mask">${C.formatCompact(est.totalScheduledNextMonth, base)}</div>
          </div>
          <div class="next-load-kpi">
            <div class="nl-lbl">Ort. Peşin + Sabit</div>
            <div class="nl-val num num-mask" style="color:var(--expense-color);">≈ ${C.formatCompact(est.totalProjected, base)}</div>
          </div>
        </div>
        ${cardRowsHtml}
        ${itemsDetailHtml}
      </div>
    `;

    if ($('btnToggleNextLoadItems')) {
      $('btnToggleNextLoadItems').onclick = () => {
        nextCardLoadExpanded = !nextCardLoadExpanded;
        renderNextMonthCardLoadBox(txs, cards);
      };
    }
  }

  function renderCardsPanel(txs) {
    const cards = S.getLocalCards();
    renderNextMonthCardLoadBox(txs, cards);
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
        ? `${Math.abs(cyc.daysToDue)} gün gecikti!`
        : cyc.daysToDue === 0
          ? `Son ödeme BUGÜN`
          : cyc.daysToDue === 1
            ? `Son ödeme YARIN`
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
            <button type="button" class="cc-btn solid" data-pay-cycle="${card.id}" data-cycle-end="${cyc.statementDueDate}">✓ Ekstreyi Ödedim</button>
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

    const kindBadge = (it) => {
      if (it.kind === 'stmt_inst') return '<span class="pill pill-info" style="font-size:9.5px; padding:1px 5px;">📑 Ekstre Taksidi</span>';
      if (it.kind === 'statement') return '<span class="pill" style="font-size:9.5px; padding:1px 5px;">💳 Ekstre</span>';
      if (it.kind === 'series') return '<span class="pill pill-primary" style="font-size:9.5px; padding:1px 5px;">✓ Seri Bitti</span>';
      return '<span class="pill" style="font-size:9.5px; padding:1px 5px;">Tek Seferlik</span>';
    };

    const periodsEl = $('freedomPeriodsPanel');
    if (!f.periods.length) {
      periodsEl.innerHTML = `<div class="empty-state" style="padding:18px;">Gelecek dönemler için planlanmış taksit veya düzenli gider bulunamadı.</div>`;
    } else {
      periodsEl.innerHTML = `<div class="hint-text" style="margin:0 0 8px;">💡 Hangi taksit veya ödemelerin bittiğini görmek için herhangi bir dönemin üzerine dokunun.</div>` +
        f.periods.map((p, idx) => {
          const endCount = p.endingItems ? p.endingItems.length : 0;
          const startCount = p.startingItems ? p.startingItems.length : 0;
          const hasDetails = endCount > 0 || startCount > 0;
          const nextLbl = A.formatMonthLabel(p.nextYm, false);

          const endingHtml = endCount
            ? `
              <div class="power-detail-heading">✅ ${escapeHtml(p.endMonthLabel || p.periodLabel)} sonunda biten / azalanlar (${endCount} kalem)</div>
              ${p.endingItems.map((it) => `
                <div class="power-detail-row" data-jump-power-tx="${it.sampleTxId || ''}">
                  <div style="min-width:0; flex:1;">
                    <div style="font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(it.title)}</div>
                    <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap; margin-top:2px; font-size:10.5px; color:var(--text-muted);">
                      ${kindBadge(it)}
                      <span>${escapeHtml(it.category)}</span>
                      ${!it.isFullEnd ? '<span>· Tutar azalıyor</span>' : ''}
                    </div>
                  </div>
                  <strong class="num num-mask" style="color:var(--primary); white-space:nowrap;">+${C.format(it.endedAmount, base)}</strong>
                </div>
              `).join('')}
            `
            : `<div class="hint-text" style="margin:0;">Bu dönem sonunda biten ödeme bulunmuyor.</div>`;

          const startingHtml = startCount
            ? `
              <div class="power-detail-heading" style="margin-top:8px;">➕ ${escapeHtml(nextLbl)} döneminde başlayan / artanlar (${startCount} kalem)</div>
              ${p.startingItems.map((it) => `
                <div class="power-detail-row" data-jump-power-tx="${it.sampleTxId || ''}">
                  <div style="min-width:0; flex:1;">
                    <div style="font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(it.title)}</div>
                    <div style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(it.category)}</div>
                  </div>
                  <strong class="num num-mask" style="color:var(--expense-color); white-space:nowrap;">-${C.format(it.addedAmount, base)}</strong>
                </div>
              `).join('')}
            `
            : '';

          return `
            <div class="power-card ${hasDetails ? 'clickable' : ''}" data-power-idx="${idx}">
              <div class="power-card-top">
                <span>${escapeHtml(p.periodLabel)}${p.monthCount > 1 ? ` <small style="font-weight:600; color:var(--text-muted);">(${p.monthCount} ay)</small>` : ''}</span>
                <span style="font-size:12px; color:var(--text-muted);">${escapeHtml(p.whenLabel)}${hasDetails ? ' <span class="power-chevron">▾</span>' : ''}</span>
              </div>
              <div class="power-card-bottom">
                <span><b style="color:var(--danger);">↘</b> Gider: <strong class="num num-mask">${C.format(p.expense, base)}</strong></span>
                ${p.powerGain > 0
                  ? `<span><b style="color:var(--primary);">↗</b> Artı Güç: <strong class="num num-mask" style="color:var(--primary);">+${C.format(p.powerGain, base)}</strong></span>`
                  : (p.powerDelta < -0.01
                    ? `<span style="color:var(--expense-color); font-weight:700;">↗ Gider artışı: +${C.format(Math.abs(p.powerDelta), base)}</span>`
                    : `<span style="color:var(--primary); font-weight:700;">🎉 Borçlar bitiyor</span>`)}
              </div>
              ${hasDetails ? `<div class="power-card-details">${endingHtml}${startingHtml}</div>` : ''}
            </div>
          `;
        }).join('');

      periodsEl.querySelectorAll('.power-card.clickable').forEach((card) => {
        card.addEventListener('click', (ev) => {
          const txRow = ev.target.closest('[data-jump-power-tx]');
          if (txRow) {
            ev.stopPropagation();
            const txId = txRow.dataset.jumpPowerTx;
            if (txId) {
              $('freedomModal').classList.remove('open');
              openEditTxModal(txId);
            }
            return;
          }
          const isOpen = card.classList.toggle('expanded');
          const chev = card.querySelector('.power-chevron');
          if (chev) chev.textContent = isOpen ? '▲' : '▾';
        });
      });
    }

    const debtsEl = $('freedomDebtsPanel');
    if (!f.activeDebts.length) {
      debtsEl.innerHTML = `<div class="empty-state" style="padding:18px;">Aktif taksit veya tekrarlayan borç serisi bulunamadı.</div>`;
    } else {
      debtsEl.innerHTML = f.activeDebts.map((d) => {
        const amtHtml = d.isPendingAmount
          ? `<div style="text-align:right; flex-shrink:0;">
              <strong style="color:#d97706; font-size:12.5px; white-space:nowrap;">⏳ Bekleniyor</strong>
              ${d.lastKnownAmount > 1 ? `<div class="num num-mask" style="font-size:10.5px; color:var(--text-muted);">son: ${C.formatCompact(d.lastKnownAmount, base)}</div>` : ''}
            </div>`
          : `<strong class="num num-mask" style="white-space:nowrap;">${C.format(d.monthlyAmount, base)}</strong>`;

        return `
          <div class="debt-item-card" data-jump-debt="${d.sampleTxId}">
            <div class="debt-item-top">
              <div>
                <strong>${escapeHtml(d.title)}</strong>
                ${d.isStatementInstallment ? '<span class="pill pill-info" style="font-size:9.5px; padding:1px 6px; margin-left:4px;">📑 Ekstre Taksidi</span>' : ''}
                <span style="font-size:12px; color:var(--text-muted); margin-left:6px;">${escapeHtml(d.remainingLabel)}</span>
              </div>
              ${amtHtml}
            </div>
            <div class="debt-bar-bg">
              <div class="debt-bar-fg" style="width:${Math.max(6, d.progressPct)}%; background:${safeColor(d.color, '#3b82f6')};"></div>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:11px; color:var(--text-muted); margin-top:4px;">
              <span>${d.paidCount}/${d.totalCount} ödendi (%${d.progressPct})</span>
              <span>Bitiş: ${A.formatMonthLabel(d.lastYm, false)}</span>
            </div>
          </div>
        `;
      }).join('');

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
    $('freedomPayoffPanel').style.display = freedomTab === 'payoff' ? 'block' : 'none';
    if (freedomTab === 'payoff') renderPayoffPanel();
  }


  // ==================== 1C. VARLIKLARIM & NET SERVET PANELİ ====================
  function renderAssetsPanel(txs) {
    const base = C.getBaseCurrency();
    const nw = X.computeNetWorth(txs, base);
    X.recordNetWorthSnapshot(txs, base, false);

    $('lblNetWorthVal').textContent = `${nw.netWorth >= 0 ? '' : '-'}${C.format(Math.abs(nw.netWorth), base)}`;
    $('lblTotalAssetsVal').textContent = C.format(nw.totalAssets, base);
    $('lblTotalDebtVal').textContent = C.format(nw.totalRemainingDebt, base);
    if ($('lblTotalDebtBreakdown')) {
      $('lblTotalDebtBreakdown').textContent = nw.totalOverdraftDebt > 0
        ? `🔻 ${C.formatCompact(nw.totalOverdraftDebt, base)} Ek Hesap dahil`
        : '';
    }

    // 1) Ek Hesaplar / Avans (KMH — Eksi Bakiye) Kartları
    const odEl = $('overdraftListContainer');
    if (odEl) {
      if (!nw.overdrafts.length) {
        odEl.innerHTML = `
          <div class="card" style="padding:11px 13px; margin-bottom:10px; border-left:4px solid var(--expense-border);">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <div>
                <div style="font-weight:800; font-size:13.5px;">🔻 Ek Hesap / Avans (KMH)</div>
                <div class="hint-text" style="margin:2px 0 0;">Eksi bakiyeye düştüğünüz ekpara / avans hesaplarınızı takip edin; günlük faiz ve net servet otomatik hesaplansın.</div>
              </div>
              <button type="button" id="btnAddFirstOverdraft" class="btn btn-secondary btn-sm" style="white-space:nowrap;">+ Ekle</button>
            </div>
          </div>
        `;
        $('btnAddFirstOverdraft').onclick = () => openAssetModal(null, 'overdraft');
      } else {
        odEl.innerHTML = `
          <div class="od-section-head">
            <span>🔻 EK HESAPLAR / AVANS (KMH · ${nw.overdrafts.length})</span>
            ${nw.totalOverdraftDebt > 0 ? `<span class="num num-mask" style="color:var(--expense-color);">-${C.format(nw.totalOverdraftDebt, base)}</span>` : '<span style="color:var(--primary);">Eksi bakiye yok ✓</span>'}
          </div>
          ${nw.overdrafts.map((od) => {
            const cur = od.currency || base;
            const isClean = od.used <= 0.01;
            const badgeText = isClean ? 'Temiz ✓' : `-%${od.usedRatio} Kullanımda`;
            const costBarHtml = !isClean && od.monthlyRate > 0
              ? `<div class="od-cost-bar">
                  <span>📈 Günlük maliyet: <strong class="num num-mask">≈ ${C.format(od.dailyCost, cur)}</strong></span>
                  <span>30 gün (KKDF+BSMV): <strong class="num num-mask">≈ ${C.format(od.monthlyCost, cur)}</strong></span>
                </div>`
              : '';
            return `
              <div class="od-card ${isClean ? 'clean' : ''}">
                <div class="cc-top">
                  <div>
                    <div class="cc-name">🔻 ${escapeHtml(od.name)}</div>
                    <div class="cc-last4">Aylık Faiz: %${od.monthlyRate.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} · Faiz Kesim: Ayın ${od.billing_day || 30}'u${od.notes ? ' · ' + escapeHtml(od.notes) : ''}</div>
                  </div>
                  <span class="pill" style="background:rgba(255,255,255,0.18); color:#fff; border:none;">${badgeText}</span>
                </div>
                <div class="cc-grid">
                  <div class="cc-stat">
                    <div class="c-lbl">Güncel Eksi Bakiye</div>
                    <div class="c-val num num-mask">${isClean ? C.format(0, cur) : '-' + C.format(od.used, cur)}</div>
                  </div>
                  <div class="cc-stat">
                    <div class="c-lbl">Kullanılabilir Limit</div>
                    <div class="c-val num num-mask">${C.formatCompact(od.available, cur)} / ${C.formatCompact(od.limit, cur)}</div>
                  </div>
                </div>
                <div class="progress-track" style="height:6px; margin-bottom:2px;">
                  <div class="progress-fill" style="width:${od.usedRatio}%; background:${od.usedRatio > 75 ? '#fbbf24' : '#fda4af'};"></div>
                </div>
                ${costBarHtml}
                <div class="cc-actions" style="margin-top:10px;">
                  <button type="button" class="cc-btn" data-od-draw="${od.id}">− Eksiye Kullan</button>
                  <button type="button" class="cc-btn solid" data-od-repay="${od.id}" ${isClean ? 'disabled style="opacity:0.55;"' : ''}>+ Geri Öde</button>
                  <button type="button" class="cc-btn" data-od-edit="${od.id}">Düzenle</button>
                </div>
              </div>
            `;
          }).join('')}
        `;

        odEl.querySelectorAll('[data-od-draw]').forEach((b) => {
          b.addEventListener('click', () => openOverdraftActionModal(b.dataset.odDraw, 'draw'));
        });
        odEl.querySelectorAll('[data-od-repay]').forEach((b) => {
          b.addEventListener('click', () => openOverdraftActionModal(b.dataset.odRepay, 'repay'));
        });
        odEl.querySelectorAll('[data-od-edit]').forEach((b) => {
          b.addEventListener('click', () => openAssetModal(b.dataset.odEdit, 'overdraft'));
        });
      }
    }

    // 2) Normal Varlıklar Listesi
    const listEl = $('assetsListContainer');
    if (!nw.assets.length) {
      listEl.innerHTML = `
        <div class="card empty-state">
          <div style="font-size:34px;">💰</div>
          <h4>Henüz varlık eklenmedi</h4>
          <p style="font-size:13px;">Nakit, gram altın, gümüş, döviz, fon veya BES varlıklarınızı ekleyin; canlı kurlarla net servetiniz otomatik hesaplansın.</p>
          <button type="button" id="btnEmptyAsset" class="btn btn-primary btn-sm">+ İlk Varlığı Ekle</button>
        </div>
      `;
      $('btnEmptyAsset').onclick = () => openAssetModal();
    } else {
      const typeMap = {};
      X.ASSET_TYPES.forEach((t) => { typeMap[t.id] = t; });
      listEl.innerHTML = nw.assets.map((a) => {
        const tm = typeMap[a.asset_type] || { label: 'Varlık', icon: '💎', color: '#64748b' };
        const qtyStr = a.currency !== base
          ? `${Number(a.quantity).toLocaleString('tr-TR', { maximumFractionDigits: 3 })} ${(window.CURRENCY_META[a.currency]?.symbol || a.currency)}`
          : tm.label;
        return `
          <div class="asset-row" data-edit-asset="${a.id}">
            <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
              <div class="asset-icon" style="background:${tm.color}22; color:${tm.color};">${tm.icon}</div>
              <div style="min-width:0;">
                <div style="font-weight:800; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(a.name)}</div>
                <div class="hint-text" style="margin:0;">${escapeHtml(qtyStr)}${a.notes ? ' · ' + escapeHtml(a.notes) : ''}</div>
              </div>
            </div>
            <div style="text-align:right;">
              <div class="num num-mask" style="font-weight:900; font-size:14.5px; color:var(--primary);">${C.format(a.valueInBase, base)}</div>
              <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(tm.label)}</div>
            </div>
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('[data-edit-asset]').forEach((row) => {
        row.addEventListener('click', () => openAssetModal(row.dataset.editAsset));
      });
    }

    // Net Servet Büyüme Grafiği
    const hist = X.getNetWorthHistory();
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
    if (chartNetWorthInstance) chartNetWorthInstance.destroy();

    if (window.Chart && hist.length) {
      chartNetWorthInstance = new window.Chart($('chartNetWorth'), {
        type: 'line',
        data: {
          labels: hist.map((h) => A.formatMonthLabel(h.ym, false)),
          datasets: [
            { label: 'Net Servet', data: hist.map((h) => h.netWorth), borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.14)', fill: true, tension: 0.25, borderWidth: 2.5 },
            { label: 'Varlık', data: hist.map((h) => h.assets), borderColor: '#3b82f6', borderDash: [4, 4], tension: 0.25, borderWidth: 1.8 },
            { label: 'Borç', data: hist.map((h) => h.debt), borderColor: '#ef4444', borderDash: [4, 4], tension: 0.25, borderWidth: 1.8 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: textColor, boxWidth: 10, font: { size: 10 } } } },
          scales: {
            x: { ticks: { color: textColor, font: { size: 10 } }, grid: { display: false } },
            y: { ticks: { color: textColor, font: { size: 10 } }, grid: { color: gridColor } }
          }
        }
      });
      $('lblNwHint').textContent = `${hist.length} aylık net servet kaydı mevcut. Her ay otomatik güncellenir.`;
    } else {
      $('lblNwHint').textContent = 'Varlık eklediğinizde veya "Anlık Kaydet" dediğinizde net servet büyüme grafiği oluşur.';
    }
  }

  function updateAssetModalOverdraftUI() {
    const isOd = $('assetType').value === 'overdraft';
    $('assetOverdraftFields').style.display = isOd ? 'block' : 'none';
    $('lblAssetName').textContent = isOd ? 'Ek Hesap / Banka Adı' : 'Varlık Adı';
    $('assetName').placeholder = isOd
      ? 'Örn: Enpara Ekpara, İş Bankası Ek Hesap, Ziraat KMH...'
      : 'Örn: Gram Altın, Vadeli Hesap, BES, Dolar...';
    $('lblAssetQuantity').innerHTML = isOd
      ? 'Güncel Kullanılan Eksi Bakiye <small style="color:var(--text-muted);">(Borç tutarı — eksiye düşmediyseniz 0 yazın)</small>'
      : 'Miktar / Tutar <small style="color:var(--text-muted);">(Örn: Altın için gram sayısı, TL/Döviz için tutar)</small>';

    if (isOd && $('lblAssetOverdraftPreview')) {
      const used = parseFloat(String($('assetQuantity').value || '0').replace(',', '.')) || 0;
      const limit = parseFloat(String($('assetOverdraftLimit').value || '0').replace(',', '.')) || 0;
      const rate = parseFloat(String($('assetOverdraftRate').value || '4.25').replace(',', '.')) || 0;
      const cur = $('assetCurrency').value || C.getBaseCurrency();
      const st = X.computeOverdraftStats({ quantity: used, credit_limit: limit, monthly_rate: rate });
      $('lblAssetOverdraftPreview').textContent = st.used > 0
        ? `Tahmini günlük faiz: ≈ ${C.format(st.dailyCost, cur)} · 30 gün (KKDF+BSMV dahil): ≈ ${C.format(st.monthlyCost, cur)}`
        : (st.limit > 0 ? `Kullanılabilir limit: ${C.format(st.available, cur)} (Eksi bakiye 0)` : 'Limit ve faiz oranını girin; günlük maliyet otomatik hesaplanır.');
    }
  }

  function openAssetModal(id = null, presetType = null) {
    $('assetForm').reset();
    if (id) {
      const a = X.getAssets().find((x) => x.id === id);
      if (!a) return;
      const isOd = a.asset_type === 'overdraft';
      $('assetModalTitle').textContent = isOd ? '🔻 Ek Hesabı Düzenle' : 'Varlığı Düzenle';
      $('assetId').value = a.id;
      $('assetName').value = a.name;
      $('assetType').value = a.asset_type;
      $('assetCurrency').value = a.currency;
      $('assetQuantity').value = a.quantity;
      $('assetNotes').value = a.notes || '';
      $('assetOverdraftLimit').value = a.credit_limit || '';
      $('assetOverdraftRate').value = a.monthly_rate ?? 4.25;
      $('assetOverdraftDay').value = a.billing_day || 30;
      $('btnDeleteAsset').style.display = 'inline-flex';
    } else {
      const initType = presetType || 'cash';
      const isOd = initType === 'overdraft';
      $('assetModalTitle').textContent = isOd ? '🔻 Yeni Ek Hesap / Avans (KMH)' : 'Yeni Varlık Ekle';
      $('assetId').value = '';
      $('assetType').value = initType;
      $('assetCurrency').value = C.getBaseCurrency();
      $('assetQuantity').value = isOd ? '0' : '';
      $('assetOverdraftLimit').value = '';
      $('assetOverdraftRate').value = '4.25';
      $('assetOverdraftDay').value = '30';
      $('btnDeleteAsset').style.display = 'none';
    }
    updateAssetModalOverdraftUI();
    $('assetModal').classList.add('open');
    setTimeout(() => $('assetName').focus(), 100);
  }

  // ==================== KULLANIM KILAVUZU & SIKÇA SORULAN SORULAR (v3.9.19) ====================
  const HELP_GUIDE_SECTIONS = [
    {
      id: 'setup',
      title: '🚀 1. Başlangıç, Maaş Günü ve Ek Ders Eşleştirmesi',
      body: `
        <p style="margin:0 0 6px;">ArtıEksi, bütçenizi takvim ayına değil <strong>gerçek maaş döneminize</strong> göre takip etmeniz için tasarlanmıştır.</p>
        <ul>
          <li><strong>Dönem Başlangıç Günü:</strong> <strong>Ayarlar → Dönem Başlangıç Günü</strong> menüsünden maaş gününüzü (ör. <strong>Ayın 15. günü</strong>) seçin. Ana ekran ve tüm grafikler <em>15 Ara – 14 Oca</em> şeklinde maaş döneminize oturur.</li>
          <li><strong>Ayın 5–10’u Yatan Ek Ders Geliri:</strong> Ek Ders kaydını eklerken veya düzenlerken <strong>Bütçe Dönemi</strong> alanından <strong>⏭️ Sonraki Maaş Dönemine Dahil Et</strong> seçin. Takvimde gerçek yattığı günde görünür, bütçe ve analizde ayın 15’indeki maaş dönemine sayılır.</li>
          <li><strong>Çoklu Bütçe Grubu:</strong> Sol üstteki grup adına tıklayarak Kişisel, Aile veya İş için ayrı bütçeler oluşturabilir; 6 haneli davet koduyla eşinizle canlı (Realtime) ortak kullanabilirsiniz.</li>
        </ul>
        <div class="help-tip-box">💡 İpucu: Dönem başlangıç günü, tema, analiz modu ve işyeri kurallarınız otomatik olarak Supabase bulutuna yedeklenir; diğer cihazlarda tekrar ayarlamanız gerekmez.</div>
      `
    },
    {
      id: 'statements',
      title: '📥 2. 7 Bankadan Ekstre İçe Aktarma & Çoklu Kuyruk',
      body: `
        <p style="margin:0 0 6px;"><strong>Ayarlar → Banka Ekstresi İçe Aktar</strong> (veya Ödemeler sekmesindeki içe aktar butonu) ile 7 bankanın ekstrelerini tek ekranda aktarabilirsiniz.</p>
        <ul>
          <li><strong>Desteklenen Bankalar:</strong> İş Bankası, Ziraat Bankası (PDF ve HTML), Yapı Kredi, Kuveyt Türk, Enpara, QNB ve Akbank Axess.</li>
          <li><strong>Çoklu PDF Kuyruğu:</strong> <strong>📂 PDF / HTML / Excel Seç (Çoklu)</strong> ile aynı anda 5–6 bankanın ekstresini seçin; sistem her birini sırayla önizlemenize açar, onayladığınızda otomatik sıradakine geçer.</li>
          <li><strong>Otomatik Kart Oluşturma:</strong> Ekstredeki kartın son 4 hanesi sistemde yoksa <strong>🆕 Yeni Kredi Kartı Olarak Ekle</strong> otomatik açılır; kart adı, limiti, kesim ve son ödeme günü ekstreden doldurulur.</li>
          <li><strong>Mükerrer Koruma:</strong> Aynı kartın aynı dönem ekstresini yanlışlıkla tekrar seçerseniz sistem uyarı verir ve mevcut kaydın üzerine yazma seçeneği sunar.</li>
        </ul>
        <div class="help-tip-box">🔒 Gizlilik: Ekstre dosyalarınız hiçbir sunucuya gönderilmez; %100 telefonunuzda/bilgisayarınızda okunur.</div>
      `
    },
    {
      id: 'drawer',
      title: '📑 3. Ekstre Çekmecesi, İkiye Bölme ve İşyeri Kuralları',
      body: `
        <p style="margin:0 0 6px;">İçe aktarılan ekstreler <strong>Tek Ekstre Gideri</strong> (Ödeme: Banka/EFT) olarak kaydedilir; satıra tıkladığınızda alt harcama çekmecesi açılır.</p>
        <ul>
          <li><strong>İşyeri Kuralı Öğretme:</strong> Çekmece içindeki bir harcamanın kategorisini değiştirdiğinizde, aynı işyerinden diğer harcamalar da anında güncellenir ve ArtıEksi bu işyerini sonraki aylar için öğrenir. Kuralları <strong>Ayarlar → Öğrenilen İşyeri Kuralları</strong> bölümünden yönetebilirsiniz.</li>
          <li><strong>Harcama İkiye Bölme (✂️):</strong> Örneğin tek bir 5.000 ₺ alışverişin 3.000 ₺’si Market, 2.000 ₺’si Giyim ise satırın sağındaki <strong>✂️</strong> düğmesiyle iki kategoriye bölün; ana ekstre borcu değişmez.</li>
          <li><strong>Düzenle / Sil / Kalem Ekle:</strong> <strong>✏️</strong> ile harcamayı düzenleyebilir, <strong>🗑️</strong> ile silebilir veya çekmece altındaki <strong>+ Kalem Ekle</strong> ile sonradan manuel satır ekleyebilirsiniz.</li>
        </ul>
      `
    },
    {
      id: 'pending',
      title: '⏳ 4. Gelir/Gider, Tutar Bekleniyor ve Hızlı Seri Yönetimi',
      body: `
        <ul>
          <li><strong>Mavi & Bordo Ayrımı:</strong> Listede gelirler <strong>mavi</strong>, giderler <strong>bordo</strong> sol şerit ve tutar rengiyle ayrılır; sol yuvarlak düğmeye dokunarak tek tıkla <strong>Ödendi / Tahsil Edildi</strong> işaretleyebilirsiniz.</li>
          <li><strong>Özel Ay Sayısıyla Tutar Bekleniyor:</strong> Yeni bir gelir veya gider (ör. 10 aylık kreş, değişken elektrik faturası) eklerken <strong>⏳ Değişken Tutar</strong> kutusunu işaretleyip <strong>Toplam kaç ay sürsün?</strong> alanına 1–60 arası ay sayısı yazın. İlk ay girdiğiniz tutarla kaydedilir, kalan aylar otomatik <em>Tutar Bekleniyor</em> olarak açılır.</li>
          <li><strong>Hızlı Güncelle:</strong> Ana ekrandaki sarı <strong>Tutar Bekleniyor</strong> bandından tek pencerede hem bu dönemin hem tüm gelecek ayların tutarlarını hızlıca girebilirsiniz.</li>
          <li><strong>Hızlı Seri Yönetimi:</strong> Tekrarlayan bir kaydı açıp en alttaki <strong>+ Uzat</strong> ile sonuna yeni aylar ekleyebilir veya <strong>🗑️ Kısalt</strong> ile sondaki ödenmemiş ayları güvenle silebilirsiniz.</li>
        </ul>
      `
    },
    {
      id: 'overdraft',
      title: '🔻 5. Ek Hesap / Avans (KMH — Eksi Bakiye) ve Net Servet',
      body: `
        <ul>
          <li><strong>Ek Hesap Tanımlama:</strong> <strong>💰 Varlıklar → + Ek Hesap</strong> butonundan banka adı, güncel eksi bakiye, KMH limiti, aylık faiz oranı ve faiz kesim gününü girin.</li>
          <li><strong>Canlı Faiz Maliyeti:</strong> Türkiye KMH vergi çarpanıyla (<strong>%15 KKDF + %15 BSMV</strong> dahil) günlük ve 30 günlük tahmini faiz maliyeti otomatik hesaplanır.</li>
          <li><strong>Aylık Kalan Gelire Yansıma:</strong> Aktif eksi bakiyeniz hem <strong>Net Servet</strong> borç hanesine hem de ana ekrandaki <strong>Aylık Kalan Gelir</strong> kartına otomatik yansır; gerçekte ne kadar artıda veya ekside olduğunuzu net görürsünüz.</li>
          <li><strong>Hızlı İşlem:</strong> Kart üzerindeki <strong>− Eksiye Kullan</strong> ve <strong>+ Geri Öde</strong> (<em>Tamamını Seç</em> dahil) düğmeleriyle bakiyeyi anında güncelleyin.</li>
        </ul>
      `
    },
    {
      id: 'analytics',
      title: '📊 6. Analiz Modları, Abonelik Dedektörü ve Yıllık Karne',
      body: `
        <ul>
          <li><strong>Harcama Tarihi vs Ödeme Tarihi:</strong> Analiz sekmesinin en üstündeki geçişle ekstre harcamalarını ister <strong>gerçek alışveriş tarihinin</strong> düştüğü dönemde, ister <strong>ekstre son ödeme</strong> döneminde inceleyin. Taksitli harcamalar daima ekstrenin ait olduğu döneme yazılır.</li>
          <li><strong>Abonelik & Zam Dedektörü:</strong> Ekstrelerdeki tekrarlayan dijital platform, GSM, internet ve üyelik ödemelerini otomatik tespit eder; önceki aya göre zamlananları <strong>🔺 Zam</strong> rozetiyle uyarır.</li>
          <li><strong>Yıllık Finans Karnesi & Etiketler:</strong> Seçili yılın 12 aylık gelir/gider/tasarruf oranı tablosunu, kategori toplamlarını ve <code>#ev</code>, <code>#araç</code>, <code>#okul</code> etiketlerinin yıllık toplam maliyetini tek ekranda sunar.</li>
          <li><strong>Sankey, Treemap ve What-If:</strong> Nakit akışınızı görselleştirin ve gelir/gider senaryolarını 5 yıla kadar simüle edin.</li>
        </ul>
      `
    },
    {
      id: 'freedom',
      title: '🕊️ 7. Özgürlüğe Kalan Süre, Artı Güç ve Kartopu / Çığ',
      body: `
        <ul>
          <li><strong>Ekstre Taksitleri Dahil:</strong> Hem manuel taksitleriniz hem de kredi kartı ekstrelerinden okunan devam eden taksitler (<code>📑 Ekstre Taksidi</code>) projeksiyona ve özgürlük süresine otomatik dahil edilir.</li>
          <li><strong>İnteraktif Artı Güç:</strong> <strong>Ödeme Gücü Değişimi → Artı Güç</strong> sekmesinde herhangi bir ay kartına dokunarak o ay sonunda tam olarak hangi taksit veya borçların bittiğini kuruşu kuruşuna görebilirsiniz.</li>
          <li><strong>Kartopu / Çığ Stratejisi:</strong> Ekstra aylık ödeme veya toplu nakit girdiğinizde hangi borç kapatma yönteminin ne kadar faiz ve süre kazandırdığını karşılaştırın.</li>
        </ul>
      `
    },
    {
      id: 'closing',
      title: '📦 8. Dönem Kapatma, Takvim (.ics) ve Yedekleme',
      body: `
        <ul>
          <li><strong>Dönemi Kapat (📦):</strong> Dönem sonunda ödenmemiş kayıtları tek tıkla 1 ay ileriye taşıyabilir; artan net bakiyeyi doğrudan bir <strong>Varlığa</strong> (Altın/Döviz kurla çevrilerek), <strong>Birikim Hedefine</strong>, <strong>Ek Hesap borcuna</strong> veya sonraki aya devir olarak aktarabilirsiniz.</li>
          <li><strong>Telefon Takvimine Aktar (.ics):</strong> Takvim, Kartlar veya Ayarlar’dan indireceğiniz <code>.ics</code> dosyasıyla tüm yaklaşan faturalar, kart son ödeme/kesim günleri ve Ek Hesap faiz kesim günleri telefonunuzun kendi takvimine 1 gün öncesi + ödeme sabahı alarmlı olarak eklenir.</li>
          <li><strong>JSON Yedek & PIN Kilidi:</strong> Ayarlar’dan tek tıkla tam JSON yedeği alabilir/geri yükleyebilir ve cihazınıza özel 4 haneli PIN kilidi kurabilirsiniz.</li>
        </ul>
      `
    }
  ];

  const HELP_FAQ_ITEMS = [
    {
      q: 'Maaşım ayın 15’i ama Ek Ders ayın 5–10’u arası yatıyor, nasıl doğru döneme alırım?',
      a: 'Önce <strong>Ayarlar → Dönem Başlangıç Günü</strong> seçeneğini <strong>Ayın 15. günü</strong> yapın. Ardından Ek Ders gelir kaydınızı açıp <strong>Bütçe Dönemi</strong> alanından <strong>⏭️ Sonraki Maaş Dönemine Dahil Et</strong> seçip kaydedin (serili kayıtta kapsamı <em>Bu ve sonrakiler</em> yapın). Böylece Ek Ders takvimde gerçek yattığı günde görünürken bütçe ve analizde ayın 15’indeki maaş dönemine dahil edilir.'
    },
    {
      q: 'Kredi kartı harcamalarını ay içinde tek tek girmeli miyim?',
      a: 'Hayır, çift sayımı önlemek ve zamandan kazanmak için en sağlıklı yöntem şudur: Ay içinde yalnızca <strong>nakit, EFT/havale ve otomatik talimat</strong> harcamalarınızı girin; kredi kartı harcamalarınızı ise ay sonunda banka PDF/HTML ekstrenizi <strong>Tek Ekstre Gideri</strong> olarak içeri aktararak tek seferde kaydedin. Alt harcama detayları ve kategoriler otomatik işlenir.'
    },
    {
      q: 'Kredi kartı ekstresini Banka / EFT ile ödüyorum, yine de kartıma bağlanır mı?',
      a: 'Evet. Kategori <strong>Kredi Kartı</strong> seçiliyken veya ekstre aktarırken ödeme yöntemi <strong>🏦 Banka / EFT</strong> ya da <strong>⚡ Otomatik Talimat</strong> olsa bile <strong>İlgili Kredi Kartı</strong> bağlantısı korunur; kart limitiniz ve dönem borcunuz doğru takip edilir.'
    },
    {
      q: 'Analizde "Harcama Tarihine Göre" ile "Ödeme Tarihine Göre" farkı nedir?',
      a: '<strong>📅 Harcama Tarihine Göre</strong> modu, 15 Aralık’ta ödediğiniz ekstrenin içindeki 20 Kasım harcamasını gerçek alışveriş dönemine (<em>15 Kas – 14 Ara</em>) yazar; böylece o ay gerçekten ne kadar market, yakıt vb. harcadığınızı görürsünüz. <strong>💳 Ödeme Tarihine Göre</strong> modu ise paranın hesabınızdan çıktığı maaş dönemine göre nakit çıkışı dağılımını gösterir.'
    },
    {
      q: 'Ekstre aktarırken aynı kartın ekstresini yanlışlıkla ikinci kez seçersem ne olur?',
      a: 'Sistem aynı kredi kartı ve son ödeme dönemi için mevcut kaydı otomatik algılar ve sarı <strong>Mükerrer Ekstre Uyarısı</strong> gösterir. <strong>Mevcut Kaydın Üzerine Yaz</strong> diyerek veriyi güncelleyebilir veya aktarımı iptal edebilirsiniz.'
    },
    {
      q: 'Banka PDF ekstrelerim herhangi bir sunucuya yükleniyor mu?',
      a: 'Hayır. PDF, HTML ve Excel ekstre ayrıştırma işlemi tamamen tarayıcınızın içinde (<strong>%100 cihazınızda</strong>) çalışır. Yalnızca onaylayıp aktardığınız kayıtlar kendi Supabase veritabanınıza şifreli bağlantı (HTTPS) üzerinden kaydedilir.'
    },
    {
      q: 'Ayarlarım (dönem başlangıcı 15’i, tema, işyeri kuralları) başka cihazdan girince neden bazen eski gelirdi, şimdi eşitleniyor mu?',
      a: 'Evet. Tüm ayarlarınız (dönem başlangıç günü, tema, vurgu rengi, analiz modu, ana para birimi), öğrettiğiniz işyeri kuralları, kategori düzenlemeleri ve varlıklarınız buluta otomatik yedeklenir. Başka bir cihazdan giriş yaptığınızda hepsi kendiliğinden gelir. Yalnızca 4 haneli PIN kilidi güvenlik gereği cihaza özeldir.'
    },
    {
      q: 'Ek Hesap (KMH) eksi bakiyesi üstteki Aylık Kalan Gelir barını nasıl etkiler?',
      a: 'Güncel dönem ve Tüm Zamanlar görünümünde aktif Ek Hesap eksi bakiyeniz <strong>Aylık Kalan Gelir</strong> tutarından otomatik düşülür ve altında <em>Ek Hesap düşüldü</em> bilgi etiketi çıkar. Ek Hesap borcunuzu <strong>Varlıklar → + Geri Öde</strong> ile kapattığınızda üst bar anında normale döner.'
    },
    {
      q: 'Tutar Bekleniyor özelliğini 10 aylık kreş veya değişken fatura için nasıl kullanırım?',
      a: 'Yeni gider eklerken bu ayın tutarını girin (veya belli değilse 0 bırakın), <strong>⏳ Değişken Tutar / Sonraki Aylar Tutar Bekleniyor</strong> kutusunu işaretleyin ve açılan <strong>Toplam kaç ay sürsün?</strong> kutusuna <strong>10</strong> yazın. İlk ay tutarıyla, kalan 9 ay ise <em>Tutar Bekleniyor</em> olarak oluşturulur. Sonradan ay eklemek veya silmek için kaydı açıp alttaki <strong>+ Uzat / 🗑️ Kısalt</strong> düğmelerini kullanabilirsiniz.'
    },
    {
      q: 'Ödeme Gücü Değişimi (Artı Güç) ekranında o ay hangi borcun bittiğini nasıl görürüm?',
      a: '<strong>🕊️ Özgürlüğe</strong> şeridine tıklayıp <strong>Artı Güç</strong> sekmesindeki herhangi bir dönemin üzerine dokunun. Kart genişleyerek o dönem sonunda tam olarak hangi taksit, seri veya ekstre taksitlerinin bittiğini tek tek listeler.'
    },
    {
      q: 'Ödeme hatırlatıcılarını iPhone veya Android telefonumun takvimine nasıl alırım?',
      a: '<strong>Takvim → 📲 Takvime Aktar (.ics)</strong>, <strong>Kartlar → 📲 .ics</strong> veya <strong>Ayarlar → Telefon Takvimine Hatırlatıcı Aktar</strong> butonuna basın. Oluşan <code>.ics</code> dosyasını açtığınızda tüm yaklaşan ödemeler, kart kesim/son ödeme günleri ve Ek Hesap faiz günleri 1 gün önce + ödeme sabahı bildirimli olarak takviminize eklenir.'
    },
    {
      q: 'Güncelleme yaptığımda iPhone veya bilgisayarda yeni sürüm görünmüyorsa ne yapmalıyım?',
      a: 'Masaüstünde <strong>Ctrl + Shift + R</strong> (Mac’te Cmd + Shift + R) ile zorla yenileyin. iPhone’da ana ekrandaki ArtıEksi uygulamasını yukarı kaydırıp tamamen kapatın ve tekrar açın; Service Worker yeni sürüm önbelleğini otomatik devreye alır. Güncel sürümü <strong>Ayarlar → Yardım & Uygulama Bilgisi</strong> kartındaki sürüm rozetinden doğrulayabilirsiniz.'
    }
  ];

  function renderHelpGuideContent() {
    const box = $('helpContentContainer');
    if (!box) return;
    const q = normalizeTrSearchText(helpSearchQuery.trim());

    document.querySelectorAll('#helpTabControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.htab === helpActiveTab);
    });

    if (helpActiveTab === 'guide') {
      const list = HELP_GUIDE_SECTIONS.filter((sec) => {
        if (!q) return true;
        const hay = normalizeTrSearchText(`${sec.title} ${sec.body.replace(/<[^>]+>/g, ' ')}`);
        return hay.includes(q);
      });
      if (!list.length) {
        box.innerHTML = `<div class="empty-state" style="padding:18px;">"${escapeHtml(helpSearchQuery)}" ile eşleşen kılavuz bölümü bulunamadı.</div>`;
        return;
      }
      box.innerHTML = list.map((sec, idx) => `
        <div class="help-accordion ${idx === 0 || Boolean(q) ? 'open' : ''}">
          <button type="button" class="help-accordion-btn">
            <span>${escapeHtml(sec.title)}</span>
            <span class="help-accordion-chevron">▾</span>
          </button>
          <div class="help-accordion-body">${sec.body}</div>
        </div>
      `).join('');
    } else {
      const list = HELP_FAQ_ITEMS.filter((item) => {
        if (!q) return true;
        const hay = normalizeTrSearchText(`${item.q} ${item.a.replace(/<[^>]+>/g, ' ')}`);
        return hay.includes(q);
      });
      if (!list.length) {
        box.innerHTML = `<div class="empty-state" style="padding:18px;">"${escapeHtml(helpSearchQuery)}" ile eşleşen soru bulunamadı.</div>`;
        return;
      }
      box.innerHTML = list.map((item, idx) => `
        <div class="help-accordion ${idx === 0 || Boolean(q) ? 'open' : ''}">
          <button type="button" class="help-accordion-btn">
            <span>❓ ${escapeHtml(item.q)}</span>
            <span class="help-accordion-chevron">▾</span>
          </button>
          <div class="help-accordion-body">${item.a}</div>
        </div>
      `).join('');
    }

    box.querySelectorAll('.help-accordion-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.parentElement.classList.toggle('open');
      });
    });
  }

  function openHelpGuideModal(initialTab = 'guide') {
    helpActiveTab = initialTab === 'faq' ? 'faq' : 'guide';
    helpSearchQuery = '';
    if ($('txtHelpSearch')) $('txtHelpSearch').value = '';
    renderHelpGuideContent();
    $('helpGuideModal').classList.add('open');
  }

  // ==================== DÖNEM KAPATMA & BİRİKİME AKTARMA ASİSTANI ====================
  function updatePeriodCloseConvertHint() {
    const hintEl = $('lblPeriodCloseConvertHint');
    if (!hintEl) return;
    const action = $('periodCloseAction').value;
    const targetId = $('periodCloseTarget').value;
    const base = C.getBaseCurrency();
    const amt = parseFloat(String($('periodCloseAmount').value || '0').replace(',', '.')) || 0;

    if (action === 'asset' && targetId && targetId !== '__NEW_CASH__' && amt > 0) {
      const a = X.getAssets().find((x) => x.id === targetId && x.asset_type !== 'overdraft');
      if (a && a.currency !== base) {
        const converted = C.convert(amt, base, a.currency);
        const sym = window.CURRENCY_META[a.currency]?.symbol || a.currency;
        hintEl.textContent = `Güncel kurla ≈ +${converted.toLocaleString('tr-TR', { maximumFractionDigits: 3 })} ${sym} olarak "${a.name}" varlığına eklenecek.`;
        return;
      }
    } else if (action === 'goal' && targetId && amt > 0) {
      const g = S.getLocalGoals().find((x) => x.id === targetId);
      if (g && g.currency !== base) {
        const converted = C.convert(amt, base, g.currency);
        hintEl.textContent = `Güncel kurla ≈ +${C.format(converted, g.currency)} olarak "${g.title}" hedefine eklenecek.`;
        return;
      }
    }
    hintEl.textContent = '';
  }

  function syncPeriodCloseTargetUI() {
    const action = $('periodCloseAction').value;
    const targetWrap = $('periodCloseTargetWrap');
    const targetSel = $('periodCloseTarget');
    const amountWrap = $('periodCloseAmountWrap');
    const base = C.getBaseCurrency();

    if (action === 'none') {
      targetWrap.style.display = 'none';
      amountWrap.style.display = 'none';
      return;
    }

    amountWrap.style.display = 'block';
    if (action === 'rollover') {
      targetWrap.style.display = 'none';
      updatePeriodCloseConvertHint();
      return;
    }

    targetWrap.style.display = 'block';
    if (action === 'asset') {
      $('lblPeriodCloseTarget').textContent = 'Hangi Varlığa Eklensin?';
      const assets = X.getAssets().filter((a) => a.asset_type !== 'overdraft');
      if (!assets.length) {
        targetSel.innerHTML = `<option value="__NEW_CASH__">🆕 Yeni "Birikim Nakit" Varlığı Oluştur</option>`;
      } else {
        targetSel.innerHTML = assets.map((a) => {
          const valBase = C.convert(a.quantity, a.currency, base);
          return `<option value="${a.id}">💰 ${escapeHtml(a.name)} (Mevcut: ${C.formatCompact(valBase, base)})</option>`;
        }).join('') + `<option value="__NEW_CASH__">🆕 Yeni "Birikim Nakit" Varlığı Oluştur</option>`;
      }
    } else if (action === 'goal') {
      $('lblPeriodCloseTarget').textContent = 'Hangi Birikim Hedefine Aktarılsın?';
      const goals = S.getLocalGoals();
      if (!goals.length) {
        targetSel.innerHTML = `<option value="">(Henüz birikim hedefi tanımlı değil)</option>`;
      } else {
        targetSel.innerHTML = goals.map((g) =>
          `<option value="${g.id}">🎯 ${escapeHtml(g.title)} (${C.formatCompact(g.current_amount, g.currency)} / ${C.formatCompact(g.target_amount, g.currency)})</option>`
        ).join('');
      }
    } else if (action === 'overdraft') {
      $('lblPeriodCloseTarget').textContent = 'Hangi Ek Hesap Borcu Kapatılsın?';
      const ods = X.getOverdraftAccounts().filter((o) => Number(o.quantity) > 0.01);
      if (!ods.length) {
        targetSel.innerHTML = `<option value="">(Aktif eksi bakiyeli Ek Hesap yok)</option>`;
      } else {
        targetSel.innerHTML = ods.map((o) =>
          `<option value="${o.id}">🔻 ${escapeHtml(o.name)} (Eksi: -${C.format(o.quantity, o.currency || base)})</option>`
        ).join('');
      }
    }
    updatePeriodCloseConvertHint();
  }

  function openPeriodCloseModal() {
    const txs = S.getLocalTransactions();
    const base = C.getBaseCurrency();
    const sum = A.summarizeMonth(txs, currentYm, base);
    const range = A.getPeriodRange(currentYm);
    const nextYm = A.shiftMonthKey(currentYm, 1);
    const nextRange = A.getPeriodRange(nextYm);
    const nw = X.computeNetWorth(txs, base);

    $('periodCloseTitle').textContent = `📦 ${range.shortLabel} Dönemini Kapat`;

    const unpaidList = sum.items
      .filter((t) => t.type === 'expense' && !t.is_paid)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));

    $('periodCloseSummaryBox').innerHTML = `
      <div style="font-weight:800; font-size:13.5px; margin-bottom:5px;">${escapeHtml(range.fullLabel)}</div>
      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; font-size:12px;">
        <span>Gelir: <strong class="num" style="color:var(--income-color);">${C.format(sum.totalIncome, base)}</strong></span>
        <span>Ödenen: <strong class="num">${C.format(sum.paidExpense, base)}</strong></span>
        <span>Dönem Neti: <strong class="num" style="color:${sum.remainingIncome >= 0 ? 'var(--primary)' : 'var(--danger)'};">${sum.remainingIncome >= 0 ? '+' : ''}${C.format(sum.remainingIncome, base)}</strong></span>
      </div>
      ${nw.totalOverdraftDebt > 0.01 ? `<div class="hint-text" style="margin:5px 0 0; color:var(--expense-color); font-weight:700;">🔻 Aktif Ek Hesap eksi bakiyeniz: -${C.format(nw.totalOverdraftDebt, base)}</div>` : ''}
    `;

    if (unpaidList.length) {
      $('periodCloseUnpaidWrap').style.display = 'block';
      $('lblPeriodCloseUnpaidCnt').textContent = `${unpaidList.length} kayıt`;
      $('periodCloseUnpaidList').innerHTML = unpaidList.map((t) => {
        const dt = `${t.due_date.slice(8, 10)}.${t.due_date.slice(5, 7)}`;
        return `
          <label class="period-close-unpaid-item">
            <span style="display:flex; align-items:center; gap:7px; min-width:0; flex:1;">
              <input type="checkbox" data-pc-carry-id="${t.id}" checked style="width:15px; height:15px; accent-color:var(--primary);" />
              <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"><strong>${escapeHtml(t.title)}</strong> <small style="color:var(--text-muted);">(${dt})</small></span>
            </span>
            <strong class="num" style="color:var(--expense-color); white-space:nowrap;">${C.format(t.amount, t.currency)}</strong>
          </label>
        `;
      }).join('');
    } else {
      $('periodCloseUnpaidWrap').style.display = 'none';
      $('periodCloseUnpaidList').innerHTML = '';
    }

    const cashSurplus = Number((sum.totalIncome - sum.paidExpense).toFixed(2));
    const suggestedAmt = sum.remainingIncome > 0 ? sum.remainingIncome : (cashSurplus > 0 ? cashSurplus : 0);
    const hasOds = nw.totalOverdraftDebt > 0.01;
    const hasAssets = X.getAssets().some((a) => a.asset_type !== 'overdraft');
    const hasGoals = S.getLocalGoals().length > 0;
    const alreadyClosed = S.isPeriodClosed(currentYm);

    if (hasOds && sum.remainingIncome <= 0.01) {
      // Eksi bakiye zaten Ek Hesap üzerinden sonraki döneme otomatik taşındığı için çift sayımı önle
      $('periodCloseAction').value = 'none';
      $('periodCloseAmount').value = '0';
      $('periodCloseSummaryBox').innerHTML += `<div class="hint-text" style="margin:6px 0 0; color:var(--primary); font-weight:600;">ℹ️ Eksi bakiyeniz Ek Hesap (-${C.format(nw.totalOverdraftDebt, base)}) üzerinden sonraki döneme otomatik yansıtıldığı için ekstra devir kaydı açmadan kapatabilirsiniz.</div>`;
    } else if (suggestedAmt > 0.01) {
      if (hasOds) $('periodCloseAction').value = 'overdraft';
      else if (hasAssets) $('periodCloseAction').value = 'asset';
      else if (hasGoals) $('periodCloseAction').value = 'goal';
      else $('periodCloseAction').value = 'rollover';
      $('periodCloseAmount').value = Number(suggestedAmt).toFixed(2);
    } else if (sum.remainingIncome < -0.01) {
      $('periodCloseAction').value = 'rollover';
      $('periodCloseAmount').value = Number(Math.abs(sum.remainingIncome)).toFixed(2);
    } else {
      $('periodCloseAction').value = 'none';
      $('periodCloseAmount').value = '0';
    }

    if ($('btnReopenClosedPeriod')) {
      $('btnReopenClosedPeriod').style.display = alreadyClosed ? 'inline-flex' : 'none';
    }
    $('periodCloseJumpNext').checked = true;
    $('btnConfirmPeriodClose').textContent = alreadyClosed
      ? `✓ Güncelle ve Sonraki Döneme Geç`
      : `✓ Dönemi Kapat (${nextRange.shortLabel})`;
    syncPeriodCloseTargetUI();
    $('periodCloseModal').classList.add('open');
  }

  function openOverdraftActionModal(assetId, mode = 'repay') {
    const od = X.getOverdraftAccounts().find((a) => a.id === assetId);
    if (!od) return;
    const stats = X.computeOverdraftStats(od);
    const cur = od.currency || C.getBaseCurrency();
    const isRepay = mode === 'repay';

    $('overdraftActionForm').reset();
    $('odActionAssetId').value = od.id;
    $('odActionMode').value = isRepay ? 'repay' : 'draw';
    $('odActionDate').value = S.todayISO();
    $('odActionLogTx').checked = false;

    $('odActionModalTitle').textContent = isRepay
      ? '✓ Ek Hesaba Geri Öde'
      : '🔻 Ek Hesaptan Eksiye Kullan';
    $('btnSubmitOdAction').textContent = isRepay
      ? '✓ Ödemeyi İşle'
      : '🔻 Eksi Bakiyeye Ekle';
    $('btnOdActionFillAll').style.display = (isRepay && stats.used > 0) ? 'inline-flex' : 'none';

    $('odActionSummaryBox').innerHTML = `
      <strong>🔻 ${escapeHtml(od.name)}</strong>
      <div class="hint-text" style="margin:3px 0 0;">
        Mevcut Eksi Bakiye: <strong class="num" style="color:var(--expense-color);">${stats.used > 0 ? '-' + C.format(stats.used, cur) : C.format(0, cur)}</strong>
        · Kullanılabilir: <strong class="num">${C.format(stats.available, cur)}</strong>
      </div>
    `;

    $('lblOdActionLogTx').textContent = isRepay
      ? 'Bu geri ödemeyi bu ayın giderlerine (“Ek Hesap Ödemesi”) olarak da kaydet'
      : 'Bu çekimi bu ayın giderlerine (“Ek Hesap Kullanımı”) olarak da kaydet';
    $('lblOdActionLogHint').textContent = isRepay
      ? 'Harcamayı daha önce ayrı gider olarak girmediyseniz işaretleyin (çift sayım olmasın).'
      : 'Sadece yaptığınız harcamayı bütçeye ayrı satır eklemek istiyorsanız işaretleyin.';

    $('overdraftActionModal').classList.add('open');
    setTimeout(() => $('odActionAmount').focus(), 100);
  }

  // ==================== KARTOPU / ÇIĞ BORÇ ERKEN KAPAMA PANELİ ====================
  function renderPayoffPanel() {
    const panel = $('freedomPayoffPanel');
    const txs = S.getLocalTransactions();
    const base = C.getBaseCurrency();
    const debts = X.buildDebtPortfolio(txs, currentYm, base);

    if (!debts.length) {
      panel.innerHTML = `<div class="empty-state" style="padding:18px;">Aktif taksitli kredi veya borç serisi bulunamadı.</div>`;
      return;
    }

    const res = X.comparePayoffStrategies(debts, payoffState);
    const avBetter = res.avalanche.interestSaved >= res.snowball.interestSaved;

    panel.innerHTML = `
      <div class="partial-box" style="margin-top:0;">
        <div class="form-row">
          <div class="form-group" style="margin-bottom:8px;">
            <label>Aylık Ek Ödeme (${base})</label>
            <input id="inpPayoffExtra" type="number" min="0" step="any" class="form-control num" value="${payoffState.extraMonthly}" />
          </div>
          <div class="form-group" style="margin-bottom:8px;">
            <label>Toplu Elime Geçen Para</label>
            <input id="inpPayoffLump" type="number" min="0" step="any" class="form-control num" value="${payoffState.lumpSum}" />
          </div>
        </div>
        <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; font-weight:700; cursor:pointer;">
          <input id="chkPayoffRollover" type="checkbox" ${payoffState.rolloverPower ? 'checked' : ''} style="width:16px; height:16px; accent-color:var(--primary);" />
          <span>Biten taksitlerin “Artı Güç” tutarını sıradaki borca aktar</span>
        </label>
      </div>

      <div class="strategy-grid">
        <div class="strategy-card ${!avBetter ? 'best' : ''}">
          <div style="font-size:13px; font-weight:900; margin-bottom:4px;">❄️ Kartopu (En Küçük Borç)</div>
          <div style="font-size:12px; color:var(--text-muted);">Bitiş: <strong>${A.formatDurationTR(res.snowball.months)}</strong></div>
          <div style="font-size:12px; color:var(--primary); font-weight:800; margin-top:3px;">${res.snowball.monthsSaved} ay kazanç</div>
          <div style="font-size:12px; color:var(--primary); font-weight:700;" class="num num-mask">≈ ${C.formatCompact(res.snowball.interestSaved, base)} faiz tasarrufu</div>
          ${res.snowball.lumpSumTarget ? `<div class="hint-text" style="margin-top:4px;">Toplu para hedefi: <strong>${escapeHtml(res.snowball.lumpSumTarget)}</strong></div>` : ''}
        </div>
        <div class="strategy-card ${avBetter ? 'best' : ''}">
          <div style="font-size:13px; font-weight:900; margin-bottom:4px;">🏔️ Çığ (En Yüksek Faiz)</div>
          <div style="font-size:12px; color:var(--text-muted);">Bitiş: <strong>${A.formatDurationTR(res.avalanche.months)}</strong></div>
          <div style="font-size:12px; color:var(--primary); font-weight:800; margin-top:3px;">${res.avalanche.monthsSaved} ay kazanç</div>
          <div style="font-size:12px; color:var(--primary); font-weight:700;" class="num num-mask">≈ ${C.formatCompact(res.avalanche.interestSaved, base)} faiz tasarrufu</div>
          ${res.avalanche.lumpSumTarget ? `<div class="hint-text" style="margin-top:4px;">Toplu para hedefi: <strong>${escapeHtml(res.avalanche.lumpSumTarget)}</strong></div>` : ''}
        </div>
      </div>

      <div class="hint-text" style="margin-bottom:8px;">Mevcut planla tahmini bitiş: <strong>${A.formatDurationTR(res.baseline.months)}</strong>. Aşağıdan her borcun aylık faiz oranını (%) düzenleyebilirsiniz:</div>
      <div style="max-height:220px; overflow-y:auto;">
        ${debts.map((d) => {
          const curRate = payoffState.rateOverrides[d.key] !== undefined ? payoffState.rateOverrides[d.key] : d.monthlyRatePct;
          return `
            <div class="hist-row">
              <div style="min-width:0; flex:1;">
                <div style="font-weight:800; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(d.title)}</div>
                <div class="hint-text" style="margin:0;">Kalan: <strong class="num num-mask">${C.formatCompact(d.balance, base)}</strong> · Taksit: <span class="num num-mask">${C.formatCompact(d.monthlyPayment, base)}</span></div>
              </div>
              <div style="display:flex; align-items:center; gap:4px;">
                <span style="font-size:11px; color:var(--text-muted);">Faiz %</span>
                <input type="number" step="any" min="0" max="25" value="${curRate}" data-payoff-rate="${escapeHtml(d.key)}" class="form-control num" style="width:64px; padding:4px 6px; font-size:12px;" />
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    const rerender = () => renderPayoffPanel();
    $('inpPayoffExtra').addEventListener('change', (e) => { payoffState.extraMonthly = Math.max(0, Number(e.target.value) || 0); rerender(); });
    $('inpPayoffLump').addEventListener('change', (e) => { payoffState.lumpSum = Math.max(0, Number(e.target.value) || 0); rerender(); });
    $('chkPayoffRollover').addEventListener('change', (e) => { payoffState.rolloverPower = e.target.checked; rerender(); });
    panel.querySelectorAll('[data-payoff-rate]').forEach((inp) => {
      inp.addEventListener('change', () => {
        payoffState.rateOverrides[inp.dataset.payoffRate] = Math.max(0, Number(inp.value) || 0);
        rerender();
      });
    });
  }

  // ==================== TUTAR BEKLENİYOR SERİ GÜNCELLEME MODALI ====================
  function openPendingAmountModal() {
    pendingModalScope = txScope === 'all' ? 'upcoming' : 'month';
    document.querySelectorAll('#pendingScopeControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.pscope === pendingModalScope);
    });
    renderPendingAmountModalList();
    $('pendingAmountModal').classList.add('open');
  }

  function renderPendingAmountModalList() {
    const txs = S.getLocalTransactions();
    const periodItems = pendingModalScope === 'upcoming' ? txs : A.filterByPeriod(txs, currentYm);
    const includeOne = Boolean($('chkIncludeOneTl').checked);

    const list = periodItems.filter((t) => {
      if (t.is_paid) return false;
      const isPend = M.parse(t).isPendingAmount;
      if (isPend) return true;
      return includeOne && Number(t.amount) === 1;
    }).sort((a, b) => a.due_date.localeCompare(b.due_date));

    $('lblPendingModalCount').textContent = `${list.length} kayıt`;
    const box = $('pendingAmountList');
    if (!list.length) {
      box.innerHTML = `<div class="empty-state" style="padding:18px;">${pendingModalScope === 'upcoming' ? 'Hiçbir dönemde bekleyen değişken tutar kaydı bulunmuyor.' : 'Bu dönemde bekleyen tutar yok. Gelecek ayları görmek için yukarıdan "Tüm Aylar" sekmesine dokunabilirsiniz.'}</div>`;
      return;
    }

    box.innerHTML = list.map((t) => {
      const effYm = A.getEffectivePeriodYm(t);
      const effLabel = A.formatMonthLabel(effYm, false);
      const shiftTag = M.parse(t).periodShift === 1 ? ' · ⏭️ Sonraki dönem' : '';
      return `
        <div class="hist-row" style="gap:10px;">
          <div style="min-width:0; flex:1;">
            <div style="font-weight:800; font-size:13.5px;">${escapeHtml(t.title)}</div>
            <div class="hint-text" style="margin:0;">${t.due_date.slice(8,10)}.${t.due_date.slice(5,7)}.${t.due_date.slice(0,4)} (${effLabel}) · ${escapeHtml(t.category)} · ${t.type === 'income' ? 'Gelir' : 'Gider'}${shiftTag}</div>
          </div>
          <div style="display:flex; align-items:center; gap:5px;">
            <input type="number" step="any" min="0" data-pending-input="${t.id}" placeholder="Tutar girin" value="${Number(t.amount) > 1 ? t.amount : ''}" class="form-control num" style="width:108px; padding:6px 8px; font-size:13.5px; font-weight:800;" />
            <span style="font-size:12px; font-weight:700; color:var(--text-muted);">${window.CURRENCY_META[t.currency]?.symbol || t.currency}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  // ==================== KATEGORİ HARCAMA LİMİTLERİ MODALI ====================
  function openBudgetLimitsModal() {
    const cats = S.getAllCategories('expense');
    const limits = X.getCategoryLimits();
    const base = C.getBaseCurrency();
    const sym = window.CURRENCY_META[base]?.symbol || base;

    $('budgetLimitsEditList').innerHTML = cats.map((c) => `
      <div class="hist-row">
        <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:0;">
          <span class="cat-mgr-dot" style="background:${safeColor(c.color)};"></span>
          <strong style="font-size:13.5px;">${escapeHtml(c.name)}</strong>
        </div>
        <div style="display:flex; align-items:center; gap:5px;">
          <input type="number" min="0" step="any" data-budget-cat="${escapeHtml(c.name)}" value="${limits[c.name] || ''}" placeholder="Limitsiz" class="form-control num" style="width:112px; padding:6px 8px; font-size:13px;" />
          <span style="font-size:12px; color:var(--text-muted); font-weight:700;">${sym}</span>
        </div>
      </div>
    `).join('');
    $('budgetLimitsModal').classList.add('open');
  }

  // ==================== WHAT-IF ("YA ŞÖYLE OLURSA?") SİMÜLATÖRÜ ====================
  function openWhatIfModal() {
    const txs = S.getLocalTransactions();
    const base = C.getBaseCurrency();
    const f = A.getDebtFreedomSummary(txs, currentYm, base);
    const sel = $('wiCloseDebt');
    const prev = sel.value;
    sel.innerHTML = `<option value="">Yok (Mevcut borçlar kalsın)</option>` +
      f.activeDebts.map((d) => `<option value="${escapeHtml(d.key)}">${escapeHtml(d.title)} (${C.formatCompact(d.monthlyAmount, base)}/ay · ${d.remainingLabel})</option>`).join('');
    if (prev) sel.value = prev;
    renderWhatIfResult();
    $('whatIfModal').classList.add('open');
  }

  function renderWhatIfResult() {
    const txs = S.getLocalTransactions();
    const base = C.getBaseCurrency();
    const startOff = parseInt($('wiStartOffset').value, 10) || 0;
    const sim = X.runWhatIfSimulation(txs, currentYm, base, {
      months: parseInt($('wiHorizon').value, 10) || 36,
      incomeRaisePct: parseFloat($('wiIncomePct').value) || 0,
      extraMonthlyIncome: parseFloat($('wiExtraIncome').value) || 0,
      raiseStartOffset: startOff,
      newInstAmount: parseFloat($('wiNewInstAmt').value) || 0,
      newInstMonths: parseInt($('wiNewInstMonths').value, 10) || 0,
      newInstStartOffset: startOff,
      closeSeriesKey: $('wiCloseDebt').value || '',
      closeStartOffset: startOff,
      monthlySavingsCut: parseFloat($('wiMonthlyCut').value) || 0
    });

    const diffColor = sim.cumDiff >= 0 ? 'var(--primary)' : 'var(--danger)';
    const freedomDiffTxt = sim.freedomMonthsDiff > 0
      ? `(${sim.freedomMonthsDiff} ay daha erken!)`
      : sim.freedomMonthsDiff < 0
        ? `(${Math.abs(sim.freedomMonthsDiff)} ay uzar)`
        : '(Değişmez)';

    $('whatIfResultStats').innerHTML = `
      <div class="goal-stats" style="margin:0;">
        <div class="goal-stat">
          <div class="g-lbl">${sim.months} Aylık Net Fark</div>
          <div class="g-val num num-mask" style="color:${diffColor};">${sim.cumDiff >= 0 ? '+' : ''}${C.formatCompact(sim.cumDiff, base)}</div>
        </div>
        <div class="goal-stat">
          <div class="g-lbl">Aylık Ortalama Etki</div>
          <div class="g-val num num-mask" style="color:${diffColor};">${sim.avgMonthlyDiff >= 0 ? '+' : ''}${C.formatCompact(sim.avgMonthlyDiff, base)}/ay</div>
        </div>
        <div class="goal-stat">
          <div class="g-lbl">Özgürlüğe Kalan Süre</div>
          <div class="g-val" style="font-size:13px;">${sim.simFreedomLabel} <small style="color:${sim.freedomMonthsDiff >= 0 ? 'var(--primary)' : 'var(--danger)'}">${freedomDiffTxt}</small></div>
        </div>
        <div class="goal-stat">
          <div class="g-lbl">Dönem Sonu Kümülatif</div>
          <div class="g-val num num-mask">${C.formatCompact(sim.simEndCum, base)}</div>
        </div>
      </div>
    `;

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
    if (chartWhatIfInstance) chartWhatIfInstance.destroy();

    if (window.Chart) {
      chartWhatIfInstance = new window.Chart($('chartWhatIf'), {
        type: 'line',
        data: {
          labels: sim.labels,
          datasets: [
            { label: 'Mevcut Plan (Kümülatif)', data: sim.baseCumulative, borderColor: '#64748b', borderDash: [5, 4], tension: 0.25, borderWidth: 2, pointRadius: 0 },
            { label: 'Senaryo (Kümülatif)', data: sim.simCumulative, borderColor: sim.cumDiff >= 0 ? '#10b981' : '#ef4444', backgroundColor: sim.cumDiff >= 0 ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)', fill: true, tension: 0.25, borderWidth: 2.5, pointRadius: 0 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: textColor, boxWidth: 10, font: { size: 10.5 } } } },
          scales: {
            x: { ticks: { color: textColor, font: { size: 9.5 }, maxTicksLimit: 8 }, grid: { display: false } },
            y: { ticks: { color: textColor, font: { size: 9.5 } }, grid: { color: gridColor } }
          }
        }
      });
    }
  }

  // ==================== BANKA EKSTRESİ PDF / HTML / EXCEL / CSV İÇE AKTARMA ====================
  function populateExistingStatementLinkOptions(dueDateIso) {
    const sel = $('csvStmtLinkExisting');
    if (!sel) return;
    const prevVal = sel.value;
    const targetYm = (dueDateIso && /^\d{4}-\d{2}/.test(dueDateIso)) ? dueDateIso.slice(0, 7) : currentYm;
    const base = C.getBaseCurrency();

    const candidates = S.getLocalTransactions()
      .filter((t) => t.type === 'expense' && t.due_date && t.due_date.slice(0, 7) === targetYm)
      .sort((a, b) => {
        const aCard = (a.payment_method === 'card' || a.category === 'Kredi Kartı') ? 0 : 1;
        const bCard = (b.payment_method === 'card' || b.category === 'Kredi Kartı') ? 0 : 1;
        if (aCard !== bCard) return aCard - bCard;
        return a.due_date.localeCompare(b.due_date);
      });

    sel.innerHTML = `<option value="">🆕 Yeni ekstre gideri oluştur</option>` +
      candidates.map((t) => {
        const dt = `${t.due_date.slice(8, 10)}.${t.due_date.slice(5, 7)}`;
        const st = t.is_paid ? '✓' : '⏳';
        return `<option value="${t.id}">🔗 Güncelle: ${escapeHtml(t.title)} (${dt} · ${C.format(t.amount, t.currency || base)} ${st})</option>`;
      }).join('');

    if (prevVal && candidates.some((c) => c.id === prevVal)) {
      sel.value = prevVal;
    }
  }

  function findDuplicateStatementTx(cardId, dueDateIso, stmtTitle = '') {
    if (!dueDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dueDateIso)) return null;
    const dueMs = new Date(dueDateIso + 'T00:00:00').getTime();
    const targetPeriod = A.getEffectivePeriodYm({ due_date: dueDateIso });
    const normTitle = normalizeTrSearchText(stmtTitle);
    const bankFirstWord = csvParsedData && csvParsedData.bankName
      ? normalizeTrSearchText(csvParsedData.bankName).split(' ')[0]
      : '';

    const txs = S.getLocalTransactions().filter((t) =>
      t.type === 'expense' && (t.category === 'Kredi Kartı' || M.parse(t).hasStatementDetails)
    );

    // 1) Aynı kayıtlı kredi kartı + aynı son ödeme (±5 gün) veya aynı maaş dönemi
    if (cardId && cardId !== '__NEW__') {
      const sameCard = txs.find((t) => {
        if (t.card_id !== cardId) return false;
        const tMs = new Date(t.due_date + 'T00:00:00').getTime();
        const closeDate = Math.abs(tMs - dueMs) <= 5 * 86400000;
        const samePeriod = A.getEffectivePeriodYm(t) === targetPeriod;
        return closeDate || samePeriod;
      });
      if (sameCard) return sameCard;
    }

    // 2) Kart seçilmediyse veya aynı başlık/banka + aynı son ödeme günü (±2 gün)
    return txs.find((t) => {
      const tMs = new Date(t.due_date + 'T00:00:00').getTime();
      if (Math.abs(tMs - dueMs) > 2 * 86400000) return false;
      const tNorm = normalizeTrSearchText(t.title);
      if (normTitle && tNorm === normTitle) return true;
      if (bankFirstWord && bankFirstWord.length >= 3 && tNorm.includes(bankFirstWord) && M.parse(t).hasStatementDetails) {
        return true;
      }
      return false;
    }) || null;
  }

  function updateCsvDuplicateBanner() {
    const banner = $('csvDuplicateBanner');
    if (!banner) return;
    if ($('csvImportMode').value !== 'statement' || $('csvStmtLinkExisting').value || csvAllowDuplicateOnce) {
      banner.style.display = 'none';
      banner.innerHTML = '';
      return;
    }
    const cardVal = $('csvCardId').value || '';
    const dueIso = $('csvStmtDueDate').value || '';
    const titleVal = $('csvStmtTitle').value.trim();
    const dup = findDuplicateStatementTx(cardVal, dueIso, titleVal);
    if (!dup) {
      banner.style.display = 'none';
      banner.innerHTML = '';
      return;
    }
    const dt = `${dup.due_date.slice(8, 10)}.${dup.due_date.slice(5, 7)}.${dup.due_date.slice(0, 4)}`;
    const amtStr = C.format(dup.amount, dup.currency || C.getBaseCurrency());
    banner.innerHTML = `
      <div>⚠️ <strong>Mükerrer Ekstre Uyarısı:</strong> Bu kart ve dönem için zaten <strong>${escapeHtml(dup.title)}</strong> (${dt} · ${amtStr}) kaydı mevcut.</div>
      <div class="csv-dup-actions">
        <button type="button" id="btnCsvUseDuplicate" class="btn btn-warning btn-sm" style="padding:4px 9px; font-size:11.5px;">🔗 Mevcut Kaydın Üzerine Yaz</button>
        <button type="button" id="btnCsvAllowDuplicate" class="btn btn-secondary btn-sm" style="padding:4px 9px; font-size:11.5px;">Yine de Yeni Kayıt Aç</button>
      </div>
    `;
    banner.style.display = 'block';

    if ($('btnCsvUseDuplicate')) {
      $('btnCsvUseDuplicate').onclick = () => {
        // Seçenek listede yoksa ekle ve seç
        const linkSel = $('csvStmtLinkExisting');
        if (!Array.from(linkSel.options).some((o) => o.value === dup.id)) {
          const opt = document.createElement('option');
          opt.value = dup.id;
          opt.textContent = `🔗 Güncelle: ${dup.title} (${dt} · ${amtStr})`;
          linkSel.appendChild(opt);
        }
        linkSel.value = dup.id;
        $('csvStmtTitle').value = dup.title;
        if (dup.card_id) $('csvCardId').value = dup.card_id;
        syncCsvImportModeUI();
        updateCsvDuplicateBanner();
        showToast('Mevcut ekstre kaydı seçildi — üzerine yazılacak');
      };
    }
    if ($('btnCsvAllowDuplicate')) {
      $('btnCsvAllowDuplicate').onclick = () => {
        csvAllowDuplicateOnce = true;
        updateCsvDuplicateBanner();
      };
    }
  }

  function populateCsvCardSelectOptions(selectedVal = '') {
    const cards = S.getLocalCards();
    $('csvCardId').innerHTML =
      `<option value="">Kart seçilmedi (Genel)</option>` +
      `<option value="__NEW__">🆕 Bu kartı yeni kredi kartı olarak ekle</option>` +
      cards.map((c) => `<option value="${c.id}">💳 ${escapeHtml(c.name)}${c.last4 ? ' (••' + escapeHtml(c.last4) + ')' : ''}</option>`).join('');
    if (selectedVal) $('csvCardId').value = selectedVal;
  }

  function prefillCsvNewCardFields(parsed) {
    const p = parsed || {};
    const autoName = p.statementCardName || (p.bankName ? `${p.bankName} Kredi Kartı` : '');
    const autoLast4 = p.statementCardLast4 || '';
    const autoLimit = (p.statementCardLimit && p.statementCardLimit > 0) ? String(p.statementCardLimit) : '';
    const cutoffDay = (p.statementCutoffDate && /^\d{4}-\d{2}-(\d{2})/.test(p.statementCutoffDate))
      ? parseInt(p.statementCutoffDate.slice(8, 10), 10)
      : 15;
    const dueDay = (p.statementDueDate && /^\d{4}-\d{2}-(\d{2})/.test(p.statementDueDate))
      ? parseInt(p.statementDueDate.slice(8, 10), 10)
      : 25;
    const autoColor = p.statementCardColor || '#0f172a';

    $('csvNewCardName').value = autoName;
    $('csvNewCardLast4').value = autoLast4;
    $('csvNewCardLimit').value = autoLimit;
    $('csvNewCardCutoff').value = String(cutoffDay);
    $('csvNewCardDue').value = String(dueDay);
    $('csvNewCardColor').value = autoColor;

    const detectedCount = [autoName, autoLast4, autoLimit, p.statementCutoffDate].filter(Boolean).length;
    $('lblCsvNewCardHint').textContent = detectedCount >= 2
      ? 'Ekstreden otomatik dolduruldu ✓'
      : 'Yeni kart bilgilerini girin';
  }

  function syncCsvImportModeUI() {
    const isStmtMode = $('csvImportMode').value === 'statement';
    const isCardMethod = $('csvPayMethod').value === 'card';
    const allowCardLink = isStmtMode || isCardMethod;
    const isNewCard = allowCardLink && $('csvCardId').value === '__NEW__';

    $('csvCardSelectWrap').style.display = allowCardLink ? 'block' : 'none';
    $('csvNewCardBox').style.display = isNewCard ? 'block' : 'none';
    $('csvStatementSummaryBox').style.display = isStmtMode ? 'block' : 'none';

    const hasNextInQueue = csvImportQueue.length > 1 && (csvQueueIndex + 1 < csvImportQueue.length);
    const qSuffix = hasNextInQueue ? ` & Sonrakine Geç (${csvQueueIndex + 2}/${csvImportQueue.length})` : '';
    if (isStmtMode && isNewCard) {
      $('btnConfirmCsvImport').textContent = `✓ Yeni Kartı Ekle ve Ekstreyi Aktar${qSuffix}`;
    } else if (isStmtMode) {
      $('btnConfirmCsvImport').textContent = `✓ Ekstreyi Aktar${qSuffix}`;
    } else if (isNewCard) {
      $('btnConfirmCsvImport').textContent = `✓ Yeni Kartı Ekle ve Satırları Aktar${qSuffix}`;
    } else {
      $('btnConfirmCsvImport').textContent = `✓ Seçilen Satırları Aktar${qSuffix}`;
    }
  }

  function renderCsvQueueBar() {
    const bar = $('csvQueueBar');
    if (!bar) return;
    if (csvImportQueue.length <= 1) {
      bar.style.display = 'none';
      return;
    }
    const curFile = csvImportQueue[csvQueueIndex];
    const pct = Math.round(((csvQueueIndex + 1) / csvImportQueue.length) * 100);
    bar.style.display = 'block';
    $('lblCsvQueueText').textContent = `📚 Ekstre Kuyruğu: ${csvQueueIndex + 1} / ${csvImportQueue.length} · ${curFile ? curFile.name : ''}`;
    if ($('csvQueueProgressFill')) $('csvQueueProgressFill').style.width = `${pct}%`;
  }

  async function loadStatementFileIntoModal(file) {
    if (!file) return false;
    delete $('csvStmtAmount').dataset.userEdited;
    const extName = (file.name.split('.').pop() || '').toLowerCase();

    startGlobalLoading(csvImportQueue.length > 1
      ? `Ekstre okunuyor (${csvQueueIndex + 1}/${csvImportQueue.length})...`
      : 'Ekstre okunuyor...');
    try {
      if (extName === 'pdf') {
        updateGlobalLoading(35, `PDF okunuyor: ${file.name}`);
        let parsed;
        try {
          parsed = await X.parsePdfStatementFile(file, { docTypeHint: 'auto' });
        } catch (pdfErr) {
          if (pdfErr && (pdfErr.name === 'PasswordException' || String(pdfErr.message || '').toLowerCase().includes('password'))) {
            const pwd = prompt(`"${file.name}" şifre korumalı. Lütfen PDF şifresini girin:`);
            if (!pwd) return false;
            parsed = await X.parsePdfStatementFile(file, { docTypeHint: 'auto', password: pwd });
          } else {
            throw pdfErr;
          }
        }
        const bankLbl = parsed.bankName ? `${parsed.bankName} · ` : '';
        const docLbl = parsed.docType === 'card' ? 'Kredi Kartı' : 'Vadesiz Hesap';
        const skipTxt = parsed.skippedPointsCount ? ` · ${parsed.skippedPointsCount} puan satırı elendi` : '';
        applyParsedStatement(parsed, `✅ ${bankLbl}${docLbl} PDF okundu (${parsed.numPages} sayfa · ${parsed.dataRows.length} işlem${skipTxt}).`);
      } else if (extName === 'html' || extName === 'htm') {
        updateGlobalLoading(40, 'HTML ekstre okunuyor...');
        const text = await X.readFileSmartEncoding(file);
        const parsed = X.parseHtmlStatementText(text);
        const bankLbl = parsed.bankName ? `${parsed.bankName} · ` : '';
        const skipTxt = parsed.skippedPointsCount ? ` · ${parsed.skippedPointsCount} puan/0 TL satırı elendi` : '';
        applyParsedStatement(parsed, `✅ ${bankLbl}HTML ekstre okundu (${parsed.dataRows.length} işlem${skipTxt}).`);
      } else if (extName === 'xlsx' || extName === 'xls') {
        updateGlobalLoading(40, 'Excel okunuyor...');
        const parsed = await X.parseExcelStatementFile(file);
        applyParsedStatement(parsed, `✅ Excel okundu (${parsed.dataRows.length} satır). Sütunları kontrol edip aktarabilirsiniz.`);
      } else {
        const text = await X.readFileSmartEncoding(file);
        $('txtPasteCsv').value = text.slice(0, 2000);
        loadCsvRawText(text);
      }
      renderCsvQueueBar();
      const sheet = $('csvImportModal')?.querySelector('.modal-sheet');
      if (sheet) sheet.scrollTop = 0;
      return true;
    } catch (err) {
      alert(`"${file.name}" okuma hatası: ` + (err.message || err));
      return false;
    } finally {
      stopGlobalLoading();
    }
  }

  async function advanceCsvQueueAfterAction(wasImported = true) {
    if (wasImported) csvQueueImportedCount++;
    if (csvImportQueue.length > 1 && csvQueueIndex + 1 < csvImportQueue.length) {
      csvQueueIndex++;
      renderCsvQueueBar();
      const ok = await loadStatementFileIntoModal(csvImportQueue[csvQueueIndex]);
      if (!ok) {
        await advanceCsvQueueAfterAction(false);
      }
      return true;
    }
    const totalQ = csvImportQueue.length;
    const importedQ = csvQueueImportedCount;
    csvImportQueue = [];
    csvQueueIndex = 0;
    csvQueueImportedCount = 0;
    if ($('csvQueueBar')) $('csvQueueBar').style.display = 'none';
    if (totalQ > 1) {
      $('csvImportModal').classList.remove('open');
      switchView('home');
      renderAll();
      showToast(`✅ Çoklu aktarım tamamlandı: ${importedQ}/${totalQ} ekstre aktarıldı!`);
      return true;
    }
    return false;
  }

  function openCsvImportModal() {
    csvParsedData = null;
    csvPreviewTxs = [];
    csvPreviewChecked = [];
    csvPreviewFilter = 'all';
    csvAllowDuplicateOnce = false;
    csvImportQueue = [];
    csvQueueIndex = 0;
    csvQueueImportedCount = 0;
    if ($('csvQueueBar')) $('csvQueueBar').style.display = 'none';
    if ($('csvDuplicateBanner')) $('csvDuplicateBanner').style.display = 'none';
    $('txtPasteCsv').value = '';
    $('fileStatementCsv').value = '';
    $('csvMappingArea').style.display = 'none';
    $('pdfStatusBanner').style.display = 'none';
    $('pdfDocTypeRow').style.display = 'none';
    $('csvColumnSelectors').style.display = 'block';
    $('csvPasteBox').style.display = 'block';
    $('lblCsvSelectedSummary').textContent = '';
    $('csvImportMode').value = 'statement';
    $('csvStmtTitle').value = '';
    $('csvStmtDueDate').value = S.todayISO();
    $('csvStmtAmount').value = '';
    $('lblCsvStmtAutoHint').textContent = '';
    delete $('csvStmtTitle').dataset.userEdited;

    const expCats = S.getAllCategories('expense');
    $('csvDefaultCat').innerHTML = expCats.map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
    if (expCats.some((c) => c.name === 'Kredi Kartı')) $('csvDefaultCat').value = 'Kredi Kartı';

    populateCsvCardSelectOptions('');
    prefillCsvNewCardFields(null);
    syncCsvImportModeUI();
    $('csvImportModal').classList.add('open');
  }

  function applyParsedStatement(parsed, bannerText = '') {
    csvParsedData = parsed;
    csvPreviewFilter = 'all';
    const isAutoFormat = parsed.sourceKind === 'pdf' || parsed.sourceKind === 'html';

    const opts = parsed.headers.map((h, i) => `<option value="${i}">${escapeHtml(h)}</option>`).join('');
    $('csvColDate').innerHTML = opts;
    $('csvColDesc').innerHTML = opts;
    $('csvColAmount').innerHTML = opts;
    $('csvColType').innerHTML = `<option value="-1">Yok (İşaret kuralını kullan)</option>` + opts;

    $('csvColDate').value = String(parsed.suggested.dateCol);
    $('csvColDesc').value = String(parsed.suggested.descCol);
    $('csvColAmount').value = String(parsed.suggested.amountCol);
    $('csvColType').value = String(parsed.suggested.typeCol);

    $('pdfDocTypeRow').style.display = parsed.sourceKind === 'pdf' ? 'block' : 'none';
    $('csvColumnSelectors').style.display = isAutoFormat ? 'none' : 'block';
    $('csvPasteBox').style.display = isAutoFormat ? 'none' : 'block';

    // Kart listesini tazele ve son 4 haneye göre mevcut kartı eşleştir; yoksa yeni kart oluşturmayı öner
    populateCsvCardSelectOptions('');
    prefillCsvNewCardFields(parsed);

    const cards = S.getLocalCards();
    let matchedCard = null;
    if (parsed.statementCardLast4) {
      matchedCard = cards.find((c) => c.last4 && c.last4.trim() === parsed.statementCardLast4);
    } else if (parsed.bankName) {
      const bKey = parsed.bankName.toLocaleLowerCase('tr').split(' ')[0];
      matchedCard = cards.find((c) => c.name.toLocaleLowerCase('tr').includes(bKey));
    }

    if (isAutoFormat) {
      if (parsed.sourceKind === 'pdf') $('selPdfDocType').value = parsed.docType || 'card';
      // Ekstre borcu bankadan EFT/Havale ile ödenir; tekil satır modunda kart harcaması seçilebilir
      $('csvImportMode').value = parsed.docType === 'card' ? 'statement' : 'individual';
      $('csvPayMethod').value = 'bank';
      $('csvSignMode').value = 'signed';
    } else {
      $('csvImportMode').value = 'statement';
      $('csvPayMethod').value = 'bank';
    }

    const canLinkCard = $('csvImportMode').value === 'statement' || $('csvPayMethod').value === 'card';
    if (matchedCard && canLinkCard) {
      $('csvCardId').value = matchedCard.id;
    } else if (canLinkCard && (parsed.statementCardLast4 || parsed.bankName)) {
      $('csvCardId').value = '__NEW__';
    } else {
      $('csvCardId').value = '';
    }

    // Son ödeme tarihi, dönem borcu ve başlığı otomatik doldur
    const dueIso = parsed.statementDueDate || S.todayISO();
    $('csvStmtDueDate').value = dueIso;
    delete $('csvStmtTitle').dataset.userEdited;
    $('csvStmtTitle').value = X.buildDefaultStatementTitle(
      parsed,
      matchedCard || ($('csvCardId').value === '__NEW__' ? { name: $('csvNewCardName').value.trim() } : null)
    );
    $('csvStmtAmount').value = (parsed.statementTotal && parsed.statementTotal > 0)
      ? Number(parsed.statementTotal).toFixed(2)
      : '';
    $('lblCsvStmtAutoHint').textContent = parsed.statementDueDate
      ? `Son ödeme otomatik okundu ✓`
      : 'Son ödeme tarihini kontrol edin';

    // Gelecek/ödenmemiş son ödeme tarihli ekstreleri varsayılan olarak "Bekliyor" (işaretsiz) bırak
    const todayIso = S.todayISO();
    $('csvMarkPaid').checked = dueIso < todayIso;

    csvAllowDuplicateOnce = false;
    populateExistingStatementLinkOptions(dueIso);
    syncCsvImportModeUI();
    updateCsvDuplicateBanner();

    const banner = $('pdfStatusBanner');
    if (bannerText) {
      banner.textContent = bannerText;
      banner.style.display = 'block';
    } else {
      banner.style.display = 'none';
    }

    $('csvMappingArea').style.display = 'block';
    refreshCsvPreview();
  }

  function loadCsvRawText(rawText) {
    try {
      const parsed = X.parseDelimitedText(rawText);
      applyParsedStatement(parsed, `📄 ${parsed.dataRows.length} tablo satırı okundu.`);
    } catch (err) {
      alert('Ekstre ayrıştırma hatası: ' + err.message);
    }
  }

  function updateCsvSelectedSummary() {
    let selCount = 0;
    let expSum = 0;
    let incSum = 0;
    let uncertainCount = 0;
    const base = C.getBaseCurrency();

    csvPreviewTxs.forEach((tx, idx) => {
      if (tx._categoryUncertain && csvPreviewChecked[idx]) uncertainCount++;
      if (!csvPreviewChecked[idx]) return;
      selCount++;
      if (tx.type === 'income') incSum += tx.amount;
      else expSum += tx.amount;
    });

    $('btnCsvFilterAll').textContent = `Tümü (${csvPreviewTxs.length})`;
    $('btnCsvFilterAll').classList.toggle('active', csvPreviewFilter === 'all');
    $('btnCsvFilterUncertain').textContent = `❓ Kategorisi Belirsiz (${uncertainCount})`;
    $('btnCsvFilterUncertain').classList.toggle('active', csvPreviewFilter === 'uncertain');

    const netSpend = Number((expSum - incSum).toFixed(2));
    if ((!csvParsedData || !csvParsedData.statementTotal) && !$('csvStmtAmount').dataset.userEdited) {
      const fallbackAmt = netSpend > 0 ? netSpend : expSum;
      if (fallbackAmt > 0) $('csvStmtAmount').value = fallbackAmt.toFixed(2);
    }

    const parts = [`Seçili: ${selCount}`];
    if (expSum > 0) parts.push(`Gider: -${C.format(expSum, base)}`);
    if (incSum > 0) parts.push(`İade/Gelir: +${C.format(incSum, base)}`);
    if (expSum > 0 && incSum > 0) parts.push(`Net: ${C.format(netSpend, base)}`);

    if (csvParsedData) {
      const refSpending = csvParsedData.statementSpending;
      const refDebt = csvParsedData.statementTotal;
      if (refSpending !== null && refSpending !== undefined) {
        const matchSp = Math.abs(netSpend - refSpending) < 0.05 || Math.abs(expSum - refSpending) < 0.05;
        parts.push(`Dönem Harcama: ${C.format(Math.abs(refSpending), base)} ${matchSp ? '✓' : ''}`);
      } else if (refDebt) {
        const matchD = Math.abs(netSpend - refDebt) < 0.05 || Math.abs(expSum - refDebt) < 0.05;
        parts.push(`Ekstre Borcu: ${C.format(refDebt, base)} ${matchD ? '✓' : ''}`);
      }
    }
    $('lblCsvSelectedSummary').textContent = parts.join(' · ');
  }

  function renderCsvPreviewRows() {
    const box = $('csvPreviewList');
    if (!csvPreviewTxs.length) {
      box.innerHTML = `<div class="hint-text" style="padding:10px;">İşlem satırı bulunamadı. Ekstre türünü değiştirin veya sütun eşleştirmesini kontrol edin.</div>`;
      $('lblCsvSelectedSummary').textContent = '';
      return;
    }

    const expCats = S.getAllCategories('expense');
    const incCats = S.getAllCategories('income');

    const visibleIndices = [];
    csvPreviewTxs.forEach((t, idx) => {
      if (csvPreviewFilter === 'uncertain') {
        if (t._categoryUncertain && csvPreviewChecked[idx]) visibleIndices.push(idx);
      } else {
        visibleIndices.push(idx);
      }
    });

    if (!visibleIndices.length) {
      box.innerHTML = `<div class="hint-text" style="padding:12px; text-align:center;">🎉 Harika! Kategorisi belirsiz harcama kalmadı.</div>`;
      updateCsvSelectedSummary();
      return;
    }

    box.innerHTML = visibleIndices.map((idx) => {
      const t = csvPreviewTxs[idx];
      const isChecked = Boolean(csvPreviewChecked[idx]);
      const catList = t.type === 'income' ? incCats : expCats;
      const catOpts = catList.map((c) => `<option value="${escapeHtml(c.name)}" ${c.name === t.category ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
      const kindTag = t._rowKind === 'repayment'
        ? ' · Kart borç ödemesi (işaretsiz)'
        : t._rowKind === 'refund'
          ? ' · İade / İptal'
          : '';
      const isUnc = Boolean(t._categoryUncertain && isChecked);

      return `
        <div class="csv-preview-row ${isUnc ? 'uncertain' : ''}">
          <input type="checkbox" data-csv-idx="${idx}" ${isChecked ? 'checked' : ''} style="width:16px; height:16px; margin-top:2px; accent-color:var(--primary); cursor:pointer;" />
          <span style="color:var(--text-muted); white-space:nowrap; margin-top:2px;">${t.due_date.slice(8,10)}.${t.due_date.slice(5,7)}.${t.due_date.slice(2,4)}</span>
          <div style="flex:1; min-width:0;">
            <div style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-weight:700;" title="${escapeHtml(t.title)}">${escapeHtml(t.title)}</div>
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
              <select class="csv-cat-select ${isUnc ? 'uncertain' : ''}" data-csv-cat-idx="${idx}" title="Kategori seçin">
                ${isUnc ? `<option value="${escapeHtml(t.category)}" selected>❓ ${escapeHtml(t.category)} (Seçin)</option>` : ''}
                ${catOpts}
              </select>
              <span style="font-size:10.5px; color:var(--text-muted);">${t.installment_total > 1 ? `${t.installment_index}/${t.installment_total} Taksit` : ''}${kindTag}</span>
            </div>
          </div>
          <strong class="num" style="color:${t.type === 'income' ? 'var(--income-color)' : 'var(--expense-color)'}; white-space:nowrap; margin-top:2px;">${t.type === 'income' ? '+' : '-'}${C.format(t.amount, t.currency)}</strong>
        </div>
      `;
    }).join('');

    box.querySelectorAll('[data-csv-idx]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const idx = Number(chk.dataset.csvIdx);
        csvPreviewChecked[idx] = chk.checked;
        updateCsvSelectedSummary();
      });
    });

    box.querySelectorAll('[data-csv-cat-idx]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.csvCatIdx);
        const chosenCat = sel.value;
        const targetTx = csvPreviewTxs[idx];
        if (!targetTx || !chosenCat) return;

        targetTx.category = chosenCat;
        targetTx._categoryUncertain = false;

        let sameCount = 1;
        if (targetTx._merchantKey) {
          csvPreviewTxs.forEach((other, oIdx) => {
            if (oIdx !== idx && other.type === targetTx.type && other._merchantKey === targetTx._merchantKey) {
              other.category = chosenCat;
              other._categoryUncertain = false;
              sameCount++;
            }
          });
        }

        if ($('csvLearnCategory') && $('csvLearnCategory').checked) {
          X.saveMerchantRule(targetTx.title, targetTx.type, chosenCat);
        }

        renderCsvPreviewRows();
        showToast(sameCount > 1
          ? `Aynı işyerinden ${sameCount} satır → "${chosenCat}" olarak güncellendi`
          : `Kategori "${chosenCat}" olarak ayarlandı`);
      });
    });

    updateCsvSelectedSummary();
  }

  function refreshCsvPreview() {
    if (!csvParsedData) return;
    const mapping = {
      dateCol: parseInt($('csvColDate').value, 10) || 0,
      descCol: parseInt($('csvColDesc').value, 10) || 0,
      amountCol: parseInt($('csvColAmount').value, 10) || 0,
      typeCol: parseInt($('csvColType').value, 10)
    };
    const signMode = $('csvSignMode').value;
    const payMethod = $('csvPayMethod').value || 'card';
    const defaults = {
      signMode,
      defaultType: signMode === 'all_income' ? 'income' : 'expense',
      currency: C.getBaseCurrency(),
      expenseCategory: $('csvDefaultCat').value || 'Kredi Kartı',
      incomeCategory: 'Diğer Gelir',
      paymentMethod: payMethod,
      cardId: (($('csvImportMode').value === 'statement' || payMethod === 'card') && $('csvCardId').value && $('csvCardId').value !== '__NEW__') ? $('csvCardId').value : null,
      autoCategory: Boolean($('csvAutoCategory').checked),
      tags: M.parseTagList($('csvDefaultTags').value),
      markPaid: Boolean($('csvMarkPaid').checked)
    };

    csvPreviewTxs = X.buildStatementTransactions(csvParsedData, mapping, defaults);
    csvPreviewChecked = csvPreviewTxs.map((t) => !t._preUnchecked);
    $('lblCsvPreviewCount').textContent = `${csvPreviewTxs.length} işlem`;
    renderCsvPreviewRows();
  }

  // ==================== ÖĞRENİLEN İŞYERİ-KATEGORİ KURALLARI YÖNETİMİ ====================
  function populateNewRuleCategorySelect() {
    const type = $('selNewRuleType').value === 'income' ? 'income' : 'expense';
    const cats = S.getAllCategories(type);
    $('selNewRuleCat').innerHTML = cats
      .map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`)
      .join('');
  }

  function openMerchantRulesModal() {
    merchantRuleSearchQuery = '';
    merchantRuleTypeFilter = 'all';
    $('inpNewRuleMerchant').value = '';
    $('selNewRuleType').value = 'expense';
    $('txtMerchantRuleSearch').value = '';
    populateNewRuleCategorySelect();
    document.querySelectorAll('#merchantRuleTypeFilter .chip').forEach((ch) => {
      ch.classList.toggle('active', ch.dataset.ruleType === 'all');
    });
    renderMerchantRulesList();
    $('merchantRulesModal').classList.add('open');
  }

  function renderMerchantRulesList() {
    const allRules = X.listMerchantRules();
    const qNorm = normalizeTrSearchText(merchantRuleSearchQuery);
    const filtered = allRules.filter((r) => {
      if (merchantRuleTypeFilter !== 'all' && r.type !== merchantRuleTypeFilter) return false;
      if (qNorm) {
        const hay = normalizeTrSearchText(`${r.merchantKey} ${r.category}`);
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });

    $('lblMerchantRulesPill').textContent = `${allRules.length} kural`;
    $('lblMerchantRulesPill').className = allRules.length > 0 ? 'pill pill-primary' : 'pill';
    $('lblMerchantRulesModalCount').textContent = filtered.length === allRules.length
      ? `Toplam ${allRules.length} kural`
      : `${filtered.length} / ${allRules.length} kural gösteriliyor`;
    $('btnClearAllMerchantRules').style.display = allRules.length > 0 ? 'inline-flex' : 'none';

    const listEl = $('merchantRulesList');
    if (!allRules.length) {
      listEl.innerHTML = `<div class="hint-text" style="padding:16px 8px; text-align:center;">Henüz öğrenilmiş işyeri kuralı yok. Ekstre aktarırken bir harcamanın kategorisini seçtiğinizde veya yukarıdan eklediğinizde burada listelenir.</div>`;
      return;
    }

    if (!filtered.length) {
      listEl.innerHTML = `<div class="hint-text" style="padding:14px 8px; text-align:center;">Aramanızla eşleşen kural bulunamadı.</div>`;
      return;
    }

    const expCats = S.getAllCategories('expense');
    const incCats = S.getAllCategories('income');

    listEl.innerHTML = filtered.map((r) => {
      const catList = r.type === 'income' ? incCats : expCats;
      const hasCurrentCat = catList.some((c) => c.name === r.category);
      const catOpts = (hasCurrentCat ? '' : `<option value="${escapeHtml(r.category)}" selected>${escapeHtml(r.category)}</option>`)
        + catList.map((c) => `<option value="${escapeHtml(c.name)}" ${c.name === r.category ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');

      return `
        <div class="merchant-rule-row">
          <div class="merchant-rule-main">
            <div class="merchant-rule-top">
              <span class="merchant-rule-badge ${r.type}">${r.type === 'income' ? 'Gelir' : 'Gider'}</span>
              <span class="merchant-rule-key" title="${escapeHtml(r.merchantKey)}">${escapeHtml(r.merchantKey)}</span>
            </div>
            <select class="merchant-rule-cat-select" data-rule-cat-key="${escapeHtml(r.fullKey)}" title="Kategoriyi değiştir">
              ${catOpts}
            </select>
          </div>
          <div class="merchant-rule-actions">
            <button type="button" class="merchant-rule-icon-btn" data-rule-edit-key="${escapeHtml(r.fullKey)}" title="İşyeri kelimesini düzenle">✏️</button>
            <button type="button" class="merchant-rule-icon-btn danger" data-rule-del-key="${escapeHtml(r.fullKey)}" title="Kuralı sil">🗑️</button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-rule-cat-key]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const fk = sel.dataset.ruleCatKey;
        const newCat = sel.value;
        X.updateMerchantRule(fk, { category: newCat });
        renderMerchantRulesList();
        showToast(`Kural kategorisi "${newCat}" olarak güncellendi`);
      });
    });

    listEl.querySelectorAll('[data-rule-edit-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fk = btn.dataset.ruleEditKey;
        const found = X.listMerchantRules().find((x) => x.fullKey === fk);
        if (!found) return;
        const nextName = prompt('İşyeri anahtar kelimesini düzenleyin:', found.merchantKey);
        if (nextName === null) return;
        const clean = X.normalizeMerchantKey(nextName);
        if (!clean) return showToast('Geçerli bir işyeri adı girin');
        X.updateMerchantRule(fk, { merchantKey: clean, type: found.type, category: found.category });
        renderMerchantRulesList();
        showToast(`Kural "${clean}" olarak güncellendi`);
      });
    });

    listEl.querySelectorAll('[data-rule-del-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fk = btn.dataset.ruleDelKey;
        X.deleteMerchantRule(fk);
        renderMerchantRulesList();
        showToast('İşyeri kuralı silindi');
      });
    });
  }

  // ==================== 4 HANELİ PIN KİLİDİ DENETLEYİCİSİ ====================
  function updatePinDots(isError = false) {
    const dots = document.querySelectorAll('#pinDots .pin-dot');
    dots.forEach((d, idx) => {
      d.classList.toggle('filled', idx < pinBuffer.length);
      d.classList.toggle('error', isError);
    });
  }

  function showPinOverlay(mode = 'unlock') {
    pinFlowMode = mode;
    pinBuffer = '';
    pinFirstEntry = '';
    $('lblPinError').textContent = '';
    updatePinDots(false);

    if (mode === 'unlock') {
      $('lblPinTitle').textContent = 'ArtıEksi Kilitli';
      $('lblPinSub').textContent = 'Devam etmek için 4 haneli PIN kodunuzu girin';
      $('btnPinForgot').style.display = 'inline-block';
      $('btnPinCancelSetup').style.display = 'none';
    } else if (mode === 'setup1') {
      $('lblPinTitle').textContent = 'Yeni PIN Belirle';
      $('lblPinSub').textContent = '4 haneli bir güvenlik PIN’i girin';
      $('btnPinForgot').style.display = 'none';
      $('btnPinCancelSetup').style.display = 'block';
    } else if (mode === 'disable') {
      $('lblPinTitle').textContent = 'PIN’i Kaldır';
      $('lblPinSub').textContent = 'Onaylamak için mevcut 4 haneli PIN’inizi girin';
      $('btnPinForgot').style.display = 'none';
      $('btnPinCancelSetup').style.display = 'block';
    }
    $('pinLockOverlay').classList.remove('app-hidden');
  }

  function hidePinOverlay() {
    pinBuffer = '';
    pinFirstEntry = '';
    $('pinLockOverlay').classList.add('app-hidden');
  }

  async function handlePinKeyPress(key) {
    if (pinFlowMode === 'unlock' && Date.now() < pinLockedUntil) {
      const leftSec = Math.ceil((pinLockedUntil - Date.now()) / 1000);
      $('lblPinError').textContent = `Çok fazla hatalı deneme. ${leftSec} sn bekleyin.`;
      return;
    }
    $('lblPinError').textContent = '';
    if (key === 'clear') {
      pinBuffer = '';
      updatePinDots(false);
      return;
    }
    if (key === 'back') {
      pinBuffer = pinBuffer.slice(0, -1);
      updatePinDots(false);
      return;
    }
    if (!/^\d$/.test(key) || pinBuffer.length >= 4) return;

    pinBuffer += key;
    updatePinDots(false);
    if (pinBuffer.length < 4) return;

    const code = pinBuffer;
    if (pinFlowMode === 'unlock') {
      const ok = await X.verifyPin(code);
      if (ok) {
        pinFailCount = 0;
        pinLockedUntil = 0;
        pinUnlocked = true;
        hidePinOverlay();
      } else {
        pinFailCount++;
        updatePinDots(true);
        if (pinFailCount >= 5) {
          pinLockedUntil = Date.now() + 30000;
          pinFailCount = 0;
          $('lblPinError').textContent = '5 hatalı deneme — 30 saniye kilitlendi.';
        } else {
          $('lblPinError').textContent = `Hatalı PIN, tekrar deneyin (${5 - pinFailCount} hak kaldı).`;
        }
        setTimeout(() => { pinBuffer = ''; updatePinDots(false); }, 450);
      }
    } else if (pinFlowMode === 'setup1') {
      pinFirstEntry = code;
      pinFlowMode = 'setup2';
      pinBuffer = '';
      $('lblPinTitle').textContent = 'PIN’i Tekrar Girin';
      $('lblPinSub').textContent = 'Doğrulamak için aynı 4 rakamı tekrar girin';
      updatePinDots(false);
    } else if (pinFlowMode === 'setup2') {
      if (code === pinFirstEntry) {
        await X.setPin(code);
        pinUnlocked = true;
        hidePinOverlay();
        renderSettings();
        showToast('4 haneli PIN kilidi etkinleştirildi');
      } else {
        updatePinDots(true);
        $('lblPinError').textContent = 'PIN kodları eşleşmedi, baştan girin.';
        setTimeout(() => showPinOverlay('setup1'), 600);
      }
    } else if (pinFlowMode === 'disable') {
      const ok = await X.verifyPin(code);
      if (ok) {
        X.clearPin();
        pinUnlocked = true;
        hidePinOverlay();
        renderSettings();
        showToast('PIN kilidi kaldırıldı');
      } else {
        updatePinDots(true);
        $('lblPinError').textContent = 'Mevcut PIN hatalı.';
        setTimeout(() => { pinBuffer = ''; updatePinDots(false); }, 450);
      }
    }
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
        const col = t.type === 'income' ? 'var(--income-border)' : (t.is_paid ? 'var(--primary)' : 'var(--expense-border)');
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
    const rawTxs = S.getLocalTransactions();
    const base = C.getBaseCurrency();
    const settings = S.getSettings();
    const excludeCard = Boolean(settings.excludeCardInAnalytics);
    const analyticsDateMode = settings.analyticsDateMode || 'spend';
    $('chkExcludeCardAnalytics').checked = excludeCard;

    document.querySelectorAll('#analyticsDateModeControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.admode === analyticsDateMode);
    });
    $('lblAnalyticsDateModeHint').innerHTML = analyticsDateMode === 'spend'
      ? 'Ekstre harcamaları son ödeme gününe değil, <strong>gerçek işlem tarihinin</strong> düştüğü döneme sayılır (taksitler ekstrenin ait olduğu önceki döneme yazılır).'
      : 'Ekstre harcamaları, dönem borcunun <strong>son ödeme tarihine</strong> göre maaş dönemine sayılır (nakit çıkışı görünümü).';

    // Etiket filtresi seçicisini doldur
    const allTags = M.getAllTagsFromTransactions(rawTxs);
    const tagSel = $('selAnalyticsTagFilter');
    if (analyticsTagFilter !== 'all' && !allTags.some((t) => t.key === analyticsTagFilter)) {
      analyticsTagFilter = 'all';
    }
    tagSel.innerHTML = `<option value="all">🏷️ Tüm Etiketler</option>` +
      allTags.map((t) => `<option value="${escapeHtml(t.key)}">#${escapeHtml(t.name)} (${t.count})</option>`).join('');
    tagSel.value = analyticsTagFilter;

    const tagFilteredTxs = analyticsTagFilter === 'all'
      ? rawTxs
      : rawTxs.filter((t) => M.hasTag(t, analyticsTagFilter));

    const txs = A.buildAnalyticsTransactions(tagFilteredTxs, analyticsDateMode);

    // Harcama Tarihi modunda, seçili dönemde ödenen ekstrelerin önceki döneme aktarıldığını açıklayan akıllı bilgi bandı
    const noteEl = $('analyticsSpendModeNote');
    if (analyticsDateMode === 'spend') {
      const paidStatementsInCur = A.filterByPeriod(tagFilteredTxs, currentYm).filter((t) => t.type === 'expense' && M.parse(t).hasStatementDetails);
      const spendItemsInCur = A.filterByPeriod(txs, currentYm).filter((t) => t._fromStatement);
      if (paidStatementsInCur.length > 0 && spendItemsInCur.length === 0) {
        const prevLbl = A.getPeriodRange(A.shiftMonthKey(currentYm, -1)).shortLabel;
        noteEl.textContent = `ℹ️ Bu dönemde ödenen ${paidStatementsInCur.length} ekstrenin harcamaları gerçek işlem tarihlerine (ağırlıklı ${prevLbl} dönemine) aktarıldı. Bir sonraki ekstre içeri aktarıldığında bu dönemin kart harcamaları da otomatik tamamlanır.`;
        noteEl.style.display = 'block';
      } else {
        noteEl.style.display = 'none';
      }
    } else {
      noteEl.style.display = 'none';
    }

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';

    // 0A) Dönem Karşılaştırma (Geçen Ay vs 6 Ay Ortalaması)
    document.querySelectorAll('#cmpModeControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.cmpmode === cmpMode);
    });
    const cmp = X.comparePeriods(txs, currentYm, cmpMode, base, excludeCard, 'all');
    const fmtPctBadge = (pct, invertGood = false) => {
      const good = invertGood ? pct <= 0 : pct >= 0;
      const color = pct === 0 ? 'var(--text-muted)' : good ? 'var(--primary)' : 'var(--danger)';
      return `<span style="color:${color};">${pct > 0 ? '+' : ''}%${pct}</span>`;
    };
    const topDiffs = cmp.categories.slice(0, 6);
    $('periodComparisonContainer').innerHTML = `
      <div class="hint-text" style="margin:-2px 0 8px;">Karşılaştırma baz dönemi: <strong>${escapeHtml(cmp.refLabel)}</strong></div>
      <div class="cmp-kpi-grid">
        <div class="cmp-kpi">
          <div class="ck-lbl">Gelir</div>
          <div class="ck-val num num-mask">${C.formatCompact(cmp.curIncome, base)}</div>
          <div class="ck-diff">${fmtPctBadge(cmp.incomePct, false)}</div>
        </div>
        <div class="cmp-kpi">
          <div class="ck-lbl">Gider</div>
          <div class="ck-val num num-mask">${C.formatCompact(cmp.curExpense, base)}</div>
          <div class="ck-diff">${fmtPctBadge(cmp.expensePct, true)}</div>
        </div>
        <div class="cmp-kpi">
          <div class="ck-lbl">Net Fark</div>
          <div class="ck-val num num-mask" style="color:${cmp.netDiff >= 0 ? 'var(--primary)' : 'var(--danger)'};">${cmp.netDiff >= 0 ? '+' : ''}${C.formatCompact(cmp.netDiff, base)}</div>
          <div class="ck-diff" style="color:var(--text-muted);">Baz: ${C.formatCompact(cmp.refNet, base)}</div>
        </div>
      </div>
      ${topDiffs.length ? topDiffs.map((c) => `
        <div class="cat-row" style="padding:6px 0;">
          <div class="cat-row-top" style="font-size:12.5px;">
            <span><span style="color:${safeColor(c.color)}">●</span> ${escapeHtml(c.name)}</span>
            <span class="num num-mask"><strong>${C.formatCompact(c.curAmt, base)}</strong> <small>(${c.diff >= 0 ? '+' : ''}${C.formatCompact(c.diff, base)} · ${fmtPctBadge(c.pct, true)})</small></span>
          </div>
        </div>
      `).join('') : `<div class="hint-text">Karşılaştırılacak kategori harcaması bulunmuyor.</div>`}
    `;

    // 0B) Kategori Harcama Limitleri
    const evalLimits = X.evaluateCategoryLimits(txs, currentYm, base, excludeCard);
    const limEl = $('categoryLimitsContainer');
    if (!evalLimits.length) {
      limEl.innerHTML = `<div class="hint-text">Henüz aylık kategori limiti tanımlanmadı. <strong>Limitleri Düzenle</strong> butonundan market, yakıt veya diğer giderlere tavan bütçe belirleyebilirsiniz.</div>`;
    } else {
      limEl.innerHTML = evalLimits.map((l) => {
        const barColor = l.status === 'over' ? '#ef4444' : l.status === 'warn' ? '#f59e0b' : '#10b981';
        const statusTxt = l.status === 'over'
          ? `${C.formatCompact(Math.abs(l.remaining), base)} aşıldı!`
          : `Kalan: ${C.formatCompact(l.remaining, base)}`;
        return `
          <div class="budget-row">
            <div class="cat-row-top" style="font-size:13px;">
              <span><span style="color:${safeColor(l.color)}">●</span> <strong>${escapeHtml(l.category)}</strong></span>
              <span class="num num-mask"><strong>${C.formatCompact(l.spent, base)}</strong> / ${C.formatCompact(l.limit, base)} <span class="pill ${l.status === 'over' ? 'pill-danger' : l.status === 'warn' ? 'pill-warning' : 'pill-primary'}">%${l.pct}</span></span>
            </div>
            <div class="budget-bar-bg"><div class="budget-bar-fg" style="width:${Math.min(100, l.pct)}%; background:${barColor};"></div></div>
            <div style="font-size:11.5px; color:${barColor}; font-weight:700;">${statusTxt}</div>
          </div>
        `;
      }).join('');
    }

    // 1) 5 Yıla Kadar Projeksiyon
    const proj = A.getProjection(txs, currentYm, projectionMonths, base, excludeCard);
    const projNoteEl = $('lblProjectionStmtNote');
    if (projNoteEl) {
      if (proj.totalProjectedStmtInst > 0.01) {
        projNoteEl.textContent = `📑 Ekstrelerden okunan devam eden kart taksitleri (${C.format(proj.totalProjectedStmtInst, base)}) gelecek ayların projeksiyonuna otomatik eklendi.`;
        projNoteEl.style.display = 'block';
      } else {
        projNoteEl.style.display = 'none';
      }
    }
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
              <span><span style="color:${safeColor(c.color)}">●</span> ${escapeHtml(c.name)} <small style="color:var(--text-muted)">(%${c.share.toFixed(1)})</small></span>
              <span class="num">${C.format(c.amount, base)}</span>
            </div>
            <div class="cat-bar-bg"><div class="cat-bar-fg" style="width:${c.share}%; background:${safeColor(c.color)}"></div></div>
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

    // 5) Abonelik & Zam Dedektörü
    renderSubscriptionsDetectorSection(rawTxs, base);

    // 6) Yıllık Finans Karnesi (12 Aylık Özet + Etiket Maliyetleri)
    renderAnnualReportSection(txs, base, excludeCard, analyticsDateMode);
  }

  function renderSubscriptionsDetectorSection(rawTxs, base) {
    const container = $('subscriptionsDetectorContainer');
    const pill = $('lblSubsDetectorPill');
    if (!container) return;

    const sub = A.detectSubscriptionsAndHikes(rawTxs, base);
    if (pill) {
      pill.textContent = sub.hikedCount > 0
        ? `🔺 ${sub.hikedCount} zam tespit edildi`
        : `${sub.items.length} abonelik`;
      pill.className = sub.hikedCount > 0 ? 'pill pill-danger' : 'pill pill-info';
    }

    if (!sub.items.length) {
      container.innerHTML = `<div class="hint-text" style="margin:0;">Henüz tekrarlayan abonelik tespit edilmedi. Birden fazla aya ait ekstre aktardığınızda dijital platform, GSM, internet ve üyelik ücretleri ile gizli zamlar burada otomatik listelenir.</div>`;
      return;
    }

    container.innerHTML = `
      <div class="sub-kpi-row">
        <div class="sub-kpi">
          <div class="s-lbl">Aylık Toplam</div>
          <div class="s-val num num-mask" style="color:var(--expense-color);">${C.formatCompact(sub.monthlyTotal, base)}</div>
        </div>
        <div class="sub-kpi">
          <div class="s-lbl">Yıllık Maliyet</div>
          <div class="s-val num num-mask" style="color:var(--expense-color);">${C.formatCompact(sub.annualTotal, base)}</div>
        </div>
        <div class="sub-kpi">
          <div class="s-lbl">Zam Uyarısı</div>
          <div class="s-val num" style="color:${sub.hikedCount > 0 ? 'var(--danger)' : 'var(--primary)'};">${sub.hikedCount > 0 ? `🔺 ${sub.hikedCount}` : '0 ✓'}</div>
        </div>
      </div>
      ${sub.items.slice(0, 12).map((item) => {
        const badgeHtml = item.isHiked
          ? `<span class="sub-hike-badge">🔺 Zam: ${C.formatCompact(item.prevAmount, base)} → ${C.formatCompact(item.latestAmount, base)} (+%${item.hikePct})</span>`
          : item.isDropped
            ? `<span class="sub-drop-badge">↘ İndirim: %${Math.abs(item.hikePct)}</span>`
            : '';
        return `
          <div class="sub-item-row ${item.isHiked ? 'hiked' : ''}">
            <div style="min-width:0; flex:1;">
              <div style="font-weight:800; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(item.title)}</div>
              <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap; margin-top:3px; font-size:11px; color:var(--text-muted);">
                <span>${escapeHtml(item.category)}</span>
                <span>· ${item.monthsCount} ${item.monthsCount > 1 ? 'ayda görüldü' : 'kayıt'}</span>
                ${badgeHtml}
              </div>
            </div>
            <div style="text-align:right; flex-shrink:0;">
              <div class="num num-mask" style="font-weight:900; font-size:13.5px; color:var(--expense-color);">${C.format(item.latestAmount, base)}<small style="font-weight:600; color:var(--text-muted);">/ay</small></div>
              <div class="num num-mask" style="font-size:10.5px; color:var(--text-muted);">Yıllık: ${C.formatCompact(item.annualCost, base)}</div>
            </div>
          </div>
        `;
      }).join('')}
    `;
  }

  function renderAnnualReportSection(txs, base, excludeCard, analyticsDateMode) {
    const container = $('annualReportContainer');
    const yearSel = $('selAnnualReportYear');
    if (!container || !yearSel) return;

    const years = A.getAvailableReportYears(txs);
    if (!years.includes(annualReportYear)) {
      annualReportYear = years[0] || Number(currentYm.slice(0, 4));
    }
    yearSel.innerHTML = years.map((y) => `<option value="${y}" ${y === annualReportYear ? 'selected' : ''}>${y} Yılı</option>`).join('');

    const rep = A.getAnnualReport(txs, annualReportYear, base, excludeCard);
    if ($('lblAnnualReportSub')) {
      const modeLbl = analyticsDateMode === 'spend' ? 'Harcama Tarihine Göre' : 'Ödeme Tarihine Göre';
      $('lblAnnualReportSub').textContent = `${rep.year} yılı boyunca ${rep.activeMonths} aktif dönemin gelir, gider, kategori & etiket toplamları (${modeLbl}).`;
    }

    const peakBadge = rep.peakExpenseMonth
      ? `<span class="annual-badge">🔥 En Yüksek Harcama: <strong>${escapeHtml(rep.peakExpenseMonth.label)}</strong> (<span class="num num-mask">${C.formatCompact(rep.peakExpenseMonth.expense, base)}</span>)</span>`
      : '';
    const avgBadge = `<span class="annual-badge">📊 Aylık Ort. Gider: <strong class="num num-mask">${C.formatCompact(rep.avgMonthlyExpense, base)}</strong></span>`;
    const bestSavBadge = rep.bestSavingsMonth && rep.bestSavingsMonth.net > 0
      ? `<span class="annual-badge">🌟 En Tasarruflu Ay: <strong>${escapeHtml(rep.bestSavingsMonth.label)}</strong> (+<span class="num num-mask">${C.formatCompact(rep.bestSavingsMonth.net, base)}</span>)</span>`
      : '';

    const visibleCats = annualShowAllCats ? rep.categories : rep.categories.slice(0, 6);
    const catsHtml = rep.categories.length
      ? `
        <div style="display:flex; justify-content:space-between; align-items:center; margin:8px 0 6px;">
          <strong style="font-size:13px;">📂 Yıllık Kategori Harcamaları (${rep.categories.length})</strong>
          ${rep.categories.length > 6 ? `<button type="button" id="btnToggleAnnualCats" class="btn btn-secondary btn-sm" style="padding:3px 9px; font-size:11px;">${annualShowAllCats ? 'İlk 6 Kategori' : `Tümünü Gör (${rep.categories.length})`}</button>` : ''}
        </div>
        ${visibleCats.map((c) => `
          <div class="cat-row" style="padding:6px 0;">
            <div class="cat-row-top" style="font-size:12.5px;">
              <span><span style="color:${c.color}">●</span> <strong>${escapeHtml(c.name)}</strong> <small style="color:var(--text-muted)">(%${c.share.toFixed(1)} · ort. ${C.formatCompact(c.monthlyAvg, base)}/ay)</small></span>
              <strong class="num num-mask">${C.format(c.amount, base)}</strong>
            </div>
            <div class="cat-bar-bg"><div class="cat-bar-fg" style="width:${c.share}%; background:${c.color}"></div></div>
          </div>
        `).join('')}
      `
      : `<div class="hint-text" style="margin:8px 0;">${rep.year} yılı için gider kaydı bulunamadı.</div>`;

    const tagsHtml = rep.tags && rep.tags.length
      ? `
        <div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--border);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <strong style="font-size:13px;">🏷️ Etiket Bazlı Yıllık Maliyet Karnesi (${rep.tags.length})</strong>
            <span class="hint-text" style="margin:0; font-size:11px;">Filtrelemek için dokunun</span>
          </div>
          ${rep.tags.map((tg) => `
            <div class="cat-row annual-tag-row" data-annual-tag="${escapeHtml(tg.key)}">
              <div class="cat-row-top" style="font-size:12.5px;">
                <span><strong>#${escapeHtml(tg.name)}</strong> <small style="color:var(--text-muted)">(${tg.count} işlem · %${tg.share.toFixed(1)} · ort. ${C.formatCompact(tg.monthlyAvg, base)}/ay)</small></span>
                <strong class="num num-mask" style="color:var(--expense-color);">${C.format(tg.amount, base)}</strong>
              </div>
              <div class="cat-bar-bg"><div class="cat-bar-fg" style="width:${Math.min(100, tg.share)}%; background:var(--info);"></div></div>
            </div>
          `).join('')}
        </div>
      `
      : `
        <div style="margin-top:10px; padding-top:8px; border-top:1px dashed var(--border);">
          <strong style="font-size:12.5px;">🏷️ Etiket Bazlı Yıllık Maliyet Karnesi</strong>
          <div class="hint-text" style="margin:3px 0 0;">Kayıtlara veya ekstrelere <strong>#ev</strong>, <strong>#araç</strong>, <strong>#okul</strong>, <strong>#ortak</strong> etiketleri eklediğinizde yıllık toplam maliyetleri burada otomatik toplanır.</div>
        </div>
      `;

    const monthsTableHtml = `
      <div style="margin-top:12px;">
        <strong style="display:block; font-size:13px; margin-bottom:6px;">📅 12 Aylık Gelir / Gider / Net Karne</strong>
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Dönem</th>
                <th class="num">Gelir</th>
                <th class="num">Gider</th>
                <th class="num">Net</th>
              </tr>
            </thead>
            <tbody>
              ${rep.months.map((m) => {
                const isPeak = rep.peakExpenseMonth && rep.peakExpenseMonth.ym === m.ym && m.expense > 0;
                const rowStyle = !m.hasData ? 'opacity:0.52;' : (isPeak ? 'background:var(--expense-soft);' : '');
                return `
                  <tr style="${rowStyle}">
                    <td><strong>${escapeHtml(m.label)}</strong>${isPeak ? ' <span class="pill pill-danger" style="font-size:9.5px; padding:1px 5px;">Zirve</span>' : ''}</td>
                    <td class="num num-mask" style="color:var(--income-color);">${m.income > 0 ? C.formatCompact(m.income, base) : '—'}</td>
                    <td class="num num-mask" style="color:var(--expense-color);">${m.expense > 0 ? C.formatCompact(m.expense, base) : '—'}</td>
                    <td class="num num-mask" style="font-weight:800; color:${m.net >= 0 ? 'var(--primary)' : 'var(--danger)'};">${m.hasData ? ((m.net >= 0 ? '+' : '') + C.formatCompact(m.net, base)) : '—'}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.innerHTML = `
      <div class="annual-kpi-grid">
        <div class="annual-kpi">
          <div class="a-lbl">Yıllık Toplam Gelir</div>
          <div class="a-val num num-mask" style="color:var(--income-color);">${C.formatCompact(rep.totalIncome, base)}</div>
        </div>
        <div class="annual-kpi">
          <div class="a-lbl">Yıllık Toplam Gider</div>
          <div class="a-val num num-mask" style="color:var(--expense-color);">${C.formatCompact(rep.totalExpense, base)}</div>
        </div>
        <div class="annual-kpi">
          <div class="a-lbl">Yıllık Net Birikim</div>
          <div class="a-val num num-mask" style="color:${rep.net >= 0 ? 'var(--primary)' : 'var(--danger)'};">${rep.net >= 0 ? '+' : ''}${C.formatCompact(rep.net, base)}</div>
        </div>
        <div class="annual-kpi">
          <div class="a-lbl">Tasarruf Oranı</div>
          <div class="a-val num" style="color:${rep.savingsRate >= 0 ? 'var(--primary)' : 'var(--danger)'};">%${rep.savingsRate}</div>
        </div>
      </div>
      <div class="annual-highlights">
        ${peakBadge}${avgBadge}${bestSavBadge}
      </div>
      ${catsHtml}
      ${tagsHtml}
      ${monthsTableHtml}
    `;

    if ($('btnToggleAnnualCats')) {
      $('btnToggleAnnualCats').onclick = () => {
        annualShowAllCats = !annualShowAllCats;
        renderAnnualReportSection(txs, base, excludeCard, analyticsDateMode);
      };
    }

    container.querySelectorAll('[data-annual-tag]').forEach((row) => {
      row.addEventListener('click', () => {
        const key = row.dataset.annualTag;
        analyticsTagFilter = analyticsTagFilter === key ? 'all' : key;
        renderAnalytics();
        showToast(analyticsTagFilter === 'all' ? 'Etiket filtresi temizlendi' : `#${key} etiketiyle filtrelendi`);
      });
    });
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
      const levelObj = latest.level && typeof latest.level === 'object' ? latest.level : { label: 'Skor', color: '#059669', desc: '' };
      const levelCol = safeColor(levelObj.color, '#059669');
      const barsHtml = (Array.isArray(latest.breakdown) ? latest.breakdown : []).map((b) => `
        <div class="cat-row" style="padding:7px 0;">
          <div class="cat-row-top" style="font-size:12.5px;">
            <span><span style="color:${safeColor(b.color)}">●</span> ${escapeHtml(b.name)}</span>
            <span><span class="pill ${b.pct >= 75 ? 'pill-primary' : b.pct >= 50 ? 'pill-warning' : 'pill-danger'}">${escapeHtml(b.status)} · %${Number(b.pct || 0)}</span></span>
          </div>
          <div class="cat-bar-bg"><div class="cat-bar-fg" style="width:${Math.min(100, Math.max(0, Number(b.pct || 0)))}%; background:${safeColor(b.color)};"></div></div>
        </div>
      `).join('');

      const prevNote = hist.length > 1
        ? `<div class="hint-text" style="margin-top:6px;">Önceki skorunuz: <strong>${hist[1].totalScore}</strong> (${latest.totalScore - hist[1].totalScore >= 0 ? '+' : ''}${latest.totalScore - hist[1].totalScore} puan değişim)</div>`
        : '';

      box.innerHTML = `
        <div class="score-hero">
          <div class="score-circle" style="background:${levelCol};">
            <span class="sc-num num">${latest.totalScore}</span>
            <span class="sc-max">/ ${latest.maxScore}</span>
          </div>
          <div>
            <div style="font-size:17px; font-weight:900; color:${levelCol};">${escapeHtml(levelObj.label)}</div>
            <div style="font-size:12.5px; color:var(--text-muted); margin-top:2px;">${escapeHtml(levelObj.desc)}</div>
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

    // 4 Haneli PIN Durumu
    const pinOn = X.isPinEnabled();
    $('lblPinStatusPill').textContent = pinOn ? 'Aktif 🔒' : 'Kapalı';
    $('lblPinStatusPill').className = pinOn ? 'pill pill-primary' : 'pill';
    $('btnSetupOrChangePin').textContent = pinOn ? '🔐 PIN Değiştir' : '🔐 PIN Oluştur';
    $('btnDisablePin').style.display = pinOn ? 'inline-flex' : 'none';
    $('pinAutoLockBox').style.display = pinOn ? 'block' : 'none';
    $('selPinAutoLock').value = String(X.getPinSettings().autoLockSec ?? 60);

    // Öğrenilen İşyeri Kuralları Sayacı
    const ruleCount = X.listMerchantRules().length;
    $('lblMerchantRulesPill').textContent = `${ruleCount} kural`;
    $('lblMerchantRulesPill').className = ruleCount > 0 ? 'pill pill-primary' : 'pill';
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

  function populateTxOverdraftSelect() {
    const sel = $('txOverdraftId');
    if (!sel) return;
    const ods = X.getOverdraftAccounts();
    const prev = sel.value;
    if (!ods.length) {
      sel.innerHTML = `<option value="">(Henüz Ek Hesap tanımlı değil — Varlıklar sekmesinden ekleyin)</option>`;
    } else {
      sel.innerHTML = `<option value="">(Ek Hesap seçilmedi — sadece gider yaz)</option>` +
        ods.map((o) => {
          const st = X.computeOverdraftStats(o);
          const cur = o.currency || C.getBaseCurrency();
          return `<option value="${o.id}">🔻 ${escapeHtml(o.name)} (Eksi: ${C.formatCompact(st.used, cur)} · Kalan: ${C.formatCompact(st.available, cur)})</option>`;
        }).join('');
      if (prev && ods.some((o) => o.id === prev)) sel.value = prev;
      else if (ods.length === 1) sel.value = ods[0].id;
    }
  }

  function toggleCardPickerVisibility() {
    const methodVal = $('txMethod').value;
    const catVal = $('txCategory') ? $('txCategory').value : '';
    const hasLinkedCard = Boolean($('txCardId') && $('txCardId').value);
    const hasStmtInfo = Boolean($('txStmtInfoSlot') && $('txStmtInfoSlot').style.display !== 'none');
    const isCardCategory = catVal === 'Kredi Kartı';
    const showCard = modalTxType === 'expense' && (methodVal === 'card' || isCardCategory || hasLinkedCard || hasStmtInfo);
    $('txCardPickerBox').style.display = showCard ? 'block' : 'none';
    if ($('lblTxCardPicker')) {
      $('lblTxCardPicker').textContent = methodVal === 'card'
        ? 'Hangi Kredi Kartı? (Harcama takibi için)'
        : 'İlgili Kredi Kartı (Ekstre borcu hangi karta ait?)';
    }

    const showOd = modalTxType === 'expense' && methodVal === 'overdraft' && !$('txId').value;
    if ($('txOverdraftPickerBox')) {
      $('txOverdraftPickerBox').style.display = showOd ? 'block' : 'none';
      if (showOd) populateTxOverdraftSelect();
    }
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

  function updatePendingMonthsLabels() {
    const newTot = Math.min(60, Math.max(1, parseInt($('txPendingNewMonths')?.value, 10) || 12));
    if ($('lblPendingNewMonthsInfo')) {
      $('lblPendingNewMonthsInfo').textContent = newTot <= 1
        ? '(Sadece bu ay)'
        : `(Bu ay + sonraki ${newTot - 1} ay)`;
    }
    const extCnt = Math.min(60, Math.max(1, parseInt($('txPendingExtendMonths')?.value, 10) || 11));
    if ($('lblPendingExtendTotal')) {
      $('lblPendingExtendTotal').textContent = `(Bu ay + ${extCnt} ay = toplam ${extCnt + 1} ay)`;
    }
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
    $('txPendingAmount').checked = false;
    $('txPendingHint').style.display = 'none';
    $('txPendingNewMonthsWrap').style.display = 'none';
    $('txPendingNewMonths').value = '12';
    updatePendingMonthsLabels();
    $('txPendingExtendWrap').style.display = 'none';
    $('txPendingExtendFuture').checked = false;
    $('txPendingExtendMonths').value = '11';
    $('txPeriodShift').value = '0';
    $('txTags').value = '';
    if ($('txStmtInfoSlot')) $('txStmtInfoSlot').style.display = 'none';
    $('txPartialBox').style.display = 'none';
    renderTxTagSuggestions();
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
    if (!items.length) {
      box.style.display = 'none';
      return;
    }
    box.style.display = 'block';
    const lastIt = items[items.length - 1];
    const lastMeta = lastIt ? M.parse(lastIt) : { isPendingAmount: false };
    if ($('chkSeriesExtendPending')) {
      $('chkSeriesExtendPending').checked = Boolean(lastMeta.isPendingAmount || Number(lastIt?.amount || 0) <= 1);
    }
    const unpaidTailCount = items.filter((t) => !t.is_paid).length;
    if ($('btnSeriesTrim')) {
      $('btnSeriesTrim').disabled = items.length <= 1 || unpaidTailCount === 0;
    }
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

  function renderTxTagSuggestions() {
    const box = $('txTagSuggestions');
    if (!box) return;
    const allTags = M.getAllTagsFromTransactions(S.getLocalTransactions());
    const defaults = ['ev', 'araç', 'okul', 'ortak'];
    const merged = [...allTags.map((t) => t.name)];
    defaults.forEach((d) => {
      if (!merged.some((x) => x.toLocaleLowerCase('tr') === d)) merged.push(d);
    });
    box.innerHTML = merged.slice(0, 10).map((t) => `<button type="button" class="chip" style="padding:3px 9px; font-size:11.5px;" data-add-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`).join('');
    box.querySelectorAll('[data-add-tag]').forEach((b) => {
      b.addEventListener('click', () => {
        const cur = M.parseTagList($('txTags').value);
        const tag = b.dataset.addTag;
        if (!cur.some((x) => x.toLocaleLowerCase('tr') === tag.toLocaleLowerCase('tr'))) {
          cur.push(tag);
          $('txTags').value = cur.map((x) => `#${x}`).join(' ');
        }
      });
    });
  }

  function renderTxPartialSection(tx) {
    const box = $('txPartialBox');
    if (!tx || tx.is_paid) {
      box.style.display = 'none';
      return;
    }
    const meta = M.parse(tx);
    box.style.display = 'block';
    $('inpPartialAdd').value = '';
    $('lblPartialStatus').textContent = meta.paidAmount > 0
      ? `Ödenen: ${C.formatCompact(meta.paidAmount, tx.currency)} · Kalan: ${C.formatCompact(meta.remainingAmount, tx.currency)}`
      : `Kalan: ${C.formatCompact(tx.amount, tx.currency)}`;
    $('txPartialLogs').innerHTML = meta.partialLogs.length
      ? 'Ödeme geçmişi: ' + meta.partialLogs.map((l) => `${l.date.slice(8,10)}.${l.date.slice(5,7)}: <strong>${C.format(l.amount, tx.currency)}</strong>`).join(' · ')
      : 'Bu kaydın bir kısmını ödediğinizde buraya girin; kalan tutar otomatik takip edilir.';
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
    const meta = M.parse(tx);
    $('txPendingAmount').checked = meta.isPendingAmount;
    $('txPeriodShift').value = String(meta.periodShift || 0);
    const seriesItems = tx.series_id ? S.getSeriesTransactions(tx.series_id) : [];
    const hasFutureInSeries = seriesItems.some((s) => s.due_date > tx.due_date);
    $('txPendingHint').style.display = meta.isPendingAmount ? 'block' : 'none';
    $('txPendingNewMonthsWrap').style.display = 'none';
    $('txPendingExtendWrap').style.display = (meta.isPendingAmount && !hasFutureInSeries) ? 'flex' : 'none';
    $('txPendingExtendFuture').checked = false;
    $('txPendingExtendMonths').value = '11';
    $('txPendingExtendMonthsRow').style.display = 'none';
    updatePendingMonthsLabels();
    $('txTags').value = meta.tags.map((t) => `#${t}`).join(' ');
    $('txNotes').value = meta.cleanNotes;
    if ($('txStmtInfoSlot')) {
      if (meta.hasStatementDetails) {
        const stmtSum = M.summarizeStatementItems(meta.statementItems);
        $('txStmtInfoSlot').textContent = `📑 Bu ekstre kaydında ${stmtSum.count} adet harcama kayıtlı (${stmtSum.categories.length} kategori). Kaydettiğinizde alt harcamalar korunur.`;
        $('txStmtInfoSlot').style.display = 'block';
      } else {
        $('txStmtInfoSlot').style.display = 'none';
      }
    }
    $('txPaid').checked = Boolean(tx.is_paid);
    $('txEditScope').value = 'single';

    toggleCardPickerVisibility();
    renderTxTagSuggestions();
    renderTxPartialSection(tx);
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
          <span class="cat-mgr-dot" style="background:${safeColor(c.color)};"></span>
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
    $('homeAssetsPanel').style.display = homeSubTab === 'assets' ? 'block' : 'none';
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
      btn.addEventListener('click', () => switchView(btn.dataset.view));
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
      S.updateGroupBaseCurrency(e.target.value);
      renderAll();
    });
    $('selSettingsBaseCurrency').addEventListener('change', (e) => {
      S.updateGroupBaseCurrency(e.target.value);
      renderAll();
      showToast(`Ana para birimi ${e.target.value} olarak güncellendi (buluta kaydedildi)`);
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

    // Modal kapatma (çarpı butonu, arka plan, ESC tuşu ve mobilde başlıktan aşağı kaydırarak kapatma)
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => $(btn.dataset.close).classList.remove('open'));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.remove('open'); });
      const sheet = bd.querySelector('.modal-sheet');
      const dragTargets = bd.querySelectorAll('.sheet-handle, .modal-header');
      dragTargets.forEach((el) => {
        let startY = 0;
        let currentDy = 0;
        let dragging = false;
        el.addEventListener('touchstart', (ev) => {
          if (ev.target.closest('.icon-close') || !ev.touches || ev.touches.length !== 1) return;
          startY = ev.touches[0].clientY;
          currentDy = 0;
          dragging = true;
          if (sheet) sheet.style.transition = 'none';
        }, { passive: true });
        el.addEventListener('touchmove', (ev) => {
          if (!dragging || !ev.touches || ev.touches.length !== 1) return;
          const dy = ev.touches[0].clientY - startY;
          if (dy > 0) {
            currentDy = dy;
            if (sheet) sheet.style.transform = `translateY(${Math.min(260, dy)}px)`;
          }
        }, { passive: true });
        const finishDrag = () => {
          if (!dragging) return;
          dragging = false;
          if (sheet) {
            sheet.style.transition = '';
            sheet.style.transform = '';
          }
          if (currentDy > 65) {
            bd.classList.remove('open');
          }
          currentDy = 0;
        };
        el.addEventListener('touchend', finishDrag, { passive: true });
        el.addEventListener('touchcancel', finishDrag, { passive: true });
      });
    });

    document.addEventListener('keydown', (ev) => {
      const pinEl = $('pinLockOverlay');
      if (pinEl && !pinEl.classList.contains('app-hidden')) {
        if (/^\d$/.test(ev.key)) { ev.preventDefault(); handlePinKeyPress(ev.key); return; }
        if (ev.key === 'Backspace') { ev.preventDefault(); handlePinKeyPress('back'); return; }
        if (ev.key === 'Delete') { ev.preventDefault(); handlePinKeyPress('clear'); return; }
        return;
      }
      if (ev.key !== 'Escape') return;
      const openModals = Array.from(document.querySelectorAll('.modal-backdrop.open'));
      if (openModals.length) {
        openModals[openModals.length - 1].classList.remove('open');
      }
    });

    // Hızlı Seri Yönetimi (+ Uzat & Sondan Kısalt)
    $('btnSeriesExtend').addEventListener('click', async () => {
      const seriesId = $('txSeriesId').value;
      const curId = $('txId').value;
      if (!seriesId) return;
      const count = Math.min(60, Math.max(1, parseInt($('inpSeriesExtendCount').value, 10) || 1));
      const asPend = Boolean($('chkSeriesExtendPending').checked);
      await runWithLoading(`Seriye ${count} ay ekleniyor...`, async () => {
        const res = await S.extendSeriesFromEnd(seriesId, count, asPend);
        renderSeriesHistoryPanel(seriesId, curId);
        showToast(res.addedCount ? `Seriye ${res.addedCount} ay eklendi (Toplam ${res.totalCount} ay)` : 'Yeni ay eklenemedi');
      }, $('btnSeriesExtend'));
    });

    $('btnSeriesTrim').addEventListener('click', async () => {
      const seriesId = $('txSeriesId').value;
      const curId = $('txId').value;
      if (!seriesId) return;
      const count = Math.min(60, Math.max(1, parseInt($('inpSeriesTrimCount').value, 10) || 1));
      const items = S.getSeriesTransactions(seriesId);
      const unpaidTail = items.filter((t) => !t.is_paid).reverse();
      const willDel = Math.min(count, unpaidTail.length, Math.max(0, items.length - 1));
      if (willDel <= 0) {
        return showToast('Sondan silinebilecek ödenmemiş ay kalmadı (ödenmiş kayıtlar korunur)');
      }
      const dates = unpaidTail.slice(0, willDel).map((t) => t.due_date).reverse();
      if (!confirm(`Bu serinin sonundan ${willDel} adet ödenmemiş kayıt (${dates[0]} – ${dates[dates.length - 1]}) kalıcı olarak silinsin mi?`)) return;

      await runWithLoading(`Son ${willDel} ay siliniyor...`, async () => {
        const res = await S.trimSeriesFromEnd(seriesId, willDel);
        if (res.deletedIds.includes(curId)) {
          const remaining = S.getSeriesTransactions(seriesId);
          if (remaining.length) openEditTxModal(remaining[remaining.length - 1].id);
          else $('txModal').classList.remove('open');
        } else {
          renderSeriesHistoryPanel(seriesId, curId);
        }
        showToast(`Seriden ${res.deletedCount} ay silindi (Kalan: ${res.remainingCount} ay)`);
      }, $('btnSeriesTrim'));
    });

    // Modal 14: Ekstre Harcama Kalemi Ekle / Düzenle / İkiye Böl
    $('stmtItemType').addEventListener('change', () => {
      populateStmtItemCategorySelect('stmtItemCategory', $('stmtItemType').value, '');
    });

    $('stmtSplitAmt1').addEventListener('input', () => {
      const a1 = parseFloat(String($('stmtSplitAmt1').value || '').replace(',', '.'));
      const rem = isNaN(a1) ? stmtSplitTotalAmt : Number((stmtSplitTotalAmt - a1).toFixed(2));
      $('stmtSplitAmt2').value = rem > 0 ? rem.toFixed(2) : '0.00';
    });

    $('stmtItemForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const txId = $('stmtItemParentId').value;
      const mode = $('stmtItemMode').value;
      const itemIdx = parseInt($('stmtItemIndex').value, 10);
      const tx = S.getLocalTransactions().find((t) => t.id === txId);
      if (!tx) return;

      const meta = M.parse(tx);
      const items = meta.statementItems.map((it) => ({ ...it }));
      let nextParentAmount = tx.amount;
      let toastMsg = 'Ekstre güncellendi';

      if (mode === 'split') {
        const target = items[itemIdx];
        if (!target) return;
        const amt1 = parseFloat(String($('stmtSplitAmt1').value || '').replace(',', '.'));
        if (isNaN(amt1) || amt1 <= 0 || amt1 >= stmtSplitTotalAmt) {
          return showToast(`1. parça tutarı 0 ile ${stmtSplitTotalAmt.toFixed(2)} arasında olmalıdır`);
        }
        const amt2 = Number((stmtSplitTotalAmt - amt1).toFixed(2));
        if (amt2 <= 0) return showToast('2. parça tutarı 0’dan büyük olmalıdır');

        const part1 = {
          ...target,
          title: $('stmtSplitTitle1').value.trim() || `${target.title} (1)`,
          category: $('stmtSplitCat1').value || target.category,
          amount: Number(amt1.toFixed(2))
        };
        const part2 = {
          ...target,
          title: $('stmtSplitTitle2').value.trim() || `${target.title} (2)`,
          category: $('stmtSplitCat2').value || target.category,
          amount: amt2
        };
        items.splice(itemIdx, 1, part1, part2);
        toastMsg = `Harcama iki kategoriye bölündü (${part1.category} + ${part2.category})`;
      } else {
        const title = $('stmtItemTitle').value.trim();
        const amt = parseFloat(String($('stmtItemAmount').value || '').replace(',', '.'));
        const dt = $('stmtItemDate').value || tx.due_date;
        const type = $('stmtItemType').value === 'income' ? 'income' : 'expense';
        const cat = $('stmtItemCategory').value || (type === 'income' ? 'Diğer Gelir' : 'Kredi Kartı');
        const instTot = Math.min(36, Math.max(1, parseInt($('stmtItemInstTot').value, 10) || 1));
        const instIdx = Math.min(instTot, Math.max(1, parseInt($('stmtItemInstIdx').value, 10) || 1));
        const syncParent = Boolean($('stmtItemSyncParentAmt').checked);

        if (!title) return showToast('Harcama açıklaması girin');
        if (isNaN(amt) || amt <= 0) return showToast('Geçerli bir tutar girin');

        const newItem = {
          date: dt,
          title,
          amount: Number(amt.toFixed(2)),
          category: cat,
          type,
          instIdx,
          instTot
        };

        if (mode === 'edit' && items[itemIdx]) {
          const oldSigned = items[itemIdx].type === 'income' ? -items[itemIdx].amount : items[itemIdx].amount;
          const newSigned = newItem.type === 'income' ? -newItem.amount : newItem.amount;
          items[itemIdx] = newItem;
          if (syncParent) {
            nextParentAmount = Math.max(0, Number((Number(tx.amount) + (newSigned - oldSigned)).toFixed(2)));
          }
          toastMsg = 'Ekstre harcaması güncellendi';
        } else {
          items.unshift(newItem);
          if (syncParent) {
            const delta = newItem.type === 'income' ? -newItem.amount : newItem.amount;
            nextParentAmount = Math.max(0, Number((Number(tx.amount) + delta).toFixed(2)));
          }
          toastMsg = 'Ekstreye yeni harcama eklendi';
        }
      }

      const nextNotes = M.compose({
        cleanNotes: meta.cleanNotes,
        tags: meta.tags,
        isPendingAmount: meta.isPendingAmount,
        paidAmount: meta.paidAmount,
        partialLogs: meta.partialLogs,
        statementItems: items,
        periodShift: meta.periodShift
      });

      await runWithLoading('Kaydediliyor...', async () => {
        await S.updateTransaction(txId, { amount: nextParentAmount, notes: nextNotes });
        $('stmtItemModal').classList.remove('open');
        expandedStatementIds.add(txId);
        showToast(toastMsg);
      }, $('btnSaveStmtItem'));
    });

    // İşlem formu
    document.querySelectorAll('[data-txtype]').forEach((b) => {
      b.addEventListener('click', () => setModalTxType(b.dataset.txtype));
    });
    $('txCategory').addEventListener('change', (e) => {
      updateSubcategorySelect(modalTxType, e.target.value);
      toggleCardPickerVisibility();
    });
    $('txMethod').addEventListener('change', toggleCardPickerVisibility);

    $('txPendingAmount').addEventListener('change', (e) => {
      const checked = Boolean(e.target.checked);
      const editId = $('txId').value;
      $('txPendingHint').style.display = checked ? 'block' : 'none';
      if (checked && !$('txAmount').value) $('txAmount').value = '0';

      if (!editId) {
        $('txPendingNewMonthsWrap').style.display = checked ? 'flex' : 'none';
        $('txPendingExtendWrap').style.display = 'none';
        if (checked) {
          const curInst = parseInt($('txInstallments').value, 10) || 1;
          const desired = curInst > 1 ? curInst : (parseInt($('txPendingNewMonths').value, 10) || 12);
          $('txPendingNewMonths').value = String(desired);
          $('txInstallments').value = String(desired);
          if (desired > 1 && $('txRecurrence').value === 'none') {
            $('txRecurrence').value = 'monthly';
          }
          updatePendingMonthsLabels();
        }
      } else {
        $('txPendingNewMonthsWrap').style.display = 'none';
        const curTx = S.getLocalTransactions().find((t) => t.id === editId);
        const sItems = curTx && curTx.series_id ? S.getSeriesTransactions(curTx.series_id) : [];
        const hasFuture = sItems.some((s) => s.due_date > curTx.due_date);
        $('txPendingExtendWrap').style.display = (checked && !hasFuture) ? 'flex' : 'none';
        if (checked && !hasFuture) {
          $('txPendingExtendFuture').checked = true;
          $('txPendingExtendMonthsRow').style.display = 'flex';
          updatePendingMonthsLabels();
        }
      }
    });

    $('txPendingNewMonths').addEventListener('input', () => {
      const val = Math.min(60, Math.max(1, parseInt($('txPendingNewMonths').value, 10) || 1));
      $('txInstallments').value = String(val);
      if (!$('txId').value && $('txPendingAmount').checked) {
        $('txRecurrence').value = val > 1 ? 'monthly' : 'none';
      }
      updatePendingMonthsLabels();
    });

    $('txInstallments').addEventListener('input', () => {
      if (!$('txId').value && $('txPendingAmount').checked) {
        const val = Math.min(60, Math.max(1, parseInt($('txInstallments').value, 10) || 1));
        $('txPendingNewMonths').value = String(val);
        updatePendingMonthsLabels();
      }
    });

    $('txPendingExtendFuture').addEventListener('change', (e) => {
      $('txPendingExtendMonthsRow').style.display = e.target.checked ? 'flex' : 'none';
      updatePendingMonthsLabels();
    });

    $('txPendingExtendMonths').addEventListener('input', updatePendingMonthsLabels);

    $('btnAddPartialPayment').addEventListener('click', async () => {
      const id = $('txId').value;
      const val = parseFloat(String($('inpPartialAdd').value || '').replace(',', '.'));
      if (!id || isNaN(val) || val <= 0) {
        showToast('Geçerli bir kısmi ödeme tutarı girin');
        return;
      }
      await runWithLoading('Ödeme işleniyor...', async () => {
        try {
          const res = await S.recordPartialPayment(id, val);
          if (res && res.completed) {
            $('txModal').classList.remove('open');
            showToast('Tutarın tamamı kapandı — Ödendi işaretlendi!');
          } else {
            const updated = S.getLocalTransactions().find((t) => t.id === id);
            if (updated) renderTxPartialSection(updated);
            showToast(`Kısmi ödeme işlendi (Kalan: ${C.format(res.remaining, updated ? updated.currency : C.getBaseCurrency())})`);
          }
        } catch (err) {
          alert(err.message);
        }
      }, $('btnAddPartialPayment'));
    });

    $('txForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = $('btnSaveTx');
      await runWithLoading('Kaydediliyor...', async () => {
        try {
          const id = $('txId').value;
          const isPending = Boolean($('txPendingAmount').checked);
          const isPaidNow = Boolean($('txPaid').checked);
          const rawAmt = parseFloat(String($('txAmount').value || '').replace(',', '.'));
          const safeAmt = isNaN(rawAmt) ? 0 : Number(rawAmt.toFixed(2));

          let existingMeta = null;
          let prevPaid = 0;
          let prevLogs = [];
          if (id) {
            const existing = S.getLocalTransactions().find((t) => t.id === id);
            if (existing) {
              existingMeta = M.parse(existing);
              if (!isPaidNow) {
                prevPaid = existingMeta.paidAmount;
                prevLogs = existingMeta.partialLogs;
              }
            }
          }

          const periodShiftVal = parseInt($('txPeriodShift').value, 10) || 0;
          let recurrenceVal = $('txRecurrence').value;
          let instTotalVal = parseInt($('txInstallments').value, 10) || 1;
          if (!id && isPending && $('txPendingNewMonthsWrap').style.display !== 'none') {
            const customNewMonths = Math.min(60, Math.max(1, parseInt($('txPendingNewMonths').value, 10) || 1));
            instTotalVal = customNewMonths;
            recurrenceVal = customNewMonths > 1 ? (recurrenceVal === 'none' ? 'monthly' : recurrenceVal) : 'none';
          }
          const isCreatingSeries = !id && (recurrenceVal !== 'none' || instTotalVal > 1);
          const extendFutureChecked = Boolean(id && isPending && $('txPendingExtendWrap').style.display !== 'none' && $('txPendingExtendFuture').checked);
          const customExtendMonths = Math.min(60, Math.max(1, parseInt($('txPendingExtendMonths').value, 10) || 11));

          const pendingFutureOnly = isPending && safeAmt > 0 && (isCreatingSeries || extendFutureChecked);
          const markCurrentPending = isPending && !isPaidNow && !pendingFutureOnly;

          const composedNotes = M.compose({
            cleanNotes: $('txNotes').value,
            tags: M.parseTagList($('txTags').value),
            isPendingAmount: markCurrentPending,
            paidAmount: isPaidNow ? 0 : prevPaid,
            partialLogs: isPaidNow ? [] : prevLogs,
            statementItems: existingMeta ? existingMeta.statementItems : [],
            periodShift: periodShiftVal
          });

          const payload = {
            type: modalTxType,
            title: $('txTitle').value,
            amount: safeAmt,
            currency: $('txCurrency').value,
            category: $('txCategory').value,
            subcategory: $('txSubcategory').value,
            due_date: $('txDate').value,
            payment_method: $('txMethod').value,
            card_id: ($('txCardPickerBox').style.display !== 'none') ? ($('txCardId').value || null) : null,
            recurrence: recurrenceVal,
            installment_total: instTotalVal,
            notes: composedNotes,
            is_paid: isPaidNow,
            pendingFutureOnly
          };

          if (id) {
            const scope = $('txSeriesId').value ? $('txEditScope').value : 'single';
            await S.updateTransaction(id, payload, scope);
            if (extendFutureChecked) {
              updateGlobalLoading(72, `Sonraki ${customExtendMonths} ay ekleniyor...`);
              const added = await S.extendSeriesWithPending(id, customExtendMonths);
              showToast(added ? `Kayıt güncellendi ve sonraki ${added} ay “Tutar Bekleniyor” olarak eklendi!` : 'Kayıt güncellendi');
            } else {
              showToast('Kayıt güncellendi');
            }
          } else {
            const created = await S.addTransaction(payload);
            const odId = (payload.type === 'expense' && payload.payment_method === 'overdraft' && $('txOverdraftAutoAdd')?.checked)
              ? ($('txOverdraftId')?.value || '')
              : '';
            if (odId && safeAmt > 0) {
              const odObj = X.getOverdraftAccounts().find((o) => o.id === odId);
              const odCur = (odObj && odObj.currency) || C.getBaseCurrency();
              const odAmt = payload.currency === odCur ? safeAmt : C.convert(safeAmt, payload.currency, odCur);
              X.adjustOverdraftBalance(odId, odAmt);
            }
            if (created.length > 1 && isPending) {
              showToast(`${created.length} aylık kayıt oluşturuldu — gelecek aylar “Tutar Bekleniyor” olarak eklendi!`);
            } else if (odId && safeAmt > 0) {
              showToast('Kayıt eklendi ve Ek Hesap eksi bakiyesine işlendi');
            } else {
              showToast(created.length > 1 ? `${created.length} taksit/tekrar oluşturuldu` : 'Kayıt eklendi');
            }
          }
          $('txModal').classList.remove('open');
        } catch (err) {
          alert('Kaydetme hatası: ' + (err && err.message ? err.message : err));
        }
      }, saveBtn);
    });

    $('btnDeleteTx').addEventListener('click', async () => {
      const id = $('txId').value;
      const hasSeries = Boolean($('txSeriesId').value);
      const scope = hasSeries ? $('txEditScope').value : 'single';
      if (!confirm(scope === 'future' ? 'Bu ve sonraki tüm bağlı kayıtlar silinsin mi?' : 'Bu kayıt silinsin mi?')) return;
      await runWithLoading('Siliniyor...', async () => {
        await S.deleteTransaction(id, scope);
        $('txModal').classList.remove('open');
        showToast('Kayıt silindi');
      }, $('btnDeleteTx'));
    });

    // Kredi Kartı formu
    $('cardForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('cardForm').querySelector('button[type="submit"]');
      await runWithLoading('Kart kaydediliyor...', async () => {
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
      }, btn);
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
          pinUnlocked = true;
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
      await runWithLoading('Buluttan yenileniyor...', async () => {
        await S.pullFromCloud();
        showToast('Veriler buluttan yenilendi');
      }, $('btnPullCloud'));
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


    // Kullanım Kılavuzu & SSS Modalı
    if ($('lblAppVersionBadge')) $('lblAppVersionBadge').textContent = APP_VERSION;
    $('btnOpenHelpTop').addEventListener('click', () => openHelpGuideModal('guide'));
    $('btnOpenGuideFromSettings').addEventListener('click', () => openHelpGuideModal('guide'));
    $('btnOpenFaqFromSettings').addEventListener('click', () => openHelpGuideModal('faq'));
    document.querySelectorAll('#helpTabControl .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        helpActiveTab = btn.dataset.htab || 'guide';
        renderHelpGuideContent();
      });
    });
    $('txtHelpSearch').addEventListener('input', (e) => {
      helpSearchQuery = e.target.value || '';
      renderHelpGuideContent();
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

    // Analiz Tarih Modu Geçişi (Harcama Tarihine Göre vs Ödeme Tarihine Göre)
    document.querySelectorAll('#analyticsDateModeControl .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.admode === 'payment' ? 'payment' : 'spend';
        S.saveSettings({ analyticsDateMode: mode });
        renderAnalytics();
        showToast(mode === 'spend'
          ? 'Analiz: Harcama tarihine göre gösteriliyor'
          : 'Analiz: Ödeme tarihine göre gösteriliyor');
      });
    });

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
      lastAppliedPeriodStartDay = day;
      S.saveSettings({ periodStartDay: day });
      currentYm = A.getCurrentPeriodYm();
      renderAll();
      showToast(day === 1 ? 'Takvim ayı görünümüne geçildi (buluta kaydedildi)' : `Bütçe dönemi ayın ${day}. gününe ayarlandı (buluta kaydedildi)`);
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


    // ==================== v3.6 EVENT BAĞLANTILARI ====================
    // Küresel arama & Toplu seçim / Toplu işlem
    $('btnToggleGlobalSearch').addEventListener('click', () => {
      if (searchQuery.trim()) {
        searchScopeAll = !searchScopeAll;
        globalSearchMode = searchScopeAll;
        renderHome();
        showToast(searchScopeAll ? 'Tüm dönemlerde aranıyor' : 'Sadece seçili dönemde aranıyor');
      } else {
        globalSearchMode = !globalSearchMode;
        searchScopeAll = true;
        renderHome();
        showToast(globalSearchMode ? 'Tüm dönemler listeleniyor' : 'Seçili döneme dönüldü');
      }
    });

    $('btnToggleBulkMode').addEventListener('click', () => {
      bulkSelectMode = !bulkSelectMode;
      if (!bulkSelectMode) bulkSelectedIds.clear();
      renderHome();
    });

    $('btnBulkCancel').addEventListener('click', () => {
      bulkSelectMode = false;
      bulkSelectedIds.clear();
      renderHome();
    });

    $('btnBulkSelectAll').addEventListener('click', () => {
      if (bulkSelectedIds.size === lastFilteredTxIds.length && lastFilteredTxIds.length > 0) {
        bulkSelectedIds.clear();
      } else {
        lastFilteredTxIds.forEach((id) => bulkSelectedIds.add(id));
      }
      renderHome();
    });

    const shiftIsoDays = (iso, days) => {
      const dt = new Date(iso + 'T12:00:00');
      dt.setDate(dt.getDate() + days);
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    };

    $('btnBulkMarkPaid').addEventListener('click', async () => {
      if (!bulkSelectedIds.size) return showToast('Önce kayıt seçin');
      const all = S.getLocalTransactions();
      const patches = Array.from(bulkSelectedIds).map((id) => {
        const tx = all.find((t) => t.id === id);
        if (!tx) return null;
        const meta = M.parse(tx);
        const notes = M.compose({ cleanNotes: meta.cleanNotes, tags: meta.tags, isPendingAmount: false, paidAmount: 0, partialLogs: [], statementItems: meta.statementItems, periodShift: meta.periodShift });
        return { id, is_paid: true, notes };
      }).filter(Boolean);
      const cnt = await S.batchUpdateTransactions(patches);
      bulkSelectedIds.clear();
      bulkSelectMode = false;
      showToast(`${cnt} kayıt ödendi işaretlendi`);
    });

    $('btnBulkMarkUnpaid').addEventListener('click', async () => {
      if (!bulkSelectedIds.size) return showToast('Önce kayıt seçin');
      const patches = Array.from(bulkSelectedIds).map((id) => ({ id, is_paid: false }));
      const cnt = await S.batchUpdateTransactions(patches);
      bulkSelectedIds.clear();
      bulkSelectMode = false;
      showToast(`${cnt} kayıt bekliyor durumuna alındı`);
    });

    $('btnBulkShift7').addEventListener('click', async () => {
      if (!bulkSelectedIds.size) return showToast('Önce kayıt seçin');
      const all = S.getLocalTransactions();
      const patches = Array.from(bulkSelectedIds).map((id) => {
        const tx = all.find((t) => t.id === id);
        return tx ? { id, due_date: shiftIsoDays(tx.due_date, 7) } : null;
      }).filter(Boolean);
      const cnt = await S.batchUpdateTransactions(patches);
      bulkSelectedIds.clear();
      bulkSelectMode = false;
      showToast(`${cnt} kayıt +7 gün ötelendi`);
    });

    $('btnBulkShiftMonth').addEventListener('click', async () => {
      if (!bulkSelectedIds.size) return showToast('Önce kayıt seçin');
      const all = S.getLocalTransactions();
      const patches = Array.from(bulkSelectedIds).map((id) => {
        const tx = all.find((t) => t.id === id);
        return tx ? { id, due_date: S.addMonthsSafe(tx.due_date, 1) } : null;
      }).filter(Boolean);
      const cnt = await S.batchUpdateTransactions(patches);
      bulkSelectedIds.clear();
      bulkSelectMode = false;
      showToast(`${cnt} kayıt +1 ay ötelendi`);
    });

    $('btnBulkDelete').addEventListener('click', async () => {
      if (!bulkSelectedIds.size) return showToast('Önce kayıt seçin');
      if (!confirm(`Seçili ${bulkSelectedIds.size} kayıt kalıcı olarak silinsin mi?`)) return;
      const cnt = await S.batchDeleteTransactions(Array.from(bulkSelectedIds));
      bulkSelectedIds.clear();
      bulkSelectMode = false;
      showToast(`${cnt} kayıt silindi`);
    });

    // Bekleyen Tutarlar Seri Güncelleme
    document.querySelectorAll('#pendingScopeControl .seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        pendingModalScope = b.dataset.pscope || 'month';
        document.querySelectorAll('#pendingScopeControl .seg-btn').forEach((x) => {
          x.classList.toggle('active', x.dataset.pscope === pendingModalScope);
        });
        renderPendingAmountModalList();
      });
    });
    $('chkIncludeOneTl').addEventListener('change', renderPendingAmountModalList);
    $('btnSavePendingBatch').addEventListener('click', async () => {
      const inputs = $('pendingAmountList').querySelectorAll('[data-pending-input]');
      const all = S.getLocalTransactions();
      const patches = [];
      inputs.forEach((inp) => {
        const raw = inp.value.trim();
        if (!raw) return;
        const num = parseFloat(raw.replace(',', '.'));
        if (isNaN(num) || num <= 0) return;
        const tx = all.find((t) => t.id === inp.dataset.pendingInput);
        if (!tx) return;
        const meta = M.parse(tx);
        const nextNotes = M.compose({
          cleanNotes: meta.cleanNotes,
          tags: meta.tags,
          isPendingAmount: false,
          paidAmount: meta.paidAmount,
          partialLogs: meta.partialLogs,
          statementItems: meta.statementItems,
          periodShift: meta.periodShift
        });
        patches.push({ id: tx.id, amount: Number(num.toFixed(2)), notes: nextNotes });
      });
      if (!patches.length) return showToast('Güncellenecek yeni tutar girmediniz');
      await runWithLoading(`${patches.length} kayıt güncelleniyor...`, async () => {
        const cnt = await S.batchUpdateTransactions(patches);
        $('pendingAmountModal').classList.remove('open');
        showToast(`${cnt} kaydın tutarı güncellendi!`);
      }, $('btnSavePendingBatch'));
    });

    // Varlıklarım & Net Servet
    $('btnOpenAssetModal').addEventListener('click', () => openAssetModal(null, 'cash'));
    $('btnOpenOverdraftModal').addEventListener('click', () => openAssetModal(null, 'overdraft'));
    $('assetType').addEventListener('change', updateAssetModalOverdraftUI);
    ['assetQuantity', 'assetOverdraftLimit', 'assetOverdraftRate', 'assetCurrency'].forEach((fid) => {
      $(fid).addEventListener('input', updateAssetModalOverdraftUI);
      $(fid).addEventListener('change', updateAssetModalOverdraftUI);
    });
    $('btnSaveNwSnapshot').addEventListener('click', () => {
      X.recordNetWorthSnapshot(S.getLocalTransactions(), C.getBaseCurrency(), true);
      renderAssetsPanel(S.getLocalTransactions());
      showToast('Net servet anlık kaydı güncellendi');
    });
    $('assetForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const typeVal = $('assetType').value;
      const isOd = typeVal === 'overdraft';
      X.saveAsset({
        id: $('assetId').value || null,
        name: $('assetName').value,
        asset_type: typeVal,
        currency: $('assetCurrency').value,
        quantity: parseFloat(String($('assetQuantity').value || '0').replace(',', '.')) || 0,
        credit_limit: isOd ? (parseFloat(String($('assetOverdraftLimit').value || '0').replace(',', '.')) || 0) : 0,
        monthly_rate: isOd ? (parseFloat(String($('assetOverdraftRate').value || '4.25').replace(',', '.')) || 0) : 0,
        billing_day: isOd ? (parseInt($('assetOverdraftDay').value, 10) || 30) : 30,
        notes: $('assetNotes').value
      });
      $('assetModal').classList.remove('open');
      renderHome();
      showToast(isOd ? 'Ek Hesap kaydedildi' : 'Varlık kaydedildi');
    });
    $('btnDeleteAsset').addEventListener('click', () => {
      const id = $('assetId').value;
      const isOd = $('assetType').value === 'overdraft';
      if (!id || !confirm(isOd ? 'Bu Ek Hesap kaydı silinsin mi?' : 'Bu varlık silinsin mi?')) return;
      X.deleteAsset(id);
      $('assetModal').classList.remove('open');
      renderHome();
      showToast(isOd ? 'Ek Hesap silindi' : 'Varlık silindi');
    });

    // Ek Hesap Hızlı Kullanım / Geri Ödeme Formu
    $('btnOdActionFillAll').addEventListener('click', () => {
      const od = X.getOverdraftAccounts().find((a) => a.id === $('odActionAssetId').value);
      if (od && Number(od.quantity) > 0) {
        $('odActionAmount').value = Number(od.quantity).toFixed(2);
      }
    });

    $('overdraftActionForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const assetId = $('odActionAssetId').value;
      const mode = $('odActionMode').value;
      const amt = parseFloat(String($('odActionAmount').value || '').replace(',', '.'));
      const dt = $('odActionDate').value || S.todayISO();
      const shouldLogTx = Boolean($('odActionLogTx').checked);
      const od = X.getOverdraftAccounts().find((a) => a.id === assetId);
      if (!od) return;
      if (isNaN(amt) || amt <= 0) return showToast('Geçerli bir tutar girin');

      const isRepay = mode === 'repay';
      const delta = isRepay ? -amt : amt;

      await runWithLoading(isRepay ? 'Ek Hesap ödemesi işleniyor...' : 'Eksi bakiye güncelleniyor...', async () => {
        const updated = X.adjustOverdraftBalance(assetId, delta);
        if (shouldLogTx) {
          const allExpCats = S.getAllCategories('expense');
          const preferredCat = allExpCats.find((c) => c.name === 'Kredi & Borç' || c.name === 'Kredi Kartı' || c.name === 'Diğer Gider')?.name || 'Diğer Gider';
          await S.addTransaction({
            type: 'expense',
            title: isRepay ? `${od.name} — Ek Hesap Ödemesi` : `${od.name} — Ek Hesap Kullanımı`,
            amount: Number(amt.toFixed(2)),
            currency: od.currency || C.getBaseCurrency(),
            category: preferredCat,
            subcategory: '',
            due_date: dt,
            payment_method: isRepay ? 'bank' : 'overdraft',
            card_id: null,
            recurrence: 'none',
            installment_total: 1,
            notes: isRepay ? 'Ek Hesap (KMH) geri ödemesi' : 'Ek Hesap (KMH) eksi bakiye kullanımı',
            is_paid: true
          });
        }
        $('overdraftActionModal').classList.remove('open');
        renderAll();
        const cur = od.currency || C.getBaseCurrency();
        const remStr = updated ? C.format(updated.quantity, cur) : '0';
        showToast(isRepay
          ? `Ödeme işlendi · Kalan eksi bakiye: ${remStr}`
          : `Eksi bakiyeye eklendi · Güncel borç: -${remStr}`);
      }, $('btnSubmitOdAction'));
    });

    // Analiz Etiket Filtresi, Dönem Karşılaştırma, Limitler, What-If & Kartopu/Çığ
    $('selAnalyticsTagFilter').addEventListener('change', (e) => {
      analyticsTagFilter = e.target.value || 'all';
      renderAnalytics();
    });

    document.querySelectorAll('#cmpModeControl .seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        cmpMode = b.dataset.cmpmode;
        renderAnalytics();
      });
    });

    $('btnOpenBudgetLimitsModal').addEventListener('click', openBudgetLimitsModal);
    $('btnSaveBudgetLimits').addEventListener('click', () => {
      const map = {};
      $('budgetLimitsEditList').querySelectorAll('[data-budget-cat]').forEach((inp) => {
        const val = parseFloat(String(inp.value || '').replace(',', '.'));
        if (!isNaN(val) && val > 0) map[inp.dataset.budgetCat] = val;
      });
      X.saveCategoryLimits(map);
      $('budgetLimitsModal').classList.remove('open');
      renderAll();
      showToast('Kategori harcama limitleri kaydedildi');
    });

    $('btnOpenWhatIf').addEventListener('click', openWhatIfModal);
    ['wiIncomePct', 'wiExtraIncome', 'wiNewInstAmt', 'wiNewInstMonths', 'wiCloseDebt', 'wiMonthlyCut', 'wiStartOffset', 'wiHorizon'].forEach((id) => {
      $(id).addEventListener('input', renderWhatIfResult);
      $(id).addEventListener('change', renderWhatIfResult);
    });

    $('btnOpenPayoffFromAnalytics').addEventListener('click', () => {
      freedomTab = 'payoff';
      openFreedomModal();
    });

    // Banka Ekstresi PDF / HTML / Excel / CSV İçe Aktarma
    $('btnOpenCsvImport').addEventListener('click', openCsvImportModal);

    $('csvImportMode').addEventListener('change', () => {
      if (csvParsedData && csvParsedData.docType === 'card') {
        if ($('csvImportMode').value === 'statement' && $('csvPayMethod').value === 'card') {
          $('csvPayMethod').value = 'bank';
        } else if ($('csvImportMode').value === 'individual' && $('csvPayMethod').value === 'bank') {
          $('csvPayMethod').value = 'card';
        }
      }
      syncCsvImportModeUI();
      updateCsvDuplicateBanner();
      refreshCsvPreview();
    });

    $('csvStmtDueDate').addEventListener('change', () => {
      csvAllowDuplicateOnce = false;
      populateExistingStatementLinkOptions($('csvStmtDueDate').value);
      updateCsvDuplicateBanner();
    });

    $('csvStmtAmount').addEventListener('input', () => {
      $('csvStmtAmount').dataset.userEdited = '1';
    });

    $('csvStmtLinkExisting').addEventListener('change', () => {
      const linkId = $('csvStmtLinkExisting').value;
      updateCsvDuplicateBanner();
      if (!linkId) return;
      const found = S.getLocalTransactions().find((t) => t.id === linkId);
      if (found) {
        $('csvStmtTitle').value = found.title;
        if (found.card_id) $('csvCardId').value = found.card_id;
      }
    });

    $('csvStmtTitle').addEventListener('input', () => {
      $('csvStmtTitle').dataset.userEdited = '1';
    });

    $('csvCardId').addEventListener('change', () => {
      csvAllowDuplicateOnce = false;
      syncCsvImportModeUI();
      updateCsvDuplicateBanner();
      if ($('csvCardId').value === '__NEW__' && !$('csvNewCardName').value.trim() && csvParsedData) {
        prefillCsvNewCardFields(csvParsedData);
      }
      if (csvParsedData && $('csvImportMode').value === 'statement' && !$('csvStmtLinkExisting').value && !$('csvStmtTitle').dataset.userEdited) {
        const val = $('csvCardId').value;
        const cardObj = val === '__NEW__'
          ? { name: $('csvNewCardName').value.trim() }
          : (S.getLocalCards().find((c) => c.id === val) || null);
        $('csvStmtTitle').value = X.buildDefaultStatementTitle(csvParsedData, cardObj);
      }
    });

    $('csvNewCardName').addEventListener('input', () => {
      if (csvParsedData && $('csvCardId').value === '__NEW__' && $('csvImportMode').value === 'statement' && !$('csvStmtLinkExisting').value && !$('csvStmtTitle').dataset.userEdited) {
        const nm = $('csvNewCardName').value.trim();
        $('csvStmtTitle').value = X.buildDefaultStatementTitle(csvParsedData, nm ? { name: nm } : null);
      }
    });

    $('fileStatementCsv').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) return;

      if (files.length > 1) {
        csvImportQueue = files;
        csvQueueIndex = 0;
        csvQueueImportedCount = 0;
        renderCsvQueueBar();
        showToast(`📚 ${files.length} ekstre sıraya alındı — ilki açılıyor`);
        const ok = await loadStatementFileIntoModal(csvImportQueue[0]);
        if (!ok) await advanceCsvQueueAfterAction(false);
      } else {
        csvImportQueue = [];
        csvQueueIndex = 0;
        csvQueueImportedCount = 0;
        renderCsvQueueBar();
        await loadStatementFileIntoModal(files[0]);
      }
    });

    $('btnCsvQueueSkip').addEventListener('click', async () => {
      if (csvImportQueue.length <= 1) return;
      showToast('Dosya atlandı, sonraki ekstre yükleniyor...');
      await advanceCsvQueueAfterAction(false);
    });

    $('btnCsvQueueCancel').addEventListener('click', () => {
      csvImportQueue = [];
      csvQueueIndex = 0;
      csvQueueImportedCount = 0;
      renderCsvQueueBar();
      syncCsvImportModeUI();
      showToast('Çoklu aktarım kuyruğu iptal edildi');
    });

    $('selPdfDocType').addEventListener('change', () => {
      if (!csvParsedData || csvParsedData.sourceKind !== 'pdf' || !csvParsedData.rawLines) return;
      const nextDocType = $('selPdfDocType').value;
      const reparsed = X.parsePdfVisualLines(csvParsedData.rawLines, nextDocType);
      reparsed.numPages = csvParsedData.numPages;
      reparsed.rawLines = csvParsedData.rawLines;
      const bankLbl = reparsed.bankName ? `${reparsed.bankName} · ` : '';
      const docLbl = reparsed.docType === 'card' ? 'Kredi Kartı' : 'Vadesiz Hesap';
      applyParsedStatement(reparsed, `✅ ${bankLbl}${docLbl} güncellendi (${reparsed.numPages} sayfa · ${reparsed.dataRows.length} işlem).`);
    });

    $('csvPayMethod').addEventListener('change', () => {
      syncCsvImportModeUI();
      updateCsvDuplicateBanner();
      refreshCsvPreview();
    });

    $('btnParsePastedCsv').addEventListener('click', () => {
      const txt = $('txtPasteCsv').value.trim();
      if (!txt) return showToast('Önce ekstre satırlarını yapıştırın');
      loadCsvRawText(txt);
    });

    ['csvColDate', 'csvColDesc', 'csvColAmount', 'csvColType', 'csvSignMode', 'csvDefaultCat', 'csvCardId', 'csvDefaultTags', 'csvAutoCategory', 'csvMarkPaid'].forEach((id) => {
      $(id).addEventListener('change', refreshCsvPreview);
      if (id === 'csvDefaultTags') $(id).addEventListener('input', refreshCsvPreview);
    });

    $('btnCsvFilterAll').addEventListener('click', () => {
      csvPreviewFilter = 'all';
      renderCsvPreviewRows();
    });
    $('btnCsvFilterUncertain').addEventListener('click', () => {
      csvPreviewFilter = 'uncertain';
      renderCsvPreviewRows();
    });

    $('btnCsvSelectAll').addEventListener('click', () => {
      csvPreviewChecked = csvPreviewTxs.map(() => true);
      renderCsvPreviewRows();
    });
    $('btnCsvSelectNone').addEventListener('click', () => {
      csvPreviewChecked = csvPreviewTxs.map(() => false);
      renderCsvPreviewRows();
    });

    $('btnConfirmCsvImport').addEventListener('click', async () => {
      const selectedRows = [];
      csvPreviewTxs.forEach((tx, idx) => {
        if (!csvPreviewChecked[idx]) return;
        selectedRows.push(tx);
      });
      if (!selectedRows.length) return showToast('Aktarılacak en az bir harcama satırı seçin');

      const importMode = $('csvImportMode').value;
      const payMethod = $('csvPayMethod').value || 'card';
      const confirmBtn = $('btnConfirmCsvImport');

      await runWithLoading('Ekstre aktarılıyor...', async () => {
      try {
        // Tek Ekstre modunda ödeme yöntemi Banka/EFT olsa bile bağlı kredi kartı kaydedilir (veya yeni kart oluşturulur)
        const allowCardLink = importMode === 'statement' || payMethod === 'card';
        let resolvedCardId = (allowCardLink && $('csvCardId').value && $('csvCardId').value !== '__NEW__')
          ? $('csvCardId').value
          : null;
        let createdCard = null;

        if (allowCardLink && $('csvCardId').value === '__NEW__') {
          const newCardName = $('csvNewCardName').value.trim();
          if (!newCardName) {
            $('csvNewCardName').focus();
            return showToast('Lütfen yeni kart için bir Kart Adı girin');
          }
          const newCardLast4 = $('csvNewCardLast4').value.replace(/\D/g, '').slice(-4);
          const rawLim = parseFloat(String($('csvNewCardLimit').value || '').replace(',', '.'));
          const newCardLimit = (!isNaN(rawLim) && rawLim >= 0) ? rawLim : 0;
          const newCardCutoff = Math.min(31, Math.max(1, parseInt($('csvNewCardCutoff').value, 10) || 15));
          const newCardDue = Math.min(31, Math.max(1, parseInt($('csvNewCardDue').value, 10) || 25));
          const newCardColor = $('csvNewCardColor').value || '#0f172a';

          updateGlobalLoading(38, 'Yeni kredi kartı kaydediliyor...');
          createdCard = await S.saveCard({
            name: newCardName,
            last4: newCardLast4,
            credit_limit: newCardLimit,
            currency: C.getBaseCurrency(),
            cutoff_day: newCardCutoff,
            due_day: newCardDue,
            color: newCardColor
          });
          resolvedCardId = createdCard.id;
        }

        const cardToastPrefix = createdCard ? `Yeni kart "${createdCard.name}" eklendi · ` : '';

        if (importMode === 'statement') {
          const stmtTitle = $('csvStmtTitle').value.trim() || 'Kredi Kartı Ekstre Borcu';
          const stmtDueDate = $('csvStmtDueDate').value || S.todayISO();
          const parsedInputAmt = parseFloat(String($('csvStmtAmount').value || '').replace(',', '.'));
          let expSum = 0, incSum = 0;
          selectedRows.forEach((r) => {
            if (r.type === 'income') incSum += r.amount;
            else expSum += r.amount;
          });
          const stmtAmount = (!isNaN(parsedInputAmt) && parsedInputAmt > 0)
            ? Number(parsedInputAmt.toFixed(2))
            : Number(Math.max(0.01, expSum - incSum > 0 ? expSum - incSum : expSum).toFixed(2));

          const statementItems = selectedRows.map((r) => ({
            date: r.due_date,
            title: r.title,
            amount: r.amount,
            category: r.category,
            type: r.type,
            instIdx: r.installment_index || 1,
            instTot: r.installment_total || 1
          }));

          const tags = M.parseTagList($('csvDefaultTags').value);
          const bankTag = csvParsedData && csvParsedData.bankName ? `${csvParsedData.bankName} ` : '';
          const baseNote = `${bankTag}ekstre (${statementItems.length} harcama)`;
          const markPaid = Boolean($('csvMarkPaid').checked);
          let linkId = $('csvStmtLinkExisting').value || '';
          if (!linkId && !csvAllowDuplicateOnce) {
            const dup = findDuplicateStatementTx(resolvedCardId, stmtDueDate, stmtTitle);
            if (dup) {
              const dupDt = `${dup.due_date.slice(8, 10)}.${dup.due_date.slice(5, 7)}.${dup.due_date.slice(0, 4)}`;
              const dupAmt = C.format(dup.amount, dup.currency || C.getBaseCurrency());
              const overwrite = confirm(`⚠️ Mükerrer Ekstre Uyarısı!\n\nBu kart ve dönem için zaten "${dup.title}" (${dupDt} · ${dupAmt}) kaydı mevcut.\n\n• [Tamam]: Mevcut kaydın üzerine yaz (önerilen)\n• [İptal]: Aktarımı iptal et`);
              if (!overwrite) return;
              linkId = dup.id;
            }
          }

          let savedId = '';
          if (linkId) {
            const existing = S.getLocalTransactions().find((t) => t.id === linkId);
            if (!existing) throw new Error('Bağlanacak mevcut kayıt bulunamadı.');
            const prevMeta = M.parse(existing);
            const mergedTags = M.parseTagList([...prevMeta.tags, ...tags]);
            const composedNotes = M.compose({
              cleanNotes: prevMeta.cleanNotes || baseNote,
              tags: mergedTags,
              isPendingAmount: false,
              paidAmount: markPaid ? 0 : prevMeta.paidAmount,
              partialLogs: markPaid ? [] : prevMeta.partialLogs,
              statementItems,
              periodShift: prevMeta.periodShift
            });
            await S.updateTransaction(linkId, {
              title: stmtTitle,
              amount: stmtAmount,
              due_date: stmtDueDate,
              card_id: resolvedCardId || existing.card_id,
              is_paid: markPaid,
              notes: composedNotes
            });
            savedId = linkId;
          } else {
            const composedNotes = M.compose({
              cleanNotes: baseNote,
              tags,
              statementItems
            });
            const linkedCardObj = resolvedCardId ? S.getLocalCards().find((c) => c.id === resolvedCardId) : null;
            const stmtCurrency = (linkedCardObj && linkedCardObj.currency)
              ? linkedCardObj.currency
              : ((csvParsedData && csvParsedData.bankName) ? 'TRY' : C.getBaseCurrency());
            const newTx = {
              id: S.uuid(),
              series_id: null,
              card_id: resolvedCardId,
              type: 'expense',
              title: stmtTitle,
              amount: stmtAmount,
              currency: stmtCurrency,
              category: 'Kredi Kartı',
              subcategory: 'Ekstre Ödemesi',
              payment_method: payMethod,
              due_date: stmtDueDate,
              is_paid: markPaid,
              paid_at: markPaid ? new Date().toISOString() : null,
              recurrence: 'none',
              installment_index: 1,
              installment_total: 1,
              notes: composedNotes,
              updated_at: new Date().toISOString()
            };
            updateGlobalLoading(72, 'Ekstre buluta kaydediliyor...');
            await S.importActiveGroupData({ transactions: [newTx] });
            savedId = newTx.id;
          }

          currentYm = A.getCurrentPeriodYm(stmtDueDate);
          homeSubTab = 'tx';
          txScope = 'month';
          syncHomeSubTabs();
          syncTxScopeButtons();
          expandedStatementIds.add(savedId);
          showToast(`${cardToastPrefix}Ekstre borcu (${C.format(stmtAmount, C.getBaseCurrency())}) ve ${statementItems.length} harcama aktarıldı!`);
          const handledByQueue = await advanceCsvQueueAfterAction(true);
          if (!handledByQueue) {
            $('csvImportModal').classList.remove('open');
            switchView('home');
          }
        } else {
          const chosen = selectedRows.map((tx) => {
            const cleanTx = { ...tx, card_id: payMethod === 'card' ? resolvedCardId : null };
            delete cleanTx._preUnchecked;
            delete cleanTx._rowKind;
            delete cleanTx._categoryUncertain;
            delete cleanTx._merchantKey;
            return cleanTx;
          });
          showToast('Ekstre satırları aktarılıyor...');
          const res = await S.importActiveGroupData({ transactions: chosen });
          showToast(`${cardToastPrefix}${res.txCount} ekstre kaydı aktarıldı!`);
          const handledByQueue = await advanceCsvQueueAfterAction(true);
          if (!handledByQueue) {
            $('csvImportModal').classList.remove('open');
            renderAll();
          }
        }
      } catch (err) {
        alert('Ekstre aktarım hatası: ' + (err && err.message ? err.message : err));
      }
      }, confirmBtn);
    });

    // Öğrenilen İşyeri Kuralları Yönetimi
    $('btnOpenMerchantRules').addEventListener('click', openMerchantRulesModal);
    $('selNewRuleType').addEventListener('change', populateNewRuleCategorySelect);

    $('btnAddMerchantRule').addEventListener('click', () => {
      const rawName = $('inpNewRuleMerchant').value.trim();
      const type = $('selNewRuleType').value === 'income' ? 'income' : 'expense';
      const category = $('selNewRuleCat').value;
      if (!rawName) return showToast('Önce bir işyeri veya anahtar kelime yazın');
      const savedKey = X.saveMerchantRule(rawName, type, category);
      if (!savedKey) return showToast('Geçerli bir işyeri adı girin');
      $('inpNewRuleMerchant').value = '';
      renderMerchantRulesList();
      showToast(`"${savedKey}" → "${category}" kuralı kaydedildi`);
    });

    $('txtMerchantRuleSearch').addEventListener('input', (e) => {
      merchantRuleSearchQuery = e.target.value;
      renderMerchantRulesList();
    });

    document.querySelectorAll('#merchantRuleTypeFilter .chip').forEach((ch) => {
      ch.addEventListener('click', () => {
        merchantRuleTypeFilter = ch.dataset.ruleType || 'all';
        document.querySelectorAll('#merchantRuleTypeFilter .chip').forEach((c) => {
          c.classList.toggle('active', c.dataset.ruleType === merchantRuleTypeFilter);
        });
        renderMerchantRulesList();
      });
    });

    $('btnClearAllMerchantRules').addEventListener('click', () => {
      const cnt = X.listMerchantRules().length;
      if (!cnt) return;
      if (!confirm(`Kayıtlı ${cnt} adet öğrenilmiş işyeri kuralının tamamı silinsin mi?`)) return;
      X.clearMerchantRules();
      renderMerchantRulesList();
      showToast('Tüm işyeri kuralları temizlendi');
    });

    // 4 Haneli PIN Kilidi
    $('pinKeypad').querySelectorAll('[data-pkey]').forEach((btn) => {
      btn.addEventListener('click', () => handlePinKeyPress(btn.dataset.pkey));
    });
    $('btnPinCancelSetup').addEventListener('click', hidePinOverlay);
    $('btnPinForgot').addEventListener('click', async () => {
      if (!confirm('PIN kilidini sıfırlamak için hesabınızdan çıkış yapılacak ve tekrar e-posta/şifre ile giriş yapmanız gerekecek. Devam edilsin mi?')) return;
      X.clearPin();
      pinUnlocked = true;
      hidePinOverlay();
      await S.signOut();
      showToast('PIN sıfırlandı; tekrar giriş yapabilirsiniz');
    });
    $('btnSetupOrChangePin').addEventListener('click', () => showPinOverlay('setup1'));
    $('btnDisablePin').addEventListener('click', () => showPinOverlay('disable'));
    $('selPinAutoLock').addEventListener('change', (e) => {
      X.savePinSettings({ autoLockSec: parseInt(e.target.value, 10) || 0 });
      showToast('PIN otomatik kilitleme süresi güncellendi');
    });

    document.addEventListener('visibilitychange', () => {
      if (!X.isPinEnabled() || !S.getCloudState().connected) return;
      if (document.visibilityState === 'hidden') {
        lastHiddenAt = Date.now();
      } else if (document.visibilityState === 'visible') {
        const limitMs = (X.getPinSettings().autoLockSec ?? 60) * 1000;
        if (lastHiddenAt > 0 && (Date.now() - lastHiddenAt) >= limitMs) {
          pinUnlocked = false;
          showPinOverlay('unlock');
        }
      }
    });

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

    const doIcsExport = () => {
      const cnt = E.exportICS(S.getLocalTransactions());
      if (cnt > 0) {
        showToast(`${cnt} ödeme & kart hatırlatıcısı (.ics) hazırlandı`);
      }
    };
    $('btnExportIcsCal').addEventListener('click', doIcsExport);
    $('btnExportIcsCards').addEventListener('click', doIcsExport);
    $('btnExportIcsSettings').addEventListener('click', doIcsExport);

    $('selAnnualReportYear').addEventListener('change', (e) => {
      annualReportYear = parseInt(e.target.value, 10) || Number(currentYm.slice(0, 4));
      annualShowAllCats = false;
      renderAnalytics();
    });

    // Dönem Kapatma & Birikime Aktarma Asistanı
    $('btnOpenPeriodClose').addEventListener('click', openPeriodCloseModal);
    $('periodCloseAction').addEventListener('change', syncPeriodCloseTargetUI);
    $('periodCloseTarget').addEventListener('change', updatePeriodCloseConvertHint);
    $('periodCloseAmount').addEventListener('input', updatePeriodCloseConvertHint);

    $('periodCloseForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const base = C.getBaseCurrency();
      const nextYm = A.shiftMonthKey(currentYm, 1);
      const nextStart = A.getPeriodRange(nextYm).start;
      const allTxs = S.getLocalTransactions();

      const carryIds = Array.from($('periodCloseUnpaidList').querySelectorAll('[data-pc-carry-id]:checked'))
        .map((chk) => chk.dataset.pcCarryId);
      const action = $('periodCloseAction').value;
      const targetId = $('periodCloseTarget').value;
      const transferAmt = parseFloat(String($('periodCloseAmount').value || '0').replace(',', '.')) || 0;
      const jumpNext = Boolean($('periodCloseJumpNext').checked);
      const wasAlreadyClosed = S.isPeriodClosed(currentYm);
      // Bekleyen giderler taşınmadan ÖNCE gerçek dönem netini hesapla (eksi bakiyenin artıya dönmesini önler)
      const preCarrySum = A.summarizeMonth(allTxs, currentYm, base);
      const isNegBeforeCarry = preCarrySum.remainingIncome < 0;

      if (wasAlreadyClosed && ['asset', 'goal', 'overdraft'].includes(action) && transferAmt > 0.01) {
        if (!confirm('Bu dönem zaten kapalı görünüyor. Seçtiğiniz bakiye aktarımı tekrar işlensin mi?')) return;
      }

      await runWithLoading('Dönem kapatılıyor...', async () => {
        const summaryParts = [];

        if (carryIds.length) {
          const patches = carryIds.map((id) => {
            const tx = allTxs.find((t) => t.id === id);
            if (!tx) return null;
            return { id, due_date: S.addMonthsSafe(tx.due_date, 1) };
          }).filter(Boolean);
          if (patches.length) {
            await S.batchUpdateTransactions(patches);
            summaryParts.push(`${patches.length} bekleyen kayıt sonraki döneme taşındı`);
          }
        }

        if (action !== 'none' && transferAmt > 0.01) {
          if (action === 'asset') {
            if (targetId === '__NEW_CASH__') {
              X.saveAsset({
                name: 'Birikim Nakit',
                asset_type: 'cash',
                quantity: Number(transferAmt.toFixed(2)),
                currency: base,
                notes: `${A.formatMonthLabel(currentYm, false)} dönem sonu aktarımı`
              });
              summaryParts.push(`${C.format(transferAmt, base)} yeni Birikim Nakit varlığına eklendi`);
            } else {
              const a = X.getAssets().find((x) => x.id === targetId && x.asset_type !== 'overdraft');
              if (a) {
                const addQty = a.currency === base ? transferAmt : C.convert(transferAmt, base, a.currency);
                X.saveAsset({ ...a, quantity: Number((Number(a.quantity || 0) + addQty).toFixed(4)) });
                summaryParts.push(`${C.format(transferAmt, base)} → "${a.name}" varlığına eklendi`);
              }
            }
          } else if (action === 'goal' && targetId) {
            const g = S.getLocalGoals().find((x) => x.id === targetId);
            if (g) {
              const addAmt = g.currency === base ? transferAmt : C.convert(transferAmt, base, g.currency);
              await S.saveGoal({ ...g, current_amount: Number((Number(g.current_amount || 0) + addAmt).toFixed(2)) });
              summaryParts.push(`${C.format(transferAmt, base)} → "${g.title}" hedefine aktarıldı`);
            }
          } else if (action === 'overdraft' && targetId) {
            const od = X.getOverdraftAccounts().find((o) => o.id === targetId);
            if (od) {
              const payAmt = (od.currency || base) === base ? transferAmt : C.convert(transferAmt, base, od.currency);
              X.adjustOverdraftBalance(od.id, -payAmt);
              summaryParts.push(`${C.format(transferAmt, base)} ile "${od.name}" eksi bakiyesi azaltıldı`);
            }
          } else if (action === 'rollover') {
            const isNegVal = isNegBeforeCarry;
            const rolloverTag = `[Devir:${currentYm}]`;
            const existingRollover = S.getLocalTransactions().find((t) => String(t.notes || '').includes(rolloverTag));
            if (existingRollover) {
              await S.updateTransaction(existingRollover.id, {
                title: isNegVal ? `${A.formatMonthLabel(currentYm, false)} Devreden Eksi Bakiye` : `${A.formatMonthLabel(currentYm, false)} Devreden Kalan Bakiye`,
                amount: Number(transferAmt.toFixed(2)),
                currency: base,
                due_date: nextStart,
                is_paid: !isNegVal
              }, 'single');
            } else {
              await S.addTransaction({
                type: isNegVal ? 'expense' : 'income',
                title: isNegVal ? `${A.formatMonthLabel(currentYm, false)} Devreden Eksi Bakiye` : `${A.formatMonthLabel(currentYm, false)} Devreden Kalan Bakiye`,
                amount: Number(transferAmt.toFixed(2)),
                currency: base,
                category: isNegVal ? 'Diğer Gider' : 'Diğer Gelir',
                subcategory: '',
                due_date: nextStart,
                payment_method: 'bank',
                card_id: null,
                recurrence: 'none',
                installment_total: 1,
                notes: `${rolloverTag} Dönem kapatma devri`,
                is_paid: !isNegVal
              });
            }
            summaryParts.push(`${C.format(transferAmt, base)} ${A.formatMonthLabel(nextYm, false)} dönemine devredildi`);
          }
        }

        S.markPeriodClosed(currentYm, true);
        X.recordNetWorthSnapshot(S.getLocalTransactions(), base, true);
        $('periodCloseModal').classList.remove('open');
        if (jumpNext) {
          currentYm = nextYm;
          txScope = 'month';
          syncTxScopeButtons();
        }
        renderAll();
        showToast(summaryParts.length ? `✅ ${summaryParts.join(' · ')}` : '✅ Dönem kapatıldı (buluta kaydedildi)');
      }, $('btnConfirmPeriodClose'));
    });

    $('btnReopenClosedPeriod').addEventListener('click', () => {
      S.markPeriodClosed(currentYm, false);
      $('periodCloseModal').classList.remove('open');
      renderAll();
      showToast('Dönem kapatma işareti geri alındı');
    });

    $('btnExportJson').addEventListener('click', async () => {
      try {
        const res = await E.exportJSON();
        if (res === 'shared') showToast('JSON yedeği paylaşıma hazır');
        else if (res !== 'cancelled') showToast('JSON yedeği indirildi');
      } catch (err) {
        alert('JSON yedek alma hatası: ' + (err && err.message ? err.message : err));
      }
    });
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
    try {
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

    const syncVisualsAndPeriodFromSettings = () => {
      const st = S.getSettings();
      applyTheme(st.theme || 'system');
      applyAccentColor(st.accentColor || '#059669');
      applyPrivacyMode(Boolean(st.privacyMode));
      applyCompactLayout(Boolean(st.compactLayout));
      const nextStartDay = Number(st.periodStartDay || 1);
      if (nextStartDay !== lastAppliedPeriodStartDay) {
        lastAppliedPeriodStartDay = nextStartDay;
        currentYm = A.getCurrentPeriodYm();
      }
    };

    S.onChange(() => {
      syncVisualsAndPeriodFromSettings();
      renderAll();
    });

    // Kayıtlı oturum varsa 0 ms içinde doğrudan uygulamayı aç (giriş ekranı gösterme)
    const restoredInstantly = S.restoreCachedSessionSync();
    renderAll();
    if (restoredInstantly && X.isPinEnabled() && !pinUnlocked) {
      showPinOverlay('unlock');
    }

    C.fetchLiveRates().then(() => renderAll());
    await S.initSupabase();
    syncVisualsAndPeriodFromSettings();
    if (S.getCloudState().connected && X.isPinEnabled() && !pinUnlocked) {
      showPinOverlay('unlock');
    }
    if (!restoredInstantly || !S.getCloudState().connected) {
      renderAll();
    }
    } catch (bootErr) {
      console.error('Boot error:', bootErr);
      const splashEl = $('bootSplash');
      if (splashEl) splashEl.classList.add('app-hidden');
      if ($('authScreen')) $('authScreen').classList.remove('app-hidden');
      showAuthMsg('Başlatma hatası: ' + (bootErr && bootErr.message ? bootErr.message : bootErr), 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
