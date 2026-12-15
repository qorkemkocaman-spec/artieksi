# ArtıEksi v3.9.19 — Kapsamlı Kişisel & Aile Finans Yönetimi (PWA + Supabase)

Tüm gelir, gider, kredi kartı ekstresi, taksit, Ek Hesap (KMH), varlık ve birikim takibini hiçbir abonelik sınırı olmadan tek bir çevrimdışı destekli uygulamada (iOS/Android/Masaüstü PWA) birleştiren açık finans uygulaması.

---

## Öne Çıkan Özellikler (`v3.9.19`)

### 1. 7 Banka İçin Cihaz İçi Ekstre İçe Aktarma & Çoklu Kuyruk
- **Desteklenen Bankalar (PDF / HTML / Excel / CSV):** **İş Bankası**, **Ziraat Bankası** (PDF & HTML), **Yapı Kredi**, **Kuveyt Türk**, **Enpara**, **QNB** (İngilizce/ABD ondalık biçimi dahil) ve **Akbank Axess** (EBCDIC Type3 özel yazı tipi çözücüsüyle).
- **%100 Cihaz İçi Gizlilik:** Ekstre dosyalarınız hiçbir sunucuya yüklenmez; tarayıcınızda yerel olarak okunur.
- **Çoklu PDF Sıralı Aktarım:** Aynı anda birden fazla bankanın ekstresini seçip tek kuyrukta sırayla onaylayarak aktarabilirsiniz.
- **Otomatik Kart Eşleştirme & Yeni Kart Oluşturma:** Son 4 hane, kart adı, kart limiti, kesim ve son ödeme günü ekstreden otomatik okunur; kayıtlı olmayan kart tek tıkla yeni kart olarak eklenir.
- **Mükerrer Ekstre Koruması:** Aynı kart ve dönem için zaten kayıtlı bir ekstre varsa uyarı verir ve üzerine yazma seçeneği sunar.
- **Ekstre Detay Çekmecesi:** Ana ekstre borcu tek gider satırında (Ödeme: Banka/EFT) tutulur; altında harcama çekmecesi açılır. Çekmece içinden arama yapabilir, harcamayı **düzenleyebilir**, **silebilir**, **iki kategoriye bölebilir (`✂️`)**, **yeni kalem ekleyebilir** ve kategori değiştirdiğinizde işyerini otomatik kural olarak öğretebilirsiniz.

### 2. Maaş Dönemi, Ek Ders Eşleştirmesi ve Tutar Bekleniyor
- **Özel Bütçe Dönemi (1–28. Gün):** Maaş gününüzü (ör. ayın **15'i**) seçerek tüm özet, grafik ve analizleri `15 Ara – 14 Oca` gibi gerçek maaş dönemine göre izleyin.
- **Dönem Kaydırma (`Sonraki Maaş Dönemine Dahil Et`):** Ayın 5–10'u arasında yatan Ek Ders gibi gelirleri takvimde gerçek yattığı günde tutarken, bütçe ve analizde ayın 15'indeki maaş dönemine dahil edin.
- **Özelleştirilebilir "Tutar Bekleniyor" (1–60 Ay):** Kreş, fatura veya değişken gelirler için istediğiniz ay sayısı kadar (ör. 10 ay) gelecek dönem kayıtlarını otomatik oluşturun ve **Hızlı Güncelle** ekranından topluca doldurun.
- **Hızlı Seri Yönetimi:** Tekrarlayan kayıtları sonundan istediğiniz kadar **uzatın (`+ Uzat`)** veya ödenmemiş ayları **kısaltın (`🗑️ Kısalt`)**.
- **Renkli Görsel Ayrım:** Gelirler **mavi**, giderler **bordo** tonlarla net biçimde ayrıştırılır.

### 3. Kredi Kartları, Ek Hesap (KMH) ve Net Servet
- **Kredi Kartı Takibi & Gelecek Ay Tahmini Kart Yükü:** Güncel kesilmiş dönem borcu, kalan limit, son ödeme geri sayımı ve devam eden ekstre taksitleri + ortalama peşin harcamaya göre **Gelecek Ay Tahmini Kart Yükü** göstergesi.
- **Ek Hesap / Avans (KMH — Eksi Bakiye):** Eksi bakiyeli hesaplar için limit, aylık faiz oranı ve Türkiye **%15 KKDF + %15 BSMV** vergi çarpanıyla **günlük / 30 günlük tahmini faiz maliyeti**, hızlı `− Eksiye Kullan` / `+ Geri Öde` işlemleri ve üstteki **Aylık Kalan Gelir** barına otomatik yansıma.
- **Varlıklarım & Net Servet:** Nakit, 20+ döviz, canlı gram altın/gümüş, fon, BES ve gayrimenkul varlıklarınızdan planlı borçlar + Ek Hesap düşülerek Net Servet grafiği oluşturulur.

### 4. Gelişmiş Analiz, Abonelik Dedektörü ve Yıllık Karne
- **Harcama Tarihi / Ödeme Tarihi Geçişi:** Ekstre harcamalarını ister gerçek alışveriş tarihinin düştüğü dönemde, ister ekstre ödeme döneminde analiz edin (taksitler daima ekstrenin ait olduğu döneme işlenir).
- **Ekstre Taksitlerinin 5 Yıllık Projeksiyona Yansıması:** Ekstrelerdeki devam eden taksitler **Gelecek Projeksiyonu** ve **🕊️ Özgürlüğe Kalan Süre** hesabına otomatik dağıtılır.
- **İnteraktif Artı Güç & Kartopu/Çığ:** Ödeme Gücü Değişimi ekranında herhangi bir aya tıklayarak o ay tam olarak hangi taksit/borçların bittiğini görün; Kartopu ve Çığ erken kapama stratejilerini karşılaştırın.
- **Abonelik & Zam Dedektörü:** Ekstrelerden tekrarlayan abonelikleri (dijital platform, GSM, internet, bulut vb.) otomatik bulur; aylık/yıllık maliyetini ve sessiz zamları (`🔺 Zam`) raporlar.
- **Yıllık Finans Karnesi & Etiket Maliyetleri:** 12 aylık gelir/gider/tasarruf oranı karnesi, yıllık kategori toplamları ve `#ev`, `#araç`, `#okul`, `#ortak` gibi etiketlerin yıllık maliyet kırılımı.
- **Sankey Akış Diyagramı, Para Haritası (Treemap), What-If Simülatör ve Bugünün Parasıyla Alım Gücü** analizleri.

### 5. Dönem Kapatma, Takvim (`.ics`), Güvenlik ve Tam Bulut Senkronizasyonu
- **Dönem Kapatma Asistanı (`📦 Dönemi Kapat`):** Ödenmemiş kayıtları sonraki döneme taşıyın; artan net bakiyeyi tek tıkla bir varlığa, birikim hedefine, Ek Hesap kapatmaya veya sonraki aya devir olarak aktarın.
- **Telefon Takvimi Hatırlatıcıları (`.ics`):** Yaklaşan faturalar, kredi kartı kesim/son ödeme günleri ve Ek Hesap faiz kesim günlerini 1 gün önce + ödeme sabahı bildirimli `.ics` olarak Apple Takvim / Google Takvim'e aktarın.
- **Tam Bulut Eşitleme (Supabase Realtime):** Tüm işlemler, kartlar, varlıklar, **uygulama ayarları** (dönem başlangıç günü, tema, analiz modu, ana para birimi), **öğrenilen işyeri kuralları** ve kategori düzenlemeleri giriş yaptığınız tüm cihazlarda anında eşitlenir.
- **Uygulama İçi Kılavuz & SSS:** Üst çubuktaki `?` düğmesinden veya Ayarlar'dan aranabilir Kullanım Kılavuzu ve Sıkça Sorulan Sorular ekranına ulaşabilirsiniz.
- **4 Haneli PIN Kilidi & Gizlilik Modu (`👁️`):** Cihaz içi şifreli PIN kilidi ve tek dokunuşla tutar maskeleme.

---

## GitHub Pages + Supabase Kurulum & Güncelleme

### İlk Kurulum
1. **Supabase:** `supabase_schema.sql` dosyasını **Supabase Dashboard → SQL Editor** içine yapıştırıp **RUN** butonuna basın.
2. **Yapılandırma:** `js/config.js` dosyasına kendi Supabase `URL` ve `ANON_KEY` bilgilerinizi girin.
3. **GitHub Pages:** `artieksi-pwa` klasörünün **içindeki** tüm dosya ve alt klasörleri GitHub deponuzun kök dizinine yükleyin → **Settings → Pages → main / (root)** seçip kaydedin.
4. **Mobil Kurulum (iPhone / Android):** Yayınlanan bağlantıyı Safari/Chrome ile açın → **Paylaş → Ana Ekrana Ekle**.

### Sürüm Güncelleme
- Yeni ZIP paketinden **`js/config.js` hariç** tüm dosyaları (veya sürüm notunda belirtilen değişen dosyaları) GitHub deponuzdaki mevcut dosyaların üzerine yazın.
- GitHub Actions yayını tamamlandıktan sonra masaüstünde **`Ctrl + Shift + R`**, mobilde uygulamayı kapatıp tekrar açarak yeni sürümü etkinleştirin (`sw.js` önbelleği otomatik yeniler).
