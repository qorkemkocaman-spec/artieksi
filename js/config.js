// İsterseniz Supabase proje bilgilerinizi doğrudan buraya sabitleyebilirsiniz.
// Boş bırakırsanız uygulama içindeki "Ayarlar > Bulut & Ortak Bütçe" ekranından girip kaydedebilirsiniz.
window.ARTIEKSI_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
  DEFAULT_BASE_CURRENCY: 'TRY',
  DEFAULT_ANNUAL_INFLATION: 32
};

window.DEFAULT_CATEGORIES = {
  expense: [
    { name: 'Faturalar', color: '#3b82f6', subs: ['Elektrik', 'Su', 'Doğalgaz', 'İnternet', 'Telefon / GSM', 'Aidat'] },
    { name: 'Kredi & Borç', color: '#ef4444', subs: ['Konut Kredisi', 'İhtiyaç Kredisi', 'Taşıt Kredisi', 'Bireysel Borç'] },
    { name: 'Kredi Kartı', color: '#f97316', subs: ['Ekstre Ödemesi', 'Taksitli Alışveriş', 'Asgari Ödeme'] },
    { name: 'Konut & Kira', color: '#8b5cf6', subs: ['Kira', 'Tamirat & Tadilat', 'Ev Eşyası'] },
    { name: 'Market & Gıda', color: '#10b981', subs: ['Süpermarket', 'Pazar', 'Dışarıda Yemek', 'Kahve'] },
    { name: 'Ulaşım & Araç', color: '#06b6d4', subs: ['Yakıt / LPG', 'Bakım & Sigorta', 'Toplu Taşıma', 'MTV / Muayene'] },
    { name: 'Abonelikler', color: '#ec4899', subs: ['Dijital Platform', 'Bulut / Yazılım', 'Spor Salonu', 'Müzik'] },
    { name: 'Eğitim & Çocuk', color: '#f59e0b', subs: ['Okul / Kreş', 'Kitap & Kırtasiye', 'Kurs', 'Oyuncak'] },
    { name: 'Sağlık', color: '#14b8a6', subs: ['Eczane', 'Muayene', 'Diş', 'Sigorta'] },
    { name: 'Giyim & Kişisel', color: '#a855f7', subs: ['Kıyafet', 'Ayakkabı', 'Kuaför / Bakım'] },
    { name: 'Diğer Gider', color: '#64748b', subs: ['Hediye', 'Bağış', 'Beklenmeyen'] }
  ],
  income: [
    { name: 'Maaş', color: '#10b981', subs: ['Ana Maaş', 'Ek Ders / Mesai', 'İkramiye'] },
    { name: 'Ek Gelir', color: '#22c55e', subs: ['Serbest Çalışma', 'Danışmanlık', 'Satış'] },
    { name: 'Kira & Yatırım', color: '#0ea5e9', subs: ['Kira Geliri', 'Temettü / Faiz', 'Altın / Döviz Satışı'] },
    { name: 'Diğer Gelir', color: '#14b8a6', subs: ['İade', 'Hediye', 'Destek'] }
  ]
};

window.PAYMENT_METHODS = {
  card: { label: 'Kredi Kartı', icon: '💳' },
  bank: { label: 'Banka / EFT', icon: '🏦' },
  cash: { label: 'Nakit', icon: '💵' },
  auto: { label: 'Otomatik Talimat', icon: '⚡' }
};

window.CURRENCY_META = {
  TRY: { symbol: '₺', name: 'Türk Lirası', locale: 'tr-TR' },
  USD: { symbol: '$', name: 'ABD Doları', locale: 'en-US' },
  EUR: { symbol: '€', name: 'Euro', locale: 'de-DE' },
  GBP: { symbol: '£', name: 'İngiliz Sterlini', locale: 'en-GB' },
  GA:  { symbol: 'gr', name: 'Gram Altın', locale: 'tr-TR' }
};
