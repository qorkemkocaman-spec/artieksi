# ArtıEksi — Gelir, Gider & Ödeme Takibi (iOS PWA + Supabase)

Faturalar, krediler, taksitler, abonelikler, takvim görünümü, gelecek 12 aylık projeksiyon, nakit akışı, çoklu para birimi, bugünün parasıyla alım gücü analizi, enflasyonlu birikim planlayıcı, PDF/CSV/Takvim (.ics) dışa aktarma ve canlı ortak bütçe özelliklerini **sınırsız ve reklamsız** olarak sunan tam PWA projesidir.

---

## Kurulum (5 Dakika)

### 1. Supabase Bulut ve Ortak Bütçe Kurulumu (Ücretsiz)
1. [supabase.com](https://supabase.com) üzerinden ücretsiz bir proje oluşturun.
2. Sol menüden **SQL Editor → New Query** ekranına girin.
3. Bu paketteki **`supabase_schema.sql`** dosyasının tamamını yapıştırıp **Run** butonuna basın.
4. Sol menüden **Project Settings → API** bölümüne girip iki bilgiyi kopyalayın:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **anon / public key**
5. İsterseniz bu bilgileri doğrudan `js/config.js` dosyasındaki `SUPABASE_URL` ve `SUPABASE_ANON_KEY` alanlarına yazabilirsiniz; ya da boş bırakıp uygulama açıldıktan sonra **Ayarlar → Supabase Proje Bağlantı Ayarları** ekranından girebilirsiniz.
6. *(İsteğe bağlı hızlandırma)* Test aşamasında e-posta onayı beklemeden hemen giriş yapmak için Supabase'de **Authentication → Providers → Email → Confirm email** seçeneğini kapatabilirsiniz.

### 2. İnternete Yayınlama (Ücretsiz HTTPS — iPhone PWA için şart)
Derleme (`npm build`) gerektirmez, doğrudan statik dosya olarak çalışır:
- **Netlify Drop (En Hızlı):** [app.netlify.com/drop](https://app.netlify.com/drop) sayfasına bu `artieksi-pwa` klasörünü sürükleyip bırakın. Anında HTTPS adresiniz hazır olur.
- **GitHub + Vercel / Cloudflare Pages:** Klasörü yeni bir GitHub deposuna yükleyip Vercel veya Cloudflare Pages'e bağlayın (Framework Preset: `Other`, Build Command: boş).

### 3. iPhone Ana Ekranına Uygulama Gibi Ekleme
1. Yayınladığınız HTTPS adresini **iPhone Safari** ile açın.
2. Alt ortadaki **Paylaş** (yukarı ok) simgesine dokunun.
3. **"Ana Ekrana Ekle"** seçeneğine dokunup **Ekle** deyin.
4. Ana ekrandaki **ArtıEksi** simgesinden açtığınızda tarayıcı çubukları olmadan tam ekran iOS uygulaması gibi çalışır.

### 4. Ortak Bütçe (Aile / Eş ile Canlı Senkronizasyon)
1. İlk cihazda **Ayarlar → Supabase Bulut** bölümünden kayıt olup giriş yapın. Otomatik olarak 6 haneli bir **Ortak Bütçe Davet Kodu** oluşur.
2. İkinci cihazda farklı bir hesapla giriş yapıp bu davet kodunu **"Gruba Katıl"** kutusuna girin.
3. Artık her iki cihazdan eklenen veya ödendi olarak işaretlenen tüm kayıtlar **anlık (Realtime)** olarak senkronize olur.
