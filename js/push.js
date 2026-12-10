// Arka Plan Web Push Abonelik Yöneticisi (iOS 16.4+ PWA + Supabase Edge Function)
window.PushService = (() => {
  const VAPID_KEY_STORAGE = 'artieksi_vapid_pub_v2';

  function getVapidPublicKey() {
    return localStorage.getItem(VAPID_KEY_STORAGE) || window.ARTIEKSI_CONFIG.VAPID_PUBLIC_KEY || '';
  }

  function saveVapidPublicKey(key) {
    localStorage.setItem(VAPID_KEY_STORAGE, (key || '').trim());
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  function isSupported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  async function getActiveSubscription() {
    if (!isSupported()) return null;
    try {
      const reg = await navigator.serviceWorker.ready;
      return await reg.pushManager.getSubscription();
    } catch (e) {
      return null;
    }
  }

  async function subscribe(reminderDaysBefore = 1, reminderHour = 9) {
    if (!isSupported()) {
      throw new Error('Bu tarayıcı arka plan Web Push desteklemiyor. iPhone kullanıyorsanız önce Safari > Paylaş > Ana Ekrana Ekle ile kurup ana ekrandan açın.');
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Bildirim izni verilmedi.');

    const vapidKey = getVapidPublicKey();
    if (!vapidKey) {
      // VAPID yoksa sadece uygulama içi yerel hatırlatmayı aktif et
      window.StorageService.saveSettings({ notificationsEnabled: true, reminderDaysBefore, reminderHour });
      return { mode: 'local_only' };
    }

    const cs = window.StorageService.getCloudState();
    const client = window.StorageService.getSupabaseClient();
    if (!cs.connected || !cs.user || !client) {
      throw new Error('Arka plan Web Push için önce Supabase bulut hesabınıza giriş yapın.');
    }

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey)
      });
    }

    const json = sub.toJSON();
    const { error } = await client.from('push_subscriptions').upsert({
      user_id: cs.user.id,
      endpoint: sub.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      reminder_days_before: Number(reminderDaysBefore),
      reminder_hour: Number(reminderHour),
      enabled: true,
      updated_at: new Date().toISOString()
    }, { onConflict: 'endpoint' });

    if (error) throw error;
    window.StorageService.saveSettings({ notificationsEnabled: true, reminderDaysBefore, reminderHour });
    return { mode: 'web_push', subscription: sub };
  }

  async function unsubscribe() {
    const sub = await getActiveSubscription();
    const client = window.StorageService.getSupabaseClient();
    if (sub) {
      if (client) {
        await client.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      }
      await sub.unsubscribe();
    }
    window.StorageService.saveSettings({ notificationsEnabled: false });
  }

  async function sendTestPush() {
    const client = window.StorageService.getSupabaseClient();
    const cs = window.StorageService.getCloudState();
    if (client && cs.connected && getVapidPublicKey()) {
      const { data, error } = await client.functions.invoke('send-payment-reminders', {
        body: { test: true }
      });
      if (error) throw error;
      return { mode: 'cloud', data };
    }
    // Yerel test bildirimi
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('ArtıEksi — Yerel Bildirim Testi ✓', {
        body: 'Uygulama içi hatırlatmalar aktif! Kapalıyken bildirim için VAPID + Edge Function kurabilirsiniz.',
        icon: './icons/icon-192.png'
      });
      return { mode: 'local' };
    }
    throw new Error('Önce bildirim izni verin.');
  }

  return {
    getVapidPublicKey,
    saveVapidPublicKey,
    isSupported,
    getActiveSubscription,
    subscribe,
    unsubscribe,
    sendTestPush
  };
})();
