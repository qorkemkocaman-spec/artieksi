// Hibrit Çoklu-Grup Depolama Motoru: Çevrimdışı localStorage + Supabase Bulut & Ortak Bütçe
window.StorageService = (() => {
  const KEYS = {
    GROUPS: 'artieksi_groups_v2',
    ACTIVE_GROUP: 'artieksi_active_group_v2',
    TX: 'artieksi_transactions_v1',
    CARDS: 'artieksi_cards_v2',
    GOALS: 'artieksi_goals_v1',
    CATS: 'artieksi_custom_cats_v1',
    CAT_OVERRIDES: 'artieksi_cat_overrides_v3',
    SAVINGS_HIST: 'artieksi_savings_history_v3',
    SUPA: 'artieksi_supabase_cfg_v1',
    SETTINGS: 'artieksi_settings_v1',
    REMEMBER_ME: 'artieksi_remember_me_v1',
    REMEMBER_EMAIL: 'artieksi_remember_email_v1',
    CACHED_CLOUD: 'artieksi_cached_cloud_v1',
    AUTH_TOKEN_KEY: 'artieksi-auth-session-v1',
    PENDING_SYNC: 'artieksi_pending_sync_v1'
  };

  let supabaseClient = null;
  let realtimeChannel = null;
  let coachRealtimeChannel = null;
  let realtimePullTimer = null;
  let authSubRegistered = false;
  let authSubscription = null;
  let lifecycleRegistered = false;
  let recoveryMode = false;
  let authChecked = false;
  let syncInProgress = false;
  let syncInFlightPromise = null;
  let flushInProgress = false;
  let groupSwitchGen = 0;
  let pullGen = 0;
  let cloudState = {
    connected: false,
    offlineCached: false,
    user: null,
    groups: [],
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

  function generateInviteCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(6);
      window.crypto.getRandomValues(buf);
      for (let i = 0; i < 6; i++) code += chars[buf[i] % chars.length];
      return code;
    }
    for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return code;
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

  const SETTINGS_SYNC_KEYS = [
    'theme', 'accentColor', 'privacyMode', 'periodStartDay',
    'showInstallmentProgress', 'compactLayout', 'excludeCardInAnalytics',
    'analyticsDateMode', 'defaultInflation', 'baseCurrency', 'closedPeriods', 'updatedAt'
  ];

  function getDefaultSettings() {
    return {
      theme: 'system',
      accentColor: '#059669',
      privacyMode: false,
      periodStartDay: 1,
      showInstallmentProgress: true,
      compactLayout: false,
      excludeCardInAnalytics: false,
      analyticsDateMode: 'spend',
      defaultInflation: window.ARTIEKSI_CONFIG.DEFAULT_ANNUAL_INFLATION || 32,
      closedPeriods: {},
      updatedAt: null
    };
  }

  function getSettings() {
    const defaults = getDefaultSettings();
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem(KEYS.SETTINGS) || '{}') };
    } catch (e) {
      return defaults;
    }
  }

  function hasCustomizedSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEYS.SETTINGS) || 'null');
      if (!raw || typeof raw !== 'object') return false;
      if (raw.updatedAt) return true;
      const defs = getDefaultSettings();
      return Object.keys(defs).some((k) => {
        if (k === 'updatedAt') return false;
        if (k === 'closedPeriods') return raw.closedPeriods && typeof raw.closedPeriods === 'object' && Object.keys(raw.closedPeriods).length > 0;
        return raw[k] !== undefined && raw[k] !== defs[k];
      });
    } catch (e) {
      return false;
    }
  }

  function buildCompactCloudSettings() {
    const s = getSettings();
    const out = {};
    SETTINGS_SYNC_KEYS.forEach((k) => {
      if (s[k] !== undefined && s[k] !== null) out[k] = s[k];
    });
    if (window.CurrencyService && typeof window.CurrencyService.getBaseCurrency === 'function') {
      out.baseCurrency = window.CurrencyService.getBaseCurrency();
    }
    if (!out.updatedAt) out.updatedAt = new Date().toISOString();
    return out;
  }

  let settingsCloudPushTimer = null;
  function scheduleSettingsCloudPush() {
    if (!supabaseClient || !cloudState.connected) return;
    if (settingsCloudPushTimer) clearTimeout(settingsCloudPushTimer);
    settingsCloudPushTimer = setTimeout(() => {
      settingsCloudPushTimer = null;
      pushUserSettingsToCloud();
    }, 280);
  }

  async function pushUserSettingsToCloud() {
    if (!supabaseClient || !cloudState.connected || !cloudState.user) return { ok: false };
    const compact = buildCompactCloudSettings();

    // 1) Auth user_metadata (tüm cihazlarda oturum açıldığı anda hazır)
    try {
      const { data } = await supabaseClient.auth.updateUser({
        data: { artieksi_settings: compact }
      });
      if (data && data.user) cloudState.user = data.user;
    } catch (e) {
      console.warn('Auth settings sync warning:', e);
    }

    // 2) group_extensions tablosu (canlı eşitleme + işyeri kuralları & kategori düzenlemeleri)
    if (cloudState.group && window.ExtensionsService) {
      const gid = cloudState.group.id;
      if (typeof window.ExtensionsService.touchGroup === 'function') {
        window.ExtensionsService.touchGroup(gid, compact.updatedAt);
      }
      await pushExtensionsToCloud(gid, null, false);
    }
    return { ok: true };
  }

  function applyCloudSettings(cloudSettings, fallbackUpdatedAt = null) {
    if (!cloudSettings || typeof cloudSettings !== 'object') return false;
    const local = getSettings();
    const localMs = local.updatedAt ? new Date(local.updatedAt).getTime() : 0;
    const cloudIso = cloudSettings.updatedAt || fallbackUpdatedAt || null;
    const cloudMs = cloudIso ? new Date(cloudIso).getTime() : 0;

    if (!local.updatedAt || cloudMs >= localMs || !hasCustomizedSettings()) {
      const merged = { ...local };
      SETTINGS_SYNC_KEYS.forEach((k) => {
        if (k === 'baseCurrency') return;
        if (cloudSettings[k] !== undefined && cloudSettings[k] !== null) {
          merged[k] = cloudSettings[k];
        }
      });
      if (cloudIso) merged.updatedAt = cloudIso;
      localStorage.setItem(KEYS.SETTINGS, JSON.stringify(merged));
      if (cloudSettings.baseCurrency && window.CurrencyService && typeof window.CurrencyService.setBaseCurrency === 'function') {
        window.CurrencyService.setBaseCurrency(cloudSettings.baseCurrency);
      }
      return true;
    }
    return false;
  }

  function hydrateSettingsFromAuthUser(user) {
    if (!user || !user.user_metadata) return false;
    const cs = user.user_metadata.artieksi_settings;
    if (cs && typeof cs === 'object') {
      return applyCloudSettings(cs, cs.updatedAt || user.updated_at);
    }
    return false;
  }

  function saveSettings(partial, { silent = false } = {}) {
    const next = {
      ...getSettings(),
      ...partial,
      updatedAt: (partial && partial.updatedAt) || new Date().toISOString()
    };
    try { localStorage.setItem(KEYS.SETTINGS, JSON.stringify(next)); } catch (e) {}
    if (!silent) {
      scheduleSettingsCloudPush();
    }
    return next;
  }

  function getClosedPeriods(groupId = null) {
    const gid = groupId || getActiveGroupId();
    const map = getSettings().closedPeriods;
    if (!map || typeof map !== 'object') return [];
    const arr = map[gid];
    return Array.isArray(arr) ? arr : [];
  }

  function isPeriodClosed(ym, groupId = null) {
    if (!ym || ym === 'ALL') return false;
    return getClosedPeriods(groupId).includes(ym);
  }

  function markPeriodClosed(ym, closed = true, groupId = null) {
    if (!ym || ym === 'ALL') return;
    const gid = groupId || getActiveGroupId();
    const curMap = getSettings().closedPeriods;
    const nextMap = (curMap && typeof curMap === 'object' && !Array.isArray(curMap)) ? { ...curMap } : {};
    const curArr = Array.isArray(nextMap[gid]) ? [...nextMap[gid]] : [];
    let nextArr;
    if (closed) {
      nextArr = curArr.includes(ym) ? curArr : [...curArr, ym].sort().slice(-36);
    } else {
      nextArr = curArr.filter((x) => x !== ym);
    }
    if (nextArr.length) nextMap[gid] = nextArr;
    else delete nextMap[gid];
    saveSettings({ closedPeriods: nextMap });
  }

  async function updateGroupBaseCurrency(code) {
    if (!code) return;
    if (window.CurrencyService) window.CurrencyService.setBaseCurrency(code);
    const gid = getActiveGroupId();
    const { groups } = ensureLocalGroups();
    const lIdx = groups.findIndex((g) => g.id === gid);
    if (lIdx >= 0) {
      groups[lIdx] = { ...groups[lIdx], base_currency: code };
      localStorage.setItem(KEYS.GROUPS, JSON.stringify(groups));
    }
    if (cloudState.connected && cloudState.group && supabaseClient) {
      cloudState.group = { ...cloudState.group, base_currency: code };
      cloudState.groups = cloudState.groups.map((g) => (g.id === cloudState.group.id ? { ...g, base_currency: code } : g));
      saveCachedCloudSnapshot();
      try {
        await supabaseClient.from('budget_groups').update({ base_currency: code }).eq('id', cloudState.group.id);
      } catch (e) {}
    }
    saveSettings({ baseCurrency: code });
  }

  // ==================== ÇOKLU GRUP YÖNETİMİ ====================
  function ensureLocalGroups() {
    let groups = [];
    try { groups = JSON.parse(localStorage.getItem(KEYS.GROUPS) || '[]'); } catch (e) { groups = []; }
    if (!Array.isArray(groups) || !groups.length) {
      groups = [{
        id: uuid(),
        name: 'Kişisel Bütçem',
        base_currency: window.CurrencyService.getBaseCurrency(),
        invite_code: null,
        is_cloud: false
      }];
      localStorage.setItem(KEYS.GROUPS, JSON.stringify(groups));
    }
    let activeId = localStorage.getItem(KEYS.ACTIVE_GROUP);
    if (!activeId || !groups.some((g) => g.id === activeId)) {
      activeId = groups[0].id;
      localStorage.setItem(KEYS.ACTIVE_GROUP, activeId);
    }
    return { groups, activeId };
  }

  function getGroups() {
    if (cloudState.connected && cloudState.groups.length) return cloudState.groups;
    return ensureLocalGroups().groups;
  }

  function getActiveGroup() {
    if (cloudState.connected && cloudState.group) return cloudState.group;
    const { groups, activeId } = ensureLocalGroups();
    return groups.find((g) => g.id === activeId) || groups[0];
  }

  function getActiveGroupId() {
    return getActiveGroup().id;
  }

  async function setActiveGroup(groupId) {
    const switchToken = ++groupSwitchGen;
    if (cloudState.connected) {
      const target = cloudState.groups.find((g) => g.id === groupId);
      if (!target) return;
      cloudState.group = target;
      localStorage.setItem(KEYS.ACTIVE_GROUP, groupId);
      if (target.base_currency) window.CurrencyService.setBaseCurrency(target.base_currency);
      await refreshGroupMembers(groupId);
      if (switchToken !== groupSwitchGen || !cloudState.connected) return;
      await pullFromCloud();
      if (switchToken !== groupSwitchGen || !cloudState.connected) return;
      subscribeRealtime(groupId);
      notifyChange();
      return;
    }

    const { groups } = ensureLocalGroups();
    const target = groups.find((g) => g.id === groupId);
    if (!target) return;
    localStorage.setItem(KEYS.ACTIVE_GROUP, groupId);
    if (target.base_currency) window.CurrencyService.setBaseCurrency(target.base_currency);
    notifyChange();
  }

  async function createGroup(name, baseCurrency = 'TRY') {
    const clean = (name || '').trim() || 'Yeni Bütçe';
    if (cloudState.connected && cloudState.user && supabaseClient) {
      const inviteCode = generateInviteCode();
      const { data: newGroup, error } = await supabaseClient
        .from('budget_groups')
        .insert({
          name: clean,
          invite_code: inviteCode,
          base_currency: baseCurrency,
          created_by: cloudState.user.id
        })
        .select()
        .single();
      if (error) throw error;

      const { error: memErr } = await supabaseClient.from('group_members').insert({
        group_id: newGroup.id,
        user_id: cloudState.user.id,
        display_name: cloudState.user.user_metadata?.display_name || cloudState.user.email.split('@')[0],
        role: 'owner'
      });
      if (memErr) throw memErr;

      cloudState.groups.push({ ...newGroup, is_cloud: true });
      await setActiveGroup(newGroup.id);
      return newGroup;
    }

    const { groups } = ensureLocalGroups();
    const grp = { id: uuid(), name: clean, base_currency: baseCurrency, invite_code: null, is_cloud: false };
    groups.push(grp);
    localStorage.setItem(KEYS.GROUPS, JSON.stringify(groups));
    await setActiveGroup(grp.id);
    return grp;
  }

  async function renameGroup(groupId, newName) {
    const clean = (newName || '').trim();
    if (!clean) return;
    if (cloudState.connected && supabaseClient) {
      const { error } = await supabaseClient.from('budget_groups').update({ name: clean }).eq('id', groupId);
      if (error) throw error;
      const found = cloudState.groups.find((g) => g.id === groupId);
      if (found) found.name = clean;
      if (cloudState.group && cloudState.group.id === groupId) cloudState.group.name = clean;
      notifyChange();
      return;
    }
    const { groups } = ensureLocalGroups();
    const found = groups.find((g) => g.id === groupId);
    if (found) {
      found.name = clean;
      localStorage.setItem(KEYS.GROUPS, JSON.stringify(groups));
      notifyChange();
    }
  }

  // ==================== RAW LOCAL ARRAYS (GROUP-SCOPED) ====================
  function getAllRaw(key) {
    try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { return []; }
  }
  function saveAllRaw(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { console.warn('localStorage write warning:', e); }
  }

  // ==================== ÇEVRİMDIŞI YAZMA KUYRUĞU (OUTBOX) ====================
  function getPendingSyncQueue() {
    try {
      const arr = JSON.parse(localStorage.getItem(KEYS.PENDING_SYNC) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function savePendingSyncQueue(list) {
    try { localStorage.setItem(KEYS.PENDING_SYNC, JSON.stringify(Array.isArray(list) ? list : [])); } catch (e) {}
  }

  function makeQueueId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function isPermanentSyncError(err) {
    if (!err) return false;
    const status = Number(err.status || err.statusCode || 0);
    const code = String(err.code || '');
    if (status === 400 || status === 404 || status === 409 || status === 422) return true;
    if (/^22|^23|PGRST204|PGRST100|PGRST102/.test(code)) return true;
    return false;
  }

  function enqueuePendingSync(entry) {
    const q = getPendingSyncQueue().map((item) => (item && item._qid ? item : { ...item, _qid: makeQueueId() }));
    const nextEntry = { ...entry, _qid: makeQueueId(), ts: Date.now() };
    if (nextEntry.op === 'upsert' && Array.isArray(nextEntry.rows) && nextEntry.rows.length) {
      const incomingById = new Map(nextEntry.rows.filter((r) => r && r.id).map((r) => [r.id, r]));
      const deduped = [];
      for (const item of q) {
        if (item.op === 'upsert' && item.table === nextEntry.table && item.groupId === nextEntry.groupId && Array.isArray(item.rows)) {
          const keptRows = item.rows.filter((r) => !r || !r.id || !incomingById.has(r.id));
          if (keptRows.length) deduped.push({ ...item, rows: keptRows });
        } else {
          deduped.push(item);
        }
      }
      deduped.push(nextEntry);
      savePendingSyncQueue(deduped.slice(-300));
      return;
    }
    q.push(nextEntry);
    savePendingSyncQueue(q.slice(-300));
  }

  function hasPendingSync(groupId = null) {
    const q = getPendingSyncQueue();
    if (!groupId) return q.length > 0;
    return q.some((e) => !e.groupId || e.groupId === groupId);
  }

  async function cloudUpsertChunked(table, rows, groupId = null) {
    if (!Array.isArray(rows) || !rows.length) return { ok: true };
    if (!cloudState.connected || !cloudState.group) return { ok: true, localOnly: true };
    const gid = groupId || cloudState.group.id;
    if (!supabaseClient || navigator.onLine === false) {
      enqueuePendingSync({ op: 'upsert', table, groupId: gid, rows });
      return { ok: false, queued: true };
    }
    try {
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        const { error } = await supabaseClient.from(table).upsert(chunk);
        if (error) throw error;
      }
      return { ok: true };
    } catch (err) {
      if (isPermanentSyncError(err)) {
        console.warn(`Supabase ${table} permanent error (not queued):`, err);
        return { ok: false, permanent: true, error: err };
      }
      console.warn(`Supabase ${table} upsert queued for retry:`, err);
      enqueuePendingSync({ op: 'upsert', table, groupId: gid, rows });
      return { ok: false, queued: true, error: err };
    }
  }

  async function cloudDeleteIdsChunked(table, ids, groupId = null) {
    if (!Array.isArray(ids) || !ids.length) return { ok: true };
    if (!cloudState.connected || !cloudState.group) return { ok: true, localOnly: true };
    const gid = groupId || cloudState.group.id;
    if (!supabaseClient || navigator.onLine === false) {
      enqueuePendingSync({ op: 'delete', table, groupId: gid, ids });
      return { ok: false, queued: true };
    }
    try {
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200);
        const { error } = await supabaseClient.from(table).delete().in('id', chunk);
        if (error) throw error;
      }
      return { ok: true };
    } catch (err) {
      if (isPermanentSyncError(err)) {
        console.warn(`Supabase ${table} delete permanent error (not queued):`, err);
        return { ok: false, permanent: true, error: err };
      }
      console.warn(`Supabase ${table} delete queued for retry:`, err);
      enqueuePendingSync({ op: 'delete', table, groupId: gid, ids });
      return { ok: false, queued: true, error: err };
    }
  }

  async function flushPendingSync(targetGroupId = null) {
    if (flushInProgress) return { ok: false, flushed: 0, busy: true };
    const rawQueue = getPendingSyncQueue();
    if (!rawQueue.length) return { ok: true, flushed: 0 };
    if (!supabaseClient || !cloudState.connected || navigator.onLine === false) {
      return { ok: false, flushed: 0 };
    }
    flushInProgress = true;
    const queue = rawQueue.map((item) => (item && item._qid ? item : { ...item, _qid: makeQueueId() }));
    savePendingSyncQueue(queue);
    const doneQids = new Set();
    let flushed = 0;
    let failed = false;
    try {
      for (const item of queue) {
        if (targetGroupId && item.groupId && item.groupId !== targetGroupId) continue;
        if (failed) break;
        try {
          if (item.op === 'upsert' && Array.isArray(item.rows) && item.rows.length) {
            for (let i = 0; i < item.rows.length; i += 200) {
              const { error } = await supabaseClient.from(item.table).upsert(item.rows.slice(i, i + 200));
              if (error) throw error;
            }
          } else if (item.op === 'delete' && Array.isArray(item.ids) && item.ids.length) {
            for (let i = 0; i < item.ids.length; i += 200) {
              const { error } = await supabaseClient.from(item.table).delete().in('id', item.ids.slice(i, i + 200));
              if (error) throw error;
            }
          } else if (item.op === 'delete_group' && item.groupId) {
            const { error } = await supabaseClient.from(item.table).delete().eq('group_id', item.groupId);
            if (error) throw error;
          }
          doneQids.add(item._qid);
          flushed++;
        } catch (err) {
          if (isPermanentSyncError(err)) {
            console.warn('Dropping permanently rejected sync item:', item.table, err);
            doneQids.add(item._qid);
          } else {
            console.warn('Pending sync flush deferred:', err);
            failed = true;
          }
        }
      }
      if (doneQids.size > 0) {
        const liveQueue = getPendingSyncQueue();
        savePendingSyncQueue(liveQueue.filter((it) => !it._qid || !doneQids.has(it._qid)));
      }
    } finally {
      flushInProgress = false;
    }
    return { ok: !failed, flushed };
  }

  function reverseTxOverdraftEffects(tx) {
    if (!tx || !window.TxMeta || !window.ExtensionsService) return;
    const meta = window.TxMeta.parse(tx);
    if (meta.overdraftOffsets && meta.overdraftOffsets.length > 0 && typeof window.ExtensionsService.reverseOverdraftOffsets === 'function') {
      window.ExtensionsService.reverseOverdraftOffsets(meta.overdraftOffsets, tx.group_id);
    }
    if (meta.overdraftDraw && meta.overdraftDraw.assetId && Number(meta.overdraftDraw.amount) > 0 && typeof window.ExtensionsService.adjustOverdraftBalance === 'function') {
      window.ExtensionsService.adjustOverdraftBalance(meta.overdraftDraw.assetId, -Number(meta.overdraftDraw.amount), tx.group_id);
    }
  }

  function migrateMissingGroupIds(key) {
    const list = getAllRaw(key);
    const activeId = getActiveGroupId();
    let changed = false;
    const fixed = list.map((item) => {
      if (!item.group_id) {
        changed = true;
        return { ...item, group_id: activeId };
      }
      return item;
    });
    if (changed) saveAllRaw(key, fixed);
    return fixed;
  }

  function getLocalTransactions(allGroups = false) {
    const all = migrateMissingGroupIds(KEYS.TX);
    if (allGroups) return all;
    const gid = getActiveGroupId();
    return all.filter((t) => t.group_id === gid);
  }

  function replaceGroupTransactions(gid, groupRows) {
    const others = migrateMissingGroupIds(KEYS.TX).filter((t) => t.group_id !== gid);
    saveAllRaw(KEYS.TX, [...others, ...groupRows.map((r) => ({ ...r, group_id: gid }))]);
  }

  function getLocalCards(allGroups = false) {
    const all = migrateMissingGroupIds(KEYS.CARDS);
    if (allGroups) return all;
    const gid = getActiveGroupId();
    return all.filter((c) => c.group_id === gid);
  }

  function replaceGroupCards(gid, groupRows) {
    const others = migrateMissingGroupIds(KEYS.CARDS).filter((c) => c.group_id !== gid);
    saveAllRaw(KEYS.CARDS, [...others, ...groupRows.map((r) => ({ ...r, group_id: gid }))]);
  }

  function getLocalGoals(allGroups = false) {
    const all = migrateMissingGroupIds(KEYS.GOALS);
    if (allGroups) return all;
    const gid = getActiveGroupId();
    return all.filter((g) => g.group_id === gid);
  }

  function replaceGroupGoals(gid, groupRows) {
    const others = migrateMissingGroupIds(KEYS.GOALS).filter((g) => g.group_id !== gid);
    saveAllRaw(KEYS.GOALS, [...others, ...groupRows.map((r) => ({ ...r, group_id: gid }))]);
  }

  function getCustomCategories() {
    const all = migrateMissingGroupIds(KEYS.CATS);
    const gid = getActiveGroupId();
    return all.filter((c) => c.group_id === gid);
  }

  function replaceGroupCategories(gid, groupRows) {
    const others = migrateMissingGroupIds(KEYS.CATS).filter((c) => c.group_id !== gid);
    saveAllRaw(KEYS.CATS, [...others, ...groupRows.map((r) => ({ ...r, group_id: gid }))]);
  }

  function getCategoryOverrides() {
    try { return JSON.parse(localStorage.getItem(KEYS.CAT_OVERRIDES) || '{}'); } catch (e) { return {}; }
  }
  function saveCategoryOverrides(obj, silent = false) {
    try { localStorage.setItem(KEYS.CAT_OVERRIDES, JSON.stringify(obj || {})); } catch (e) {}
    if (!silent && cloudState.connected && cloudState.group && window.ExtensionsService) {
      if (typeof window.ExtensionsService.touchGroup === 'function') window.ExtensionsService.touchGroup(cloudState.group.id);
      pushExtensionsToCloud(cloudState.group.id, null, false);
    }
  }
  function applyCloudCategoryOverrides(obj) {
    if (obj && typeof obj === 'object') {
      try { localStorage.setItem(KEYS.CAT_OVERRIDES, JSON.stringify(obj)); } catch (e) {}
    }
  }

  function getAllCategories(type) {
    const ov = getCategoryOverrides();
    const defaults = (window.DEFAULT_CATEGORIES[type] || [])
      .map((c) => {
        const key = `${type}::${c.name}`;
        const mod = ov[key];
        if (mod && mod.hidden) return null;
        return {
          id: key,
          originalName: c.name,
          name: (mod && mod.name) || c.name,
          color: (mod && mod.color) || c.color,
          subs: (mod && Array.isArray(mod.subs)) ? mod.subs : (c.subs || []),
          isCustom: false
        };
      })
      .filter(Boolean);

    const customs = getCustomCategories()
      .filter((c) => c.type === type)
      .map((c) => ({ ...c, originalName: c.name, isCustom: true }));

    return [...defaults, ...customs];
  }

  async function addCustomCategory(type, name, subs = [], color = '#10b981') {
    const cleanName = name.trim();
    if (!cleanName) return;
    const gid = getActiveGroupId();
    const item = { id: uuid(), group_id: gid, type, name: cleanName, subs, color };
    const all = migrateMissingGroupIds(KEYS.CATS);
    all.push(item);
    saveAllRaw(KEYS.CATS, all);
    if (cloudState.connected && cloudState.group) {
      await cloudUpsertChunked('custom_categories', [{
        id: item.id,
        group_id: gid,
        type: item.type,
        name: item.name,
        subcategories: item.subs,
        color: item.color
      }], gid);
    }
    notifyChange();
  }

  async function updateCategory(type, catId, isCustom, updates) {
    const cleanName = (updates.name || '').trim();
    if (!cleanName) return;
    const subs = Array.isArray(updates.subs) ? updates.subs : [];
    const color = updates.color || '#10b981';
    let oldName = '';

    if (isCustom) {
      const all = migrateMissingGroupIds(KEYS.CATS);
      const idx = all.findIndex((c) => c.id === catId);
      if (idx >= 0) {
        oldName = all[idx].name;
        all[idx] = { ...all[idx], name: cleanName, subs, color };
        saveAllRaw(KEYS.CATS, all);
        if (cloudState.connected && cloudState.group) {
          await cloudUpsertChunked('custom_categories', [{
            id: all[idx].id,
            group_id: all[idx].group_id,
            type: all[idx].type,
            name: cleanName,
            subcategories: subs,
            color
          }], all[idx].group_id);
        }
      }
    } else {
      const ov = getCategoryOverrides();
      const existing = getAllCategories(type).find((c) => c.id === catId);
      oldName = existing ? existing.name : '';
      ov[catId] = { name: cleanName, subs, color, hidden: false };
      saveCategoryOverrides(ov);
    }

    // Kategori adı değiştiyse mevcut işlemlerdeki, ekstre alt kalemlerindeki, limitlerdeki ve işyeri kurallarındaki kategori adını da güncelle
    if (oldName && oldName !== cleanName) {
      const gid = getActiveGroupId();
      const allTx = migrateMissingGroupIds(KEYS.TX);
      const changedRows = [];
      const nowIso = new Date().toISOString();
      for (let i = 0; i < allTx.length; i++) {
        if (allTx[i].group_id !== gid) continue;
        let rowChanged = false;
        let nextCategory = allTx[i].category;
        let nextNotes = allTx[i].notes || '';

        if (allTx[i].type === type && allTx[i].category === oldName) {
          nextCategory = cleanName;
          rowChanged = true;
        }
        if (window.TxMeta && nextNotes.includes('[EkstreDetay:')) {
          const meta = window.TxMeta.parse(allTx[i]);
          if (meta.hasStatementDetails) {
            let itemsChanged = false;
            const nextItems = meta.statementItems.map((it) => {
              if (it.type === type && it.category === oldName) {
                itemsChanged = true;
                return { ...it, category: cleanName };
              }
              return it;
            });
            if (itemsChanged) {
              nextNotes = window.TxMeta.compose({
                cleanNotes: meta.cleanNotes,
                tags: meta.tags,
                isPendingAmount: meta.isPendingAmount,
                paidAmount: meta.paidAmount,
                partialLogs: meta.partialLogs,
                statementItems: nextItems,
                periodShift: meta.periodShift,
                overdraftOffsets: meta.overdraftOffsets,
                overdraftDraw: meta.overdraftDraw
              });
              rowChanged = true;
            }
          }
        }
        if (rowChanged) {
          allTx[i] = { ...allTx[i], category: nextCategory, notes: nextNotes, updated_at: nowIso };
          changedRows.push(allTx[i]);
        }
      }
      if (changedRows.length) {
        saveAllRaw(KEYS.TX, allTx);
        if (cloudState.connected && cloudState.group) {
          const uid = cloudState.user ? cloudState.user.id : null;
          await cloudUpsertChunked('transactions', changedRows.map((r) => ({ ...r, created_by: r.created_by || uid })), gid);
        }
      }
      if (window.ExtensionsService && typeof window.ExtensionsService.renameCategoryReferences === 'function') {
        window.ExtensionsService.renameCategoryReferences(oldName, cleanName, type, gid);
      }
    }
    notifyChange();
  }

  async function deleteCategory(type, catId, isCustom) {
    if (isCustom) {
      const all = migrateMissingGroupIds(KEYS.CATS);
      const target = all.find((c) => c.id === catId);
      const remaining = all.filter((c) => c.id !== catId);
      saveAllRaw(KEYS.CATS, remaining);
      if (cloudState.connected && cloudState.group) {
        await cloudDeleteIdsChunked('custom_categories', [catId], target?.group_id || cloudState.group.id);
      }
    } else {
      const ov = getCategoryOverrides();
      ov[catId] = { ...(ov[catId] || {}), hidden: true };
      saveCategoryOverrides(ov);
    }
    notifyChange();
  }

  function resetDefaultCategories() {
    saveCategoryOverrides({});
    notifyChange();
  }

  // ==================== BİRİKİM HESAPLAMA GEÇMİŞİ ====================
  function getSavingsHistory() {
    try { return JSON.parse(localStorage.getItem(KEYS.SAVINGS_HIST) || '[]'); } catch (e) { return []; }
  }

  function applyCloudSavingsHistory(list) {
    if (Array.isArray(list)) {
      try { localStorage.setItem(KEYS.SAVINGS_HIST, JSON.stringify(list.slice(0, 15))); } catch (e) {}
    }
  }

  function addSavingsHistory(entry) {
    const list = getSavingsHistory();
    list.unshift({
      id: uuid(),
      savedAt: new Date().toISOString(),
      ...entry
    });
    try { localStorage.setItem(KEYS.SAVINGS_HIST, JSON.stringify(list.slice(0, 15))); } catch (e) {}
    if (cloudState.connected && cloudState.group && window.ExtensionsService) {
      if (typeof window.ExtensionsService.touchGroup === 'function') window.ExtensionsService.touchGroup(cloudState.group.id);
      pushExtensionsToCloud(cloudState.group.id, null, false);
    }
    notifyChange();
  }

  function deleteSavingsHistory(id) {
    const list = getSavingsHistory().filter((x) => x.id !== id);
    try { localStorage.setItem(KEYS.SAVINGS_HIST, JSON.stringify(list)); } catch (e) {}
    if (cloudState.connected && cloudState.group && window.ExtensionsService) {
      if (typeof window.ExtensionsService.touchGroup === 'function') window.ExtensionsService.touchGroup(cloudState.group.id);
      pushExtensionsToCloud(cloudState.group.id, null, false);
    }
    notifyChange();
  }

  function onChange(cb) { onChangeCallbacks.push(cb); }
  function notifyChange() { onChangeCallbacks.forEach((cb) => { try { cb(); } catch (e) {} }); }

  // ==================== CREDIT CARDS CRUD ====================
  async function saveCard(card) {
    const gid = getActiveGroupId();
    const all = migrateMissingGroupIds(KEYS.CARDS);
    const existing = card.id ? all.find((c) => c.id === card.id) : null;
    const record = {
      id: card.id || uuid(),
      group_id: gid,
      name: card.name.trim(),
      last4: (card.last4 || '').replace(/\D/g, '').slice(-4),
      credit_limit: Number(card.credit_limit || 0),
      currency: card.currency || window.CurrencyService.getBaseCurrency(),
      cutoff_day: Math.min(31, Math.max(1, parseInt(card.cutoff_day || 15, 10))),
      due_day: Math.min(31, Math.max(1, parseInt(card.due_day || 25, 10))),
      color: card.color || '#0f172a',
      updated_at: new Date().toISOString()
    };

    const idx = all.findIndex((c) => c.id === record.id);
    if (idx >= 0) all[idx] = { ...record, created_by: existing?.created_by || undefined };
    else all.push(record);
    saveAllRaw(KEYS.CARDS, all);

    if (cloudState.connected && cloudState.group) {
      await cloudUpsertChunked('credit_cards', [{
        ...record,
        created_by: existing?.created_by || (cloudState.user ? cloudState.user.id : null)
      }], gid);
    }
    notifyChange();
    return record;
  }

  async function deleteCard(cardId) {
    const allCards = migrateMissingGroupIds(KEYS.CARDS);
    const targetCard = allCards.find((c) => c.id === cardId);
    const gid = targetCard?.group_id || getActiveGroupId();
    const remaining = allCards.filter((c) => c.id !== cardId);
    saveAllRaw(KEYS.CARDS, remaining);
    // Kartla bağlı kayıtlardaki card_id referansını temizle
    const txs = migrateMissingGroupIds(KEYS.TX).map((t) => (t.card_id === cardId ? { ...t, card_id: null } : t));
    saveAllRaw(KEYS.TX, txs);

    if (cloudState.connected && cloudState.group) {
      await cloudDeleteIdsChunked('credit_cards', [cardId], gid);
    }
    notifyChange();
  }

  async function markCardCyclePaid(cardId, upToDate) {
    const gid = getActiveGroupId();
    const all = migrateMissingGroupIds(KEYS.TX);
    const nowIso = new Date().toISOString();
    const updated = [];

    for (let i = 0; i < all.length; i++) {
      const t = all[i];
      if (t.group_id === gid && t.card_id === cardId && t.type === 'expense' && !t.is_paid && t.due_date <= upToDate) {
        let nextNotes = t.notes || '';
        if (window.TxMeta) {
          const meta = window.TxMeta.parse(t);
          if (meta.paidAmount > 0 || meta.partialLogs.length > 0) {
            nextNotes = window.TxMeta.compose({
              cleanNotes: meta.cleanNotes,
              tags: meta.tags,
              isPendingAmount: meta.isPendingAmount,
              paidAmount: 0,
              partialLogs: [],
              statementItems: meta.statementItems,
              periodShift: meta.periodShift,
              overdraftOffsets: meta.overdraftOffsets,
              overdraftDraw: meta.overdraftDraw
            });
          }
        }
        all[i] = { ...t, is_paid: true, notes: nextNotes, paid_at: nowIso, updated_at: nowIso };
        updated.push(all[i]);
      }
    }
    if (!updated.length) return 0;
    saveAllRaw(KEYS.TX, all);

    if (cloudState.connected && cloudState.group) {
      const uid = cloudState.user ? cloudState.user.id : null;
      await cloudUpsertChunked('transactions', updated.map((r) => ({ ...r, created_by: r.created_by || uid })), gid);
    }
    notifyChange();
    return updated.length;
  }

  // ==================== TRANSACTIONS CRUD ====================
  function getSeriesTransactions(seriesId) {
    if (!seriesId) return [];
    return getLocalTransactions()
      .filter((t) => t.series_id === seriesId)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
  }

  async function addTransaction(payload) {
    const gid = getActiveGroupId();
    const count = Math.min(120, Math.max(1, parseInt(payload.installment_total || payload.repeat_count || 1, 10) || 1));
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
      const isFuturePending = i > 0 && Boolean(payload.pendingFutureOnly);
      const rawPayloadAmt = Number(payload.amount);
      let rowAmount = isFuturePending ? 0 : (Number.isFinite(rawPayloadAmt) ? Math.max(0, Number(rawPayloadAmt.toFixed(2))) : 0);
      let rowNotes = payload.notes || '';
      if (i > 0 && window.TxMeta) {
        const pm = window.TxMeta.parse(rowNotes);
        rowNotes = window.TxMeta.compose({
          cleanNotes: pm.cleanNotes,
          tags: pm.tags,
          isPendingAmount: isFuturePending ? true : pm.isPendingAmount,
          paidAmount: 0,
          partialLogs: [],
          statementItems: [],
          periodShift: pm.periodShift,
          overdraftOffsets: [],
          overdraftDraw: null
        });
      }
      records.push({
        id: uuid(),
        group_id: gid,
        series_id: seriesId,
        card_id: payload.card_id || null,
        type: payload.type || 'expense',
        title: payload.title.trim(),
        amount: rowAmount,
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
        notes: rowNotes,
        updated_at: new Date().toISOString()
      });
    }

    const all = migrateMissingGroupIds(KEYS.TX);
    all.push(...records);
    saveAllRaw(KEYS.TX, all);

    if (cloudState.connected && cloudState.group) {
      const cloudRows = records.map((r) => ({
        ...r,
        created_by: cloudState.user ? cloudState.user.id : null
      }));
      await cloudUpsertChunked('transactions', cloudRows, gid);
    }

    notifyChange();
    return records;
  }

  async function updateTransaction(id, updates, scope = 'single') {
    const all = migrateMissingGroupIds(KEYS.TX);
    const target = all.find((t) => t.id === id);
    if (!target) return;

    const updatedRows = [];
    const nowIso = new Date().toISOString();

    for (let i = 0; i < all.length; i++) {
      const item = all[i];
      const matchSingle = item.id === id;
      const matchFuture = scope === 'future' && target.series_id && item.group_id === target.group_id && item.series_id === target.series_id && item.due_date >= target.due_date;

      if (matchSingle || matchFuture) {
        const nextMethod = updates.payment_method !== undefined ? updates.payment_method : item.payment_method;
        const nextCardId = updates.card_id !== undefined ? (updates.card_id || null) : item.card_id;
        const itemMeta = window.TxMeta ? window.TxMeta.parse(item) : null;
        let resolvedNotes = item.notes;
        if (updates.notes !== undefined) {
          if (matchSingle || !window.TxMeta) {
            resolvedNotes = updates.notes;
          } else {
            // Seri güncellemesinde gelecek kayıtların kendi kısmi ödeme / tutar bekleniyor / ekstre detaylarını / ek hesap çekimini koru
            const srcMeta = window.TxMeta.parse(updates.notes);
            resolvedNotes = window.TxMeta.compose({
              cleanNotes: srcMeta.cleanNotes,
              tags: srcMeta.tags,
              isPendingAmount: itemMeta.isPendingAmount,
              paidAmount: itemMeta.paidAmount,
              partialLogs: itemMeta.partialLogs,
              statementItems: itemMeta.statementItems,
              periodShift: srcMeta.periodShift,
              overdraftOffsets: itemMeta.overdraftOffsets,
              overdraftDraw: itemMeta.overdraftDraw
            });
          }
        }
        const skipFutureAmountOverwrite = !matchSingle && itemMeta && (itemMeta.isPendingAmount || item.is_paid);

        all[i] = {
          ...item,
          type: matchSingle && updates.type !== undefined ? updates.type : item.type,
          title: updates.title !== undefined ? updates.title : item.title,
          amount: (updates.amount !== undefined && !skipFutureAmountOverwrite) ? Math.max(0, Number(updates.amount) || 0) : item.amount,
          currency: updates.currency !== undefined ? updates.currency : item.currency,
          category: updates.category !== undefined ? updates.category : item.category,
          subcategory: updates.subcategory !== undefined ? updates.subcategory : item.subcategory,
          payment_method: nextMethod,
          card_id: nextCardId,
          notes: resolvedNotes,
          due_date: matchSingle && updates.due_date ? updates.due_date : item.due_date,
          is_paid: matchSingle && updates.is_paid !== undefined ? updates.is_paid : item.is_paid,
          paid_at: matchSingle && updates.is_paid !== undefined ? (updates.is_paid ? nowIso : null) : item.paid_at,
          updated_at: nowIso
        };
        updatedRows.push(all[i]);
      }
    }

    saveAllRaw(KEYS.TX, all);

    if (cloudState.connected && cloudState.group && updatedRows.length) {
      const uid = cloudState.user ? cloudState.user.id : null;
      await cloudUpsertChunked('transactions', updatedRows.map((r) => ({ ...r, created_by: r.created_by || uid })), target.group_id);
    }

    notifyChange();
  }


  async function extendSeriesWithPending(txId, extraMonths = 11) {
    const all = migrateMissingGroupIds(KEYS.TX);
    const idx = all.findIndex((t) => t.id === txId);
    if (idx < 0) return 0;

    const baseTx = all[idx];
    const gid = baseTx.group_id || getActiveGroupId();
    const seriesId = baseTx.series_id || uuid();
    const nowIso = new Date().toISOString();
    const rec = baseTx.recurrence && baseTx.recurrence !== 'none' ? baseTx.recurrence : 'monthly';

    // Mevcut kayda series_id ve tekrar tipini bağla
    all[idx] = {
      ...baseTx,
      series_id: seriesId,
      recurrence: rec,
      updated_at: nowIso
    };

    const existingSeriesBefore = all.filter((t) => t.group_id === gid && t.series_id === seriesId);
    const isInstallmentSeries = existingSeriesBefore.some((t) => (t.installment_total || 1) > 1);

    const meta = window.TxMeta ? window.TxMeta.parse(all[idx]) : { cleanNotes: '', tags: [], periodShift: 0 };
    const futureNotes = window.TxMeta
      ? window.TxMeta.compose({
          cleanNotes: meta.cleanNotes,
          tags: meta.tags,
          isPendingAmount: true,
          paidAmount: 0,
          partialLogs: [],
          statementItems: [],
          periodShift: meta.periodShift,
          overdraftOffsets: [],
          overdraftDraw: null
        })
      : '[TutarBekleniyor]';

    const existingDates = new Set(
      existingSeriesBefore.map((t) => t.due_date)
    );
    const created = [];
    const stepCount = Math.min(60, Math.max(1, parseInt(extraMonths, 10) || 11));

    for (let i = 1; i <= stepCount; i++) {
      let nextDate;
      if (rec === 'weekly') nextDate = addDaysSafe(baseTx.due_date, i * 7);
      else if (rec === 'yearly') nextDate = addMonthsSafe(baseTx.due_date, i * 12);
      else nextDate = addMonthsSafe(baseTx.due_date, i);
      if (existingDates.has(nextDate)) continue;
      existingDates.add(nextDate);
      created.push({
        id: uuid(),
        group_id: gid,
        series_id: seriesId,
        card_id: baseTx.card_id || null,
        type: baseTx.type || 'expense',
        title: baseTx.title,
        amount: 0,
        currency: baseTx.currency || 'TRY',
        category: baseTx.category,
        subcategory: baseTx.subcategory || '',
        payment_method: baseTx.payment_method || 'bank',
        due_date: nextDate,
        is_paid: false,
        paid_at: null,
        recurrence: rec,
        installment_index: 1,
        installment_total: 1,
        notes: futureNotes,
        updated_at: nowIso
      });
    }

    if (!created.length) return 0;
    all.push(...created);

    const updatedExisting = [all[idx]];
    if (isInstallmentSeries) {
      const fullSeries = all
        .filter((t) => t.group_id === gid && t.series_id === seriesId)
        .sort((a, b) => a.due_date.localeCompare(b.due_date));
      const totalNow = fullSeries.length;
      fullSeries.forEach((item, sIdx) => {
        item.installment_index = sIdx + 1;
        item.installment_total = totalNow;
        item.updated_at = nowIso;
        if (!created.includes(item) && item !== all[idx]) updatedExisting.push(item);
      });
    }

    saveAllRaw(KEYS.TX, all);

    if (cloudState.connected && cloudState.group) {
      const uid = cloudState.user ? cloudState.user.id : null;
      const toUpsert = [...updatedExisting, ...created].map((r) => ({ ...r, created_by: r.created_by || uid }));
      await cloudUpsertChunked('transactions', toUpsert, gid);
    }
    notifyChange();
    return created.length;
  }


  async function extendSeriesFromEnd(seriesId, extraCount = 2, asPending = false) {
    if (!seriesId) return { addedCount: 0, totalCount: 0 };
    const all = migrateMissingGroupIds(KEYS.TX);
    const gid = getActiveGroupId();
    const seriesItems = all
      .filter((t) => t.group_id === gid && t.series_id === seriesId)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
    if (!seriesItems.length) return { addedCount: 0, totalCount: 0 };

    const lastTx = seriesItems[seriesItems.length - 1];
    const stepCount = Math.min(60, Math.max(1, parseInt(extraCount, 10) || 1));
    const rec = lastTx.recurrence && lastTx.recurrence !== 'none' ? lastTx.recurrence : 'monthly';
    const isInstallmentSeries = seriesItems.some((t) => (t.installment_total || 1) > 1);
    const existingDates = new Set(seriesItems.map((t) => t.due_date));
    const nowIso = new Date().toISOString();

    const lastMeta = window.TxMeta
      ? window.TxMeta.parse(lastTx)
      : { cleanNotes: lastTx.notes || '', tags: [], periodShift: 0 };

    const newNotes = window.TxMeta
      ? window.TxMeta.compose({
          cleanNotes: lastMeta.cleanNotes,
          tags: lastMeta.tags,
          isPendingAmount: Boolean(asPending),
          paidAmount: 0,
          partialLogs: [],
          statementItems: [],
          periodShift: lastMeta.periodShift,
          overdraftOffsets: [],
          overdraftDraw: null
        })
      : (asPending ? '[TutarBekleniyor]' : (lastTx.notes || ''));

    // Tutar için: asPending ise 0, değilse serideki son pozitif tutarı al
    let templateAmt = 0;
    if (!asPending) {
      const refWithAmt = [...seriesItems].reverse().find((t) => Number(t.amount) > 0) || lastTx;
      templateAmt = Number(refWithAmt.amount || 0);
    }

    const created = [];
    for (let i = 1; i <= stepCount; i++) {
      let nextDate;
      if (rec === 'weekly') nextDate = addDaysSafe(lastTx.due_date, i * 7);
      else if (rec === 'yearly') nextDate = addMonthsSafe(lastTx.due_date, i * 12);
      else nextDate = addMonthsSafe(lastTx.due_date, i);
      if (existingDates.has(nextDate)) continue;
      existingDates.add(nextDate);

      created.push({
        id: uuid(),
        group_id: gid,
        series_id: seriesId,
        card_id: lastTx.card_id || null,
        type: lastTx.type || 'expense',
        title: lastTx.title,
        amount: templateAmt,
        currency: lastTx.currency || 'TRY',
        category: lastTx.category,
        subcategory: lastTx.subcategory || '',
        payment_method: lastTx.payment_method || 'bank',
        due_date: nextDate,
        is_paid: false,
        paid_at: null,
        recurrence: rec,
        installment_index: 1,
        installment_total: 1,
        notes: newNotes,
        updated_at: nowIso
      });
    }

    if (!created.length) return { addedCount: 0, totalCount: seriesItems.length };

    all.push(...created);
    const updatedExisting = [];
    const totalNow = seriesItems.length + created.length;

    if (isInstallmentSeries) {
      const fullSeries = all
        .filter((t) => t.group_id === gid && t.series_id === seriesId)
        .sort((a, b) => a.due_date.localeCompare(b.due_date));
      fullSeries.forEach((item, idx) => {
        item.installment_index = idx + 1;
        item.installment_total = totalNow;
        item.updated_at = nowIso;
        if (!created.includes(item)) updatedExisting.push(item);
      });
    }

    saveAllRaw(KEYS.TX, all);

    if (cloudState.connected && cloudState.group) {
      const uid = cloudState.user ? cloudState.user.id : null;
      const toUpsert = [...updatedExisting, ...created].map((r) => ({ ...r, created_by: r.created_by || uid }));
      await cloudUpsertChunked('transactions', toUpsert, gid);
    }

    notifyChange();
    return { addedCount: created.length, totalCount: totalNow };
  }

  async function trimSeriesFromEnd(seriesId, removeCount = 1) {
    if (!seriesId) return { deletedCount: 0, deletedIds: [], remainingCount: 0 };
    const all = migrateMissingGroupIds(KEYS.TX);
    const gid = getActiveGroupId();
    const seriesItems = all
      .filter((t) => t.group_id === gid && t.series_id === seriesId)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));

    if (seriesItems.length <= 1) {
      return { deletedCount: 0, deletedIds: [], remainingCount: seriesItems.length };
    }

    const want = Math.max(1, parseInt(removeCount, 10) || 1);
    // Sadece sondan kesintisiz ödenmemiş kuyruğu kırp (ilk ödenmiş kayıtta dur)
    const unpaidTail = [];
    for (let i = seriesItems.length - 1; i >= 0; i--) {
      if (seriesItems[i].is_paid) break;
      unpaidTail.push(seriesItems[i]);
    }
    const maxRemovable = Math.min(want, unpaidTail.length, seriesItems.length - 1);
    if (maxRemovable <= 0) {
      return { deletedCount: 0, deletedIds: [], remainingCount: seriesItems.length };
    }

    const toDelete = unpaidTail.slice(0, maxRemovable);
    toDelete.forEach((tx) => reverseTxOverdraftEffects(tx));

    const delIdSet = new Set(toDelete.map((t) => t.id));
    const deletedIds = Array.from(delIdSet);

    const remainingAll = all.filter((t) => !delIdSet.has(t.id));
    const remainingSeries = remainingAll
      .filter((t) => t.group_id === gid && t.series_id === seriesId)
      .sort((a, b) => a.due_date.localeCompare(b.due_date));

    const isInstallmentSeries = seriesItems.some((t) => (t.installment_total || 1) > 1);
    const nowIso = new Date().toISOString();
    const updatedRemaining = [];

    if (isInstallmentSeries && remainingSeries.length) {
      remainingSeries.forEach((item, idx) => {
        item.installment_index = remainingSeries.length > 1 ? idx + 1 : 1;
        item.installment_total = remainingSeries.length;
        item.updated_at = nowIso;
        updatedRemaining.push(item);
      });
    }

    saveAllRaw(KEYS.TX, remainingAll);

    if (cloudState.connected && cloudState.group) {
      const uid = cloudState.user ? cloudState.user.id : null;
      await cloudDeleteIdsChunked('transactions', deletedIds, gid);
      if (updatedRemaining.length) {
        await cloudUpsertChunked('transactions', updatedRemaining.map((r) => ({ ...r, created_by: r.created_by || uid })), gid);
      }
    }

    notifyChange();
    return {
      deletedCount: deletedIds.length,
      deletedIds,
      remainingCount: remainingSeries.length,
      firstDeletedDate: toDelete[toDelete.length - 1]?.due_date || '',
      lastDeletedDate: toDelete[0]?.due_date || ''
    };
  }

  async function togglePaid(id) {
    const item = migrateMissingGroupIds(KEYS.TX).find((t) => t.id === id);
    if (!item) return null;
    const nextPaid = !item.is_paid;
    let nextNotes = item.notes || '';
    let odResult = null;
    let reversedOffsets = [];

    if (window.TxMeta) {
      const meta = window.TxMeta.parse(item);
      if (item.type === 'income' && window.ExtensionsService) {
        if (nextPaid) {
          let nextOffsets = meta.overdraftOffsets || [];
          const hasPriorFullOffset = meta.paidAmount <= 0.005 && nextOffsets.length > 0;
          if (!hasPriorFullOffset) {
            const newlyReceived = Math.max(0, Number((Number(item.amount || 0) - meta.paidAmount).toFixed(2)));
            if (newlyReceived > 0.005) {
              odResult = window.ExtensionsService.applyIncomeToOverdrafts(newlyReceived, item.currency, { gid: item.group_id });
              nextOffsets = window.TxMeta.mergeOverdraftOffsets(nextOffsets, odResult.appliedOffsets);
            }
          }
          nextNotes = window.TxMeta.compose({
            cleanNotes: meta.cleanNotes,
            tags: meta.tags,
            isPendingAmount: meta.isPendingAmount,
            paidAmount: 0,
            partialLogs: [],
            statementItems: meta.statementItems,
            periodShift: meta.periodShift,
            overdraftOffsets: nextOffsets,
            overdraftDraw: meta.overdraftDraw
          });
        } else {
          if (meta.overdraftOffsets && meta.overdraftOffsets.length > 0) {
            window.ExtensionsService.reverseOverdraftOffsets(meta.overdraftOffsets, item.group_id);
            reversedOffsets = meta.overdraftOffsets;
            nextNotes = window.TxMeta.compose({
              cleanNotes: meta.cleanNotes,
              tags: meta.tags,
              isPendingAmount: meta.isPendingAmount,
              paidAmount: 0,
              partialLogs: [],
              statementItems: meta.statementItems,
              periodShift: meta.periodShift,
              overdraftOffsets: [],
              overdraftDraw: meta.overdraftDraw
            });
          }
        }
      } else if (nextPaid && (meta.paidAmount > 0 || meta.partialLogs.length)) {
        nextNotes = window.TxMeta.compose({
          cleanNotes: meta.cleanNotes,
          tags: meta.tags,
          isPendingAmount: meta.isPendingAmount,
          paidAmount: 0,
          partialLogs: [],
          statementItems: meta.statementItems,
          periodShift: meta.periodShift,
          overdraftOffsets: meta.overdraftOffsets,
          overdraftDraw: meta.overdraftDraw
        });
      }
    }
    await updateTransaction(id, { is_paid: nextPaid, notes: nextNotes }, 'single');
    return { is_paid: nextPaid, overdraftResult: odResult, reversedOffsets };
  }

  async function recordPartialPayment(id, addAmount, payDate = null) {
    const item = migrateMissingGroupIds(KEYS.TX).find((t) => t.id === id);
    if (!item || !window.TxMeta) return null;
    if (item.is_paid) throw new Error('Bu kayıt zaten ödendi olarak işaretlenmiş.');
    const totalAmt = Number(item.amount || 0);
    if (!Number.isFinite(totalAmt) || totalAmt <= 0) {
      throw new Error('Önce kayıt tutarını girin (0 tutarlı kayda kısmi ödeme eklenemez).');
    }
    const add = Number(addAmount);
    if (isNaN(add) || add <= 0) throw new Error('Geçerli bir kısmi ödeme tutarı girin.');

    const meta = window.TxMeta.parse(item);
    const newPaid = Number((meta.paidAmount + add).toFixed(2));
    const dateStr = payDate || todayISO();

    let odResult = null;
    let nextOffsets = meta.overdraftOffsets || [];
    if (item.type === 'income' && window.ExtensionsService) {
      const effectiveAdd = Math.min(add, Math.max(0, Number((totalAmt - meta.paidAmount).toFixed(2))));
      if (effectiveAdd > 0.005) {
        odResult = window.ExtensionsService.applyIncomeToOverdrafts(effectiveAdd, item.currency, { gid: item.group_id });
        nextOffsets = window.TxMeta.mergeOverdraftOffsets(nextOffsets, odResult.appliedOffsets);
      }
    }

    if (newPaid >= totalAmt - 0.01) {
      const cleanNotes = window.TxMeta.compose({
        cleanNotes: meta.cleanNotes,
        tags: meta.tags,
        isPendingAmount: false,
        paidAmount: 0,
        partialLogs: [],
        statementItems: meta.statementItems,
        periodShift: meta.periodShift,
        overdraftOffsets: nextOffsets,
        overdraftDraw: meta.overdraftDraw
      });
      await updateTransaction(id, { is_paid: true, notes: cleanNotes }, 'single');
      return { completed: true, paidAmount: totalAmt, remaining: 0, overdraftResult: odResult };
    }

    const logs = [...meta.partialLogs, { date: dateStr, amount: Number(add.toFixed(2)) }];
    const nextNotes = window.TxMeta.compose({
      cleanNotes: meta.cleanNotes,
      tags: meta.tags,
      isPendingAmount: meta.isPendingAmount,
      paidAmount: newPaid,
      partialLogs: logs,
      statementItems: meta.statementItems,
      periodShift: meta.periodShift,
      overdraftOffsets: nextOffsets,
      overdraftDraw: meta.overdraftDraw
    });
    await updateTransaction(id, { is_paid: false, notes: nextNotes }, 'single');
    return { completed: false, paidAmount: newPaid, remaining: Math.max(0, Number((totalAmt - newPaid).toFixed(2))), overdraftResult: odResult };
  }

  async function batchUpdateTransactions(patches) {
    if (!Array.isArray(patches) || !patches.length) return 0;
    const all = migrateMissingGroupIds(KEYS.TX);
    const patchMap = new Map(patches.map((p) => [p.id, p]));
    const updatedRows = [];
    const nowIso = new Date().toISOString();

    for (let i = 0; i < all.length; i++) {
      const patch = patchMap.get(all[i].id);
      if (!patch) continue;
      const item = all[i];
      const nextPaid = patch.is_paid !== undefined ? Boolean(patch.is_paid) : item.is_paid;
      all[i] = {
        ...item,
        amount: patch.amount !== undefined ? Number(patch.amount) : item.amount,
        due_date: patch.due_date !== undefined ? patch.due_date : item.due_date,
        notes: patch.notes !== undefined ? patch.notes : item.notes,
        is_paid: nextPaid,
        paid_at: patch.is_paid !== undefined ? (nextPaid ? nowIso : null) : item.paid_at,
        updated_at: nowIso
      };
      updatedRows.push(all[i]);
    }

    if (!updatedRows.length) return 0;
    saveAllRaw(KEYS.TX, all);

    if (cloudState.connected && cloudState.group) {
      const uid = cloudState.user ? cloudState.user.id : null;
      const byGid = new Map();
      updatedRows.forEach((r) => {
        const g = r.group_id || cloudState.group.id;
        if (!byGid.has(g)) byGid.set(g, []);
        byGid.get(g).push({ ...r, created_by: r.created_by || uid });
      });
      for (const [g, rows] of byGid.entries()) {
        await cloudUpsertChunked('transactions', rows, g);
      }
    }
    notifyChange();
    return updatedRows.length;
  }

  async function batchDeleteTransactions(ids) {
    if (!Array.isArray(ids) || !ids.length) return 0;
    const idSet = new Set(ids);
    const all = migrateMissingGroupIds(KEYS.TX);
    const toDeleteItems = all.filter((t) => idSet.has(t.id));
    const remaining = all.filter((t) => !idSet.has(t.id));
    const removedCount = toDeleteItems.length;
    if (!removedCount) return 0;

    toDeleteItems.forEach((tx) => reverseTxOverdraftEffects(tx));

    saveAllRaw(KEYS.TX, remaining);
    if (cloudState.connected && cloudState.group) {
      const byGid = new Map();
      toDeleteItems.forEach((tx) => {
        const g = tx.group_id || cloudState.group.id;
        if (!byGid.has(g)) byGid.set(g, []);
        byGid.get(g).push(tx.id);
      });
      for (const [g, gIds] of byGid.entries()) {
        await cloudDeleteIdsChunked('transactions', gIds, g);
      }
    }
    notifyChange();
    return removedCount;
  }

  async function deleteTransaction(id, scope = 'single') {
    const all = migrateMissingGroupIds(KEYS.TX);
    const target = all.find((t) => t.id === id);
    if (!target) return;

    const toDeleteIds = [];
    const toDeleteItems = [];
    const remaining = all.filter((item) => {
      let remove = false;
      if (scope === 'single') remove = item.id === id;
      else if (scope === 'future') remove = item.id === id || (target.series_id && item.group_id === target.group_id && item.series_id === target.series_id && item.due_date >= target.due_date);
      else if (scope === 'all') remove = item.id === id || (target.series_id && item.group_id === target.group_id && item.series_id === target.series_id);
      if (remove) {
        toDeleteIds.push(item.id);
        toDeleteItems.push(item);
      }
      return !remove;
    });

    toDeleteItems.forEach((tx) => reverseTxOverdraftEffects(tx));

    saveAllRaw(KEYS.TX, remaining);

    if (cloudState.connected && cloudState.group && toDeleteIds.length) {
      await cloudDeleteIdsChunked('transactions', toDeleteIds, target.group_id);
    }
    notifyChange();
  }

  // ==================== SAVINGS GOALS CRUD ====================
  async function saveGoal(goal) {
    const gid = getActiveGroupId();
    const all = migrateMissingGroupIds(KEYS.GOALS);
    const existing = goal.id ? all.find((g) => g.id === goal.id) : null;
    const record = {
      id: goal.id || uuid(),
      group_id: gid,
      title: goal.title.trim(),
      target_amount: Number(goal.target_amount),
      current_amount: Number(goal.current_amount || 0),
      monthly_contribution: Number(goal.monthly_contribution || 0),
      currency: goal.currency || 'TRY',
      annual_inflation: Number(goal.annual_inflation ?? 32),
      annual_return: Number(goal.annual_return ?? 40),
      start_date: goal.start_date || todayISO(),
      updated_at: new Date().toISOString()
    };

    const idx = all.findIndex((g) => g.id === record.id);
    if (idx >= 0) all[idx] = { ...record, created_by: existing?.created_by || undefined };
    else all.push(record);
    saveAllRaw(KEYS.GOALS, all);

    if (cloudState.connected && cloudState.group) {
      await cloudUpsertChunked('savings_goals', [{
        ...record,
        created_by: existing?.created_by || (cloudState.user ? cloudState.user.id : null)
      }], gid);
    }
    notifyChange();
    return record;
  }

  async function deleteGoal(id) {
    const all = migrateMissingGroupIds(KEYS.GOALS);
    const target = all.find((g) => g.id === id);
    const remaining = all.filter((g) => g.id !== id);
    saveAllRaw(KEYS.GOALS, remaining);
    if (cloudState.connected && cloudState.group) {
      await cloudDeleteIdsChunked('savings_goals', [id], target?.group_id || cloudState.group.id);
    }
    notifyChange();
  }

  // ==================== ÖRNEK BAŞLANGIÇ VERİLERİ & TEMİZLEME ====================
  const SAMPLE_TAG = '[Örnek]';

  function isSampleTx(tx) {
    if (!tx) return false;
    const notes = String(tx.notes || '');
    const title = String(tx.title || '');
    return notes.includes(SAMPLE_TAG) || notes.includes('(Örnek)') || title.includes(SAMPLE_TAG) || title.includes('(Örnek)');
  }

  function isSampleCard(card) {
    if (!card) return false;
    const name = String(card.name || '');
    return name.includes('(Örnek)') || name.includes(SAMPLE_TAG);
  }

  function isSampleGoal(goal) {
    if (!goal) return false;
    const title = String(goal.title || '');
    return title.includes('(Örnek)') || title.includes(SAMPLE_TAG);
  }

  function hasSampleData() {
    const txCount = getLocalTransactions().filter(isSampleTx).length;
    const cardCount = getLocalCards().filter(isSampleCard).length;
    const goalCount = getLocalGoals().filter(isSampleGoal).length;
    return {
      hasAny: (txCount + cardCount + goalCount) > 0,
      txCount,
      cardCount,
      goalCount,
      total: txCount + cardCount + goalCount
    };
  }

  async function loadSampleData() {
    // Önce varsa eski örnek verileri temizle (gerçek kayıtlarınıza dokunmaz)
    if (hasSampleData().hasAny) {
      await clearSampleData();
    }

    const gid = getActiveGroupId();
    const uid = cloudState.user ? cloudState.user.id : null;
    const now = new Date();
    const ym = (offsetMonths, day) => {
      const dt = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
      const maxD = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(Math.min(day, maxD)).padStart(2, '0')}`;
    };

    const card1Id = uuid();
    const card2Id = uuid();
    const sampleCards = [
      { id: card1Id, group_id: gid, name: 'Ana Kredi Kartı (Örnek)', last4: '4821', credit_limit: 120000, currency: 'TRY', cutoff_day: 15, due_day: 25, color: '#0f172a', updated_at: new Date().toISOString() },
      { id: card2Id, group_id: gid, name: 'Market & Dijital Kart (Örnek)', last4: '9034', credit_limit: 55000, currency: 'TRY', cutoff_day: 20, due_day: 30, color: '#059669', updated_at: new Date().toISOString() }
    ];

    const sMaas = uuid();
    const sEkGelir = uuid();
    const sAidat = uuid();
    const sKredi = uuid();
    const sElek = uuid();
    const sNetflix = uuid();

    const samples = [];
    for (let m = -2; m <= 5; m++) {
      const past = m < 0;
      samples.push({
        id: uuid(), group_id: gid, series_id: sMaas, card_id: null, type: 'income', title: 'Aylık Maaş',
        amount: 68500, currency: 'TRY', category: 'Maaş', subcategory: 'Ana Maaş',
        payment_method: 'bank', due_date: ym(m, 15), is_paid: past || (m === 0 && now.getDate() >= 15),
        paid_at: past ? new Date().toISOString() : null, recurrence: 'monthly', installment_index: 1, installment_total: 1, notes: `Düzenli maaş ${SAMPLE_TAG}`
      });
      samples.push({
        id: uuid(), group_id: gid, series_id: sEkGelir, card_id: null, type: 'income', title: 'Ek Ders / Ek Gelir',
        amount: 9500, currency: 'TRY', category: 'Ek Gelir', subcategory: 'Danışmanlık',
        payment_method: 'bank', due_date: ym(m, 4), is_paid: past || (m === 0 && now.getDate() >= 4),
        paid_at: past ? new Date().toISOString() : null, recurrence: 'monthly', installment_index: 1, installment_total: 1, notes: SAMPLE_TAG
      });
      samples.push({
        id: uuid(), group_id: gid, series_id: sAidat, card_id: null, type: 'expense', title: 'Site Aidatı',
        amount: 2200, currency: 'TRY', category: 'Faturalar', subcategory: 'Aidat',
        payment_method: 'bank', due_date: ym(m, 5), is_paid: past || (m === 0 && now.getDate() >= 5),
        paid_at: past ? new Date().toISOString() : null, recurrence: 'monthly', installment_index: 1, installment_total: 1, notes: SAMPLE_TAG
      });
      samples.push({
        id: uuid(), group_id: gid, series_id: sElek, card_id: null, type: 'expense', title: 'Elektrik Faturası',
        amount: 1450 + (m * 45), currency: 'TRY', category: 'Faturalar', subcategory: 'Elektrik',
        payment_method: 'auto', due_date: ym(m, 18), is_paid: past,
        paid_at: past ? new Date().toISOString() : null, recurrence: 'monthly', installment_index: 1, installment_total: 1, notes: `Otomatik talimat ${SAMPLE_TAG}`
      });
      samples.push({
        id: uuid(), group_id: gid, series_id: sNetflix, card_id: card2Id, type: 'expense', title: 'Bulut & Dijital Abonelik',
        amount: 14.99, currency: 'USD', category: 'Abonelikler', subcategory: 'Bulut / Yazılım',
        payment_method: 'card', due_date: ym(m, 22), is_paid: past,
        paid_at: past ? new Date().toISOString() : null, recurrence: 'monthly', installment_index: 1, installment_total: 1, notes: `USD abonelik ${SAMPLE_TAG}`
      });
    }
    for (let i = 0; i < 6; i++) {
      const m = i - 1;
      samples.push({
        id: uuid(), group_id: gid, series_id: sKredi, card_id: card1Id, type: 'expense', title: 'Beyaz Eşya Taksidi',
        amount: 4850, currency: 'TRY', category: 'Kredi Kartı', subcategory: 'Taksitli Alışveriş',
        payment_method: 'card', due_date: ym(m, 12), is_paid: m < 0,
        paid_at: m < 0 ? new Date().toISOString() : null, recurrence: 'monthly',
        installment_index: i + 1, installment_total: 6, notes: `6 taksit ${SAMPLE_TAG}`
      });
    }
    samples.push({
      id: uuid(), group_id: gid, series_id: null, card_id: card1Id, type: 'expense', title: 'Doğalgaz Faturası',
      amount: 2650, currency: 'TRY', category: 'Faturalar', subcategory: 'Doğalgaz',
      payment_method: 'card', due_date: ym(0, Math.min(28, now.getDate() + 2)), is_paid: false,
      paid_at: null, recurrence: 'none', installment_index: 1, installment_total: 1, notes: SAMPLE_TAG
    });
    samples.push({
      id: uuid(), group_id: gid, series_id: null, card_id: card2Id, type: 'expense', title: 'Haftalık Market',
      amount: 3900, currency: 'TRY', category: 'Market & Gıda', subcategory: 'Süpermarket',
      payment_method: 'card', due_date: todayISO(), is_paid: false,
      paid_at: null, recurrence: 'none', installment_index: 1, installment_total: 1, notes: `Dönem içi harcama ${SAMPLE_TAG}`
    });
    samples.push({
      id: uuid(), group_id: gid, series_id: null, card_id: card1Id, type: 'expense', title: 'Araç Yakıt / LPG',
      amount: 2150, currency: 'TRY', category: 'Ulaşım & Araç', subcategory: 'Yakıt / LPG',
      payment_method: 'card', due_date: todayISO(), is_paid: true,
      paid_at: new Date().toISOString(), recurrence: 'none', installment_index: 1, installment_total: 1, notes: `Anlık ödeme ${SAMPLE_TAG}`
    });

    const sampleGoals = [{
      id: uuid(),
      group_id: gid,
      title: 'Acil Durum & Yedek Fon (Örnek)',
      target_amount: 250000,
      current_amount: 45000,
      monthly_contribution: 15000,
      currency: 'TRY',
      annual_inflation: 32,
      annual_return: 40,
      start_date: ym(-2, 1),
      updated_at: new Date().toISOString()
    }];

    // Mevcut gerçek kayıtları koruyarak örnek verileri ekle
    const curCards = getLocalCards();
    const curTxs = getLocalTransactions();
    const curGoals = getLocalGoals();
    replaceGroupCards(gid, [...curCards, ...sampleCards]);
    replaceGroupTransactions(gid, [...curTxs, ...samples]);
    replaceGroupGoals(gid, [...curGoals, ...sampleGoals]);

    if (cloudState.connected && cloudState.group) {
      await cloudUpsertChunked('credit_cards', sampleCards.map((c) => ({ ...c, created_by: uid })), gid);
      await cloudUpsertChunked('transactions', samples.map((t) => ({ ...t, created_by: uid })), gid);
      await cloudUpsertChunked('savings_goals', sampleGoals.map((g) => ({ ...g, created_by: uid })), gid);
    }
    notifyChange();
  }

  async function clearSampleData() {
    const gid = getActiveGroupId();
    const txs = getLocalTransactions();
    const cards = getLocalCards();
    const goals = getLocalGoals();

    const sampleTxItems = txs.filter(isSampleTx);
    const sampleTxIds = sampleTxItems.map((t) => t.id);
    const sampleCardIds = cards.filter(isSampleCard).map((c) => c.id);
    const sampleGoalIds = goals.filter(isSampleGoal).map((g) => g.id);

    const totalRemoved = sampleTxIds.length + sampleCardIds.length + sampleGoalIds.length;
    if (!totalRemoved) return 0;

    sampleTxItems.forEach((tx) => reverseTxOverdraftEffects(tx));

    replaceGroupTransactions(gid, txs.filter((t) => !sampleTxIds.includes(t.id)));
    replaceGroupCards(gid, cards.filter((c) => !sampleCardIds.includes(c.id)));
    replaceGroupGoals(gid, goals.filter((g) => !sampleGoalIds.includes(g.id)));

    if (cloudState.connected && cloudState.group) {
      if (sampleTxIds.length) await cloudDeleteIdsChunked('transactions', sampleTxIds, gid);
      if (sampleGoalIds.length) await cloudDeleteIdsChunked('savings_goals', sampleGoalIds, gid);
      if (sampleCardIds.length) await cloudDeleteIdsChunked('credit_cards', sampleCardIds, gid);
    }

    notifyChange();
    return totalRemoved;
  }

  async function clearLocalData() {
    const gid = getActiveGroupId();
    getLocalTransactions().forEach((tx) => reverseTxOverdraftEffects(tx));
    replaceGroupTransactions(gid, []);
    replaceGroupCards(gid, []);
    replaceGroupGoals(gid, []);

    if (cloudState.connected && cloudState.group) {
      const delGroup = async (table) => {
        if (!supabaseClient || navigator.onLine === false) {
          enqueuePendingSync({ op: 'delete_group', table, groupId: gid });
          return;
        }
        try {
          const { error } = await supabaseClient.from(table).delete().eq('group_id', gid);
          if (error) throw error;
        } catch (err) {
          if (!isPermanentSyncError(err)) {
            enqueuePendingSync({ op: 'delete_group', table, groupId: gid });
          }
        }
      };
      await delGroup('transactions');
      await delGroup('savings_goals');
      await delGroup('credit_cards');
    }
    notifyChange();
  }

  // ==================== SUPABASE BULUT & ÇOKLU ORTAK BÜTÇE ====================
  function getSupabaseConfig() {
    const rawUrl = (window.ARTIEKSI_CONFIG.SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const rawKey = (window.ARTIEKSI_CONFIG.SUPABASE_ANON_KEY || '').trim();
    const validKey = rawKey && !rawKey.includes('BURAYA_') ? rawKey : '';
    return { url: rawUrl, anonKey: validKey };
  }

  function saveSupabaseConfig(url, anonKey) {
    localStorage.setItem(KEYS.SUPA, JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() }));
  }

  function getSupabaseClient() {
    return supabaseClient;
  }

  // ==================== BENİ HATIRLA & iOS KALICI OTURUM YEDEĞİ ====================
  const IDB_NAME = 'artieksi_auth_backup_db';
  const IDB_STORE = 'kv';

  function idbOpen() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return resolve(null);
      try {
        const req = window.indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  async function idbGet(key) {
    try {
      const db = await idbOpen();
      if (!db) return null;
      return await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      });
    } catch (e) {
      return null;
    }
  }

  async function idbSet(key, value) {
    try {
      const db = await idbOpen();
      if (!db) return;
      await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) {}
  }

  async function idbDel(key) {
    try {
      const db = await idbOpen();
      if (!db) return;
      await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) {}
  }

  function getRememberMe() {
    try {
      const val = localStorage.getItem(KEYS.REMEMBER_ME);
      return val === null ? true : val === '1';
    } catch (e) {
      return true;
    }
  }

  function setRememberMe(flag) {
    const on = Boolean(flag);
    try {
      localStorage.setItem(KEYS.REMEMBER_ME, on ? '1' : '0');
    } catch (e) {}
    if (!on) {
      clearCachedCloudSnapshot();
    }
  }

  function getRememberedEmail() {
    try { return localStorage.getItem(KEYS.REMEMBER_EMAIL) || ''; } catch (e) { return ''; }
  }

  function setRememberedEmail(email) {
    try {
      if (email && getRememberMe()) localStorage.setItem(KEYS.REMEMBER_EMAIL, email.trim());
      else localStorage.removeItem(KEYS.REMEMBER_EMAIL);
    } catch (e) {}
  }

  function saveCachedCloudSnapshot() {
    if (!getRememberMe()) return;
    if (!cloudState.user || !cloudState.group) return;
    const snap = {
      user: {
        id: cloudState.user.id,
        email: cloudState.user.email,
        user_metadata: cloudState.user.user_metadata || {}
      },
      groups: cloudState.groups || [],
      group: cloudState.group,
      members: cloudState.members || [],
      savedAt: new Date().toISOString()
    };
    const raw = JSON.stringify(snap);
    try { localStorage.setItem(KEYS.CACHED_CLOUD, raw); } catch (e) {}
    idbSet(KEYS.CACHED_CLOUD, raw);
  }

  async function clearCachedCloudSnapshot() {
    try { localStorage.removeItem(KEYS.CACHED_CLOUD); } catch (e) {}
    await Promise.all([
      idbDel(KEYS.CACHED_CLOUD),
      idbDel(KEYS.AUTH_TOKEN_KEY)
    ]);
  }

  function hasStoredAuthToken() {
    try {
      const primary = getRememberMe() ? localStorage : sessionStorage;
      if (primary.getItem(KEYS.AUTH_TOKEN_KEY)) return true;
      // Önceki sürümlerde (v3.4 ve öncesi) Supabase varsayılan sb-*-auth-token anahtarını da kontrol et
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('sb-') && k.endsWith('-auth-token') && localStorage.getItem(k)) return true;
      }
    } catch (e) {}
    return false;
  }

  // Önceki sürümlerdeki sb-*-auth-token anahtarını yeni kalıcı anahtara bir kez taşı
  function migrateLegacySupabaseToken() {
    if (!getRememberMe()) return;
    try {
      if (localStorage.getItem(KEYS.AUTH_TOKEN_KEY)) return;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
          const val = localStorage.getItem(k);
          if (val) {
            localStorage.setItem(KEYS.AUTH_TOKEN_KEY, val);
            idbSet(KEYS.AUTH_TOKEN_KEY, val);
            localStorage.removeItem(k);
            break;
          }
        }
      }
    } catch (e) {}
  }

  // Açılışta 0 ms gecikmeyle kayıtlı oturumu geri yükle (giriş ekranı parlamasını önler)
  function restoreCachedSessionSync() {
    const loc = `${window.location.hash || ''}&${window.location.search || ''}`;
    if (loc.includes('type=recovery')) {
      recoveryMode = true;
      return false;
    }
    if (!getRememberMe()) return false;
    migrateLegacySupabaseToken();
    if (!hasStoredAuthToken()) return false;
    try {
      const raw = localStorage.getItem(KEYS.CACHED_CLOUD);
      if (!raw) return false;
      const snap = JSON.parse(raw);
      if (snap && snap.user && snap.group) {
        cloudState = {
          connected: true,
          offlineCached: !navigator.onLine,
          user: snap.user,
          groups: Array.isArray(snap.groups) && snap.groups.length ? snap.groups : [snap.group],
          group: snap.group,
          members: Array.isArray(snap.members) ? snap.members : []
        };
        localStorage.setItem(KEYS.ACTIVE_GROUP, snap.group.id);
        return true;
      }
    } catch (e) {}
    return false;
  }

  // Beni Hatırla açıkken localStorage + IndexedDB, kapalıyken sadece sessionStorage kullanan adaptör
  function createAuthStorageAdapter() {
    return {
      getItem: (key) => {
        try {
          if (getRememberMe()) {
            return localStorage.getItem(key) ?? sessionStorage.getItem(key);
          }
          return sessionStorage.getItem(key);
        } catch (e) {
          return null;
        }
      },
      setItem: (key, value) => {
        try {
          if (getRememberMe()) {
            localStorage.setItem(key, value);
            sessionStorage.removeItem(key);
            if (key === KEYS.AUTH_TOKEN_KEY) idbSet(KEYS.AUTH_TOKEN_KEY, value);
          } else {
            sessionStorage.setItem(key, value);
            localStorage.removeItem(key);
            if (key === KEYS.AUTH_TOKEN_KEY) idbDel(KEYS.AUTH_TOKEN_KEY);
          }
        } catch (e) {}
      },
      removeItem: (key) => {
        try {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
          if (key === KEYS.AUTH_TOKEN_KEY) idbDel(KEYS.AUTH_TOKEN_KEY);
        } catch (e) {}
      }
    };
  }

  function createSupabaseInstance(cfg) {
    return window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: KEYS.AUTH_TOKEN_KEY,
        storage: createAuthStorageAdapter()
      }
    });
  }

  function ensureClient(forceRecreate = false) {
    const cfg = getSupabaseConfig();
    if (!cfg.url || !cfg.anonKey) {
      throw new Error('Sunucu bağlantısı henüz tamamlanmamış. js/config.js içine SUPABASE_ANON_KEY değerini ekleyin.');
    }
    if (!window.supabase) throw new Error('Supabase istemcisi yüklenemedi. İnternet bağlantınızı kontrol edin.');
    if (!supabaseClient || forceRecreate) {
      if (authSubscription) {
        try { authSubscription.unsubscribe(); } catch (e) {}
        authSubscription = null;
      }
      if (realtimeChannel && supabaseClient) {
        try { supabaseClient.removeChannel(realtimeChannel); } catch (e) {}
        realtimeChannel = null;
      }
      if (coachRealtimeChannel && supabaseClient) {
        try { supabaseClient.removeChannel(coachRealtimeChannel); } catch (e) {}
        coachRealtimeChannel = null;
      }
      supabaseClient = createSupabaseInstance(cfg);
      authSubRegistered = false;
    }
    return supabaseClient;
  }

  function cleanAuthUrl() {
    try {
      if (window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery') || window.location.search.includes('type=recovery') || window.location.search.includes('code=')) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } catch (e) {}
  }

  function isRecoveryMode() {
    return recoveryMode;
  }

  function isAuthChecked() {
    return authChecked;
  }

  function exitRecoveryMode() {
    recoveryMode = false;
    cleanAuthUrl();
    notifyChange();
  }

  function registerAuthSubscription() {
    if (!supabaseClient || authSubRegistered) return;
    authSubRegistered = true;
    const { data } = supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        recoveryMode = true;
        cloudState.user = session ? session.user : null;
        authChecked = true;
        notifyChange();
        return;
      }
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session && session.user && !recoveryMode) {
        const alreadyLoaded = cloudState.connected && !cloudState.offlineCached && cloudState.user && cloudState.user.id === session.user.id && cloudState.group;
        cloudState.user = session.user;
        cloudState.connected = true;
        cloudState.offlineCached = false;
        cleanAuthUrl();
        if (!alreadyLoaded && !syncInFlightPromise) {
          setTimeout(() => {
            if (!recoveryMode && cloudState.connected && cloudState.user) {
              loadUserGroupsAndSync().then(() => notifyChange()).catch((e) => console.warn('Background sync retry:', e));
            }
          }, 0);
        }
      }
      if (event === 'SIGNED_OUT') {
        wipeAllLocalSessionData().finally(() => {
          cloudState = { connected: false, offlineCached: false, user: null, groups: [], group: null, members: [] };
          authChecked = true;
          notifyChange();
        });
      }
    });
    authSubscription = data && data.subscription ? data.subscription : null;
  }

  function registerLifecycleHandlers() {
    if (lifecycleRegistered) return;
    lifecycleRegistered = true;

    const resumeSync = async () => {
      if (!supabaseClient || recoveryMode) return;
      try {
        if (supabaseClient.auth.startAutoRefresh) supabaseClient.auth.startAutoRefresh();
      } catch (e) {}
      if (cloudState.user && navigator.onLine && !syncInProgress) {
        try {
          await loadUserGroupsAndSync();
          cloudState.offlineCached = false;
          notifyChange();
        } catch (e) {
          console.warn('Resume sync deferred:', e);
        }
      }
    };

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        resumeSync();
      }
    });
    window.addEventListener('online', resumeSync);
  }

  async function initSupabase() {
    const cfg = getSupabaseConfig();
    registerLifecycleHandlers();

    const loc = `${window.location.hash || ''}&${window.location.search || ''}`;
    if (loc.includes('type=recovery')) {
      recoveryMode = true;
    }

    // iOS WebKit localStorage'ı temizlediyse IndexedDB yedeğinden oturumu geri yükle
    if (getRememberMe()) {
      migrateLegacySupabaseToken();
      try {
        if (!localStorage.getItem(KEYS.AUTH_TOKEN_KEY)) {
          const idbToken = await idbGet(KEYS.AUTH_TOKEN_KEY);
          if (idbToken) localStorage.setItem(KEYS.AUTH_TOKEN_KEY, idbToken);
        }
        if (!localStorage.getItem(KEYS.CACHED_CLOUD)) {
          const idbSnap = await idbGet(KEYS.CACHED_CLOUD);
          if (idbSnap) localStorage.setItem(KEYS.CACHED_CLOUD, idbSnap);
        }
      } catch (e) {}
    }

    const hadCached = Boolean(cloudState.connected && cloudState.user && cloudState.group) || restoreCachedSessionSync();

    if (!cfg.url || !cfg.anonKey || !window.supabase) {
      if (!hadCached) {
        cloudState = { connected: false, offlineCached: false, user: null, groups: [], group: null, members: [] };
      } else {
        cloudState.offlineCached = true;
      }
      authChecked = true;
      notifyChange();
      return cloudState;
    }

    try {
      ensureClient(true);
      registerAuthSubscription();

      const { data: { session }, error: sessErr } = await supabaseClient.auth.getSession();

      if (session && session.user) {
        cloudState.user = session.user;
        cloudState.connected = true;
        cloudState.offlineCached = false;
        if (!recoveryMode) {
          cleanAuthUrl();
          try {
            await loadUserGroupsAndSync();
          } catch (syncErr) {
            console.warn('Initial cloud sync failed, keeping cached session:', syncErr);
            if (cloudState.group) {
              cloudState.offlineCached = true;
            } else {
              throw syncErr;
            }
          }
        }
      } else if (hadCached && (!navigator.onLine || sessErr)) {
        // Çevrimdışıyken oturumu düşürme, yerel önbellekle devam et
        cloudState.offlineCached = true;
      } else {
        // Geçerli token gerçekten yok -> temiz çıkış
        await clearCachedCloudSnapshot();
        cloudState = { connected: false, offlineCached: false, user: null, groups: [], group: null, members: [] };
      }
    } catch (err) {
      console.error('Supabase init error:', err);
      if (hadCached && cloudState.user && cloudState.group) {
        cloudState.connected = true;
        cloudState.offlineCached = true;
      } else {
        cloudState = { connected: false, offlineCached: false, user: null, groups: [], group: null, members: [] };
      }
    }

    authChecked = true;
    notifyChange();
    return cloudState;
  }

  async function signIn(email, password, rememberMe = true) {
    setRememberMe(rememberMe);
    setRememberedEmail(rememberMe ? email : '');
    const client = ensureClient(true);
    registerAuthSubscription();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    recoveryMode = false;
    cloudState.user = data.user;
    cloudState.connected = true;
    cloudState.offlineCached = false;
    await loadUserGroupsAndSync();
    saveCachedCloudSnapshot();
    authChecked = true;
    notifyChange();
    return cloudState;
  }

  async function signUp(email, password, displayName, rememberMe = true) {
    setRememberMe(rememberMe);
    setRememberedEmail(rememberMe ? email : '');
    const client = ensureClient(true);
    registerAuthSubscription();
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName || email.split('@')[0] } }
    });
    if (error) throw error;
    if (data.session && data.user) {
      recoveryMode = false;
      cloudState.user = data.user;
      cloudState.connected = true;
      cloudState.offlineCached = false;
      await loadUserGroupsAndSync(displayName);
      saveCachedCloudSnapshot();
      authChecked = true;
      notifyChange();
    }
    return data;
  }

  async function resetPassword(email) {
    const client = ensureClient();
    const redirectUrl = window.location.origin + window.location.pathname;
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: redirectUrl
    });
    if (error) throw error;
  }

  async function updatePassword(newPassword) {
    const client = ensureClient();
    const { data, error } = await client.auth.updateUser({ password: newPassword });
    if (error) throw error;
    recoveryMode = false;
    cleanAuthUrl();
    if (data && data.user) {
      cloudState.user = data.user;
      cloudState.connected = true;
      cloudState.offlineCached = false;
      await loadUserGroupsAndSync();
      saveCachedCloudSnapshot();
    }
    notifyChange();
    return data;
  }

  async function wipeAllLocalSessionData() {
    pullGen++;
    groupSwitchGen++;
    if (realtimeChannel && supabaseClient) {
      try { supabaseClient.removeChannel(realtimeChannel); } catch (e) {}
      realtimeChannel = null;
    }
    if (coachRealtimeChannel && supabaseClient) {
      try { supabaseClient.removeChannel(coachRealtimeChannel); } catch (e) {}
      coachRealtimeChannel = null;
    }
    if (realtimePullTimer) {
      clearTimeout(realtimePullTimer);
      realtimePullTimer = null;
    }
    if (settingsCloudPushTimer) {
      clearTimeout(settingsCloudPushTimer);
      settingsCloudPushTimer = null;
    }
    recoveryMode = false;
    await clearCachedCloudSnapshot();
    try {
      localStorage.removeItem(KEYS.AUTH_TOKEN_KEY);
      sessionStorage.removeItem(KEYS.AUTH_TOKEN_KEY);
      // Eski sb-*-auth-token anahtarlarını da temizle
      const legacyKeys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) legacyKeys.push(k);
      }
      legacyKeys.forEach((k) => localStorage.removeItem(k));
      // Ortak cihazlarda önceki hesabın finansal verilerini, ayarlarını ve yazma kuyruğunu temizle
      [
        KEYS.TX, KEYS.CARDS, KEYS.GOALS, KEYS.CATS,
        KEYS.CAT_OVERRIDES, KEYS.SAVINGS_HIST, KEYS.GROUPS,
        KEYS.ACTIVE_GROUP, KEYS.PENDING_SYNC, KEYS.SETTINGS
      ].forEach((k) => localStorage.removeItem(k));
    } catch (e) {}
    if (window.ExtensionsService && typeof window.ExtensionsService.clearLocalUserData === 'function') {
      window.ExtensionsService.clearLocalUserData();
    }
    if (window.FinanceCoach && typeof window.FinanceCoach.resetForUserSwitch === 'function') {
      window.FinanceCoach.resetForUserSwitch(null);
    }
    if (window.PinLockController && typeof window.PinLockController.reset === 'function') {
      window.PinLockController.reset();
    }
  }

  async function signOut() {
    const client = supabaseClient;
    if (client) {
      try { await client.auth.signOut(); } catch (e) {}
    }
    await wipeAllLocalSessionData();
    cloudState = { connected: false, offlineCached: false, user: null, groups: [], group: null, members: [] };
    authChecked = true;
    notifyChange();
  }

  async function refreshGroupMembers(groupId) {
    if (!supabaseClient) return;
    const { data: membersData, error } = await supabaseClient.from('group_members').select('*').eq('group_id', groupId);
    if (!error && Array.isArray(membersData) && cloudState.group && cloudState.group.id === groupId) {
      cloudState.members = membersData;
    }
  }

  async function loadUserGroupsAndSync(preferredName = '') {
    if (!supabaseClient || !cloudState.user) return;
    if (syncInFlightPromise) return syncInFlightPromise;
    syncInProgress = true;
    syncInFlightPromise = (async () => {
      try {
        hydrateSettingsFromAuthUser(cloudState.user);
        const { data: memberships, error: memErr } = await supabaseClient
          .from('group_members')
          .select('group_id, role, display_name')
          .eq('user_id', cloudState.user.id);

        if (memErr) throw memErr;

        const groupIds = (memberships || []).map((m) => m.group_id);

        if (!groupIds.length) {
          const inviteCode = generateInviteCode();
          const { data: newGroup, error: gErr } = await supabaseClient
            .from('budget_groups')
            .insert({
              name: 'Kişisel Bütçem',
              invite_code: inviteCode,
              base_currency: window.CurrencyService.getBaseCurrency(),
              created_by: cloudState.user.id
            })
            .select()
            .single();
          if (gErr) throw gErr;
          const { error: mInsErr } = await supabaseClient.from('group_members').insert({
            group_id: newGroup.id,
            user_id: cloudState.user.id,
            display_name: preferredName || cloudState.user.user_metadata?.full_name || cloudState.user.user_metadata?.name || cloudState.user.user_metadata?.display_name || cloudState.user.email.split('@')[0],
            role: 'owner'
          });
          if (mInsErr) throw mInsErr;
          groupIds.push(newGroup.id);
        }

        const { data: groupsData, error: grpErr } = await supabaseClient
          .from('budget_groups')
          .select('*')
          .in('id', groupIds)
          .order('created_at', { ascending: true });

        if (grpErr) throw grpErr;

        if (!cloudState.connected || !cloudState.user) return;
        cloudState.groups = (groupsData || []).map((g) => ({ ...g, is_cloud: true }));
        const savedActive = localStorage.getItem(KEYS.ACTIVE_GROUP);
        cloudState.group = cloudState.groups.find((g) => g.id === savedActive) || cloudState.groups[0];

        if (cloudState.group) {
          localStorage.setItem(KEYS.ACTIVE_GROUP, cloudState.group.id);
          if (cloudState.group.base_currency) window.CurrencyService.setBaseCurrency(cloudState.group.base_currency);
          await refreshGroupMembers(cloudState.group.id);
          saveCachedCloudSnapshot();
          await pullFromCloud();
          if (cloudState.connected && cloudState.group && cloudState.user) {
            subscribeRealtime(cloudState.group.id);
            subscribeCoachRealtime(cloudState.user.id);
          }
        }
      } finally {
        syncInProgress = false;
        syncInFlightPromise = null;
      }
    })();
    return syncInFlightPromise;
  }

  // Supabase PostgREST 1.000 satır sınırını aşan gruplar için sayfalı okuma
  async function fetchAllGroupRows(table, gid, orderCol = null) {
    const PAGE = 1000;
    const all = [];
    let from = 0;
    while (true) {
      let q = supabaseClient.from(table).select('*').eq('group_id', gid);
      if (orderCol) q = q.order(orderCol, { ascending: true });
      const { data, error } = await q.range(from, from + PAGE - 1);
      if (error) throw error;
      if (!Array.isArray(data) || !data.length) break;
      all.push(...data);
      if (data.length < PAGE) break;
      from += PAGE;
    }
    return all;
  }

  async function pullFromCloud() {
    if (!supabaseClient || !cloudState.group || !cloudState.connected) return;
    const gid = cloudState.group.id;
    const myPullToken = ++pullGen;
    // Önce çevrimdışıyken bekleyen yerel değişiklikleri buluta gönder; başarısızsa yerel veriyi ezme
    if (hasPendingSync(gid)) {
      const flushed = await flushPendingSync(gid);
      if (!flushed.ok) return;
    }
    if (myPullToken !== pullGen || !cloudState.connected || !cloudState.group || cloudState.group.id !== gid) return;
    const [txs, cards, goals, cats] = await Promise.all([
      fetchAllGroupRows('transactions', gid, 'due_date'),
      fetchAllGroupRows('credit_cards', gid),
      fetchAllGroupRows('savings_goals', gid),
      fetchAllGroupRows('custom_categories', gid)
    ]);

    if (myPullToken !== pullGen || !cloudState.connected || !cloudState.group || cloudState.group.id !== gid) return;

    if (Array.isArray(cards)) {
      replaceGroupCards(gid, cards.map((c) => ({ ...c, credit_limit: Number(c.credit_limit) })));
    }
    if (Array.isArray(txs)) {
      replaceGroupTransactions(gid, txs.map((t) => ({ ...t, amount: Number(t.amount) })));
    }
    if (Array.isArray(goals)) {
      replaceGroupGoals(gid, goals.map((g) => ({
        ...g,
        target_amount: Number(g.target_amount),
        current_amount: Number(g.current_amount),
        monthly_contribution: Number(g.monthly_contribution),
        annual_inflation: Number(g.annual_inflation),
        annual_return: Number(g.annual_return)
      })));
    }
    if (Array.isArray(cats)) {
      replaceGroupCategories(gid, cats.map((c) => ({ id: c.id, group_id: gid, type: c.type, name: c.name, subs: c.subcategories || [], color: c.color })));
    }
    await pullCoachFromCloud(false, false);
    if (myPullToken !== pullGen || !cloudState.connected || !cloudState.group || cloudState.group.id !== gid) return;
    await pullExtensionsFromCloud(gid, false, false);
    notifyChange();
  }


  async function importActiveGroupData({ transactions = [], cards = [], goals = [], customCategories = [] }) {
    const gid = getActiveGroupId();
    const uid = cloudState.user ? cloudState.user.id : null;
    const nowIso = new Date().toISOString();
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const hexColorRe = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
    const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
    const validCurrencies = (window.CurrencyService && window.CurrencyService.CURRENCY_META)
      ? window.CurrencyService.CURRENCY_META
      : { TRY: true, USD: true, EUR: true, GBP: true, GA: true, XAG: true };
    const safeCur = (c) => {
      const code = String(c || 'TRY').toUpperCase().trim();
      return validCurrencies[code] ? code : 'TRY';
    };
    const safeClr = (c, fb) => {
      const s = String(c || '').trim();
      return hexColorRe.test(s) ? s : fb;
    };
    const safeDate = (d) => {
      const s = String(d || '').slice(0, 10);
      return isoDateRe.test(s) ? s : todayISO();
    };

    // Başka gruplarda aynı UUID zaten varsa üzerine yazmamak için çakışma kümesi oluştur
    const otherGroupIds = new Set([
      ...migrateMissingGroupIds(KEYS.CARDS).filter((r) => r.group_id !== gid).map((r) => r.id),
      ...migrateMissingGroupIds(KEYS.TX).filter((r) => r.group_id !== gid).map((r) => r.id),
      ...migrateMissingGroupIds(KEYS.GOALS).filter((r) => r.group_id !== gid).map((r) => r.id),
      ...migrateMissingGroupIds(KEYS.CATS).filter((r) => r.group_id !== gid).map((r) => r.id)
    ]);
    const otherSeriesIds = new Set(
      migrateMissingGroupIds(KEYS.TX).filter((r) => r.group_id !== gid && r.series_id).map((r) => r.series_id)
    );

    const idMap = {};
    const ensureUuid = (raw, isSeries = false) => {
      if (!raw) return uuid();
      const key = String(raw);
      if (idMap[key]) return idMap[key];
      const collides = isSeries ? otherSeriesIds.has(key) : otherGroupIds.has(key);
      if (uuidRe.test(key) && !collides) {
        idMap[key] = key;
        return key;
      }
      const fresh = uuid();
      idMap[key] = fresh;
      return fresh;
    };

    const normCards = (cards || []).map((c) => ({
      id: ensureUuid(c.id),
      group_id: gid,
      name: String(c.name || 'Kredi Kartı').trim(),
      last4: String(c.last4 || '').replace(/\D/g, '').slice(-4),
      credit_limit: Math.max(0, Number(c.credit_limit || 0) || 0),
      currency: safeCur(c.currency),
      cutoff_day: Math.min(31, Math.max(1, parseInt(c.cutoff_day || 15, 10) || 15)),
      due_day: Math.min(31, Math.max(1, parseInt(c.due_day || 25, 10) || 25)),
      color: safeClr(c.color, '#0f172a'),
      updated_at: c.updated_at || nowIso
    }));

    const cardIdSet = new Set([...getLocalCards().map((c) => c.id), ...normCards.map((c) => c.id)]);

    const normTxs = (transactions || []).map((t) => {
      const mappedCard = t.card_id ? ensureUuid(t.card_id) : null;
      return {
        id: ensureUuid(t.id),
        group_id: gid,
        series_id: t.series_id ? ensureUuid(t.series_id, true) : null,
        card_id: mappedCard && cardIdSet.has(mappedCard) ? mappedCard : null,
        type: t.type === 'income' ? 'income' : 'expense',
        title: String(t.title || 'Kayıt').trim(),
        amount: Math.max(0, Number(t.amount) || 0),
        currency: safeCur(t.currency),
        category: String(t.category || (t.type === 'income' ? 'Diğer Gelir' : 'Diğer Gider')),
        subcategory: String(t.subcategory || ''),
        payment_method: ['card', 'bank', 'cash', 'auto', 'overdraft'].includes(t.payment_method) ? t.payment_method : 'bank',
        due_date: safeDate(t.due_date),
        is_paid: Boolean(t.is_paid),
        paid_at: t.is_paid ? (t.paid_at || nowIso) : null,
        recurrence: ['none', 'monthly', 'weekly', 'yearly'].includes(t.recurrence) ? t.recurrence : 'none',
        installment_index: Math.max(1, parseInt(t.installment_index || 1, 10) || 1),
        installment_total: Math.max(1, parseInt(t.installment_total || 1, 10) || 1),
        notes: String(t.notes || ''),
        updated_at: t.updated_at || nowIso
      };
    });

    const normGoals = (goals || []).map((g) => ({
      id: ensureUuid(g.id),
      group_id: gid,
      title: String(g.title || 'Birikim Hedefi').trim(),
      target_amount: Math.max(1, Number(g.target_amount) || 1000),
      current_amount: Math.max(0, Number(g.current_amount) || 0),
      monthly_contribution: Math.max(0, Number(g.monthly_contribution) || 0),
      currency: safeCur(g.currency),
      annual_inflation: Number(g.annual_inflation ?? 32),
      annual_return: Number(g.annual_return ?? 40),
      start_date: safeDate(g.start_date),
      updated_at: g.updated_at || nowIso
    }));

    const normCats = (customCategories || []).map((c) => ({
      id: ensureUuid(c.id),
      group_id: gid,
      type: c.type === 'income' ? 'income' : 'expense',
      name: String(c.name || '').trim(),
      subs: Array.isArray(c.subs) ? c.subs : (Array.isArray(c.subcategories) ? c.subcategories : []),
      color: safeClr(c.color, '#10b981')
    })).filter((c) => c.name);

    // Yerelde mevcut kayıtlarla ID bazlı birleştir (upsert)
    const mergeById = (existing, incoming) => {
      const map = new Map(existing.map((x) => [x.id, x]));
      incoming.forEach((x) => map.set(x.id, x));
      return Array.from(map.values());
    };

    if (normCards.length) replaceGroupCards(gid, mergeById(getLocalCards(), normCards));
    if (normTxs.length) replaceGroupTransactions(gid, mergeById(getLocalTransactions(), normTxs));
    if (normGoals.length) replaceGroupGoals(gid, mergeById(getLocalGoals(), normGoals));
    if (normCats.length) replaceGroupCategories(gid, mergeById(getCustomCategories(), normCats));

    // Supabase buluta / çevrimdışı kuyruğa 200'lük paketler halinde aktar
    if (cloudState.connected && cloudState.group) {
      if (normCards.length) await cloudUpsertChunked('credit_cards', normCards.map((r) => ({ ...r, created_by: r.created_by || uid })), gid);
      if (normTxs.length) await cloudUpsertChunked('transactions', normTxs.map((r) => ({ ...r, created_by: r.created_by || uid })), gid);
      if (normGoals.length) await cloudUpsertChunked('savings_goals', normGoals.map((r) => ({ ...r, created_by: r.created_by || uid })), gid);
      if (normCats.length) {
        await cloudUpsertChunked('custom_categories', normCats.map((c) => ({
          id: c.id, group_id: gid, type: c.type, name: c.name, subcategories: c.subs, color: c.color
        })), gid);
      }
    }
    notifyChange();

    return { txCount: normTxs.length, cardCount: normCards.length, goalCount: normGoals.length, catCount: normCats.length };
  }

  async function uploadLocalToCloud() {
    if (!supabaseClient || !cloudState.group) throw new Error('Önce bulut hesabınıza giriş yapın.');
    const gid = cloudState.group.id;
    const uid = cloudState.user.id;
    const cloudGroupIds = new Set((cloudState.groups || []).filter((g) => g && g.is_cloud).map((g) => g.id));
    let localOnlyGroupIds = new Set();
    try {
      const savedGroups = JSON.parse(localStorage.getItem(KEYS.GROUPS) || '[]');
      if (Array.isArray(savedGroups)) {
        savedGroups.forEach((g) => {
          if (g && g.id && !g.is_cloud && !cloudGroupIds.has(g.id)) localOnlyGroupIds.add(g.id);
        });
      }
    } catch (e) {}
    const isLocalOnlyRow = (r) => r && r.group_id && !cloudGroupIds.has(r.group_id) && (localOnlyGroupIds.size === 0 || localOnlyGroupIds.has(r.group_id));

    // Sadece buluta ait olmayan (yerel) grupların kayıtlarını aktif bulut grubuna aktar
    const localCards = getLocalCards(true).filter(isLocalOnlyRow);
    const localTxs = getLocalTransactions(true).filter(isLocalOnlyRow);
    const localGoals = getLocalGoals(true).filter(isLocalOnlyRow);
    const localCats = migrateMissingGroupIds(KEYS.CATS).filter(isLocalOnlyRow);
    const validCardIds = new Set([...getLocalCards().map((c) => c.id), ...localCards.map((c) => c.id)]);

    const upsert200 = async (table, rows) => {
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await supabaseClient.from(table).upsert(rows.slice(i, i + 200));
        if (error) throw error;
      }
    };

    if (localCards.length) {
      const cRows = localCards.map((c) => ({
        id: c.id,
        group_id: gid,
        name: c.name,
        last4: c.last4 || '',
        credit_limit: Number(c.credit_limit || 0),
        currency: c.currency || 'TRY',
        cutoff_day: c.cutoff_day || 15,
        due_day: c.due_day || 25,
        color: c.color || '#0f172a',
        created_by: uid,
        updated_at: c.updated_at || new Date().toISOString()
      }));
      await upsert200('credit_cards', cRows);
    }

    if (localTxs.length) {
      const rows = localTxs.map((t) => ({
        id: t.id,
        group_id: gid,
        series_id: t.series_id || null,
        card_id: (t.card_id && validCardIds.has(t.card_id)) ? t.card_id : null,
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
      await upsert200('transactions', rows);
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
        annual_return: Number(g.annual_return ?? 40),
        start_date: g.start_date || todayISO(),
        created_by: uid,
        updated_at: g.updated_at || new Date().toISOString()
      }));
      await upsert200('savings_goals', gRows);
    }

    if (localCats.length) {
      const catRows = localCats.map((c) => ({
        id: c.id,
        group_id: gid,
        type: c.type === 'income' ? 'income' : 'expense',
        name: c.name,
        subcategories: Array.isArray(c.subs) ? c.subs : (Array.isArray(c.subcategories) ? c.subcategories : []),
        color: c.color || '#10b981'
      }));
      await upsert200('custom_categories', catRows);
    }
    await pullFromCloud();
  }

  async function joinSharedGroup(inviteCode, displayName) {
    if (!supabaseClient || !cloudState.user) throw new Error('Önce giriş yapın.');
    const { data: newGroupId, error } = await supabaseClient.rpc('join_group_by_code', {
      p_code: inviteCode,
      p_display_name: displayName || cloudState.user.user_metadata?.full_name || cloudState.user.user_metadata?.name || cloudState.user.user_metadata?.display_name || cloudState.user.email.split('@')[0]
    });
    if (error) throw error;

    const { data: groupData } = await supabaseClient.from('budget_groups').select('*').eq('id', newGroupId).single();
    if (groupData && !cloudState.groups.some((g) => g.id === groupData.id)) {
      cloudState.groups.push({ ...groupData, is_cloud: true });
    }
    await setActiveGroup(newGroupId);
    return groupData;
  }

  function subscribeRealtime(groupId) {
    if (!supabaseClient) return;
    if (realtimeChannel) supabaseClient.removeChannel(realtimeChannel);
    const schedulePull = () => {
      if (!cloudState.connected || !cloudState.group || cloudState.group.id !== groupId) return;
      if (realtimePullTimer) clearTimeout(realtimePullTimer);
      realtimePullTimer = setTimeout(() => {
        realtimePullTimer = null;
        if (!cloudState.connected || !cloudState.group || cloudState.group.id !== groupId) return;
        pullFromCloud().catch((e) => console.warn('Realtime pull deferred:', e));
      }, 400);
    };
    realtimeChannel = supabaseClient
      .channel(`artieksi-group-${groupId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions', filter: `group_id=eq.${groupId}` }, schedulePull)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'credit_cards', filter: `group_id=eq.${groupId}` }, schedulePull)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'savings_goals', filter: `group_id=eq.${groupId}` }, schedulePull)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'custom_categories', filter: `group_id=eq.${groupId}` }, schedulePull)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_extensions', filter: `group_id=eq.${groupId}` }, () => {
        if (!cloudState.connected || !cloudState.group || cloudState.group.id !== groupId) return;
        pullExtensionsFromCloud(groupId, false, true);
      })
      .subscribe();
  }


  // ==================== FİNANS TESTİ & DENGE YOLCULUĞU BULUT SENKRONU ====================
  function isMissingCoachTableError(err) {
    if (!err) return false;
    const msg = String(err.message || err.details || '').toLowerCase();
    const code = String(err.code || '');
    return code === '42P01' || code === 'PGRST205' || msg.includes('finance_coach_state') && (msg.includes('does not exist') || msg.includes('not find'));
  }

  async function pullCoachFromCloud(forceCloud = false, shouldNotify = true) {
    const FC = window.FinanceCoach;
    if (!supabaseClient || !cloudState.user || !FC) return { ok: false };

    const uid = cloudState.user.id;
    FC.resetForUserSwitch(uid);

    try {
      const { data, error } = await supabaseClient
        .from('finance_coach_state')
        .select('test_history, roadmap_state, updated_at')
        .eq('user_id', uid)
        .maybeSingle();

      if (error) {
        if (isMissingCoachTableError(error)) {
          FC.setSyncStatus('table_missing', 'Supabase SQL tablosu (finance_coach_state) henüz oluşturulmamış.');
        } else {
          FC.setSyncStatus('error', error.message || 'Senkronizasyon hatası');
        }
        if (shouldNotify) notifyChange();
        return { ok: false, error };
      }

      const local = FC.getRawState();
      if (data) {
        const cloudMs = data.updated_at ? new Date(data.updated_at).getTime() : 0;
        const localMs = local.updated_at ? new Date(local.updated_at).getTime() : 0;

        if (forceCloud || !local.updated_at || cloudMs >= localMs) {
          FC.setRawState(data.test_history || [], data.roadmap_state || {}, data.updated_at, uid);
          FC.setSyncStatus('synced', '');
        } else {
          // Çevrimdışıyken yapılan daha yeni yerel değişiklikleri buluta gönder
          await pushCoachToCloud(local, false);
        }
      } else if (FC.hasLocalData()) {
        // Bulutta kayıt yok ama cihazda mevcut test/yolculuk verisi var -> buluta taşı
        await pushCoachToCloud(local, false);
      } else {
        FC.setSyncStatus('synced', '');
      }

      if (shouldNotify) notifyChange();
      return { ok: true };
    } catch (err) {
      FC.setSyncStatus('error', err.message || 'Bağlantı hatası');
      if (shouldNotify) notifyChange();
      return { ok: false, error: err };
    }
  }

  async function pushCoachToCloud(rawState = null, shouldNotify = true) {
    const FC = window.FinanceCoach;
    if (!FC) return { ok: false };
    if (!supabaseClient || !cloudState.user) {
      FC.setSyncStatus('local', '');
      return { ok: false, offline: true };
    }

    const payload = rawState || FC.getRawState();
    const uid = cloudState.user.id;
    const updatedAt = payload.updated_at || new Date().toISOString();
    FC.setSyncStatus('syncing', '');

    try {
      const { error } = await supabaseClient
        .from('finance_coach_state')
        .upsert({
          user_id: uid,
          test_history: Array.isArray(payload.test_history) ? payload.test_history : [],
          roadmap_state: payload.roadmap_state && typeof payload.roadmap_state === 'object' ? payload.roadmap_state : {},
          updated_at: updatedAt
        }, { onConflict: 'user_id' });

      if (error) {
        if (isMissingCoachTableError(error)) {
          FC.setSyncStatus('table_missing', 'Supabase SQL tablosu (finance_coach_state) henüz oluşturulmamış.');
        } else {
          FC.setSyncStatus('error', error.message || 'Kaydedilemedi');
        }
        if (shouldNotify) notifyChange();
        return { ok: false, error };
      }

      FC.setSyncStatus('synced', '');
      if (shouldNotify) notifyChange();
      return { ok: true };
    } catch (err) {
      FC.setSyncStatus('error', err.message || 'Bağlantı hatası');
      if (shouldNotify) notifyChange();
      return { ok: false, error: err };
    }
  }

  function subscribeCoachRealtime(userId) {
    if (!supabaseClient || !userId) return;
    if (coachRealtimeChannel) supabaseClient.removeChannel(coachRealtimeChannel);
    coachRealtimeChannel = supabaseClient
      .channel(`artieksi-coach-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'finance_coach_state', filter: `user_id=eq.${userId}` },
        () => pullCoachFromCloud(true, true)
      )
      .subscribe();
  }


  // ==================== VARLIKLAR & KATEGORİ LİMİTLERİ BULUT SENKRONU ====================
  function isMissingExtTableError(err) {
    if (!err) return false;
    const msg = String(err.message || err.details || '').toLowerCase();
    const code = String(err.code || '');
    return code === '42P01' || code === 'PGRST205' || (msg.includes('group_extensions') && (msg.includes('does not exist') || msg.includes('not find')));
  }

  async function pullExtensionsFromCloud(groupId = null, forceCloud = false, shouldNotify = true) {
    const EXT = window.ExtensionsService;
    const gid = groupId || (cloudState.group ? cloudState.group.id : null);
    if (!supabaseClient || !gid || !EXT) return { ok: false };

    try {
      const { data, error } = await supabaseClient
        .from('group_extensions')
        .select('assets, category_limits, net_worth_history, updated_at')
        .eq('group_id', gid)
        .maybeSingle();

      if (error) {
        if (isMissingExtTableError(error)) {
          EXT.setSyncStatus('table_missing', 'Varlıklar ve kategori limitleri şimdilik cihazınızda saklanıyor.');
        } else {
          EXT.setSyncStatus('error', error.message || 'Senkronizasyon hatası');
        }
        if (shouldNotify) notifyChange();
        return { ok: false, error };
      }

      const local = EXT.getGroupRawState(gid);
      const localHasMeta = typeof EXT.hasLocalMetaData === 'function' && EXT.hasLocalMetaData();
      const cloudHasMeta = Boolean(data && data.category_limits && typeof data.category_limits === 'object' && data.category_limits.__artieksi_meta__);

      if (data) {
        const cloudMs = data.updated_at ? new Date(data.updated_at).getTime() : 0;
        const localMs = local.updated_at ? new Date(local.updated_at).getTime() : 0;
        if (forceCloud || !local.updated_at || cloudMs >= localMs) {
          EXT.setGroupRawState(gid, data);
          if (!cloudHasMeta && localHasMeta) {
            await pushUserSettingsToCloud();
          } else {
            EXT.setSyncStatus('synced', '');
          }
        } else {
          await pushExtensionsToCloud(gid, local, false);
        }
      } else if (EXT.hasLocalGroupData(gid)) {
        await pushExtensionsToCloud(gid, local, false);
        if (hasCustomizedSettings()) await pushUserSettingsToCloud();
      } else {
        EXT.setSyncStatus('synced', '');
      }

      const authHasSettings = Boolean(cloudState.user && cloudState.user.user_metadata && cloudState.user.user_metadata.artieksi_settings);
      if (!authHasSettings && hasCustomizedSettings()) {
        await pushUserSettingsToCloud();
      }

      if (shouldNotify) notifyChange();
      return { ok: true };
    } catch (err) {
      EXT.setSyncStatus('error', err.message || 'Bağlantı hatası');
      if (shouldNotify) notifyChange();
      return { ok: false, error: err };
    }
  }

  async function pushExtensionsToCloud(groupId = null, rawState = null, shouldNotify = false) {
    const EXT = window.ExtensionsService;
    const gid = groupId || (cloudState.group ? cloudState.group.id : null);
    if (!EXT) return { ok: false };
    if (!supabaseClient || !cloudState.connected || !gid) {
      EXT.setSyncStatus('local', '');
      return { ok: false, offline: true };
    }

    const payload = rawState || EXT.getGroupRawState(gid);
    try {
      const { error } = await supabaseClient
        .from('group_extensions')
        .upsert({
          group_id: gid,
          assets: Array.isArray(payload.assets) ? payload.assets : [],
          category_limits: payload.category_limits && typeof payload.category_limits === 'object' ? payload.category_limits : {},
          net_worth_history: Array.isArray(payload.net_worth_history) ? payload.net_worth_history : [],
          updated_at: payload.updated_at || new Date().toISOString()
        }, { onConflict: 'group_id' });

      if (error) {
        if (isMissingExtTableError(error)) {
          EXT.setSyncStatus('table_missing', 'Varlıklar ve kategori limitleri şimdilik cihazınızda saklanıyor.');
        } else {
          EXT.setSyncStatus('error', error.message || 'Kaydedilemedi');
        }
        if (shouldNotify) notifyChange();
        return { ok: false, error };
      }

      EXT.setSyncStatus('synced', '');
      if (shouldNotify) notifyChange();
      return { ok: true };
    } catch (err) {
      EXT.setSyncStatus('error', err.message || 'Bağlantı hatası');
      if (shouldNotify) notifyChange();
      return { ok: false, error: err };
    }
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
    getClosedPeriods,
    isPeriodClosed,
    markPeriodClosed,
    hasCustomizedSettings,
    applyCloudSettings,
    pushUserSettingsToCloud,
    updateGroupBaseCurrency,
    getCategoryOverrides,
    applyCloudCategoryOverrides,
    applyCloudSavingsHistory,
    getGroups,
    getActiveGroup,
    getActiveGroupId,
    setActiveGroup,
    createGroup,
    renameGroup,
    getLocalTransactions,
    replaceGroupTransactions,
    getLocalCards,
    replaceGroupCards,
    getLocalGoals,
    replaceGroupGoals,
    getCustomCategories,
    getAllCategories,
    addCustomCategory,
    updateCategory,
    deleteCategory,
    resetDefaultCategories,
    getSavingsHistory,
    addSavingsHistory,
    deleteSavingsHistory,
    saveCard,
    deleteCard,
    markCardCyclePaid,
    getSeriesTransactions,
    addTransaction,
    updateTransaction,
    extendSeriesWithPending,
    extendSeriesFromEnd,
    trimSeriesFromEnd,
    togglePaid,
    recordPartialPayment,
    batchUpdateTransactions,
    batchDeleteTransactions,
    deleteTransaction,
    saveGoal,
    deleteGoal,
    hasSampleData,
    loadSampleData,
    clearSampleData,
    clearLocalData,
    getSupabaseConfig,
    saveSupabaseConfig,
    getSupabaseClient,
    getRememberMe,
    setRememberMe,
    getRememberedEmail,
    restoreCachedSessionSync,
    isAuthChecked,
    initSupabase,
    signIn,
    signUp,
    resetPassword,
    updatePassword,
    isRecoveryMode,
    exitRecoveryMode,
    signOut,
    pullFromCloud,
    flushPendingSync,
    hasPendingSync,
    pullCoachFromCloud,
    pushCoachToCloud,
    pullExtensionsFromCloud,
    pushExtensionsToCloud,
    importActiveGroupData,
    uploadLocalToCloud,
    joinSharedGroup,
    getCloudState,
    onChange
  };
})();
