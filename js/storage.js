// Hibrit Depolama Motoru: Çevrimdışı localStorage + Supabase Bulut & Ortak Bütçe Senkronizasyonu
window.StorageService = (() => {
  const KEYS = {
    TX: 'artieksi_transactions_v1',
    GOALS: 'artieksi_goals_v1',
    CATS: 'artieksi_custom_cats_v1',
    SUPA: 'artieksi_supabase_cfg_v1',
    SETTINGS: 'artieksi_settings_v1'
  };

  let supabaseClient = null;
  let realtimeChannel = null;
  let cloudState = {
    connected: false,
    user: null,
    group: null,
    members: []
  };
  let onChangeCallbacks = [];

  function uuid() {
    if (crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function addMonthsSafe(isoDate, monthsToAdd) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const targetMonthIndex = (m - 1) + monthsToAdd;
    const targetYear = y + Math.floor(targetMonthIndex / 12);
    const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
    const maxDay = new Date(targetYear, targetMonth + 1, 0).getDate();
    const safeDay = Math.min(d, maxDay);
    return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
  }

  function addDaysSafe(isoDate, daysToAdd) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d + daysToAdd);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  function todayISO() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  function getSettings() {
    try {
      return {
        theme: 'system',
        notificationsEnabled: false,
        reminderDaysBefore: 1,
        defaultInflation: window.ARTIEKSI_CONFIG.DEFAULT_ANNUAL_INFLATION || 32,
        ...JSON.parse(localStorage.getItem(KEYS.SETTINGS) || '{}')
      };
    } catch (e) {
      return { theme: 'system', notificationsEnabled: false, reminderDaysBefore: 1, defaultInflation: 32 };
    }
  }

  function saveSettings(partial) {
    const next = { ...getSettings(), ...partial };
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(next));
    return next;
  }

  function getLocalTransactions() {
    try { return JSON.parse(localStorage.getItem(KEYS.TX) || '[]'); } catch (e) { return []; }
  }
  function saveLocalTransactions(list) {
    localStorage.setItem(KEYS.TX, JSON.stringify(list));
  }

  function getLocalGoals() {
    try { return JSON.parse(localStorage.getItem(KEYS.GOALS) || '[]'); } catch (e) { return []; }
  }
  function saveLocalGoals(list) {
    localStorage.setItem(KEYS.GOALS, JSON.stringify(list));
  }

  function getCustomCategories() {
    try { return JSON.parse(localStorage.getItem(KEYS.CATS) || '[]'); } catch (e) { return []; }
  }
  function saveCustomCategories(list) {
    localStorage.setItem(KEYS.CATS, JSON.stringify(list));
  }

  function getAllCategories(type) {
    const defaults = (window.DEFAULT_CATEGORIES[type] || []).map((c) => ({ ...c, isCustom: false }));
    const customs = getCustomCategories().filter((c) => c.type === type).map((c) => ({ ...c, isCustom: true }));
    return [...defaults, ...customs];
  }

  async function addCustomCategory(type, name, subs = [], color = '#10b981') {
    const cleanName = name.trim();
    if (!cleanName) return;
    const item = { id: uuid(), type, name: cleanName, subs, color };
    const list = getCustomCategories();
    list.push(item);
    saveCustomCategories(list);
    if (cloudState.connected && cloudState.group) {
      await supabaseClient.from('custom_categories').upsert({
        id: item.id,
        group_id: cloudState.group.id,
        type: item.type,
        name: item.name,
        subcategories: item.subs,
        color: item.color
      });
    }
    notifyChange();
  }

  function onChange(cb) {
    onChangeCallbacks.push(cb);
  }
  function notifyChange() {
    onChangeCallbacks.forEach((cb) => { try { cb(); } catch (e) {} });
  }

  // ==================== TRANSACTIONS CRUD ====================
  async function addTransaction(payload) {
    const count = Math.max(1, parseInt(payload.installment_total || payload.repeat_count || 1, 10));
    const recurrence = payload.recurrence || 'none';
    const isSeries = count > 1 || recurrence !== 'none';
    const totalToCreate = count > 1 ? count : (recurrence === 'monthly' ? 12 : recurrence === 'weekly' ? 12 : recurrence === 'yearly' ? 3 : 1);
    const seriesId = isSeries ? uuid() : null;
    const records = [];

    for (let i = 0; i < totalToCreate; i++) {
      let dueDate = payload.due_date;
      if (i > 0) {
        if (recurrence === 'weekly') dueDate = addDaysSafe(payload.due_date, i * 7);
        else if (recurrence === 'yearly') dueDate = addMonthsSafe(payload.due_date, i * 12);
        else dueDate = addMonthsSafe(payload.due_date, i);
      }

      const isFirstPaid = i === 0 ? Boolean(payload.is_paid) : false;
      records.push({
        id: uuid(),
        series_id: seriesId,
        type: payload.type || 'expense',
        title: payload.title.trim(),
        amount: Number(payload.amount),
        currency: payload.currency || 'TRY',
        category: payload.category || (payload.type === 'income' ? 'Maaş' : 'Diğer Gider'),
        subcategory: payload.subcategory || '',
        payment_method: payload.payment_method || 'card',
        due_date: dueDate,
        is_paid: isFirstPaid,
        paid_at: isFirstPaid ? new Date().toISOString() : null,
        recurrence: recurrence,
        installment_index: count > 1 ? i + 1 : 1,
        installment_total: count > 1 ? count : 1,
        notes: payload.notes || '',
        updated_at: new Date().toISOString()
      });
    }

    const list = getLocalTransactions();
    list.push(...records);
    saveLocalTransactions(list);

    if (cloudState.connected && cloudState.group) {
      const cloudRows = records.map((r) => ({
        ...r,
        group_id: cloudState.group.id,
        created_by: cloudState.user ? cloudState.user.id : null
      }));
      const { error } = await supabaseClient.from('transactions').insert(cloudRows);
      if (error) console.error('Supabase insert error:', error);
    }

    notifyChange();
    return records;
  }

  async function updateTransaction(id, updates, scope = 'single') {
    const list = getLocalTransactions();
    const target = list.find((t) => t.id === id);
    if (!target) return;

    const updatedIds = [];
    const nowIso = new Date().toISOString();

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const matchSingle = item.id === id;
      const matchFuture = scope === 'future' && target.series_id && item.series_id === target.series_id && item.due_date >= target.due_date;

      if (matchSingle || matchFuture) {
        const nextDue = matchSingle && updates.due_date ? updates.due_date : item.due_date;
        list[i] = {
          ...item,
          title: updates.title !== undefined ? updates.title : item.title,
          amount: updates.amount !== undefined ? Number(updates.amount) : item.amount,
          currency: updates.currency !== undefined ? updates.currency : item.currency,
          category: updates.category !== undefined ? updates.category : item.category,
          subcategory: updates.subcategory !== undefined ? updates.subcategory : item.subcategory,
          payment_method: updates.payment_method !== undefined ? updates.payment_method : item.payment_method,
          notes: updates.notes !== undefined ? updates.notes : item.notes,
          due_date: nextDue,
          is_paid: matchSingle && updates.is_paid !== undefined ? updates.is_paid : item.is_paid,
          paid_at: matchSingle && updates.is_paid !== undefined ? (updates.is_paid ? nowIso : null) : item.paid_at,
          updated_at: nowIso
        };
        updatedIds.push(list[i]);
      }
    }

    saveLocalTransactions(list);

    if (cloudState.connected && cloudState.group && updatedIds.length) {
      const cloudRows = updatedIds.map((r) => ({
        ...r,
        group_id: cloudState.group.id
      }));
      const { error } = await supabaseClient.from('transactions').upsert(cloudRows);
      if (error) console.error('Supabase update error:', error);
    }

    notifyChange();
  }

  async function togglePaid(id) {
    const list = getLocalTransactions();
    const item = list.find((t) => t.id === id);
    if (!item) return;
    await updateTransaction(id, { is_paid: !item.is_paid }, 'single');
  }

  async function deleteTransaction(id, scope = 'single') {
    const list = getLocalTransactions();
    const target = list.find((t) => t.id === id);
    if (!target) return;

    const toDeleteIds = [];
    const remaining = list.filter((item) => {
      let remove = false;
      if (scope === 'single') remove = item.id === id;
      else if (scope === 'future') remove = item.id === id || (target.series_id && item.series_id === target.series_id && item.due_date >= target.due_date);
      else if (scope === 'all') remove = item.id === id || (target.series_id && item.series_id === target.series_id);
      if (remove) toDeleteIds.push(item.id);
      return !remove;
    });

    saveLocalTransactions(remaining);

    if (cloudState.connected && cloudState.group && toDeleteIds.length) {
      await supabaseClient.from('transactions').delete().in('id', toDeleteIds);
    }
    notifyChange();
  }

  // ==================== SAVINGS GOALS CRUD ====================
  async function saveGoal(goal) {
    const list = getLocalGoals();
    const record = {
      id: goal.id || uuid(),
      title: goal.title.trim(),
      target_amount: Number(goal.target_amount),
      current_amount: Number(goal.current_amount || 0),
      monthly_contribution: Number(goal.monthly_contribution || 0),
      currency: goal.currency || 'TRY',
      annual_inflation: Number(goal.annual_inflation ?? 32),
      annual_return: Number(goal.annual_return ?? 38),
      start_date: goal.start_date || todayISO(),
      updated_at: new Date().toISOString()
    };

    const idx = list.findIndex((g) => g.id === record.id);
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    saveLocalGoals(list);

    if (cloudState.connected && cloudState.group) {
      await supabaseClient.from('savings_goals').upsert({
        ...record,
        group_id: cloudState.group.id,
        created_by: cloudState.user ? cloudState.user.id : null
      });
    }
    notifyChange();
    return record;
  }

  async function deleteGoal(id) {
    const remaining = getLocalGoals().filter((g) => g.id !== id);
    saveLocalGoals(remaining);
    if (cloudState.connected && cloudState.group) {
      await supabaseClient.from('savings_goals').delete().eq('id', id);
    }
    notifyChange();
  }

  // ==================== SAMPLE DATA (Örnek başlangıç verileri) ====================
  function loadSampleData() {
    const now = new Date();
    const ym = (offsetMonths, day) => {
      const dt = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
      const maxD = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(Math.min(day, maxD)).padStart(2, '0')}`;
    };

    const sMaas = uuid();
    const sKira = uuid();
    const sKredi = uuid();
    const sElek = uuid();
    const sNetflix = uuid();

    const samples = [];
    // Geçmiş 2 ay + bu ay + gelecek 3 ay maaş & kira & elektrik
    for (let m = -2; m <= 5; m++) {
      const past = m < 0;
      samples.push({
        id: uuid(), series_id: sMaas, type: 'income', title: 'Aylık Maaş',
        amount: 68500, currency: 'TRY', category: 'Maaş', subcategory: 'Ana Maaş',
        payment_method: 'bank', due_date: ym(m, 15), is_paid: past || (m === 0 && now.getDate() >= 15),
        paid_at: past ? new Date().toISOString() : null, recurrence: 'monthly', installment_index: 1, installment_total: 1, notes: 'Düzenli maaş ödemesi'
      });
      samples.push({
        id: uuid(), series_id: sKira, type: 'expense', title: 'Ev Aidatı & Gideri',
        amount: 2200, currency: 'TRY', category: 'Faturalar', subcategory: 'Aidat',
        payment_method: 'bank', due_date: ym(m, 5), is_paid: past || (m === 0 && now.getDate() >= 5),
        paid_at: past ? new Date().toISOString() : null, recurrence: 'monthly', installment_index: 1, installment_total: 1, notes: ''
      });
      samples.push({
        id: uuid(), series_id: sElek, type: 'expense', title: 'Elektrik Faturası',
        amount: 1450 + (m * 40), currency: 'TRY', category: 'Faturalar', subcategory: 'Elektrik',
        payment_method: 'auto', due_date: ym(m, 18), is_paid: past,
        paid_at: past ? new Date().toISOString() : null, recurrence: 'monthly', installment_index: 1, installment_total: 1, notes: 'Otomatik ödeme talimatı'
      });
      samples.push({
        id: uuid(), series_id: sNetflix, type: 'expense', title: 'Dijital Abonelikler',
        amount: 12.99, currency: 'USD', category: 'Abonelikler', subcategory: 'Bulut / Yazılım',
        payment_method: 'card', due_date: ym(m, 22), is_paid: past,
        paid_at: past ? new Date().toISOString() : null, recurrence: 'monthly', installment_index: 1, installment_total: 1, notes: 'Dolar bazlı abonelik'
      });
    }
    // 6 taksitli kredi kartı harcaması
    for (let i = 0; i < 6; i++) {
      const m = i - 1;
      samples.push({
        id: uuid(), series_id: sKredi, type: 'expense', title: 'Beyaz Eşya Taksidi',
        amount: 4850, currency: 'TRY', category: 'Kredi Kartı', subcategory: 'Taksitli Alışveriş',
        payment_method: 'card', due_date: ym(m, 12), is_paid: m < 0,
        paid_at: m < 0 ? new Date().toISOString() : null, recurrence: 'monthly',
        installment_index: i + 1, installment_total: 6, notes: '6 taksit alışveriş'
      });
    }
    // Bu aya özel birkaç kayıt
    samples.push({
      id: uuid(), series_id: null, type: 'expense', title: 'Doğalgaz Faturası',
      amount: 2650, currency: 'TRY', category: 'Faturalar', subcategory: 'Doğalgaz',
      payment_method: 'card', due_date: ym(0, Math.min(28, now.getDate() + 2)), is_paid: false,
      paid_at: null, recurrence: 'none', installment_index: 1, installment_total: 1, notes: ''
    });
    samples.push({
      id: uuid(), series_id: null, type: 'expense', title: 'Haftalık Market Alışverişi',
      amount: 3400, currency: 'TRY', category: 'Market & Gıda', subcategory: 'Süpermarket',
      payment_method: 'card', due_date: todayISO(), is_paid: true,
      paid_at: new Date().toISOString(), recurrence: 'none', installment_index: 1, installment_total: 1, notes: 'Anlık ödeme'
    });

    saveLocalTransactions(samples);

    const sampleGoals = [
      {
        id: uuid(),
        title: 'Acil Durum & Yedek Fon',
        target_amount: 250000,
        current_amount: 45000,
        monthly_contribution: 15000,
        currency: 'TRY',
        annual_inflation: 32,
        annual_return: 40,
        start_date: ym(-2, 1),
        updated_at: new Date().toISOString()
      }
    ];
    saveLocalGoals(sampleGoals);
    notifyChange();
  }

  function clearLocalData() {
    saveLocalTransactions([]);
    saveLocalGoals([]);
    notifyChange();
  }

  // ==================== SUPABASE BULUT & ORTAK BÜTÇE ====================
  function getSupabaseConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEYS.SUPA) || '{}');
      return {
        url: saved.url || window.ARTIEKSI_CONFIG.SUPABASE_URL || '',
        anonKey: saved.anonKey || window.ARTIEKSI_CONFIG.SUPABASE_ANON_KEY || ''
      };
    } catch (e) {
      return {
        url: window.ARTIEKSI_CONFIG.SUPABASE_URL || '',
        anonKey: window.ARTIEKSI_CONFIG.SUPABASE_ANON_KEY || ''
      };
    }
  }

  function saveSupabaseConfig(url, anonKey) {
    localStorage.setItem(KEYS.SUPA, JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() }));
  }

  async function initSupabase() {
    const cfg = getSupabaseConfig();
    if (!cfg.url || !cfg.anonKey || !window.supabase) {
      cloudState = { connected: false, user: null, group: null, members: [] };
      return cloudState;
    }

    try {
      supabaseClient = window.supabase.createClient(cfg.url, cfg.anonKey);
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (session && session.user) {
        cloudState.user = session.user;
        cloudState.connected = true;
        await loadUserGroupAndSync();
      } else {
        cloudState = { connected: false, user: null, group: null, members: [] };
      }
    } catch (err) {
      console.error('Supabase init error:', err);
      cloudState = { connected: false, user: null, group: null, members: [] };
    }
    notifyChange();
    return cloudState;
  }

  async function signIn(email, password) {
    const cfg = getSupabaseConfig();
    if (!cfg.url || !cfg.anonKey) throw new Error('Önce Supabase URL ve Anon Key bilgilerini kaydedin.');
    if (!supabaseClient) supabaseClient = window.supabase.createClient(cfg.url, cfg.anonKey);
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    cloudState.user = data.user;
    cloudState.connected = true;
    await loadUserGroupAndSync();
    notifyChange();
    return cloudState;
  }

  async function signUp(email, password, displayName) {
    const cfg = getSupabaseConfig();
    if (!cfg.url || !cfg.anonKey) throw new Error('Önce Supabase URL ve Anon Key bilgilerini kaydedin.');
    if (!supabaseClient) supabaseClient = window.supabase.createClient(cfg.url, cfg.anonKey);
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName || email.split('@')[0] } }
    });
    if (error) throw error;
    if (data.session && data.user) {
      cloudState.user = data.user;
      cloudState.connected = true;
      await loadUserGroupAndSync(displayName);
      notifyChange();
    }
    return data;
  }

  async function signOut() {
    if (realtimeChannel && supabaseClient) {
      supabaseClient.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
    if (supabaseClient) await supabaseClient.auth.signOut();
    cloudState = { connected: false, user: null, group: null, members: [] };
    notifyChange();
  }

  function generateInviteCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return code;
  }

  async function loadUserGroupAndSync(preferredName = '') {
    if (!supabaseClient || !cloudState.user) return;
    const { data: memberships } = await supabaseClient
      .from('group_members')
      .select('group_id, role, display_name')
      .eq('user_id', cloudState.user.id);

    let groupId = memberships && memberships.length ? memberships[0].group_id : null;

    if (!groupId) {
      const inviteCode = generateInviteCode();
      const { data: newGroup, error: gErr } = await supabaseClient
        .from('budget_groups')
        .insert({
          name: 'Bütçem',
          invite_code: inviteCode,
          base_currency: window.CurrencyService.getBaseCurrency(),
          created_by: cloudState.user.id
        })
        .select()
        .single();
      if (gErr) throw gErr;
      groupId = newGroup.id;
      await supabaseClient.from('group_members').insert({
        group_id: groupId,
        user_id: cloudState.user.id,
        display_name: preferredName || cloudState.user.user_metadata?.display_name || cloudState.user.email.split('@')[0],
        role: 'owner'
      });
    }

    const { data: groupData } = await supabaseClient.from('budget_groups').select('*').eq('id', groupId).single();
    const { data: membersData } = await supabaseClient.from('group_members').select('*').eq('group_id', groupId);
    cloudState.group = groupData;
    cloudState.members = membersData || [];

    await pullFromCloud();
    subscribeRealtime(groupId);
  }

  async function pullFromCloud() {
    if (!supabaseClient || !cloudState.group) return;
    const gid = cloudState.group.id;
    const [{ data: txs }, { data: goals }, { data: cats }] = await Promise.all([
      supabaseClient.from('transactions').select('*').eq('group_id', gid).order('due_date', { ascending: true }),
      supabaseClient.from('savings_goals').select('*').eq('group_id', gid),
      supabaseClient.from('custom_categories').select('*').eq('group_id', gid)
    ]);

    if (Array.isArray(txs)) {
      saveLocalTransactions(txs.map((t) => ({ ...t, amount: Number(t.amount) })));
    }
    if (Array.isArray(goals)) {
      saveLocalGoals(goals.map((g) => ({
        ...g,
        target_amount: Number(g.target_amount),
        current_amount: Number(g.current_amount),
        monthly_contribution: Number(g.monthly_contribution),
        annual_inflation: Number(g.annual_inflation),
        annual_return: Number(g.annual_return)
      })));
    }
    if (Array.isArray(cats)) {
      saveCustomCategories(cats.map((c) => ({ id: c.id, type: c.type, name: c.name, subs: c.subcategories || [], color: c.color })));
    }
    notifyChange();
  }

  async function uploadLocalToCloud() {
    if (!supabaseClient || !cloudState.group) throw new Error('Önce bulut hesabınıza giriş yapın.');
    const gid = cloudState.group.id;
    const uid = cloudState.user.id;
    const localTxs = getLocalTransactions();
    const localGoals = getLocalGoals();

    if (localTxs.length) {
      const rows = localTxs.map((t) => ({
        id: t.id,
        group_id: gid,
        series_id: t.series_id || null,
        type: t.type,
        title: t.title,
        amount: Number(t.amount),
        currency: t.currency || 'TRY',
        category: t.category,
        subcategory: t.subcategory || '',
        payment_method: t.payment_method || 'card',
        due_date: t.due_date,
        is_paid: Boolean(t.is_paid),
        paid_at: t.paid_at || null,
        recurrence: t.recurrence || 'none',
        installment_index: t.installment_index || 1,
        installment_total: t.installment_total || 1,
        notes: t.notes || '',
        created_by: uid,
        updated_at: t.updated_at || new Date().toISOString()
      }));
      const { error } = await supabaseClient.from('transactions').upsert(rows);
      if (error) throw error;
    }

    if (localGoals.length) {
      const gRows = localGoals.map((g) => ({
        id: g.id,
        group_id: gid,
        title: g.title,
        target_amount: Number(g.target_amount),
        current_amount: Number(g.current_amount || 0),
        monthly_contribution: Number(g.monthly_contribution || 0),
        currency: g.currency || 'TRY',
        annual_inflation: Number(g.annual_inflation ?? 32),
        annual_return: Number(g.annual_return ?? 38),
        start_date: g.start_date || todayISO(),
        created_by: uid,
        updated_at: g.updated_at || new Date().toISOString()
      }));
      const { error } = await supabaseClient.from('savings_goals').upsert(gRows);
      if (error) throw error;
    }
    await pullFromCloud();
  }

  async function joinSharedGroup(inviteCode, displayName) {
    if (!supabaseClient || !cloudState.user) throw new Error('Önce giriş yapın.');
    const { data: newGroupId, error } = await supabaseClient.rpc('join_group_by_code', {
      p_code: inviteCode,
      p_display_name: displayName || cloudState.user.email.split('@')[0]
    });
    if (error) throw error;

    // Eski gruptan farklıysa yeni gruba geç
    const { data: groupData } = await supabaseClient.from('budget_groups').select('*').eq('id', newGroupId).single();
    const { data: membersData } = await supabaseClient.from('group_members').select('*').eq('group_id', newGroupId);
    cloudState.group = groupData;
    cloudState.members = membersData || [];
    await pullFromCloud();
    subscribeRealtime(newGroupId);
    notifyChange();
    return groupData;
  }

  async function renameGroup(newName) {
    if (!supabaseClient || !cloudState.group) return;
    const { error } = await supabaseClient.from('budget_groups').update({ name: newName.trim() }).eq('id', cloudState.group.id);
    if (!error) {
      cloudState.group.name = newName.trim();
      notifyChange();
    }
  }

  function subscribeRealtime(groupId) {
    if (!supabaseClient) return;
    if (realtimeChannel) supabaseClient.removeChannel(realtimeChannel);
    realtimeChannel = supabaseClient
      .channel(`artieksi-group-${groupId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions', filter: `group_id=eq.${groupId}` }, () => {
        pullFromCloud();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'savings_goals', filter: `group_id=eq.${groupId}` }, () => {
        pullFromCloud();
      })
      .subscribe();
  }

  function getCloudState() {
    return cloudState;
  }

  return {
    uuid,
    todayISO,
    addMonthsSafe,
    getSettings,
    saveSettings,
    getLocalTransactions,
    saveLocalTransactions,
    getLocalGoals,
    saveLocalGoals,
    getAllCategories,
    addCustomCategory,
    addTransaction,
    updateTransaction,
    togglePaid,
    deleteTransaction,
    saveGoal,
    deleteGoal,
    loadSampleData,
    clearLocalData,
    getSupabaseConfig,
    saveSupabaseConfig,
    initSupabase,
    signIn,
    signUp,
    signOut,
    pullFromCloud,
    uploadLocalToCloud,
    joinSharedGroup,
    renameGroup,
    getCloudState,
    onChange
  };
})();
