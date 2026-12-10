# ArtıEksi v2.0 — Tam Özellikli Gelir, Gider & Ödeme Takibi (iOS PWA + Supabase)

Tüm özellikler hiçbir abonelik veya kayıt sınırı olmadan tek pakette:

- **Çoklu Bütçe Grubu (Hesap Geçişi):** Kişisel, Aile, İş vb. sınırsız bütçe grubu oluşturup üst çubuktan tek dokunuşla geçiş yapın; dilediğiniz grubu 6 haneli davet koduyla canlı (Realtime) paylaşın.
- **Kredi Kartları & Ekstre Takibi:** Kart bazlı limit, hesap kesim günü ve son ödeme günü takibi; güncel dönem ekstresini tek tıkla ödendi işaretleme ve takvimde kesim/son ödeme işareti.
- **Taksit, Fatura, Abonelik & Seri Geçmişi:** Anlık ödeme modu, taksit ilerleme çubuğu, *"Sadece bu ödeme / Bu ve sonrakiler"* düzenleme-silme ve her tekrarlayan kaydın altında tüm geçmiş/gelecek ödemelerini gösteren **Seri Geçmişi** paneli.
- **Seçili Ay & Tüm Zamanlar Görünümü:** İster aylık ister tüm zamanların birleşik gelir/gider listesini aylık alt toplamlarla inceleyin.
- **Gerçek SVG Sankey Akış Diyagramı & 12 Aylık Projeksiyon:** Gelir kaynaklarından gider kategorilerine ve birikime akan interaktif Sankey diyagramı, 12 aylık grafik, kategori/alt kategori kırılımı ve **Bugünün Parasıyla Alım Gücü** analizi.
- **Enflasyonlu Birikim Planlayıcı:** Enflasyon ve getiri oranıyla gerçek hedef tarihini hesaplayın; başlangıç tarihini geriye alarak planlarınızı geçmişten yeniden simüle edin.
- **20+ Dünya Para Birimi + Canlı Altın/Gümüş Kuru:** TRY, USD, EUR, GBP, CHF, CAD, AUD, JPY, SAR, AED, AZN, RUB, CNY, SEK, NOK, DKK, PLN, BGN, Gram Altın ve Gram Gümüş.
- **Arka Plan iOS Web Push + Takvim (.ics) + PDF/CSV/JSON:** Uygulama kapalıyken bile iPhone kilit ekranına bildirim gönderen Supabase Edge Function altyapısı (`PUSH_KURULUM.md`).

---

## GitHub Pages + Supabase Hızlı Kurulum

1. **Supabase:** `supabase_schema.sql` dosyasını Supabase → SQL Editor'de çalıştırın.
2. **GitHub Pages:** `artieksi-pwa` klasörünün **içindeki** tüm dosya ve alt klasörleri Public bir GitHub reposunun kök dizinine yükleyin → **Settings → Pages → main / (root)** seçip kaydedin.
3. **iPhone Kurulumu:** `https://kullaniciadin.github.io/depo-adin/` adresini Safari'de açın → **Paylaş → Ana Ekrana Ekle**.
4. **Arka Plan Bildirimi (İsteğe Bağlı):** `PUSH_KURULUM.md` adımlarını uygulayın.
