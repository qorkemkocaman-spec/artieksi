// Supabase Edge Function: send-payment-reminders
// iOS 16.4+ Ana Ekran PWA ve masaüstü tarayıcılar için arka plan ödeme günü bildirimleri.
// Dağıtım: supabase functions deploy send-payment-reminders --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY')!;
    const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY')!;
    const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') || 'mailto:bildirim@artieksi.app';
    const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';

    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
      return new Response(JSON.stringify({ error: 'VAPID anahtarları Supabase Secrets içinde tanımlı değil.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch (_) {}

    // 1) KULLANICI TEST BİLDİRİMİ MODU
    if (body.test === true) {
      const authHeader = req.headers.get('Authorization') || '';
      const token = authHeader.replace(/^Bearer\s+/i, '');
      const { data: userRes, error: uErr } = await admin.auth.getUser(token);
      if (uErr || !userRes?.user) {
        return new Response(JSON.stringify({ error: 'Test bildirimi için giriş yapmalısınız.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const { data: subs } = await admin
        .from('push_subscriptions')
        .select('*')
        .eq('user_id', userRes.user.id)
        .eq('enabled', true);

      let sent = 0;
      for (const sub of subs || []) {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({
              title: 'ArtıEksi — Bildirim Testi ✓',
              body: 'Arka plan ödeme hatırlatmaları bu cihazda sorunsuz çalışıyor!',
              tag: 'artieksi-test'
            })
          );
          sent++;
        } catch (err: any) {
          if (err?.statusCode === 410 || err?.statusCode === 404) {
            await admin.from('push_subscriptions').delete().eq('id', sub.id);
          }
        }
      }

      return new Response(JSON.stringify({ ok: true, sent }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 2) GÜNLÜK ZAMANLANMIŞ CRON MODU
    if (CRON_SECRET && req.headers.get('x-cron-secret') !== CRON_SECRET) {
      return new Response(JSON.stringify({ error: 'Yetkisiz cron çağrısı.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Türkiye saati (UTC+3) bugünün tarihi
    const nowTR = new Date(Date.now() + 3 * 3600 * 1000);
    const todayStr = nowTR.toISOString().slice(0, 10);

    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('*')
      .eq('enabled', true);

    if (!subs || !subs.length) {
      return new Response(JSON.stringify({ ok: true, sent: 0, message: 'Aktif abonelik yok.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    let totalSent = 0;

    for (const sub of subs) {
      const daysAhead = Number(sub.reminder_days_before ?? 1);
      const maxDate = new Date(nowTR.getTime() + daysAhead * 86400000).toISOString().slice(0, 10);

      // Kullanıcının üyesi olduğu tüm bütçe gruplarını bul
      const { data: memberships } = await admin
        .from('group_members')
        .select('group_id')
        .eq('user_id', sub.user_id);

      const groupIds = (memberships || []).map((m) => m.group_id);
      if (!groupIds.length) continue;

      // Yaklaşan veya geciken ödenmemiş giderler
      const { data: dueTxs } = await admin
        .from('transactions')
        .select('title, amount, currency, due_date')
        .in('group_id', groupIds)
        .eq('type', 'expense')
        .eq('is_paid', false)
        .lte('due_date', maxDate)
        .order('due_date', { ascending: true })
        .limit(8);

      if (!dueTxs || !dueTxs.length) continue;

      const overdue = dueTxs.filter((t) => t.due_date < todayStr);
      const upcoming = dueTxs.filter((t) => t.due_date >= todayStr);

      const title = overdue.length
        ? `ArtıEksi: ${overdue.length} gecikmiş, ${upcoming.length} yaklaşan ödeme`
        : `ArtıEksi: ${upcoming.length} yaklaşan ödemeniz var`;

      const summary = dueTxs
        .slice(0, 3)
        .map((t) => `${t.title} (${t.amount} ${t.currency})`)
        .join(' • ');

      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({
            title,
            body: summary + (dueTxs.length > 3 ? ` (+${dueTxs.length - 3} diğer)` : ''),
            tag: `artieksi-daily-${todayStr}`
          })
        );
        totalSent++;
      } catch (err: any) {
        if (err?.statusCode === 410 || err?.statusCode === 404) {
          await admin.from('push_subscriptions').delete().eq('id', sub.id);
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, sent: totalSent, date: todayStr }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
