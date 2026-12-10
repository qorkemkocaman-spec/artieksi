# ArtıEksi — Arka Plan iOS Web Push Bildirim Kurulumu

iPhone'da (iOS 16.4+) **ArtıEksi** uygulaması kapalıyken bile ödeme günü geldiğinde kilit ekranına otomatik bildirim düşmesi için aşağıdaki 4 adımı bir kez yapmanız yeterlidir.

*(Not: Bu kurulum isteğe bağlıdır. Yapmadan da uygulama içi hatırlatmaları ve tek tıkla **iPhone Takvim (.ics)** alarmlarını kullanabilirsiniz.)*

---

## 1. VAPID Anahtar Çifti Oluşturun
Bilgisayarınızda terminalde şu tek komutu çalıştırın:

```bash
npx web-push generate-vapid-keys
```

Çıktıda iki anahtar alacaksınız:
- **Public Key** → Uygulamada `Ayarlar → Web Push VAPID Public Key` alanına (veya `js/config.js` içine) yazılır.
- **Private Key** → Sadece Supabase Secrets içine eklenir, **asla GitHub'a yüklenmez**.

---

## 2. Supabase Edge Function'ı Yayınlayın
Terminalde `artieksi-pwa` klasörü içindeyken:

```bash
# Supabase CLI ile giriş yapıp projeyi bağlayın
npx supabase login
npx supabase link --project-ref <SUPA_PROJE_REF_ID>

# Gizli anahtarları Supabase'e kaydedin
npx supabase secrets set \
  VAPID_PUBLIC_KEY="<PUBLIC_KEY>" \
  VAPID_PRIVATE_KEY="<PRIVATE_KEY>" \
  VAPID_SUBJECT="mailto:eposta@adresiniz.com" \
  CRON_SECRET="kendiniz-belirlediginiz-guclu-sifre"

# Bildirim fonksiyonunu yayınlayın
npx supabase functions deploy send-payment-reminders --no-verify-jwt
```

---

## 3. Günlük Otomatik Tetikleyiciyi (Cron) Kurun
Supabase Dashboard → **Database → Extensions** bölümünden **`pg_cron`** ve **`pg_net`** eklentilerini açın. Ardından **SQL Editor** ekranında şu sorguyu çalıştırın (her sabah Türkiye saatiyle 09:00 / UTC 06:00 çalışır):

```sql
select cron.schedule(
  'artieksi-gunluk-bildirim',
  '0 6 * * *',
  $$
  select net.http_post(
    url := 'https://<SUPA_PROJE_REF_ID>.supabase.co/functions/v1/send-payment-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', 'kendiniz-belirlediginiz-guclu-sifre'
    ),
    body := '{}'::jsonb
  );
  $$
);
```

---

## 4. iPhone'da Aktifleştirin
1. **ArtıEksi**'yi iPhone Safari'den açıp **Paylaş → Ana Ekrana Ekle** ile kurun.
2. Ana ekrandaki **ArtıEksi** simgesinden uygulamayı açın.
3. **Ayarlar** sekmesinde Supabase hesabınıza giriş yapın.
4. **Web Push VAPID Public Key** alanına Public Key'i kaydedin ve **🔔 Bildirimleri Aç** butonuna dokunun.
5. **🧪 Test Bildirimi** butonuna dokunduğunuzda kilit ekranınıza anlık test bildirimi düşecektir.
