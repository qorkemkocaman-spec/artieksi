// ArtıEksi — Uygulama İçi Kullanım Kılavuzu & Sıkça Sorulan Sorular Modülü
window.HelpGuide = (() => {
  const SECTIONS = [
    {
      id: 'setup',
      title: '🚀 1. Başlangıç, Maaş Günü ve Ek Ders Eşleştirmesi',
      body: `
        <p style="margin:0 0 6px;">ArtıEksi, bütçenizi takvim ayına değil <strong>gerçek maaş döneminize</strong> göre takip etmeniz için tasarlanmıştır.</p>
        <ul>
          <li><strong>Dönem Başlangıç Günü:</strong> <strong>Ayarlar → Dönem Başlangıç Günü</strong> menüsünden maaş gününüzü (ör. <strong>Ayın 15. günü</strong>) seçin. Ana ekran ve tüm grafikler <em>15 Ara – 14 Oca</em> şeklinde maaş döneminize oturur.</li>
          <li><strong>Ayın 5–10’u Yatan Ek Ders Geliri:</strong> Ek Ders kaydını eklerken veya düzenlerken <strong>Bütçe Dönemi</strong> alanından <strong>⏭️ Sonraki Maaş Dönemine Dahil Et</strong> seçin. Takvimde gerçek yattığı günde görünür, bütçe ve analizde ayın 15’indeki maaş dönemine sayılır.</li>
          <li><strong>Çoklu Bütçe Grubu:</strong> Sol üstteki grup adına tıklayarak Kişisel, Aile veya İş için ayrı bütçeler oluşturabilir; 6 haneli davet koduyla eşinizle canlı (Realtime) ortak kullanabilirsiniz.</li>
        </ul>
        <div class="help-tip-box">💡 İpucu: Dönem başlangıç günü, tema, analiz modu ve işyeri kurallarınız otomatik olarak Supabase bulutuna yedeklenir; diğer cihazlarda tekrar ayarlamanız gerekmez.</div>
      `
    },
    {
      id: 'statements',
      title: '📥 2. 7 Bankadan Ekstre İçe Aktarma & Çoklu Kuyruk',
      body: `
        <p style="margin:0 0 6px;"><strong>Ayarlar → Banka Ekstresi İçe Aktar</strong> (veya Ödemeler sekmesindeki içe aktar butonu) ile 7 bankanın ekstrelerini tek ekranda aktarabilirsiniz.</p>
        <ul>
          <li><strong>Desteklenen Bankalar:</strong> İş Bankası, Ziraat Bankası (PDF ve HTML), Yapı Kredi, Kuveyt Türk, Enpara, QNB ve Akbank Axess.</li>
          <li><strong>Çoklu PDF Kuyruğu:</strong> <strong>📂 PDF / HTML / Excel Seç (Çoklu)</strong> ile aynı anda 5–6 bankanın ekstresini seçin; sistem her birini sırayla önizlemenize açar, onayladığınızda otomatik sıradakine geçer.</li>
          <li><strong>Otomatik Kart Oluşturma:</strong> Ekstredeki kartın son 4 hanesi sistemde yoksa <strong>🆕 Yeni Kredi Kartı Olarak Ekle</strong> otomatik açılır; kart adı, limiti, kesim ve son ödeme günü ekstreden doldurulur.</li>
          <li><strong>Mükerrer Koruma:</strong> Aynı kartın aynı dönem ekstresini yanlışlıkla tekrar seçerseniz sistem uyarı verir ve mevcut kaydın üzerine yazma seçeneği sunar.</li>
        </ul>
        <div class="help-tip-box">🔒 Gizlilik: Ekstre dosyalarınız hiçbir sunucuya gönderilmez; %100 telefonunuzda/bilgisayarınızda okunur.</div>
      `
    },
    {
      id: 'drawer',
      title: '📑 3. Ekstre Çekmecesi, İkiye Bölme ve İşyeri Kuralları',
      body: `
        <p style="margin:0 0 6px;">İçe aktarılan ekstreler <strong>Tek Ekstre Gideri</strong> (Ödeme: Banka/EFT) olarak kaydedilir; satıra tıkladığınızda alt harcama çekmecesi açılır.</p>
        <ul>
          <li><strong>İşyeri Kuralı Öğretme:</strong> Çekmece içindeki bir harcamanın kategorisini değiştirdiğinizde, aynı işyerinden diğer harcamalar da anında güncellenir ve ArtıEksi bu işyerini sonraki aylar için öğrenir. Kuralları <strong>Ayarlar → Öğrenilen İşyeri Kuralları</strong> bölümünden yönetebilirsiniz.</li>
          <li><strong>Harcama İkiye Bölme (✂️):</strong> Örneğin tek bir 5.000 ₺ alışverişin 3.000 ₺’si Market, 2.000 ₺’si Giyim ise satırın sağındaki <strong>✂️</strong> düğmesiyle iki kategoriye bölün; ana ekstre borcu değişmez.</li>
          <li><strong>Düzenle / Sil / Kalem Ekle:</strong> <strong>✏️</strong> ile harcamayı düzenleyebilir, <strong>🗑️</strong> ile silebilir veya çekmece altındaki <strong>+ Kalem Ekle</strong> ile sonradan manuel satır ekleyebilirsiniz.</li>
        </ul>
      `
    },
    {
      id: 'pending',
      title: '⏳ 4. Gelir/Gider, Tutar Bekleniyor ve Hızlı Seri Yönetimi',
      body: `
        <ul>
          <li><strong>Mavi & Bordo Ayrımı:</strong> Listede gelirler <strong>mavi</strong>, giderler <strong>bordo</strong> sol şerit ve tutar rengiyle ayrılır; sol yuvarlak düğmeye dokunarak tek tıkla <strong>Ödendi / Tahsil Edildi</strong> işaretleyebilirsiniz.</li>
          <li><strong>Özel Ay Sayısıyla Tutar Bekleniyor:</strong> Yeni bir gelir veya gider (ör. 10 aylık kreş, değişken elektrik faturası) eklerken <strong>⏳ Değişken Tutar</strong> kutusunu işaretleyip <strong>Toplam kaç ay sürsün?</strong> alanına 1–60 arası ay sayısı yazın. İlk ay girdiğiniz tutarla kaydedilir, kalan aylar otomatik <em>Tutar Bekleniyor</em> olarak açılır.</li>
          <li><strong>Hızlı Güncelle:</strong> Ana ekrandaki sarı <strong>Tutar Bekleniyor</strong> bandından tek pencerede hem bu dönemin hem tüm gelecek ayların tutarlarını hızlıca girebilirsiniz.</li>
          <li><strong>Hızlı Seri Yönetimi:</strong> Tekrarlayan bir kaydı açıp en alttaki <strong>+ Uzat</strong> ile sonuna yeni aylar ekleyebilir veya <strong>🗑️ Kısalt</strong> ile sondaki ödenmemiş ayları güvenle silebilirsiniz.</li>
        </ul>
      `
    },
    {
      id: 'overdraft',
      title: '🔻 5. Ek Hesap / Avans (KMH — Eksi Bakiye) ve Net Servet',
      body: `
        <ul>
          <li><strong>Ek Hesap Tanımlama:</strong> <strong>💰 Varlıklar → + Ek Hesap</strong> butonundan banka adı, güncel eksi bakiye, KMH limiti, aylık faiz oranı ve faiz kesim gününü girin.</li>
          <li><strong>Canlı Faiz Maliyeti:</strong> Türkiye KMH vergi çarpanıyla (<strong>%15 KKDF + %15 BSMV</strong> dahil) günlük ve 30 günlük tahmini faiz maliyeti otomatik hesaplanır.</li>
          <li><strong>Aylık Kalan Gelire Yansıma:</strong> Aktif eksi bakiyeniz hem <strong>Net Servet</strong> borç hanesine hem de ana ekrandaki <strong>Aylık Kalan Gelir</strong> kartına otomatik yansır; gerçekte ne kadar artıda veya ekside olduğunuzu net görürsünüz.</li>
          <li><strong>Gelir Tahsilatında Otomatik Mahsup:</strong> Bir geliri (örn. maaş) tahsil edildi olarak işaretlediğinizde aktif Ek Hesap eksi bakiyesinden otomatik düşülür; ayrı bir gider kaydı açılmadığı için mükerrer ödeme oluşmaz (işareti kaldırır veya kaydı silerseniz eksi bakiye geri yüklenir).</li>
          <li><strong>Hızlı İşlem:</strong> Kart üzerindeki <strong>− Eksiye Kullan</strong> ve <strong>+ Geri Öde</strong> (<em>Tamamını Seç</em> dahil) düğmeleriyle bakiyeyi anında güncelleyin.</li>
        </ul>
      `
    },
    {
      id: 'analytics',
      title: '📊 6. Analiz Modları, Abonelik Dedektörü ve Yıllık Karne',
      body: `
        <ul>
          <li><strong>Harcama Tarihi vs Ödeme Tarihi:</strong> Analiz sekmesinin en üstündeki geçişle ekstre harcamalarını ister <strong>gerçek alışveriş tarihinin</strong> düştüğü dönemde, ister <strong>ekstre son ödeme</strong> döneminde inceleyin. Taksitli harcamalar daima ekstrenin ait olduğu döneme yazılır.</li>
          <li><strong>Abonelik & Zam Dedektörü:</strong> Ekstrelerdeki tekrarlayan dijital platform, GSM, internet ve üyelik ödemelerini otomatik tespit eder; önceki aya göre zamlananları <strong>🔺 Zam</strong> rozetiyle uyarır.</li>
          <li><strong>Yıllık Finans Karnesi & Etiketler:</strong> Seçili yılın 12 aylık gelir/gider/tasarruf oranı tablosunu, kategori toplamlarını ve <code>#ev</code>, <code>#araç</code>, <code>#okul</code> etiketlerinin yıllık toplam maliyetini tek ekranda sunar.</li>
          <li><strong>Sankey, Treemap ve What-If:</strong> Nakit akışınızı görselleştirin ve gelir/gider senaryolarını 5 yıla kadar simüle edin.</li>
        </ul>
      `
    },
    {
      id: 'freedom',
      title: '🕊️ 7. Özgürlüğe Kalan Süre, Artı Güç ve Kartopu / Çığ',
      body: `
        <ul>
          <li><strong>Ekstre Taksitleri Dahil:</strong> Hem manuel taksitleriniz hem de kredi kartı ekstrelerinden okunan devam eden taksitler (<code>📑 Ekstre Taksidi</code>) projeksiyona ve özgürlük süresine otomatik dahil edilir.</li>
          <li><strong>İnteraktif Artı Güç:</strong> <strong>Ödeme Gücü Değişimi → Artı Güç</strong> sekmesinde herhangi bir ay kartına dokunarak o ay sonunda tam olarak hangi taksit veya borçların bittiğini kuruşu kuruşuna görebilirsiniz.</li>
          <li><strong>Kartopu / Çığ Stratejisi:</strong> Ekstra aylık ödeme veya toplu nakit girdiğinizde hangi borç kapatma yönteminin ne kadar faiz ve süre kazandırdığını karşılaştırın.</li>
        </ul>
      `
    },
    {
      id: 'closing',
      title: '📦 8. Dönem Kapatma, Takvim (.ics) ve Yedekleme',
      body: `
        <ul>
          <li><strong>Dönemi Kapat (📦):</strong> Dönem sonunda ödenmemiş kayıtları tek tıkla 1 ay ileriye taşıyabilir; artan net bakiyeyi doğrudan bir <strong>Varlığa</strong> (Altın/Döviz kurla çevrilerek), <strong>Birikim Hedefine</strong>, <strong>Ek Hesap borcuna</strong> veya sonraki aya devir olarak aktarabilirsiniz.</li>
          <li><strong>Telefon Takvimine Aktar (.ics):</strong> Takvim, Kartlar veya Ayarlar’dan indireceğiniz <code>.ics</code> dosyasıyla tüm yaklaşan faturalar, kart son ödeme/kesim günleri ve Ek Hesap faiz kesim günleri telefonunuzun kendi takvimine 1 gün öncesi + ödeme sabahı alarmlı olarak eklenir.</li>
          <li><strong>JSON Yedek & PIN Kilidi:</strong> Ayarlar’dan tek tıkla tam JSON yedeği alabilir/geri yükleyebilir ve cihazınıza özel 4 haneli PIN kilidi kurabilirsiniz.</li>
        </ul>
      `
    }
  ];

  const FAQ_ITEMS = [
    {
      q: 'Maaşım ayın 15’i ama Ek Ders ayın 5–10’u arası yatıyor, nasıl doğru döneme alırım?',
      a: 'Önce <strong>Ayarlar → Dönem Başlangıç Günü</strong> seçeneğini <strong>Ayın 15. günü</strong> yapın. Ardından Ek Ders gelir kaydınızı açıp <strong>Bütçe Dönemi</strong> alanından <strong>⏭️ Sonraki Maaş Dönemine Dahil Et</strong> seçip kaydedin (serili kayıtta kapsamı <em>Bu ve sonrakiler</em> yapın). Böylece Ek Ders takvimde gerçek yattığı günde görünürken bütçe ve analizde ayın 15’indeki maaş dönemine dahil edilir.'
    },
    {
      q: 'Kredi kartı harcamalarını ay içinde tek tek girmeli miyim?',
      a: 'Hayır, çift sayımı önlemek ve zamandan kazanmak için en sağlıklı yöntem şudur: Ay içinde yalnızca <strong>nakit, EFT/havale ve otomatik talimat</strong> harcamalarınızı girin; kredi kartı harcamalarınızı ise ay sonunda banka PDF/HTML ekstrenizi <strong>Tek Ekstre Gideri</strong> olarak içeri aktararak tek seferde kaydedin. Alt harcama detayları ve kategoriler otomatik işlenir.'
    },
    {
      q: 'Kredi kartı ekstresini Banka / EFT ile ödüyorum, yine de kartıma bağlanır mı?',
      a: 'Evet. Kategori <strong>Kredi Kartı</strong> seçiliyken veya ekstre aktarırken ödeme yöntemi <strong>🏦 Banka / EFT</strong> ya da <strong>⚡ Otomatik Talimat</strong> olsa bile <strong>İlgili Kredi Kartı</strong> bağlantısı korunur; kart limitiniz ve dönem borcunuz doğru takip edilir.'
    },
    {
      q: 'Analizde "Harcama Tarihine Göre" ile "Ödeme Tarihine Göre" farkı nedir?',
      a: '<strong>📅 Harcama Tarihine Göre</strong> modu, 15 Aralık’ta ödediğiniz ekstrenin içindeki 20 Kasım harcamasını gerçek alışveriş dönemine (<em>15 Kas – 14 Ara</em>) yazar; böylece o ay gerçekten ne kadar market, yakıt vb. harcadığınızı görürsünüz. <strong>💳 Ödeme Tarihine Göre</strong> modu ise paranın hesabınızdan çıktığı maaş dönemine göre nakit çıkışı dağılımını gösterir.'
    },
    {
      q: 'Ekstre aktarırken aynı kartın ekstresini yanlışlıkla ikinci kez seçersem ne olur?',
      a: 'Sistem aynı kredi kartı ve son ödeme dönemi için mevcut kaydı otomatik algılar ve sarı <strong>Mükerrer Ekstre Uyarısı</strong> gösterir. <strong>Mevcut Kaydın Üzerine Yaz</strong> diyerek veriyi güncelleyebilir veya aktarımı iptal edebilirsiniz.'
    },
    {
      q: 'Banka PDF ekstrelerim herhangi bir sunucuya yükleniyor mu?',
      a: 'Hayır. PDF, HTML ve Excel ekstre ayrıştırma işlemi tamamen tarayıcınızın içinde (<strong>%100 cihazınızda</strong>) çalışır. Yalnızca onaylayıp aktardığınız kayıtlar kendi Supabase veritabanınıza şifreli bağlantı (HTTPS) üzerinden kaydedilir.'
    },
    {
      q: 'Ayarlarım (dönem başlangıcı 15’i, tema, işyeri kuralları) başka cihazdan girince neden bazen eski gelirdi, şimdi eşitleniyor mu?',
      a: 'Evet. Tüm ayarlarınız (dönem başlangıç günü, tema, vurgu rengi, analiz modu, ana para birimi), öğrettiğiniz işyeri kuralları, kategori düzenlemeleri ve varlıklarınız buluta otomatik yedeklenir. Başka bir cihazdan giriş yaptığınızda hepsi kendiliğinden gelir. Yalnızca 4 haneli PIN kilidi güvenlik gereği cihaza özeldir.'
    },
    {
      q: 'Ek Hesap (KMH) eksi bakiyesi üstteki Aylık Kalan Gelir barını nasıl etkiler?',
      a: 'Güncel dönem ve Tüm Zamanlar görünümünde aktif Ek Hesap eksi bakiyeniz <strong>Aylık Kalan Gelir</strong> tutarından otomatik düşülür. Ayrıca bir geliri (ör. 100.000 ₺ maaş) tahsil edildi olarak işaretlediğinizde aktif eksi bakiyeden (ör. -20.000 ₺) otomatik mahsup edilir ve kalan net tutar (<strong>+80.000 ₺</strong>) ayrı gider açılmadan, mükerrer ödeme olmadan gösterilir. İşareti kaldırır veya kaydı silerseniz eksi bakiye otomatik geri yüklenir.'
    },
    {
      q: 'Tutar Bekleniyor özelliğini 10 aylık kreş veya değişken fatura için nasıl kullanırım?',
      a: 'Yeni gider eklerken bu ayın tutarını girin (veya belli değilse 0 bırakın), <strong>⏳ Değişken Tutar / Sonraki Aylar Tutar Bekleniyor</strong> kutusunu işaretleyin ve açılan <strong>Toplam kaç ay sürsün?</strong> kutusuna <strong>10</strong> yazın. İlk ay tutarıyla, kalan 9 ay ise <em>Tutar Bekleniyor</em> olarak oluşturulur. Sonradan ay eklemek veya silmek için kaydı açıp alttaki <strong>+ Uzat / 🗑️ Kısalt</strong> düğmelerini kullanabilirsiniz.'
    },
    {
      q: 'Ödeme Gücü Değişimi (Artı Güç) ekranında o ay hangi borcun bittiğini nasıl görürüm?',
      a: '<strong>🕊️ Özgürlüğe</strong> şeridine tıklayıp <strong>Artı Güç</strong> sekmesindeki herhangi bir dönemin üzerine dokunun. Kart genişleyerek o dönem sonunda tam olarak hangi taksit, seri veya ekstre taksitlerinin bittiğini tek tek listeler.'
    },
    {
      q: 'Ödeme hatırlatıcılarını iPhone veya Android telefonumun takvimine nasıl alırım?',
      a: '<strong>Takvim → 📲 Takvime Aktar (.ics)</strong>, <strong>Kartlar → 📲 .ics</strong> veya <strong>Ayarlar → Telefon Takvimine Hatırlatıcı Aktar</strong> butonuna basın. Oluşan <code>.ics</code> dosyasını açtığınızda tüm yaklaşan ödemeler, kart son ödeme/kesim günleri ve Ek Hesap faiz kesim günleri 1 gün önce + ödeme sabahı alarmlı olarak takviminize eklenir.'
    },
    {
      q: 'Güncelleme yaptığımda iPhone veya bilgisayarda yeni sürüm görünmüyorsa ne yapmalıyım?',
      a: 'Masaüstünde <strong>Ctrl + Shift + R</strong> (Mac’te Cmd + Shift + R) ile zorla yenileyin. iPhone’da ana ekrandaki ArtıEksi uygulamasını yukarı kaydırıp tamamen kapatın ve tekrar açın; Service Worker yeni sürüm önbelleğini otomatik devreye alır. Güncel sürümü <strong>Ayarlar → Yardım & Uygulama Bilgisi</strong> kartındaki sürüm rozetinden doğrulayabilirsiniz.'
    }
  ];

  function renderContent(container, activeTab = 'guide', searchQuery = '') {
    if (!container) return;
    const { escapeHtml, normalizeTrSearchText } = window.UiHelpers;
    const q = normalizeTrSearchText(String(searchQuery || '').trim());

    document.querySelectorAll('#helpTabControl .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.htab === activeTab);
    });

    if (activeTab === 'guide') {
      const list = SECTIONS.filter((sec) => {
        if (!q) return true;
        const hay = normalizeTrSearchText(`${sec.title} ${sec.body.replace(/<[^>]+>/g, ' ')}`);
        return hay.includes(q);
      });
      if (!list.length) {
        container.innerHTML = `<div class="empty-state" style="padding:18px;">"${escapeHtml(searchQuery)}" ile eşleşen kılavuz bölümü bulunamadı.</div>`;
        return;
      }
      container.innerHTML = list.map((sec, idx) => {
        const isOpen = idx === 0 || Boolean(q);
        return `
        <div class="help-accordion ${isOpen ? 'open' : ''}">
          <button type="button" class="help-accordion-btn" aria-expanded="${isOpen ? 'true' : 'false'}">
            <span>${escapeHtml(sec.title)}</span>
            <span class="help-accordion-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="help-accordion-body">${sec.body}</div>
        </div>
      `;
      }).join('');
    } else {
      const list = FAQ_ITEMS.filter((item) => {
        if (!q) return true;
        const hay = normalizeTrSearchText(`${item.q} ${item.a.replace(/<[^>]+>/g, ' ')}`);
        return hay.includes(q);
      });
      if (!list.length) {
        container.innerHTML = `<div class="empty-state" style="padding:18px;">"${escapeHtml(searchQuery)}" ile eşleşen soru bulunamadı.</div>`;
        return;
      }
      container.innerHTML = list.map((item, idx) => {
        const isOpen = idx === 0 || Boolean(q);
        return `
        <div class="help-accordion ${isOpen ? 'open' : ''}">
          <button type="button" class="help-accordion-btn" aria-expanded="${isOpen ? 'true' : 'false'}">
            <span>❓ ${escapeHtml(item.q)}</span>
            <span class="help-accordion-chevron" aria-hidden="true">▾</span>
          </button>
          <div class="help-accordion-body">${item.a}</div>
        </div>
      `;
      }).join('');
    }

    container.querySelectorAll('.help-accordion-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const opened = btn.parentElement.classList.toggle('open');
        btn.setAttribute('aria-expanded', opened ? 'true' : 'false');
      });
    });
  }

  return { SECTIONS, FAQ_ITEMS, renderContent };
})();
