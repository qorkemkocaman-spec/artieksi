// ArtıEksi PWA — Ana Uygulama Denetleyicisi
(() => {
  const S = window.StorageService;
  const C = window.CurrencyService;
  const A = window.AnalyticsService;
  const E = window.ExportService;

  const now = new Date();
  let currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let selectedDay = S.todayISO();
  let activeView = 'home';
  let activeFilter = 'all';
  let searchQuery = '';
  let modalTxType = 'expense';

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
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  // ==================== TEMA ====================
  function applyTheme(mode) {
    let target = mode;
    if (mode === 'system') {
      target = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', target);
  }

  // ==================== SERVICE WORKER & BİLDİRİMLER ====================
  function registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW kayıt hatası:', err));
    }
  }

  function checkDueReminders() {
    const settings = S.getSettings();
    if (!settings.notificationsEnabled || !('Notification' in window) || Notification.permission !== 'granted') return;
    const today = S.todayISO();
    const txs = S.getLocalTransactions().filter((t) => t.type === 'expense' && !t.is_paid);
    const dueTodayOrSoon = txs.filter((t) => {
      const diffDays = Math.round((new Date(t.due_date + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
      return diffDays >= 0 && diffDays <= (settings.reminderDaysBefore ?? 1);
    });
    const notifiedKey = `artieksi_notified_${today}`;
    if (dueTodayOrSoon.length && !localStorage.getItem(notifiedKey)) {
      const body = dueTodayOrSoon.slice(0, 3).map((t) => `${t.title} (${C.format(t.amount, t.currency)})`).join(', ');
      try {
        new Notification(`ArtıEksi: ${dueTodayOrSoon.length} yaklaşan ödemeniz var`, {
          body,
          icon: './icons/icon-192.png'
        });
        localStorage.setItem(notifiedKey, '1');
      } catch (e) {}
    }
  }

  // ==================== RENDER GENEL ====================
  function renderAll() {
    $('lblCurrentMonth').textContent = A.formatMonthLabel(currentYm, false);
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
    if (cs.connected && cs.group) {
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

  // ==================== 1. ÖZET EKRANI ====================
  function renderHome() {
    const txs = S.getLocalTransactions();
    const base = C.getBaseCurrency();
    const sum = A.summarizeMonth(txs, currentYm, base);
    const today = S.todayISO();

    // Geciken veya bugünkü uyarı bandı
    const overdue = txs.filter((t) => t.type === 'expense' && !t.is_paid && t.due_date < today);
    const dueToday = txs.filter((t) => t.type === 'expense' && !t.is_paid && t.due_date === today);
    const alertSlot = $('homeAlertSlot');
    if (overdue.length) {
      alertSlot.innerHTML = `<div class="alert-banner danger"><span>⚠️ <strong>${overdue.length} gecikmiş</strong> ödemeniz bulunuyor.</span><button class="btn btn-danger btn-sm" id="btnFilterOverdue">Göster</button></div>`;
      $('btnFilterOverdue').onclick = () => {
        activeFilter = 'unpaid';
        updateFilterChips();
        renderHome();
      };
    } else if (dueToday.length) {
      alertSlot.innerHTML = `<div class="alert-banner"><span>🔔 Bugün son ödeme günü olan <strong>${dueToday.length}</strong> ödemeniz var.</span></div>`;
    } else {
      alertSlot.innerHTML = '';
    }

    $('heroRemaining').textContent = C.format(sum.remainingIncome, base);
    $('heroProgress').style.width = `${sum.paidRatio}%`;
    $('heroPaidPct').textContent = `%${sum.paidRatio} gider ödendi`;
    $('heroCountInfo').textContent = `${sum.items.length} işlem`;

    $('kpiIncome').textContent = C.formatCompact(sum.totalIncome, base);
    $('kpiPaid').textContent = C.formatCompact(sum.paidExpense, base);
    $('kpiUnpaid').textContent = C.formatCompact(sum.unpaidExpense, base);

    // Filtreleme
    let filtered = sum.items.slice();
    if (activeFilter === 'unpaid') filtered = filtered.filter((t) => !t.is_paid);
    else if (activeFilter === 'paid') filtered = filtered.filter((t) => t.is_paid);
    else if (activeFilter === 'expense') filtered = filtered.filter((t) => t.type === 'expense');
    else if (activeFilter === 'income') filtered = filtered.filter((t) => t.type === 'income');
    else if (activeFilter === 'installment') filtered = filtered.filter((t) => t.installment_total > 1);

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLocaleLowerCase('tr');
      filtered = filtered.filter((t) =>
        `${t.title} ${t.category} ${t.subcategory} ${t.notes}`.toLocaleLowerCase('tr').includes(q)
      );
    }

    // Ödenmemişler önce, sonra tarihe göre
    filtered.sort((a, b) => Number(a.is_paid) - Number(b.is_paid) || a.due_date.localeCompare(b.due_date));

    const container = $('txListContainer');
    if (!filtered.length) {
      const noDataAtAll = txs.length === 0;
      container.innerHTML = `
        <div class="card empty-state">
          <div style="font-size:34px;">📋</div>
          <h4>${noDataAtAll ? 'Henüz kayıt yok' : 'Bu ay / filtrede kayıt bulunamadı'}</h4>
          <p style="font-size:13px; margin:0 0 14px;">${noDataAtAll ? 'İlk ödemenizi ekleyebilir veya tüm özellikleri görmek için örnek verilerle hemen keşfedebilirsiniz.' : 'Farklı bir filtre seçebilir veya yeni bir gelir/gider ekleyebilirsiniz.'}</p>
          ${noDataAtAll ? `<button id="btnEmptySample" class="btn btn-primary btn-sm">✨ Örnek Ödemelerle Keşfet</button>` : ''}
        </div>
      `;
      if (noDataAtAll && $('btnEmptySample')) {
        $('btnEmptySample').onclick = () => {
          S.loadSampleData();
          showToast('Örnek ödemeler ve birikim hedefi yüklendi.');
        };
      }
      return;
    }

    container.innerHTML = filtered.map((tx) => renderTxRowHtml(tx, base, today)).join('');
    bindTxRowEvents(container);
  }

  function renderTxRowHtml(tx, base, today) {
    const pm = window.PAYMENT_METHODS[tx.payment_method] || { icon: '💳', label: '' };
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
      instHtml = `<span class="pill pill-info">${tx.installment_index}/${tx.installment_total} Taksit <span class="installment-bar"><span style="width:${pct}%"></span></span></span>`;
    } else if (tx.recurrence && tx.recurrence !== 'none') {
      const recMap = { monthly: 'Aylık', weekly: 'Haftalık', yearly: 'Yıllık' };
      instHtml = `<span class="pill">↻ ${recMap[tx.recurrence] || ''}</span>`;
    }

    const convertedNote = tx.currency !== base
      ? `<div class="tx-sub-amount num">≈ ${C.format(C.convert(tx.amount, tx.currency, base), base)}</div>`
      : '';

    return `
      <div class="tx-card ${tx.is_paid ? 'paid' : ''}" data-id="${tx.id}">
        <button type="button" class="tx-check ${tx.is_paid ? 'checked' : ''} ${tx.type === 'income' ? 'income-check' : ''}" data-toggle="${tx.id}" title="Ödendi / Bekliyor">✓</button>
        <div class="tx-info">
          <div class="tx-title">${escapeHtml(tx.title)}</div>
          <div class="tx-meta">
            ${datePill}
            <span>${pm.icon} ${escapeHtml(tx.category)}${tx.subcategory ? ' · ' + escapeHtml(tx.subcategory) : ''}</span>
            ${instHtml}
          </div>
        </div>
        <div class="tx-right">
          <div class="tx-amount num ${tx.type}">${tx.type === 'income' ? '+' : '-'}${C.format(tx.amount, tx.currency)}</div>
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

  // ==================== 2. TAKVİM EKRANI ====================
  function renderCalendar() {
    const [y, m] = currentYm.split('-').map(Number);
    const firstDay = new Date(y, m - 1, 1);
    const daysInMonth = new Date(y, m, 0).getDate();
    // Pazartesi = 0 ... Pazar = 6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const today = S.todayISO();

    if (!selectedDay.startsWith(currentYm)) {
      selectedDay = today.startsWith(currentYm) ? today : `${currentYm}-01`;
    }

    const monthTxs = S.getLocalTransactions().filter((t) => A.getMonthKey(t.due_date) === currentYm);
    const byDate = {};
    monthTxs.forEach((t) => {
      if (!byDate[t.due_date]) byDate[t.due_date] = [];
      byDate[t.due_date].push(t);
    });

    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(`<div class="cal-day empty"></div>`);

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${currentYm}-${String(d).padStart(2, '0')}`;
      const list = byDate[iso] || [];
      const dots = list.slice(0, 4).map((t) => {
        const col = t.type === 'income' ? 'var(--info)' : (t.is_paid ? 'var(--primary)' : 'var(--danger)');
        return `<span class="cal-dot" style="background:${col}"></span>`;
      }).join('');

      cells.push(`
        <button type="button" class="cal-day ${iso === today ? 'today' : ''} ${iso === selectedDay ? 'selected' : ''}" data-day="${iso}">
          <span class="num">${d}</span>
          <span class="cal-dots">${dots}</span>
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
    const [sy, sm, sd] = selectedDay.split('-').map(Number);
    $('lblSelectedDay').textContent = `${sd} ${A.FULL_MONTH_NAMES[sm - 1]} ${sy} (${dayList.length} kayıt)`;

    const dayContainer = $('dayTxList');
    if (!dayList.length) {
      dayContainer.innerHTML = `<div class="empty-state" style="padding:16px;">Bu tarihte kayıtlı ödeme veya gelir yok.</div>`;
    } else {
      dayContainer.innerHTML = dayList.map((tx) => renderTxRowHtml(tx, C.getBaseCurrency(), today)).join('');
      bindTxRowEvents(dayContainer);
    }
  }

  // ==================== 3. ANALİZ EKRANI ====================
  function renderAnalytics() {
    const txs = S.getLocalTransactions();
    const base = C.getBaseCurrency();
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';

    // 1) Gelecek 12 Aylık Projeksiyon
    const proj = A.get12MonthProjection(txs, currentYm, base);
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

    // 2) Nakit Akışı Diyagramı
    const sum = A.summarizeMonth(txs, currentYm, base);
    const totalBase = Math.max(sum.totalIncome, sum.totalExpense, 1);
    const paidPct = Math.min(100, (sum.paidExpense / totalBase) * 100);
    const unpaidPct = Math.min(100 - paidPct, (sum.unpaidExpense / totalBase) * 100);
    const savePct = Math.max(0, sum.remainingIncome > 0 ? (sum.remainingIncome / totalBase) * 100 : 0);

    $('cashFlowSummary').innerHTML = `
      <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
        <span>Toplam Gelir: <strong class="num">${C.format(sum.totalIncome, base)}</strong></span>
        <span>Kalan Birikim: <strong class="num" style="color:${sum.remainingIncome >= 0 ? 'var(--primary)' : 'var(--danger)'}">${C.format(sum.remainingIncome, base)}</strong></span>
      </div>
      <div class="flow-bar">
        <div class="flow-seg" style="width:${paidPct}%; background:#3b82f6;" title="Ödenen Gider"></div>
        <div class="flow-seg" style="width:${unpaidPct}%; background:#ef4444;" title="Bekleyen Gider"></div>
        <div class="flow-seg" style="width:${savePct}%; background:#10b981;" title="Kalan Net"></div>
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:10px; font-size:11.5px; color:var(--text-muted);">
        <span><b style="color:#3b82f6">■</b> Ödenen: ${C.format(sum.paidExpense, base)}</span>
        <span><b style="color:#ef4444">■</b> Bekleyen: ${C.format(sum.unpaidExpense, base)}</span>
        <span><b style="color:#10b981">■</b> Tasarruf Payı: %${sum.totalIncome > 0 ? Math.max(0, (sum.remainingIncome / sum.totalIncome) * 100).toFixed(1) : '0.0'}</span>
      </div>
    `;

    // 3) Kategori & Alt Kategori Dağılımı
    const breakdown = A.getCategoryBreakdown(txs, currentYm, 'expense', base);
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

    // 4) Bugünün Parasıyla (Enflasyon Düzeltmeli Alım Gücü)
    const inf = parseFloat($('inpAnalysisInflation').value) || 0;
    const ppRows = A.getPurchasingPowerAnalysis(txs, inf, base);
    $('tblPurchasingPower').innerHTML = ppRows.map((r) => `
      <tr>
        <td><strong>${r.label}</strong></td>
        <td class="num">${C.formatCompact(r.nominalExpense, base)}</td>
        <td class="num" style="font-weight:700; color:var(--danger);">${C.formatCompact(r.realExpense, base)}</td>
        <td class="num" style="color:var(--primary);">${C.formatCompact(r.realIncome, base)}</td>
      </tr>
    `).join('');
  }

  // ==================== 4. ENFLASYONLU BİRİKİM PLANLAYICI ====================
  function renderSavings() {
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
      return;
    }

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
              <div class="g-val num">${C.formatCompact(g.target_amount, g.currency)} → ${C.formatCompact(plan.finalNominalTarget, g.currency)}</div>
            </div>
            <div class="goal-stat">
              <div class="g-lbl">Mevcut / Aylık Katkı</div>
              <div class="g-val num">${C.formatCompact(g.current_amount, g.currency)} / +${C.formatCompact(g.monthly_contribution, g.currency)}</div>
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

  // ==================== 5. AYARLAR & BULUT ====================
  function renderSettings() {
    const cfg = S.getSupabaseConfig();
    $('inpSupaUrl').value = cfg.url;
    $('inpSupaKey').value = cfg.anonKey;

    const cs = S.getCloudState();
    if (cs.connected && cs.user && cs.group) {
      $('authLoggedOutBox').style.display = 'none';
      $('authLoggedInBox').style.display = 'block';
      $('lblUserEmail').textContent = cs.user.email;
      $('lblGroupName').textContent = cs.group.name;
      $('lblInviteCode').textContent = cs.group.invite_code;
      $('lblGroupMembers').textContent = `Grup Üyeleri (${cs.members.length}): ${cs.members.map((m) => m.display_name).join(', ')}`;
    } else {
      $('authLoggedOutBox').style.display = 'block';
      $('authLoggedInBox').style.display = 'none';
    }

    const rates = C.getRates();
    $('rateUSD').value = rates.USD;
    $('rateEUR').value = rates.EUR;
    $('rateGBP').value = rates.GBP;
    $('rateGA').value = rates.GA;
    const upd = C.getUpdatedAt();
    $('lblRateUpdated').textContent = upd
      ? `Son güncelleme: ${new Date(upd).toLocaleString('tr-TR')}`
      : 'Varsayılan kurlar yüklü. Anlık kur çekmek için "Anlık Güncelle" butonuna basın.';

    $('selTheme').value = S.getSettings().theme || 'system';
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

  function setModalTxType(type) {
    modalTxType = type;
    document.querySelectorAll('[data-txtype]').forEach((b) => b.classList.toggle('active', b.dataset.txtype === type));
    populateCategorySelects(type);
  }

  function openAddTxModal(opts = {}) {
    $('txForm').reset();
    $('txId').value = '';
    $('txSeriesId').value = '';
    $('txModalTitle').textContent = opts.instant ? '⚡ Anlık Ödeme Ekle' : 'Yeni Gelir / Gider';
    $('txRecurrenceBox').style.display = opts.instant ? 'none' : 'grid';
    $('txScopeBox').style.display = 'none';
    $('btnDeleteTx').style.display = 'none';

    setModalTxType(opts.type || 'expense');
    $('txCurrency').value = C.getBaseCurrency();
    $('txDate').value = opts.date || S.todayISO();
    $('txPaid').checked = Boolean(opts.instant);
    $('txInstallments').value = 1;
    $('txRecurrence').value = 'none';
    $('txModal').classList.add('open');
    setTimeout(() => $('txTitle').focus(), 120);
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
    $('txNotes').value = tx.notes || '';
    $('txPaid').checked = Boolean(tx.is_paid);
    $('txEditScope').value = 'single';
    $('txModal').classList.add('open');
  }

  function openGoalModal(id = null) {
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

    // Ay değiştirme
    $('btnPrevMonth').addEventListener('click', () => { currentYm = A.shiftMonthKey(currentYm, -1); renderAll(); });
    $('btnNextMonth').addEventListener('click', () => { currentYm = A.shiftMonthKey(currentYm, 1); renderAll(); });
    $('lblCurrentMonth').addEventListener('click', () => {
      const n = new Date();
      currentYm = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
      renderAll();
      showToast('Güncel aya dönüldü');
    });

    $('btnSyncBadge').addEventListener('click', () => {
      document.querySelector('.nav-item[data-view="settings"]').click();
    });

    // Hızlı para birimi değiştirme
    $('selQuickCurrency').addEventListener('change', (e) => {
      C.setBaseCurrency(e.target.value);
      renderAll();
    });

    // Ana ekran butonları
    $('btnOpenAdd').addEventListener('click', () => openAddTxModal({ instant: false }));
    $('btnOpenInstant').addEventListener('click', () => openAddTxModal({ instant: true }));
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

    // Analiz enflasyon girişi
    $('inpAnalysisInflation').addEventListener('input', () => renderAnalytics());

    // Birikim hedefi formu
    $('btnOpenGoalModal').addEventListener('click', () => openGoalModal());
    $('goalForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      await S.saveGoal({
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
      $('goalModal').classList.remove('open');
      showToast('Birikim planı kaydedildi');
    });
    $('btnDeleteGoal').addEventListener('click', async () => {
      const id = $('goalId').value;
      if (!id || !confirm('Bu birikim hedefi silinsin mi?')) return;
      await S.deleteGoal(id);
      $('goalModal').classList.remove('open');
      showToast('Hedef silindi');
    });

    // Supabase Ayarları & Ortak Bütçe
    $('btnSaveSupaConfig').addEventListener('click', async () => {
      S.saveSupabaseConfig($('inpSupaUrl').value, $('inpSupaKey').value);
      await S.initSupabase();
      showToast('Supabase bağlantı ayarları kaydedildi');
    });

    $('btnSignIn').addEventListener('click', async () => {
      try {
        await S.signIn($('inpAuthEmail').value.trim(), $('inpAuthPass').value);
        showToast('Bulut hesabına giriş yapıldı!');
      } catch (err) {
        alert('Giriş hatası: ' + err.message);
      }
    });

    $('btnSignUp').addEventListener('click', async () => {
      try {
        const res = await S.signUp($('inpAuthEmail').value.trim(), $('inpAuthPass').value, $('inpAuthName').value.trim());
        if (res.session) showToast('Hesap oluşturuldu ve bağlandı!');
        else alert('Kayıt başarılı! Supabase e-posta doğrulaması açıksa e-postanızı onaylayıp giriş yapın.');
      } catch (err) {
        alert('Kayıt hatası: ' + err.message);
      }
    });

    $('btnCopyInvite').addEventListener('click', () => {
      const code = $('lblInviteCode').textContent;
      if (navigator.clipboard) navigator.clipboard.writeText(code);
      showToast(`Davet kodu kopyalandı: ${code}`);
    });

    $('btnJoinGroup').addEventListener('click', async () => {
      const code = $('inpJoinCode').value.trim().toUpperCase();
      if (!code) return showToast('Lütfen davet kodu girin');
      try {
        const grp = await S.joinSharedGroup(code, $('inpAuthName').value.trim());
        $('inpJoinCode').value = '';
        showToast(`"${grp.name}" ortak bütçesine katıldınız!`);
      } catch (err) {
        alert('Katılım hatası: ' + err.message);
      }
    });

    $('btnUploadLocal').addEventListener('click', async () => {
      try {
        await S.uploadLocalToCloud();
        showToast('Tüm yerel kayıtlar buluta aktarıldı!');
      } catch (err) {
        alert('Aktarım hatası: ' + err.message);
      }
    });

    $('btnPullCloud').addEventListener('click', async () => {
      await S.pullFromCloud();
      showToast('Bulut verileri güncellendi');
    });

    $('btnSignOut').addEventListener('click', async () => {
      await S.signOut();
      showToast('Çıkış yapıldı (Yerel mod aktif)');
    });

    // Kurlar
    $('btnRefreshRates').addEventListener('click', async () => {
      const res = await C.fetchLiveRates();
      renderAll();
      showToast(res.ok ? 'Anlık döviz kurları güncellendi' : 'Kur güncellenemedi (çevrimdışı)');
    });

    $('btnSaveManualRates').addEventListener('click', () => {
      C.setManualRate('USD', $('rateUSD').value);
      C.setManualRate('EUR', $('rateEUR').value);
      C.setManualRate('GBP', $('rateGBP').value);
      C.setManualRate('GA', $('rateGA').value);
      renderAll();
      showToast('Kurlar kaydedildi');
    });

    // Bildirim & ICS
    $('btnEnableNotif').addEventListener('click', async () => {
      if (!('Notification' in window)) {
        return alert('Bu tarayıcı Web Bildirimlerini desteklemiyor. iPhone kullanıyorsanız önce Safari > Paylaş > Ana Ekrana Ekle adımıyla kurun veya .ics Takvim aktarımını kullanın.');
      }
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        S.saveSettings({ notificationsEnabled: true });
        showToast('Ödeme hatırlatma bildirimleri açıldı!');
        checkDueReminders();
      } else {
        showToast('Bildirim izni verilmedi');
      }
    });

    $('btnExportICS').addEventListener('click', () => {
      E.exportICS(S.getLocalTransactions());
      showToast('iPhone Takvim (.ics) dosyası indirildi');
    });

    // Özel kategori
    $('btnAddCategory').addEventListener('click', async () => {
      const name = $('inpNewCatName').value.trim();
      if (!name) return showToast('Kategori adı girin');
      const subs = $('inpNewCatSubs').value.split(',').map((s) => s.trim()).filter(Boolean);
      await S.addCustomCategory($('inpNewCatType').value, name, subs);
      $('inpNewCatName').value = '';
      $('inpNewCatSubs').value = '';
      showToast(`"${name}" kategorisi eklendi`);
    });

    // Tema & Export / Import
    $('selTheme').addEventListener('change', (e) => {
      S.saveSettings({ theme: e.target.value });
      applyTheme(e.target.value);
      if (activeView === 'analytics') renderAnalytics();
      if (activeView === 'savings') renderSavings();
    });

    const doPdf = () => E.exportPDF(S.getLocalTransactions(), currentYm, C.getBaseCurrency());
    const doCsv = () => E.exportCSV(S.getLocalTransactions(), currentYm);
    $('btnExportPdf').addEventListener('click', doPdf);
    $('btnExportPdfTop').addEventListener('click', doPdf);
    $('btnExportCsv').addEventListener('click', doCsv);
    $('btnExportCsvTop').addEventListener('click', doCsv);

    $('btnExportJson').addEventListener('click', () => { E.exportJSON(); showToast('JSON yedeği indirildi'); });
    $('fileImportJson').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const count = await E.importJSON(file);
        renderAll();
        showToast(`${count} kayıt yedekten geri yüklendi`);
      } catch (err) {
        alert('Yedek yükleme hatası: ' + err.message);
      }
      e.target.value = '';
    });

    $('btnLoadSample').addEventListener('click', () => {
      if (!confirm('Örnek veriler mevcut yerel kayıtların üzerine yazılsın mı?')) return;
      S.loadSampleData();
      showToast('Örnek veriler yüklendi');
    });

    $('btnClearLocal').addEventListener('click', () => {
      if (!confirm('Cihazdaki tüm yerel kayıtlar silinsin mi?')) return;
      S.clearLocalData();
      showToast('Yerel kayıtlar temizlendi');
    });
  }

  // ==================== BAŞLATMA ====================
  async function boot() {
    applyTheme(S.getSettings().theme || 'system');
    registerSW();
    bindEvents();
    S.onChange(() => renderAll());

    // Arka planda anlık kurları güncelle (sessiz)
    C.fetchLiveRates().then(() => renderAll());

    // Supabase varsa bağlan
    await S.initSupabase();
    renderAll();
    checkDueReminders();
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
