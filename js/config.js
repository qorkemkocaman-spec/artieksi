// ============================================================
// ARTIEKSİ BAĞLANTI AYARLARI
// Sadece aşağıdaki SUPABASE_ANON_KEY satırına Supabase -> Project Settings -> API Keys
// bölümündeki "anon / public" (veya Publishable) anahtarınızı yapıştırın.
// ============================================================
window.ARTIEKSI_CONFIG = {
  SUPABASE_URL: 'https://hamqdvoujommbkjhphkt.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_Vp7mHGjdWbvDA9KYuGc8Yg_YB9RhgG1',
  VAPID_PUBLIC_KEY: '',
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

window.CARD_COLORS = [
  '#0f172a', '#059669', '#2563eb', '#7c3aed', '#db2777', '#dc2626', '#d97706', '#0891b2'
];

window.CURRENCY_META = {
  TRY: { symbol: '₺', name: 'Türk Lirası', flag: '🇹🇷', group: 'popular' },
  USD: { symbol: '$', name: 'ABD Doları', flag: '🇺🇸', group: 'popular' },
  EUR: { symbol: '€', name: 'Euro', flag: '🇪🇺', group: 'popular' },
  GBP: { symbol: '£', name: 'İngiliz Sterlini', flag: '🇬🇧', group: 'popular' },
  GA:  { symbol: 'gr Au', name: 'Gram Altın', flag: '🪙', group: 'metal' },
  XAG: { symbol: 'gr Ag', name: 'Gram Gümüş', flag: '🥈', group: 'metal' },
  CHF: { symbol: 'CHF', name: 'İsviçre Frangı', flag: '🇨🇭', group: 'world' },
  CAD: { symbol: 'C$', name: 'Kanada Doları', flag: '🇨🇦', group: 'world' },
  AUD: { symbol: 'A$', name: 'Avustralya Doları', flag: '🇦🇺', group: 'world' },
  JPY: { symbol: '¥', name: 'Japon Yeni', flag: '🇯🇵', group: 'world' },
  SAR: { symbol: 'SAR', name: 'Suudi Riyali', flag: '🇸🇦', group: 'world' },
  AED: { symbol: 'AED', name: 'BAE Dirhemi', flag: '🇦🇪', group: 'world' },
  AZN: { symbol: '₼', name: 'Azerbaycan Manatı', flag: '🇦🇿', group: 'world' },
  RUB: { symbol: '₽', name: 'Rus Rublesi', flag: '🇷🇺', group: 'world' },
  CNY: { symbol: '¥', name: 'Çin Yuanı', flag: '🇨🇳', group: 'world' },
  SEK: { symbol: 'kr', name: 'İsveç Kronu', flag: '🇸🇪', group: 'world' },
  NOK: { symbol: 'kr', name: 'Norveç Kronu', flag: '🇳🇴', group: 'world' },
  DKK: { symbol: 'kr', name: 'Danimarka Kronu', flag: '🇩🇰', group: 'world' },
  PLN: { symbol: 'zł', name: 'Polonya Zlotisi', flag: '🇵🇱', group: 'world' },
  BGN: { symbol: 'лв', name: 'Bulgar Levası', flag: '🇧🇬', group: 'world' }
};
