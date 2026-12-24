// Kişisel Finans Testi (16 Soru / 1600 Puan) ve 5 Adımlı Finansal Denge Yolculuğu
window.FinanceCoach = (() => {
  const TEST_KEY = 'artieksi_finance_test_v3';
  const ROADMAP_KEY = 'artieksi_roadmap_progress_v3';
  const UPDATED_AT_KEY = 'artieksi_coach_updated_at_v3';
  const OWNER_UID_KEY = 'artieksi_coach_uid_v3';

  let syncStatus = { state: 'local', message: '' };

  const CATEGORIES = [
    { id: 'budget',     name: 'Bütçe Yönetimi',       color: '#10b981' },
    { id: 'debt',       name: 'Borç & Kredi',         color: '#ef4444' },
    { id: 'safety',     name: 'Acil Durum & Sigorta', color: '#3b82f6' },
    { id: 'invest',     name: 'Tasarruf & Yatırım',   color: '#f59e0b' },
    { id: 'retirement', name: 'Emeklilik & Uzun Vade', color: '#8b5cf6' }
  ];

  // 16 soru × max 100 puan = 1600 puan
  const QUESTIONS = [
    // Bütçe (4 soru)
    {
      id: 1, cat: 'budget',
      text: 'Aylık tüm gelir ve giderlerinizi düzenli olarak takip ediyor musunuz?',
      options: [
        { label: 'Hiç takip etmiyorum, ay sonunda ne kaldığına bakarım', pts: 0 },
        { label: 'Sadece büyük faturaları ve kredileri aklımda tutuyorum', pts: 35 },
        { label: 'Çoğu harcamamı kaydediyorum ama düzensiz oluyor', pts: 70 },
        { label: 'Tüm gelir, gider ve taksitlerimi düzenli kaydedip inceliyorum', pts: 100 }
      ]
    },
    {
      id: 2, cat: 'budget',
      text: 'Ay sonunda geliriniz giderlerinizi ne sıklıkla karşılıyor?',
      options: [
        { label: 'Hemen her ay eksiye düşüyor veya borçlanıyorum', pts: 0 },
        { label: 'Bazı aylar eksiye düşüyor, ucu ucuna yetiyor', pts: 35 },
        { label: 'Genellikle başa baş ya da az bir artıyla kapatıyorum', pts: 70 },
        { label: 'Düzenli olarak artı bakiye bırakıp kenara ayırıyorum', pts: 100 }
      ]
    },
    {
      id: 3, cat: 'budget',
      text: 'Gereksiz abonelikleri ve sabit giderlerinizi yılda en az bir kez gözden geçiriyor musunuz?',
      options: [
        { label: 'Ne kadar aboneliğim olduğunu tam bilmiyorum', pts: 0 },
        { label: 'Bazen ekstrede görünce fark ediyorum', pts: 35 },
        { label: 'Arada kontrol edip kullanmadıklarımı iptal ediyorum', pts: 70 },
        { label: 'Tüm sabit gider ve aboneliklerimi düzenli optimize ediyorum', pts: 100 }
      ]
    },
    {
      id: 4, cat: 'budget',
      text: 'Büyük bir harcama yapmadan önce bütçe planı yapıyor musunuz?',
      options: [
        { label: 'Genellikle anlık karar verip kredi kartına bölüyorum', pts: 0 },
        { label: 'Sadece çok büyük harcamalarda biraz düşünüyorum', pts: 35 },
        { label: 'Çoğu zaman taksitlerin gelecek aylara etkisine bakıyorum', pts: 70 },
        { label: 'Önceden bütçeliyor, nakit akışımı bozmadan planlıyorum', pts: 100 }
      ]
    },

    // Borç & Kredi (3 soru)
    {
      id: 5, cat: 'debt',
      text: 'Kredi kartı ekstrelerinizi nasıl ödüyorsunuz?',
      options: [
        { label: 'Sık sık asgari tutarı ödüyor veya geciktiriyorum', pts: 0 },
        { label: 'Bazen asgari, bazen ekstre borcunun bir kısmını ödüyorum', pts: 35 },
        { label: 'Çoğunlukla dönem borcunun tamamını zamanında ödüyorum', pts: 70 },
        { label: 'Her zaman ekstre borcunun tamamını faiz ödemeden kapatıyorum', pts: 100 }
      ]
    },
    {
      id: 6, cat: 'debt',
      text: 'Aylık toplam kredi ve taksit ödemeleriniz net gelirinizin yüzde kaçı?',
      options: [
        { label: '%50’nin üzerinde, nefes almakta zorlanıyorum', pts: 0 },
        { label: '%35 – %50 arasında', pts: 35 },
        { label: '%15 – %35 arasında, yönetilebilir düzeyde', pts: 70 },
        { label: '%15’in altında veya hiç borcum yok', pts: 100 }
      ]
    },
    {
      id: 7, cat: 'debt',
      text: 'Tüm borçlarınızın ne zaman biteceğini net bir planla biliyor musunuz?',
      options: [
        { label: 'Hayır, toplam kalan borcumu hesaplamadım', pts: 0 },
        { label: 'Kabaca biliyorum ama tarih planım yok', pts: 35 },
        { label: 'Kredilerimin bitiş aylarını takip ediyorum', pts: 70 },
        { label: 'Tüm borç bitiş takvimim ve ödeme gücü artış planım net', pts: 100 }
      ]
    },

    // Acil Durum & Sigorta (3 soru)
    {
      id: 8, cat: 'safety',
      text: 'Geliriniz aniden kesilse temel giderlerinizi karşılayacak acil durum fonunuz kaç aylık?',
      options: [
        { label: 'Hiç acil durum birikimim yok', pts: 0 },
        { label: '1 aydan az', pts: 35 },
        { label: '1 – 3 ay arası', pts: 70 },
        { label: '3 – 6 ay veya daha fazla likit yedek fonum var', pts: 100 }
      ]
    },
    {
      id: 9, cat: 'safety',
      text: 'Beklenmedik büyük bir masrafta (araç arızası, sağlık, ev tamiri) nasıl ödeme yaparsınız?',
      options: [
        { label: 'Mecbur kredi çeker veya ek hesap/borç kullanırım', pts: 0 },
        { label: 'Kredi kartına taksit yapar, sonraki ayları sıkıştırırım', pts: 35 },
        { label: 'Bir kısmını birikimimden, kalanını kartla dengelerim', pts: 70 },
        { label: 'Acil durum fonumdan borçlanmadan karşılarım', pts: 100 }
      ]
    },
    {
      id: 10, cat: 'safety',
      text: 'Konut (DASK/konut), araç (kasko) ve sağlık/hayat sigortalarınız güncel mi?',
      options: [
        { label: 'Zorunlular dışında hiçbir güvencem yok', pts: 0 },
        { label: 'Sadece en temel zorunlu sigortalarım var', pts: 35 },
        { label: 'Önemli varlıklarım için sigortalarım mevcut', pts: 70 },
        { label: 'Kendim, ailem ve varlıklarım için kapsamlı sigorta planım var', pts: 100 }
      ]
    },

    // Tasarruf & Yatırım (3 soru)
    {
      id: 11, cat: 'invest',
      text: 'Aylık net gelirinizin ortalama yüzde kaçını düzenli olarak biriktirebiliyorsunuz?',
      options: [
        { label: '%0 — Kenara para ayıramıyorum', pts: 0 },
        { label: '%1 – %9 arası', pts: 35 },
        { label: '%10 – %19 arası', pts: 70 },
        { label: '%20 ve üzeri düzenli tasarruf yapıyorum', pts: 100 }
      ]
    },
    {
      id: 12, cat: 'invest',
      text: 'Birikimlerinizi enflasyona karşı korumak için nasıl değerlendiriyorsunuz?',
      options: [
        { label: 'Vadesiz hesapta veya nakit TL olarak bekliyor', pts: 0 },
        { label: 'Sadece tek bir araçta (ör. sadece vadeli veya tek döviz)', pts: 35 },
        { label: 'Enflasyonu takip ederek birkaç araç arasında dağıtıyorum', pts: 70 },
        { label: 'Risk dağılımlı (altın, fon, hisse/faiz vb.) dengeli portföy yönetiyorum', pts: 100 }
      ]
    },
    {
      id: 13, cat: 'invest',
      text: 'Birikim hedeflerinizde enflasyon etkisini ve hedef tarihini hesaplıyor musunuz?',
      options: [
        { label: 'Sadece kafamda bir rakam var, hesap yapmıyorum', pts: 0 },
        { label: 'Hedef tutarım belli ama enflasyonu katmıyorum', pts: 35 },
        { label: 'Ara sıra enflasyona göre hedefimi güncelliyorum', pts: 70 },
        { label: 'Enflasyon ve reel getiri hesabıyla düzenli takip ediyorum', pts: 100 }
      ]
    },

    // Emeklilik & Uzun Vade (3 soru)
    {
      id: 14, cat: 'retirement',
      text: 'Emeklilik döneminiz için ek bir gelir veya BES/yatırım planınız var mı?',
      options: [
        { label: 'Hiç düşünmedim, sadece SGK emekliliğine güveniyorum', pts: 0 },
        { label: 'Otomatik BES var ama fon dağılımını hiç kontrol etmedim', pts: 35 },
        { label: 'BES veya uzun vadeli düzenli yatırım yapıyorum', pts: 70 },
        { label: 'Devlet katkısı/fon optimizasyonu dahil aktif emeklilik planım var', pts: 100 }
      ]
    },
    {
      id: 15, cat: 'retirement',
      text: '5–10 yıl sonrası için yazılı ve ölçülebilir finansal hedefleriniz bulunuyor mu?',
      options: [
        { label: 'Hayır, sadece günümü kurtarmaya odaklanıyorum', pts: 0 },
        { label: 'Aklımda bazı hayaller var ama somut rakam yok', pts: 35 },
        { label: '1–2 ana hedefim ve kabaca planım var', pts: 70 },
        { label: 'Kısa, orta ve uzun vadeli tüm finansal hedeflerim net ve yazılı', pts: 100 }
      ]
    },
    {
      id: 16, cat: 'retirement',
      text: 'Aile içinde (veya kendi bütçenizde) finansal kararlar ne kadar şeffaf ve planlı?',
      options: [
        { label: 'Finansal konuları pek konuşmuyor, kriz çıkınca bakıyoruz', pts: 0 },
        { label: 'Sadece büyük sorunlarda veya borç birikince değerlendiriyoruz', pts: 35 },
        { label: 'Önemli harcamalarda ortak karar alıyoruz', pts: 70 },
        { label: 'Ortak bütçe ve hedeflerle düzenli olarak şeffaf takip yapıyoruz', pts: 100 }
      ]
    }
  ];

  // 5 Adımlı ArtıEksi Finansal Denge Yolculuğu
  const ROADMAP_STEPS = [
    {
      step: 1,
      title: 'Mevcut Durumu Netleştir',
      icon: '🔍',
      color: '#3b82f6',
      summary: 'Gelir ve gider tablonu netleştirmeden denge kurulamaz. İlk adım tüm nakit akışını görünür kılmak.',
      tasks: [
        { id: 'r1_1', label: 'Tüm düzenli gelirlerini ve maaş gününü ArtıEksi’ye kaydet' },
        { id: 'r1_2', label: 'Kredi, fatura, abonelik ve kart harcamalarının tamamını gir' },
        { id: 'r1_3', label: 'Para Haritası ve Sankey akışıyla en büyük 3 gider kalemini tespit et' },
        { id: 'r1_4', label: '16 soruluk Kişisel Finans Testini çözerek başlangıç skorunu kaydet' }
      ]
    },
    {
      step: 2,
      title: 'Borç Yükünü Hafiflet',
      icon: '📉',
      color: '#ef4444',
      summary: 'Ödeme Gücü Değişimi ekranıyla taksit bitiş takvimini takip et, gereksiz faiz ve abonelikleri azalt.',
      tasks: [
        { id: 'r2_1', label: 'Kredi kartı ekstrelerini asgari yerine dönem borcunun tamamıyla öde' },
        { id: 'r2_2', label: 'Kullanmadığın en az 1 dijital abonelik veya sabit gideri iptal et' },
        { id: 'r2_3', label: 'Ödeme Gücü Değişimi’nde yüksek faizli borçları önceliklendir' },
        { id: 'r2_4', label: 'Biten her taksitten doğan "Artı Güç" tutarını yeni harcama yerine borca/birikime aktar' }
      ]
    },
    {
      step: 3,
      title: 'Güvenlik Yastığı Kur',
      icon: '🛡️',
      color: '#f59e0b',
      summary: 'Beklenmedik harcamalarda yeniden borçlanmamak için erişilebilir bir acil durum güvencesi oluştur.',
      tasks: [
        { id: 'r3_1', label: 'Aylık zorunlu temel gider tutarını net olarak hesapla' },
        { id: 'r3_2', label: 'Enflasyonlu Birikim Planlayıcı’da "Acil Durum Fonu" hedefi oluştur (en az 3–6 aylık gider)' },
        { id: 'r3_3', label: 'Acil durum fonunu hızlı ulaşılabilir ve enflasyona dirençli araçta tut' },
        { id: 'r3_4', label: 'Konut, araç ve sağlık/hayat sigortalarının güncelliğini doğrula' }
      ]
    },
    {
      step: 4,
      title: 'Birikimi Büyüt ve Yatır',
      icon: '🌱',
      color: '#10b981',
      summary: 'Borç yükü hafifleyip güvencen hazır olduğunda düzenli tasarrufu enflasyon üstü getiriyle büyüt.',
      tasks: [
        { id: 'r4_1', label: 'Gelirinin en az %15’ini her ay düzenli olarak uzun vadeli yatırıma ayır' },
        { id: 'r4_2', label: 'BES fon dağılımını veya yatırım sepetini enflasyon üzeri reel getiriye göre düzenle' },
        { id: 'r4_3', label: 'Yatırımlarını tek bir enstrüman yerine (altın, fon, döviz/hisse) çeşitlendir' },
        { id: 'r4_4', label: '6 ayda bir "Bugünün Parasıyla Analiz" ile reel alım gücündeki artışı ölç' }
      ]
    },
    {
      step: 5,
      title: 'Finansal Özgürlük ve Denge',
      icon: '🕊️',
      color: '#8b5cf6',
      summary: 'Uzun vadeli rahatlık aşaması: pasif gelir üret, aile geleceğini güvenceye al ve artıda kal.',
      tasks: [
        { id: 'r5_1', label: 'Pasif gelir (kira, temettü, fon getirisi vb.) hedefi belirle ve takip et' },
        { id: 'r5_2', label: 'Eğitim veya uzun vadeli aile hedefleri için ayrı bir birikim planı kur' },
        { id: 'r5_3', label: 'Gelirinin belirlediğin bir oranını düzenli sosyal fayda ve paylaşım için ayır' },
        { id: 'r5_4', label: 'Yıllık değerlendirmeyle Finans Testi skorunu 1400+ seviyesine taşı' }
      ]
    }
  ];

  function getLevelMeta(score) {
    if (score >= 1400) return { label: 'Mükemmel', color: '#10b981', desc: 'Finansal disiplin ve uzun vadeli planlamada örnek düzeydesiniz.' };
    if (score >= 1200) return { label: 'Çok İyi', color: '#059669', desc: 'Güçlü bir finansal temeliniz var; ince optimizasyonlarla zirveye çıkabilirsiniz.' };
    if (score >= 900)  return { label: 'İyi', color: '#3b82f6', desc: 'Doğru yoldasınız; zayıf kalan 1–2 alanı güçlendirerek ciddi fark yaratabilirsiniz.' };
    if (score >= 600)  return { label: 'Gelişmekte', color: '#f59e0b', desc: 'Temel farkındalık oluşmuş, düzenli bütçe ve borç planına odaklanma zamanı.' };
    return { label: 'Başlangıç', color: '#ef4444', desc: 'Hiç sorun değil — 5 Adımlı Finansal Denge Yolculuğunda 1. adımdan başlayarak hızla toparlayabilirsiniz.' };
  }

  function evaluateAnswers(answersMap) {
    const safeMap = (answersMap && typeof answersMap === 'object') ? answersMap : {};
    let totalScore = 0;
    const catTotals = {};
    const catMax = {};
    CATEGORIES.forEach((c) => { catTotals[c.id] = 0; catMax[c.id] = 0; });

    QUESTIONS.forEach((q) => {
      const raw = Number(safeMap[q.id] ?? 0);
      const pts = Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) : 0;
      totalScore += pts;
      catTotals[q.cat] += pts;
      catMax[q.cat] += 100;
    });

    const breakdown = CATEGORIES.map((c) => {
      const pct = catMax[c.id] > 0 ? Math.round((catTotals[c.id] / catMax[c.id]) * 100) : 0;
      return {
        ...c,
        score: catTotals[c.id],
        max: catMax[c.id],
        pct,
        status: pct >= 75 ? 'Güçlü' : pct >= 50 ? 'Orta' : 'Geliştirilebilir'
      };
    });

    const level = getLevelMeta(totalScore);
    const result = {
      id: Date.now().toString(36),
      date: new Date().toISOString(),
      totalScore,
      maxScore: QUESTIONS.length * 100,
      level,
      breakdown
    };

    const history = getTestHistory();
    history.unshift(result);
    const trimmed = history.slice(0, 12);
    const nowIso = new Date().toISOString();
    try {
      localStorage.setItem(TEST_KEY, JSON.stringify(trimmed));
      localStorage.setItem(UPDATED_AT_KEY, nowIso);
      const cs = window.StorageService ? window.StorageService.getCloudState() : null;
      if (cs && cs.user) localStorage.setItem(OWNER_UID_KEY, cs.user.id);
    } catch (e) {}
    if (window.StorageService && window.StorageService.pushCoachToCloud) {
      window.StorageService.pushCoachToCloud(getRawState());
    }
    return result;
  }

  function normalizeTestEntry(x) {
    if (!x || typeof x !== 'object' || !Number.isFinite(Number(x.totalScore))) return null;
    const ms = Number(x.maxScore);
    return {
      ...x,
      totalScore: Math.max(0, Number(x.totalScore)),
      maxScore: (Number.isFinite(ms) && ms > 0) ? ms : QUESTIONS.length * 100
    };
  }

  function getTestHistory() {
    try {
      const parsed = JSON.parse(localStorage.getItem(TEST_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.map(normalizeTestEntry).filter(Boolean) : [];
    } catch (e) { return []; }
  }

  function getLatestTest() {
    const h = getTestHistory();
    return h.length ? h[0] : null;
  }

  function getRoadmapState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ROADMAP_KEY) || '{}');
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) { return {}; }
  }

  function toggleRoadmapTask(taskId) {
    const st = getRoadmapState();
    const autoSet = getAutoCompletedTaskIds();
    const currentEffective = st[taskId] === false ? false : Boolean(st[taskId] || autoSet.has(taskId));
    st[taskId] = !currentEffective;
    const nowIso = new Date().toISOString();
    try {
      localStorage.setItem(ROADMAP_KEY, JSON.stringify(st));
      localStorage.setItem(UPDATED_AT_KEY, nowIso);
      const cs = window.StorageService ? window.StorageService.getCloudState() : null;
      if (cs && cs.user) localStorage.setItem(OWNER_UID_KEY, cs.user.id);
    } catch (e) {}
    if (window.StorageService && window.StorageService.pushCoachToCloud) {
      window.StorageService.pushCoachToCloud(getRawState());
    }
    return st;
  }

  function getRawState() {
    return {
      test_history: getTestHistory(),
      roadmap_state: getRoadmapState(),
      updated_at: localStorage.getItem(UPDATED_AT_KEY) || null,
      owner_uid: localStorage.getItem(OWNER_UID_KEY) || null
    };
  }

  function setRawState(testHistory, roadmapState, updatedAt = null, ownerUid = null) {
    const safeHist = Array.isArray(testHistory)
      ? testHistory.map(normalizeTestEntry).filter(Boolean).slice(0, 12)
      : [];
    const safeRoad = (roadmapState && typeof roadmapState === 'object' && !Array.isArray(roadmapState))
      ? roadmapState
      : {};
    try {
      localStorage.setItem(TEST_KEY, JSON.stringify(safeHist));
      localStorage.setItem(ROADMAP_KEY, JSON.stringify(safeRoad));
      if (updatedAt) localStorage.setItem(UPDATED_AT_KEY, updatedAt);
      else localStorage.removeItem(UPDATED_AT_KEY);
      if (ownerUid) localStorage.setItem(OWNER_UID_KEY, ownerUid);
    } catch (e) {}
  }

  function hasLocalData() {
    const h = getTestHistory();
    if (h.length > 0) return true;
    const r = getRoadmapState();
    return Object.values(r).some(Boolean);
  }

  function resetForUserSwitch(newUid) {
    try {
      const prevUid = localStorage.getItem(OWNER_UID_KEY);
      // Başka hesaba veya sahipsiz çevrimdışı oturumdan yeni hesaba geçerken eski veriyi sızdırma
      if (!newUid || prevUid !== newUid) {
        localStorage.removeItem(TEST_KEY);
        localStorage.removeItem(ROADMAP_KEY);
        localStorage.removeItem(UPDATED_AT_KEY);
        localStorage.removeItem(OWNER_UID_KEY);
      }
      if (newUid) localStorage.setItem(OWNER_UID_KEY, newUid);
    } catch (e) {}
  }

  function setSyncStatus(state, message = '') {
    syncStatus = { state, message };
  }

  function getSyncStatus() {
    return { ...syncStatus };
  }

  // Gerçek uygulama verilerinden otomatik tamamlanan finansal yolculuk görevlerini tespit eder
  function getAutoCompletedTaskIds() {
    const auto = new Set();
    const hist = getTestHistory();
    if (hist.length > 0) auto.add('r1_4');
    if (hist.some((h) => Number(h.totalScore) >= 1400)) auto.add('r5_4');

    const S = window.StorageService;
    if (S) {
      const txs = typeof S.getLocalTransactions === 'function' ? S.getLocalTransactions() : [];
      const goals = typeof S.getLocalGoals === 'function' ? S.getLocalGoals() : [];
      const incomes = txs.filter((t) => t.type === 'income');
      const expenses = txs.filter((t) => t.type === 'expense');

      if (incomes.length >= 1) auto.add('r1_1');
      if (expenses.length >= 3 || expenses.some((t) => window.TxMeta && window.TxMeta.parse(t).hasStatementDetails)) {
        auto.add('r1_2');
      }
      if (goals.length >= 1) auto.add('r3_2');
      if (goals.length >= 2) auto.add('r5_2');
      if (incomes.some((t) => t.category === 'Kira & Yatırım')) auto.add('r5_1');
    }

    const X = window.ExtensionsService;
    if (X && typeof X.getAssets === 'function') {
      const assets = X.getAssets().filter((a) => a.asset_type !== 'overdraft' && Number(a.quantity) > 0);
      if (assets.some((a) => a.asset_type === 'bes' || a.asset_type === 'fund')) auto.add('r4_2');
      const distinctTypes = new Set(assets.map((a) => a.asset_type));
      if (distinctTypes.size >= 2) auto.add('r4_3');
    }
    return auto;
  }

  function getRoadmapProgress() {
    const st = getRoadmapState();
    const autoSet = getAutoCompletedTaskIds();
    let totalTasks = 0;
    let doneTasks = 0;
    let activeStepNum = 1;
    let foundIncomplete = false;

    const steps = ROADMAP_STEPS.map((s) => {
      const tasks = s.tasks.map((t) => {
        const isAuto = autoSet.has(t.id);
        const checked = st[t.id] === false ? false : Boolean(st[t.id] || isAuto);
        return { ...t, checked, autoCompleted: Boolean(isAuto && checked && !st[t.id]) };
      });
      const done = tasks.filter((t) => t.checked).length;
      const total = s.tasks.length;
      totalTasks += total;
      doneTasks += done;
      const completed = done === total;
      if (!completed && !foundIncomplete) {
        activeStepNum = s.step;
        foundIncomplete = true;
      }
      return {
        ...s,
        done,
        total,
        pct: total > 0 ? Math.round((done / total) * 100) : 0,
        completed,
        tasks
      };
    });

    if (!foundIncomplete) activeStepNum = 5;

    return {
      totalTasks,
      doneTasks,
      overallPct: totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0,
      activeStepNum,
      steps
    };
  }

  return {
    CATEGORIES,
    QUESTIONS,
    ROADMAP_STEPS,
    evaluateAnswers,
    getTestHistory,
    getLatestTest,
    getRoadmapState,
    toggleRoadmapTask,
    getRoadmapProgress,
    getAutoCompletedTaskIds,
    getRawState,
    setRawState,
    hasLocalData,
    resetForUserSwitch,
    setSyncStatus,
    getSyncStatus
  };
})();
