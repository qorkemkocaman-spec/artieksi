#!/usr/bin/env node
// ArtıEksi PWA — Sıfır Bağımlılıklı Otomatik Regresyon & Entegrasyon Test Paketi
// Çalıştırmak için: node tests/run_tests.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');

function createEnv() {
  const store = new Map();
  const sessStore = new Map();
  const mkStorage = (m) => ({
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(String(k), String(v)),
    removeItem: (k) => m.delete(String(k)),
    clear: () => m.clear(),
    get length() { return m.size; },
    key: (i) => Array.from(m.keys())[i] ?? null
  });

  class SimpleEl {
    constructor(tag, text = '', children = []) {
      this.tagName = tag.toUpperCase();
      this._text = text;
      this.children = children;
    }
    get textContent() {
      if (this.children.length) return this.children.map((c) => c.textContent).join(' ');
      return this._text;
    }
    querySelector(sel) {
      if (sel === 'table') return this.children.some((c) => c.tagName === 'TABLE') ? this.children[0] : null;
      return null;
    }
    querySelectorAll(sel) {
      if (sel === 'td, th') return this.children.filter((c) => c.tagName === 'TD' || c.tagName === 'TH');
      if (sel === 'tr') return this._trs || [];
      return [];
    }
  }

  class MockDOMParser {
    parseFromString(htmlStr) {
      const trs = [];
      const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      let m;
      while ((m = trRe.exec(htmlStr)) !== null) {
        const inner = m[1];
        const hasNestedTable = /<table\b/i.test(inner);
        const cells = [];
        const cellRe = /<(td|th)[^>]*>([\s\S]*?)<\/\1>/gi;
        let cm;
        while ((cm = cellRe.exec(inner)) !== null) {
          const txt = cm[2].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').trim();
          cells.push(new SimpleEl(cm[1], txt));
        }
        trs.push(new SimpleEl('tr', '', hasNestedTable ? [new SimpleEl('table')] : cells));
      }
      const plain = htmlStr.replace(/<[^>]+>/g, ' ');
      const doc = new SimpleEl('document', plain);
      doc._trs = trs;
      doc.body = new SimpleEl('body', plain);
      return doc;
    }
  }

  let lastBlob = null;
  let lastFilename = null;

  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, RegExp, Error, TypeError, Promise, Intl,
    TextEncoder, TextDecoder, Uint8Array, Uint32Array,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    localStorage: mkStorage(store),
    sessionStorage: mkStorage(sessStore),
    navigator: { onLine: true, userAgent: 'NodeTest', canShare: () => false },
    location: { hash: '', search: '', pathname: '/', origin: 'http://localhost' },
    history: { replaceState: () => {} },
    crypto: crypto.webcrypto,
    DOMParser: MockDOMParser,
    FileReader: class MockFR {
      readAsText(file) {
        Promise.resolve(file._text).then((t) => {
          this.result = t;
          if (this.onload) this.onload({ target: { result: t } });
        });
      }
    },
    Blob: class MockBlob {
      constructor(parts, opts) { this.parts = parts; this.type = opts?.type || ''; }
      get textContent() { return this.parts.join(''); }
    },
    URL: {
      createObjectURL: (blob) => { lastBlob = blob; return 'blob:mock'; },
      revokeObjectURL: () => {}
    },
    alert: (msg) => { sandbox._lastAlert = msg; },
    document: {
      title: 'ArtıEksi',
      visibilityState: 'visible',
      documentElement: { getAttribute: () => 'light' },
      addEventListener: () => {},
      createElement: (tag) => ({
        tagName: tag.toUpperCase(),
        style: {},
        click: function () { lastFilename = this.download; },
        remove: () => {}
      }),
      body: { appendChild: () => {} },
      head: { appendChild: () => {} }
    },
    addEventListener: () => {},
    _getLastDownload: () => ({ blob: lastBlob, filename: lastFilename }),
    _resetLastDownload: () => { lastBlob = null; lastFilename = null; }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  const loadOrder = [
    'js/config.js',
    'js/tx_meta.js',
    'js/extensions.js',
    'js/currencies.js',
    'js/storage.js',
    'js/analytics.js',
    'js/sankey.js',
    'js/treemap.js',
    'js/finance_coach.js',
    'js/exports.js',
    'js/ui_helpers.js',
    'js/deep_search.js',
    'js/help_guide.js',
    'js/pin_lock.js'
  ];
  for (const rel of loadOrder) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }
  return ctx;
}

const results = [];
async function test(category, name, fn) {
  const env = createEnv();
  try {
    await fn(env);
    results.push({ category, name, status: 'PASS', detail: '' });
  } catch (err) {
    results.push({ category, name, status: 'FAIL', detail: err.message || String(err) });
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}
function assertEq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || 'Mismatch'}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}
function assertClose(actual, expected, tol = 0.05, msg) {
  if (typeof actual !== 'number' || isNaN(actual) || Math.abs(actual - expected) > tol) {
    throw new Error(`${msg || 'Numeric mismatch'}: expected ~${expected}, got ${actual}`);
  }
}

(async () => {
  // ==================== 1. STATIC INTEGRITY & SECURITY CHECKS ====================
  await test('Static/SQL', 'Supabase RLS blocks direct non-owner group_members insert & created_by hijack', () => {
    const sql = fs.readFileSync(path.join(ROOT, 'supabase_schema.sql'), 'utf8');
    assert(sql.includes('prevent_group_owner_hijack'), 'Missing owner hijack trigger');
    assert(sql.includes('bg.created_by = auth.uid()'), 'members_insert must require created_by = auth.uid()');
  });

  await test('Static/CSS', 'All CSS custom properties used via var(--*) are defined', () => {
    const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
    const defined = new Set([...css.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)].map((m) => m[1]));
    const used = new Set([...css.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,|\))/g)].map((m) => m[1]));
    const missing = [...used].filter((v) => !defined.has(v));
    assertEq(missing.length, 0, 'Undefined CSS vars: ' + missing.join(', '));
  });

  await test('Static/HTML', 'Zero duplicate IDs and accessible viewport (no user-scalable=no)', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert(!html.includes('user-scalable=no'), 'viewport must allow pinch-to-zoom');
    const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]);
    const counts = {};
    ids.forEach((id) => { counts[id] = (counts[id] || 0) + 1; });
    const dups = Object.entries(counts).filter(([, c]) => c > 1);
    assertEq(dups.length, 0, 'Duplicate IDs: ' + JSON.stringify(dups));
  });

  await test('Static/SW', 'Service Worker caches API responses and handles offline fallbacks', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert(sw.includes('./icons/icon.svg'), 'icon.svg should be in APP_SHELL');
    assert(sw.includes('ignoreSearch: true'), 'Same-origin offline cache match should ignore query string');
    assert((sw.match(/cache\.put\(/g) || []).length >= 3, 'er-api/gold-api responses must be cached via cache.put()');
    ['./js/ui_helpers.js', './js/deep_search.js', './js/help_guide.js', './js/pin_lock.js'].forEach((mod) => {
      assert(sw.includes(mod), `Missing ${mod} in sw.js APP_SHELL`);
    });
  });

  await test('Static/Security', 'All external CDN scripts in index.html are pinned with SHA-384 SRI hashes', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const cdnScripts = [...html.matchAll(/<script[^>]*src=["'](https:\/\/[^"']+)["'][^>]*>/g)];
    assert(cdnScripts.length >= 4, 'Expected at least 4 CDN scripts');
    cdnScripts.forEach((m) => {
      assert(/integrity="sha384-[A-Za-z0-9+/=]+"/.test(m[0]), `Missing SHA-384 SRI on ${m[1]}`);
      assert(/crossorigin="anonymous"/.test(m[0]), `Missing crossorigin="anonymous" on ${m[1]}`);
      assert(!/@2["']/.test(m[1]), `Unpinned major version on ${m[1]}`);
    });
  });

  await test('Static/CI', 'GitHub Actions CI workflow exists and runs tests/run_tests.js', () => {
    const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/test.yml'), 'utf8');
    assert(wf.includes('node tests/run_tests.js'), 'Workflow must execute tests/run_tests.js');
  });

  // ==================== 2. CURRENCIES ====================
  await test('Currencies', 'TRY/USD/EUR/GA conversion math & TRY=1 protection', (w) => {
    const C = w.CurrencyService;
    assertClose(C.convert(100, 'USD', 'TRY'), 3650, 0.01);
    assertClose(C.convert(3650, 'TRY', 'USD'), 100, 0.01);
    assertClose(C.convert(1, 'GA', 'TRY'), 3450, 0.01);
    C.setManualRate('TRY', 5);
    assertEq(C.getRates().TRY, 1, 'TRY baseline must remain 1');
  });

  await test('Currencies', 'formatCompact uses Turkish comma decimal', (w) => {
    const compact = w.CurrencyService.formatCompact(12500, 'TRY');
    assert(compact.includes(','), `Expected comma in "${compact}"`);
  });

  // ==================== 3. TX_META ====================
  await test('TxMeta', 'Round-trip compose/parse, instIdx clamping, paid 0-amount cleanup', (w) => {
    const M = w.TxMeta;
    const notes = M.compose({
      cleanNotes: 'Elektrik faturası',
      tags: ['ev', '#Ortak', 'ev'],
      isPendingAmount: true,
      paidAmount: 250.5,
      partialLogs: [{ date: '2026-03-10', amount: 250.5 }],
      periodShift: 1,
      statementItems: [{ date: '2026-03-01', title: 'Migros Şişli', amount: 420.75, category: 'Market & Gıda', type: 'expense', instIdx: 5, instTot: 3 }]
    });
    const p = M.parse({ notes, amount: 1000, is_paid: false });
    assertEq(p.cleanNotes, 'Elektrik faturası');
    assertEq(p.tags.length, 2);
    assertEq(p.remainingAmount, 749.5);
    assertEq(p.periodShift, 1);
    assertEq(p.statementItems[0].instIdx, 3, 'instIdx clamped to instTot');

    const pZero = M.parse({ notes: '[Kismi:100]', amount: 0, is_paid: true });
    assertEq(pZero.paidAmount, 0, 'paidAmount must be 0 when amount is 0');
  });

  // ==================== 4. STORAGE & CRUD ====================
  await test('Storage', 'addMonthsSafe, CRUD lifecycle, extend small amounts (<=1)', async (w) => {
    const S = w.StorageService;
    assertEq(S.addMonthsSafe('2026-01-31', 1), '2026-02-28');
    assertEq(S.addMonthsSafe('2024-01-31', 1), '2024-02-29');
    const created = await S.addTransaction({
      type: 'expense', title: 'iCloud 50GB', amount: 0.99, currency: 'USD',
      category: 'Abonelikler', due_date: '2026-01-15', recurrence: 'monthly', installment_total: 2,
      pendingFutureOnly: true
    });
    await S.extendSeriesFromEnd(created[0].series_id, 1, false);
    const items = S.getSeriesTransactions(created[0].series_id);
    assertClose(items[2].amount, 0.99, 0.001, 'Extended small USD amount preserved');
  });

  await test('Storage', 'scope="future" edit preserves future items own partial/pending metadata', async (w) => {
    const S = w.StorageService;
    const M = w.TxMeta;
    const created = await S.addTransaction({
      type: 'expense', title: 'Fatura', amount: 1000, currency: 'TRY',
      category: 'Faturalar', due_date: '2026-01-10', recurrence: 'monthly', installment_total: 3,
      pendingFutureOnly: true
    });
    await S.recordPartialPayment(created[0].id, 400, '2026-01-05');
    const m1 = S.getLocalTransactions().find((t) => t.id === created[0].id);
    await S.updateTransaction(m1.id, { title: 'Yeni Fatura', notes: m1.notes }, 'future');
    const m2 = S.getLocalTransactions().find((t) => t.id === created[1].id);
    const m2Meta = M.parse(m2);
    assertEq(m2.title, 'Yeni Fatura');
    assertEq(m2Meta.paidAmount, 0, 'Month 2 must NOT inherit month 1 partial payment');
    assertEq(m2Meta.isPendingAmount, true, 'Month 2 must keep [TutarBekleniyor]');
  });

  await test('Storage', 'clearSampleData never deletes real user transactions without sample tag', async (w) => {
    const S = w.StorageService;
    await S.addTransaction({ type: 'expense', title: 'Elektrik Faturası', amount: 1850, currency: 'TRY', category: 'Faturalar', due_date: '2026-04-18', notes: 'Otomatik talimat' });
    await S.addTransaction({ type: 'expense', title: 'Site Aidatı', amount: 2200, currency: 'TRY', category: 'Faturalar', due_date: '2026-04-05', notes: '' });
    await S.addTransaction({ type: 'expense', title: 'Örnek Kayıt', amount: 100, currency: 'TRY', category: 'Faturalar', due_date: '2026-04-06', notes: '[Örnek]' });
    await S.clearSampleData();
    assertEq(S.getLocalTransactions().length, 2, 'Only tagged sample tx should be deleted');
  });

  await test('Storage', 'updateCategory renames category in statementItems, categoryLimits, and merchantRules', async (w) => {
    const S = w.StorageService;
    const M = w.TxMeta;
    const X = w.ExtensionsService;
    const notes = M.compose({
      cleanNotes: 'Ekstre',
      statementItems: [{ date: '2026-03-01', title: 'Migros', amount: 500, category: 'Market & Gıda', type: 'expense' }]
    });
    const [tx] = await S.addTransaction({ type: 'expense', title: 'Kart Ekstre', amount: 500, currency: 'TRY', category: 'Kredi Kartı', due_date: '2026-03-25', notes });
    X.saveCategoryLimits({ 'Market & Gıda': 12000 });
    X.saveMerchantRule('Migros', 'expense', 'Market & Gıda');
    await S.updateCategory('expense', 'expense::Market & Gıda', false, { name: 'Süpermarketler', subs: [], color: '#10b981' });
    const updated = S.getLocalTransactions().find((t) => t.id === tx.id);
    assertEq(M.parse(updated).statementItems[0].category, 'Süpermarketler');
    assertEq(X.getCategoryLimits()['Süpermarketler'], 12000);
    assertEq(X.getMerchantRules()['expense::migros'], 'Süpermarketler');
  });

  await test('Storage', 'signOut wipes local financial data, extensions, and finance coach state', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const FC = w.FinanceCoach;
    await S.addTransaction({ type: 'expense', title: 'Gizli Gider', amount: 5000, currency: 'TRY', category: 'Faturalar', due_date: '2026-03-10' });
    X.saveAsset({ name: 'Altın', asset_type: 'gold', quantity: 10, currency: 'GA' });
    FC.evaluateAnswers({ q1: 100 });
    await S.signOut();
    assertEq(S.getLocalTransactions().length, 0, 'Transactions wiped on signOut');
    assertEq(X.getAssets().length, 0, 'Assets wiped on signOut');
    assertEq(FC.getTestHistory().length, 0, 'FinanceCoach history wiped on signOut');
  });

  // ==================== 5. ANALYTICS ====================
  await test('Analytics', 'getProjection preserves statement installments in default "spend" mode', (w) => {
    const A = w.AnalyticsService;
    const M = w.TxMeta;
    const rawTxs = [{
      id: 's1', card_id: 'c1', type: 'expense', title: 'Mart Ekstre', amount: 5000,
      currency: 'TRY', category: 'Kredi Kartı', payment_method: 'bank',
      due_date: '2026-03-25', is_paid: false,
      notes: M.compose({ statementItems: [{ date: '2026-03-05', title: 'Laptop Taksit', amount: 5000, category: 'Kredi Kartı', type: 'expense', instIdx: 1, instTot: 6 }] })
    }];
    const analyticsTxs = A.buildAnalyticsTransactions(rawTxs, 'spend');
    const proj = A.getProjection(analyticsTxs, '2026-03', 12, 'TRY', false);
    assertClose(proj.totalProjectedStmtInst, 25000, 1, 'Remaining 5 installments (25,000 TL) projected');
  });

  await test('Analytics', 'getNextMonthCardLoadEstimate expires finished (3/3) and stale installments', (w) => {
    const A = w.AnalyticsService;
    const M = w.TxMeta;
    const card = { id: 'c1', name: 'Test Card', credit_limit: 50000, currency: 'TRY', cutoff_day: 15, due_day: 25 };
    const febStmt = {
      id: 'st1', card_id: 'c1', type: 'expense', title: 'Şubat Ekstre', amount: 1000, currency: 'TRY',
      category: 'Kredi Kartı', due_date: '2026-02-25', is_paid: true,
      notes: M.compose({ statementItems: [{ date: '2026-01-20', title: 'Buzdolabı', amount: 1000, category: 'Konut & Kira', type: 'expense', instIdx: 2, instTot: 3 }] })
    };
    const marStmt = {
      id: 'st2', card_id: 'c1', type: 'expense', title: 'Mart Ekstre', amount: 1000, currency: 'TRY',
      category: 'Kredi Kartı', due_date: '2026-03-25', is_paid: true,
      notes: M.compose({ statementItems: [{ date: '2026-01-20', title: 'Buzdolabı', amount: 1000, category: 'Konut & Kira', type: 'expense', instIdx: 3, instTot: 3 }] })
    };
    const est = A.getNextMonthCardLoadEstimate([febStmt, marStmt], [card], '2026-03', 'TRY');
    assertEq(est.totalCommitted, 0, 'Completed 3/3 installment must expire');
  });

  await test('Analytics', 'getCardCycleSummary short-month cutoff=31 on Feb 28 & due==cutoff rollover', (w) => {
    const A = w.AnalyticsService;
    const card = { id: 'c1', name: 'Card', credit_limit: 20000, currency: 'TRY', cutoff_day: 31, due_day: 10 };
    const unpaidJan = { id: 't1', card_id: 'c1', type: 'expense', title: 'Test', amount: 500, currency: 'TRY', due_date: '2026-01-25', is_paid: false, notes: '' };
    const s = A.getCardCycleSummary(card, [unpaidJan], '2026-02-28');
    assertEq(s.cycleEnd, '2026-02-28', 'Feb 28 should close Feb cycle when cutoff_day=31');

    const eqCard = { id: 'c2', name: 'Eq', credit_limit: 10000, currency: 'TRY', cutoff_day: 15, due_day: 15 };
    const s2 = A.getCardCycleSummary(eqCard, [], '2026-03-16');
    assert(s2.statementDueDate > s2.cycleEnd, 'due === cutoff must roll to next month');
  });

  await test('Analytics', 'getCategoryBreakdown attributes refunds regardless of item order', (w) => {
    const A = w.AnalyticsService;
    const M = w.TxMeta;
    const tx = {
      id: 't1', type: 'expense', title: 'Ekstre', amount: 1200, currency: 'TRY',
      category: 'Kredi Kartı', due_date: '2026-03-25', is_paid: false,
      notes: M.compose({
        statementItems: [
          { date: '2026-03-10', title: 'Trendyol İade', amount: 300, category: 'Giyim & Kişisel', type: 'income' },
          { date: '2026-03-08', title: 'Trendyol', amount: 500, category: 'Giyim & Kişisel', type: 'expense' },
          { date: '2026-03-05', title: 'Migros', amount: 1000, category: 'Market & Gıda', type: 'expense' }
        ]
      })
    };
    const br = A.getCategoryBreakdown([tx], '2026-03', 'expense', 'TRY', false);
    assertClose(br.list.find((c) => c.name === 'Giyim & Kişisel')?.amount, 200, 0.5);
    assertClose(br.list.find((c) => c.name === 'Market & Gıda')?.amount, 1000, 0.5);
  });

  await test('Analytics', 'getDebtFreedomSummary weekly 52-week series reports ~12 months (not 52)', (w) => {
    const A = w.AnalyticsService;
    const txs = [];
    for (let i = 0; i < 52; i++) {
      const dt = new Date(2026, 2, 1 + i * 7);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      txs.push({ id: 'w' + i, series_id: 's-week', type: 'expense', title: 'Haftalık Kurs', amount: 500, currency: 'TRY', category: 'Eğitim & Çocuk', due_date: iso, is_paid: false, recurrence: 'weekly', installment_index: i + 1, installment_total: 52, notes: '' });
    }
    const f = A.getDebtFreedomSummary(txs, '2026-03', 'TRY');
    assert(f.activeDebts[0].monthsLeft <= 13, `Got ${f.activeDebts[0].monthsLeft} monthsLeft`);
  });

  await test('Analytics', 'calculateSavingsPlan includes exact crossing month (m=8) on chart', (w) => {
    const p = w.AnalyticsService.calculateSavingsPlan({ target_amount: 100000, current_amount: 20000, monthly_contribution: 10000, annual_inflation: 0, annual_return: 0, start_date: '2026-01-01' });
    assertEq(p.reachedMonth, 8);
    assertClose(p.seriesNominalBalance[p.seriesNominalBalance.length - 1], 100000, 1);
  });

  await test('Analytics', 'detectSubscriptionsAndHikes excludes cancelled 2023 subscriptions', (w) => {
    const sub = w.AnalyticsService.detectSubscriptionsAndHikes([
      { id: '1', type: 'expense', title: 'NETFLIX.COM', amount: 150, currency: 'TRY', category: 'Abonelikler', due_date: '2023-01-10', is_paid: true, notes: '' },
      { id: '2', type: 'expense', title: 'NETFLIX.COM', amount: 150, currency: 'TRY', category: 'Abonelikler', due_date: '2023-02-10', is_paid: true, notes: '' }
    ], 'TRY');
    assertEq(sub.items.length, 0);
  });

  // ==================== 6. EXTENSIONS: PAYOFF, WHAT-IF, PARSERS, PIN ====================
  await test('Extensions/Payoff', 'Snowball/Avalanche amortizes 36-month bank loan accurately (~36 months)', (w) => {
    const X = w.ExtensionsService;
    const txs = [];
    for (let i = 0; i < 36; i++) {
      txs.push({
        id: 'loan-' + i, series_id: 'loan-1', type: 'expense', title: 'İhtiyaç Kredisi',
        amount: 10000, currency: 'TRY', category: 'Kredi & Borç',
        due_date: w.StorageService.addMonthsSafe('2026-03-15', i),
        is_paid: false, recurrence: 'monthly', installment_index: i + 1, installment_total: 36, notes: ''
      });
    }
    const debts = X.buildDebtPortfolio(txs, '2026-03', 'TRY');
    const res = X.comparePayoffStrategies(debts, { extraMonthly: 5000, lumpSum: 0, rolloverPower: true, rateOverrides: { 'loan-1': '3,2' } });
    assertEq(res.baseline.months, 36, 'Baseline 36-month loan should finish in 36 months');
    assert(res.avalanche.months < 36 && res.avalanche.interestSaved > 0, 'Extra payment must save months and interest');
  });

  await test('Extensions/WhatIf', 'What-If simulation works accurately with periodStartDay=20', (w) => {
    w.StorageService.saveSettings({ periodStartDay: 20 }, { silent: true });
    const sim = w.ExtensionsService.runWhatIfSimulation([], '2026-03', 'TRY', { months: 12, extraMonthlyIncome: 10000, raiseStartOffset: 0 });
    const sum = sim.simNets.reduce((a, b) => a + b, 0);
    assertClose(sum, 120000, 1, 'All 12 months must receive 10,000 TL');
  });

  await test('Extensions/Parser', 'parseTurkishNumber handles US/QNB thousands ("50,000", "1,250,000") & Turkish ("1.250,50")', (w) => {
    const X = w.ExtensionsService;
    const csv = 'Tarih;Açıklama;Tutar\n01.03.2026;QNB;50,000\n02.03.2026;US;1,250,000\n03.03.2026;TR;1.250,50';
    const parsed = X.parseDelimitedText(csv);
    const txs = X.buildStatementTransactions(parsed, parsed.suggested, { signMode: 'all_expense', autoCategory: false });
    assertClose(txs[0].amount, 50000, 0.01);
    assertClose(txs[1].amount, 1250000, 0.01);
    assertClose(txs[2].amount, 1250.5, 0.01);
  });

  await test('Extensions/Parser', 'parseHtmlStatementText extracts Son Ödeme & Hesap Kesim dates (Ziraat HTML)', (w) => {
    const html = `
      <html><body>
        <div>Ziraat Bankası Bankkart Hesap Özeti</div>
        <table>
          <tr><td>Kart No</td><td>4546 **** **** 1234</td></tr>
          <tr><td>Hesap Kesim Tarihi</td><td>05.03.2026</td></tr>
          <tr><td>Son Ödeme Tarihi</td><td>15.03.2026</td></tr>
          <tr><td>Dönem Borcu TL</td><td>2.450,00</td></tr>
          <tr><td>01.03.2026</td><td>MIGROS ANKARA</td><td></td><td>1.250,00 TL</td></tr>
        </table>
      </body></html>
    `;
    const parsed = w.ExtensionsService.parseHtmlStatementText(html);
    assertEq(parsed.statementDueDate, '2026-03-15');
    assertEq(parsed.statementCutoffDate, '2026-03-05');
  });

  await test('Extensions/Parser', 'parsePdfVisualLines handles Dec->Jan year rollover on DD.MM dates', (w) => {
    const lines = [
      { page: 1, y: 800, text: 'İş Bankası Maximum Hesap Özeti', cells: [{ text: 'İş Bankası Maximum Hesap Özeti', x0: 20, x1: 200, cx: 110 }] },
      { page: 1, y: 780, text: 'Hesap Kesim Tarihi: 05.01.2027 Son Ödeme Tarihi: 15.01.2027', cells: [{ text: 'Hesap Kesim Tarihi: 05.01.2027 Son Ödeme Tarihi: 15.01.2027', x0: 20, x1: 300, cx: 160 }] },
      { page: 1, y: 740, text: 'Tarih Açıklama Tutar', cells: [{ text: 'Tarih', x0: 20, x1: 60, cx: 40 }, { text: 'Açıklama', x0: 70, x1: 200, cx: 135 }, { text: 'Tutar', x0: 350, x1: 420, cx: 385 }] },
      { page: 1, y: 720, text: '28.12 MIGROS MARKET 500,00', cells: [{ text: '28.12', x0: 20, x1: 55, cx: 37 }, { text: 'MIGROS MARKET', x0: 70, x1: 200, cx: 135 }, { text: '500,00', x0: 350, x1: 420, cx: 385 }] },
      { page: 1, y: 700, text: '02.01 SHELL PETROL 900,00', cells: [{ text: '02.01', x0: 20, x1: 55, cx: 37 }, { text: 'SHELL PETROL', x0: 70, x1: 200, cx: 135 }, { text: '900,00', x0: 350, x1: 420, cx: 385 }] }
    ];
    const parsed = w.ExtensionsService.parsePdfVisualLines(lines, 'card');
    assertEq(parsed.dataRows[0][0], '2026-12-28');
    assertEq(parsed.dataRows[1][0], '2027-01-02');
  });

  await test('Extensions/Parser', 'classifyTransactionTitle matches "FİLE" and rejects invalid calendar date 31.02.2026', (w) => {
    const X = w.ExtensionsService;
    assertEq(X.classifyTransactionTitle('FİLE', 'expense', 'Kredi Kartı').category, 'Market & Gıda');
    const csv = 'Tarih;Açıklama;Tutar\n31.02.2026;Hatalı Tarih;100,00';
    const parsed = X.parseDelimitedText(csv);
    const txs = X.buildStatementTransactions(parsed, parsed.suggested, { signMode: 'all_expense', autoCategory: false });
    assert(txs[0].due_date !== '2026-02-31', 'Invalid date 2026-02-31 must be rejected');
  });

  // ==================== 7. XSS, FINANCE COACH & EXPORTS ====================
  await test('Security/XSS', 'Sankey and Treemap block malicious color XSS payloads', (w) => {
    const sc = { innerHTML: '' };
    w.SankeyRenderer.render(sc, {
      totalFlow: 1000, totalIncome: 1000, totalExpense: 500, net: 500,
      sources: [{ name: 'Maaş', value: 1000, color: '#000" onload="alert(1)' }],
      targets: [{ name: 'Kira', value: 500, color: '#ef4444' }]
    }, 'TRY');
    assert(!sc.innerHTML.includes('onload='), 'Sankey must sanitize color');

    const tc = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
    w.TreemapRenderer.render(tc, {
      total: 1000,
      list: [{ name: 'Market', amount: 1000, share: 100, count: 1, color: '#000" onclick="alert(1)' }]
    }, 'TRY');
    assert(!tc.innerHTML.includes('onclick='), 'Treemap must sanitize color');
  });

  await test('FinanceCoach', 'evaluateAnswers handles malformed inputs and resetForUserSwitch(null) clears data', (w) => {
    const FC = w.FinanceCoach;
    const answers = {};
    FC.QUESTIONS.forEach((q) => { answers[q.id] = 'invalid'; });
    const res = FC.evaluateAnswers(answers);
    assertEq(res.totalScore, 0);
    FC.setRawState(FC.getTestHistory(), { r1_1: true }, new Date().toISOString(), 'user-A');
    FC.resetForUserSwitch(null);
    assertEq(FC.getTestHistory().length, 0);
  });

  await test('FinanceCoach', 'Auto-completes roadmap tasks from live income, goals, assets, and test score >= 1400', async (w) => {
    const FC = w.FinanceCoach;
    const S = w.StorageService;
    const X = w.ExtensionsService;
    await S.addTransaction({ type: 'income', title: 'Maaş', amount: 70000, currency: 'TRY', category: 'Maaş', due_date: '2026-03-15' });
    await S.addTransaction({ type: 'income', title: 'Kira Geliri', amount: 15000, currency: 'TRY', category: 'Kira & Yatırım', due_date: '2026-03-05' });
    await S.saveGoal({ title: 'Acil Fon', target_amount: 100000, current_amount: 20000, monthly_contribution: 10000 });
    await S.saveGoal({ title: 'Eğitim Fonu', target_amount: 200000, current_amount: 10000, monthly_contribution: 5000 });
    X.saveAsset({ name: 'Altın', asset_type: 'gold', quantity: 5, currency: 'GA' });
    X.saveAsset({ name: 'BES', asset_type: 'bes', quantity: 50000, currency: 'TRY' });
    const answers = {};
    FC.QUESTIONS.forEach((q) => { answers[q.id] = 100; });
    FC.evaluateAnswers(answers);

    const prog = FC.getRoadmapProgress();
    const allTasks = prog.steps.flatMap((s) => s.tasks);
    const byId = Object.fromEntries(allTasks.map((t) => [t.id, t]));
    ['r1_1', 'r1_4', 'r3_2', 'r4_2', 'r4_3', 'r5_1', 'r5_2', 'r5_4'].forEach((id) => {
      assert(byId[id].checked && byId[id].autoCompleted, `Expected ${id} to be auto-completed`);
    });
    // Manual override uncheck works cleanly
    FC.toggleRoadmapTask('r1_4');
    const prog2 = FC.getRoadmapProgress();
    const t14 = prog2.steps.flatMap((s) => s.tasks).find((t) => t.id === 'r1_4');
    assertEq(t14.checked, false, 'Manual uncheck must override auto-completion');
  });

  await test('Modules', 'UiHelpers, DeepSearch, HelpGuide, and PinLockController are loaded and functional', (w) => {
    assert(typeof w.UiHelpers.safeColor === 'function');
    assertEq(w.UiHelpers.safeColor('red" onclick="x', '#000'), '#000');
    assertEq(w.UiHelpers.safeColor('#10b981'), '#10b981');
    assert(w.HelpGuide.SECTIONS.length >= 8 && w.HelpGuide.FAQ_ITEMS.length >= 10);
    const hl = w.DeepSearch.highlightSearchMatch('Migros Şişli', 'sisli');
    assert(hl.includes('<mark class="search-hl">Şişli</mark>'), `Turkish highlight failed: ${hl}`);
    assert(typeof w.PinLockController.handleKeydown === 'function');
  });
  await test('Exports/CSV', 'exportCSV neutralizes formula injection and strips Base64 [EkstreDetay:...]', (w) => {
    w._resetLastDownload();
    const notes = w.TxMeta.compose({
      cleanNotes: 'Mart Ekstresi',
      statementItems: [{ date: '2026-03-01', title: 'Migros', amount: 250, category: 'Market & Gıda', type: 'expense' }]
    });
    w.ExportService.exportCSV([{
      id: '1', type: 'expense', title: '=HYPERLINK("http://evil.com","Click")',
      amount: 250, currency: 'TRY', category: 'Kredi Kartı', subcategory: '',
      payment_method: 'card', due_date: '2026-03-25', is_paid: false, notes
    }], '2026-03');
    const csv = w._getLastDownload().blob.textContent;
    assert(csv.includes('"\'=HYPERLINK'), 'Formula cell must be prefixed with apostrophe');
    assert(!csv.includes('[EkstreDetay:'), 'Raw Base64 statement blob must not leak into CSV');
  });

  await test('Exports/ICS', 'exportICS emits RFC 5545 compliant DTEND = DTSTART + 1 day', (w) => {
    w._resetLastDownload();
    const cnt = w.ExportService.exportICS([{
      id: '1', type: 'expense', title: 'Elektrik Faturası', amount: 800, currency: 'TRY',
      category: 'Faturalar', due_date: '2026-12-31', is_paid: false, notes: ''
    }]);
    assert(cnt >= 1);
    const ics = w._getLastDownload().blob.textContent;
    assert(ics.includes('DTSTART;VALUE=DATE:20261231'), 'Expected DTSTART 20261231');
    assert(ics.includes('DTEND;VALUE=DATE:20270101'), 'Expected DTEND 20270101 (next day across year rollover!)');
  });

  await test('Exports/JSON', 'exportJSON + importJSON round-trips customCategories and manual rates', async (w) => {
    w._resetLastDownload();
    await w.StorageService.addCustomCategory('expense', 'Evcil Hayvan', ['Mama'], '#ff5500');
    w.CurrencyService.setManualRate('USD', 42.5);
    await w.ExportService.exportJSON();
    const jsonText = w._getLastDownload().blob.textContent;
    const w2 = createEnv();
    await w2.ExportService.importJSON({ _text: jsonText });
    assert(w2.StorageService.getAllCategories('expense').some((c) => c.name === 'Evcil Hayvan'), 'Custom category restored');
    assertClose(w2.CurrencyService.getRates().USD, 42.5, 0.01, 'Manual USD rate restored');
  });

  await test('TxMeta/Overdraft', '[OdMahsup:...] round-trips, merges, strips from cleanNotes/tags, and never leaks into CSV', (w) => {
    const M = w.TxMeta;
    const merged = M.mergeOverdraftOffsets(
      [{ assetId: 'od-1', amount: 8000, currency: 'try' }, { assetId: 'od-2', amount: 500, currency: 'TRY' }],
      [{ assetId: 'od-1', amount: 12000, currency: 'TRY' }]
    );
    assertEq(merged.length, 2, 'Expected 2 merged overdraft entries');
    assertEq(merged[0].amount, 20000, 'Expected merged od-1 amount 20000');

    const notes = M.compose({
      cleanNotes: 'Aralık maaşı',
      tags: ['maas'],
      overdraftOffsets: merged
    });
    assert(notes.includes('[OdMahsup:od-1=20000:TRY|od-2=500:TRY]'), `Missing tag in notes: ${notes}`);
    const parsed = M.parse({ notes, amount: 100000, is_paid: true });
    assertEq(parsed.cleanNotes, 'Aralık maaşı', 'cleanNotes must not contain [OdMahsup]');
    assertEq(parsed.tags.join(','), 'maas', 'tags must not contain [OdMahsup]');
    assert(parsed.hasOverdraftOffset && parsed.overdraftOffsets.length === 2, 'Expected parsed overdraftOffsets');

    w._resetLastDownload();
    w.ExportService.exportCSV([{
      id: 'inc-1', type: 'income', title: 'Maaş',
      amount: 100000, currency: 'TRY', category: 'Maaş', subcategory: '',
      payment_method: 'bank', due_date: '2026-12-15', is_paid: true, notes
    }], '2026-12');
    const csv = w._getLastDownload().blob.textContent;
    assert(!csv.includes('[OdMahsup:'), 'Raw [OdMahsup:...] tag must not leak into CSV');
    assert(csv.includes('Aralık maaşı'), 'Clean note must remain in CSV');
  });

  await test('Overdraft', 'Exact user scenario: 100k salary vs -20k Ek Hesap -> 0 Ek Hesap, +80k net, no duplicate, reversible', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const A = w.AnalyticsService;
    const today = S.todayISO();
    const ym = A.getCurrentPeriodYm(today);

    const od = X.saveAsset({ name: 'Enpara Ekpara', asset_type: 'overdraft', quantity: 20000, credit_limit: 50000, monthly_rate: 4.25, currency: 'TRY' });
    const [maas] = await S.addTransaction({
      type: 'income', title: 'Maaş', amount: 100000, currency: 'TRY',
      category: 'Maaş', due_date: today, payment_method: 'bank', is_paid: false
    });

    // Tahsilattan önce: -20k + 100k bekleyen = +80k
    let bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 80000, 0.01, 'Pre-paid balance should be +80000');

    // Maaşı tahsil edildi işaretle -> Ek Hesap sıfırlanır, yeni gider kaydı oluşturulmaz, net +80k kalır
    const tRes = await S.togglePaid(maas.id);
    assert(tRes && tRes.is_paid, 'Expected togglePaid to mark income paid');
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Ek Hesap must drop to 0');
    assertEq(S.getLocalTransactions().length, 1, 'No duplicate expense transaction should be created');
    const savedMaas = S.getLocalTransactions()[0];
    const maasMeta = w.TxMeta.parse(savedMaas);
    assertEq(maasMeta.overdraftOffsets.length, 1, 'Expected 1 overdraft offset on salary');
    assertClose(maasMeta.overdraftOffsets[0].amount, 20000, 0.01, 'Expected 20000 offset amount');

    bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 80000, 0.01, 'Post-paid balance must stay +80000');

    // Tahsilat işaretini kaldır -> Ek Hesap -20k geri yüklenir, offset temizlenir
    await S.togglePaid(maas.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 20000, 0.01, 'Unchecking paid must restore Ek Hesap to 20000');
    assertEq(w.TxMeta.parse(S.getLocalTransactions()[0]).overdraftOffsets.length, 0, 'Offset metadata must be cleared on uncheck');
    bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 80000, 0.01, 'Balance after uncheck should remain +80000');

    // Tekrar tahsil et ve sil -> Ek Hesap -20k geri yüklenir
    await S.togglePaid(maas.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Ek Hesap should be 0 again');
    await S.deleteTransaction(maas.id, 'single');
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 20000, 0.01, 'Deleting offset income must restore Ek Hesap to 20000');
  });

  await test('Overdraft', 'Same-month overdraft expense (20k) + salary (100k) -> 0 Ek Hesap, +80k net (no mükerrer ödeme)', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const A = w.AnalyticsService;
    const today = S.todayISO();
    const ym = A.getCurrentPeriodYm(today);

    const od = X.saveAsset({ name: 'İş Bankası Ek Hesap', asset_type: 'overdraft', quantity: 0, credit_limit: 50000, monthly_rate: 4.25, currency: 'TRY' });
    await S.addTransaction({
      type: 'expense', title: 'Fatura (KMH)', amount: 20000, currency: 'TRY',
      category: 'Faturalar', due_date: today, payment_method: 'overdraft', is_paid: true
    });
    X.adjustOverdraftBalance(od.id, 20000);

    const [maas] = await S.addTransaction({
      type: 'income', title: 'Maaş', amount: 100000, currency: 'TRY',
      category: 'Maaş', due_date: today, payment_method: 'bank', is_paid: false
    });

    await S.togglePaid(maas.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Ek Hesap must be 0');
    const bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 80000, 0.01, 'Same-month overdraft expense must NOT be double-deducted (expected +80000, not +60000)');
  });

  await test('Overdraft', 'Mixed prior-month Ek Hesap (-20k) + same-month overdraft expense (5k) + unpaid Kira (30k) + 100k salary -> +45k', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const A = w.AnalyticsService;
    const today = S.todayISO();
    const ym = A.getCurrentPeriodYm(today);

    const od = X.saveAsset({ name: 'Ziraat KMH', asset_type: 'overdraft', quantity: 20000, credit_limit: 50000, monthly_rate: 4.25, currency: 'TRY' });
    await S.addTransaction({
      type: 'expense', title: 'Market KMH', amount: 5000, currency: 'TRY',
      category: 'Market & Gıda', due_date: today, payment_method: 'overdraft', is_paid: true
    });
    X.adjustOverdraftBalance(od.id, 5000); // toplam eksi: 25.000
    await S.addTransaction({
      type: 'expense', title: 'Kira', amount: 30000, currency: 'TRY',
      category: 'Konut & Kira', due_date: today, payment_method: 'bank', is_paid: false
    });
    const [maas] = await S.addTransaction({
      type: 'income', title: 'Maaş', amount: 100000, currency: 'TRY',
      category: 'Maaş', due_date: today, payment_method: 'bank', is_paid: false
    });

    let bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 45000, 0.01, 'Pre-paid mixed balance should be +45000');

    await S.togglePaid(maas.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Ek Hesap should drop from 25000 to 0');
    bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 45000, 0.01, 'Post-paid mixed balance should remain +45000');
  });

  await test('Overdraft', 'Multi-income offset (8k Ek Ders then 100k Maaş vs -20k) and recordPartialPayment merging', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const A = w.AnalyticsService;
    const today = S.todayISO();
    const ym = A.getCurrentPeriodYm(today);

    const od = X.saveAsset({ name: 'Ek Hesap', asset_type: 'overdraft', quantity: 20000, credit_limit: 50000, monthly_rate: 4.25, currency: 'TRY' });
    const [ekDers] = await S.addTransaction({
      type: 'income', title: 'Ek Ders', amount: 8000, currency: 'TRY',
      category: 'Ek Gelir', due_date: today, payment_method: 'bank', is_paid: false
    });
    await S.togglePaid(ekDers.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 12000, 0.01, 'Ek Ders (8k) should reduce -20k to -12k');
    let bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, -12000, 0.01, 'Balance with only 8k paid against -20k should be -12000');

    const [maas] = await S.addTransaction({
      type: 'income', title: 'Maaş', amount: 100000, currency: 'TRY',
      category: 'Maaş', due_date: today, payment_method: 'bank', is_paid: false
    });
    // Önce kısmi tahsilat 5k, sonra kalan 95k
    const p1 = await S.recordPartialPayment(maas.id, 5000, today);
    assertEq(p1.completed, false, 'Partial payment 5k should not complete 100k');
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 7000, 0.01, '5k partial income should reduce -12k to -7k');

    const p2 = await S.recordPartialPayment(maas.id, 95000, today);
    assertEq(p2.completed, true, 'Remaining 95k should complete 100k');
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Ek Hesap should now be 0');
    const maasTx = S.getLocalTransactions().find((t) => t.id === maas.id);
    const maasOffsets = w.TxMeta.parse(maasTx).overdraftOffsets;
    assertEq(maasOffsets.length, 1, 'Offsets on same Ek Hesap should be merged');
    assertClose(maasOffsets[0].amount, 12000, 0.01, 'Merged offset should be 5k + 7k = 12k');

    bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 88000, 0.01, 'Final balance must be 108k - 20k = +88000');
  });

  await test('Overdraft', 'Highest monthly_rate overdraft cleared first & recurring income future rows never inherit [OdMahsup]', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const today = S.todayISO();

    const lowOd = X.saveAsset({ name: 'Düşük Faiz KMH', asset_type: 'overdraft', quantity: 10000, credit_limit: 50000, monthly_rate: 3.5, currency: 'TRY' });
    const highOd = X.saveAsset({ name: 'Yüksek Faiz KMH', asset_type: 'overdraft', quantity: 10000, credit_limit: 50000, monthly_rate: 5.0, currency: 'TRY' });

    const odRes = X.applyIncomeToOverdrafts(12000, 'TRY');
    assertEq(odRes.appliedOffsets.length, 2, 'Expected both overdrafts touched');
    assertEq(odRes.appliedOffsets[0].assetId, highOd.id, 'Highest rate overdraft must be cleared first');
    assertClose(X.getOverdraftAccounts().find((a) => a.id === highOd.id).quantity, 0, 0.01, 'High-rate OD must be 0');
    assertClose(X.getOverdraftAccounts().find((a) => a.id === lowOd.id).quantity, 8000, 0.01, 'Low-rate OD must be 8000');

    const seriesNotes = w.TxMeta.compose({ cleanNotes: 'Aylık Maaş', overdraftOffsets: odRes.appliedOffsets });
    const created = await S.addTransaction({
      type: 'income', title: 'Tekrarlı Maaş', amount: 12000, currency: 'TRY',
      category: 'Maaş', due_date: today, payment_method: 'bank',
      recurrence: 'monthly', installment_total: 3, is_paid: true, notes: seriesNotes
    });
    assertEq(created.length, 3, 'Expected 3 recurring rows');
    assert(w.TxMeta.parse(created[0]).overdraftOffsets.length === 2, 'First paid row should keep [OdMahsup]');
    assertEq(w.TxMeta.parse(created[1]).overdraftOffsets.length, 0, 'Row 2 must NOT inherit [OdMahsup]');
    assertEq(w.TxMeta.parse(created[2]).overdraftOffsets.length, 0, 'Row 3 must NOT inherit [OdMahsup]');
  });

  await test('Overdraft/Invariance', 'Future-period income tick (next month / [Donem:+1]) reduces Ek Hesap without inflating hero', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const A = w.AnalyticsService;
    const today = S.todayISO();
    const ym = A.getCurrentPeriodYm(today);
    const nextYm = A.shiftMonthKey(ym, 1);
    const nextRange = A.getPeriodRange(nextYm);

    const od = X.saveAsset({ name: 'Ek Hesap', asset_type: 'overdraft', quantity: 20000, credit_limit: 50000, monthly_rate: 4.25, currency: 'TRY' });
    const [ekDers] = await S.addTransaction({
      type: 'income', title: 'Ek Ders', amount: 10000, currency: 'TRY',
      category: 'Ek Gelir', due_date: nextRange.start, payment_method: 'bank', is_paid: false
    });
    const [maas] = await S.addTransaction({
      type: 'income', title: 'Maaş', amount: 100000, currency: 'TRY',
      category: 'Maaş', due_date: nextRange.start, payment_method: 'bank', is_paid: false
    });
    await S.addTransaction({
      type: 'expense', title: 'Giderler', amount: 50000, currency: 'TRY',
      category: 'Diğer Gider', due_date: nextRange.start, payment_method: 'bank', is_paid: false
    });

    // Sonraki dönem: -20k (aktif) + 10k + 100k - 50k = +40k
    let nextBal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), nextYm, 'TRY');
    assertClose(nextBal.effectiveRemaining, 40000, 0.01, 'Next period pre-tick balance should be +40000');

    // Ek Ders (10k) tiklendi -> Ek Hesap -10k olur, ama gelecek dönem +40k ve aktif dönem -20k KALMALI
    await S.togglePaid(ekDers.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 10000, 0.01, 'Ek Hesap should drop to 10000');
    nextBal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), nextYm, 'TRY');
    assertClose(nextBal.effectiveRemaining, 40000, 0.01, 'Next period hero must STAY +40000 after ticking Ek Ders (no jump to +50000)');
    let curBal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(curBal.effectiveRemaining, -20000, 0.01, 'Current period hero must stay -20000');

    // Maaş (100k) tiklendi -> Ek Hesap 0 olur, ama gelecek dönem +40k KALMALI
    await S.togglePaid(maas.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Ek Hesap should drop to 0');
    nextBal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), nextYm, 'TRY');
    assertClose(nextBal.effectiveRemaining, 40000, 0.01, 'Next period hero must STAY +40000 after ticking Maaş');
  });

  await test('Overdraft/Invariance', 'Past-dated unticked income + paid expense cliff invariance', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const A = w.AnalyticsService;
    const today = S.todayISO();
    const ym = A.getCurrentPeriodYm(today);
    const range = A.getPeriodRange(ym);
    const pastDate = range.start; // dönem içi geçmiş tarihli gelir

    const od = X.saveAsset({ name: 'Ek Hesap', asset_type: 'overdraft', quantity: 20000, credit_limit: 50000, monthly_rate: 4.25, currency: 'TRY' });
    await S.addTransaction({
      type: 'expense', title: 'Ödenen Market', amount: 5000, currency: 'TRY',
      category: 'Market & Gıda', due_date: pastDate, payment_method: 'bank', is_paid: true
    });
    const [ekDers] = await S.addTransaction({
      type: 'income', title: 'Ek Ders', amount: 10000, currency: 'TRY',
      category: 'Ek Gelir', due_date: pastDate, payment_method: 'bank', is_paid: false
    });
    const [maas] = await S.addTransaction({
      type: 'income', title: 'Maaş', amount: 100000, currency: 'TRY',
      category: 'Maaş', due_date: pastDate, payment_method: 'bank', is_paid: false
    });

    // -20k - 5k + 10k + 100k = +85k
    let bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 85000, 0.01, 'Pre-tick balance should be +85000');

    await S.togglePaid(ekDers.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 10000, 0.01, 'Ek Hesap should drop to 10000');
    bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 85000, 0.01, 'After ticking Ek Ders hero must STAY +85000');

    await S.togglePaid(maas.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Ek Hesap should drop to 0');
    bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 85000, 0.01, 'After ticking Maaş hero must STAY +85000');
  });

  await test('Overdraft/Invariance', 'odDebt > 0 to 0 transition continuity & mid-month normal-expense deficit', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const A = w.AnalyticsService;
    const today = S.todayISO();
    const ym = A.getCurrentPeriodYm(today);

    // Senaryo A: 100k maaş alındı, 80k gider ödendi, 10k fatura bekliyor, -20k Ek Hesap -> -10k
    const od = X.saveAsset({ name: 'Ek Hesap', asset_type: 'overdraft', quantity: 20000, credit_limit: 50000, monthly_rate: 4.25, currency: 'TRY' });
    await S.addTransaction({
      type: 'income', title: 'Maaş', amount: 100000, currency: 'TRY',
      category: 'Maaş', due_date: today, payment_method: 'bank', is_paid: true
    });
    await S.addTransaction({
      type: 'expense', title: 'Ödenen Giderler', amount: 80000, currency: 'TRY',
      category: 'Diğer Gider', due_date: today, payment_method: 'bank', is_paid: true
    });
    await S.addTransaction({
      type: 'expense', title: 'Bekleyen Fatura', amount: 10000, currency: 'TRY',
      category: 'Faturalar', due_date: today, payment_method: 'bank', is_paid: false
    });

    let bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, -10000, 0.01, 'Initial net with -20k OD should be -10000');

    // Yeni 20k Ek Gelir ekle ve tahsil et -> OD: 20k -> 0, Hero tam +20k artıp +10k olmalı (teleport yok!)
    const [ekGelir] = await S.addTransaction({
      type: 'income', title: 'Ek Gelir', amount: 20000, currency: 'TRY',
      category: 'Ek Gelir', due_date: today, payment_method: 'bank', is_paid: false
    });
    await S.togglePaid(ekGelir.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Ek Hesap should reach 0');
    bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 10000, 0.01, 'Hero must move smoothly from -10000 to +10000 (not teleport)');

    // Senaryo B: Yeni ortamda dönem içi açık (100k gelir - 120k ödenen banka gideri = -20k, OD = -20k)
    const w2 = createEnv();
    const S2 = w2.StorageService;
    const X2 = w2.ExtensionsService;
    const A2 = w2.AnalyticsService;
    const t2 = S2.todayISO();
    const ym2 = A2.getCurrentPeriodYm(t2);
    const od2 = X2.saveAsset({ name: 'Ek Hesap 2', asset_type: 'overdraft', quantity: 20000, credit_limit: 50000, monthly_rate: 4.25, currency: 'TRY' });
    await S2.addTransaction({
      type: 'income', title: 'Maaş', amount: 100000, currency: 'TRY',
      category: 'Maaş', due_date: t2, payment_method: 'bank', is_paid: true
    });
    await S2.addTransaction({
      type: 'expense', title: 'Giderler', amount: 120000, currency: 'TRY',
      category: 'Diğer Gider', due_date: t2, payment_method: 'bank', is_paid: true
    });
    let bal2 = X2.computePeriodBalanceWithOverdraft(S2.getLocalTransactions(), ym2, 'TRY');
    assertClose(bal2.effectiveRemaining, -20000, 0.01, 'Mid-month deficit should be -20000');

    const [eg1] = await S2.addTransaction({
      type: 'income', title: 'Ek 1', amount: 10000, currency: 'TRY',
      category: 'Ek Gelir', due_date: t2, payment_method: 'bank', is_paid: false
    });
    await S2.togglePaid(eg1.id);
    assertClose(X2.getOverdraftAccounts().find((a) => a.id === od2.id).quantity, 10000, 0.01, 'OD2 should drop to 10000');
    bal2 = X2.computePeriodBalanceWithOverdraft(S2.getLocalTransactions(), ym2, 'TRY');
    assertClose(bal2.effectiveRemaining, -10000, 0.01, 'Hero should move from -20000 to -10000');

    const [eg2] = await S2.addTransaction({
      type: 'income', title: 'Ek 2', amount: 10000, currency: 'TRY',
      category: 'Ek Gelir', due_date: t2, payment_method: 'bank', is_paid: false
    });
    await S2.togglePaid(eg2.id);
    assertClose(X2.getOverdraftAccounts().find((a) => a.id === od2.id).quantity, 0, 0.01, 'OD2 should drop to 0');
    bal2 = X2.computePeriodBalanceWithOverdraft(S2.getLocalTransactions(), ym2, 'TRY');
    assertClose(bal2.effectiveRemaining, 0, 0.01, 'Hero should move cleanly to 0');
  });

  await test('Overdraft/Invariance', '[Devir:] negative rollover + Ek Hesap invariance (no double-count)', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const A = w.AnalyticsService;
    const today = S.todayISO();
    const ym = A.getCurrentPeriodYm(today);
    const prevYm = A.shiftMonthKey(ym, -1);

    const od = X.saveAsset({ name: 'Ek Hesap', asset_type: 'overdraft', quantity: 20000, credit_limit: 50000, monthly_rate: 4.25, currency: 'TRY' });
    await S.addTransaction({
      type: 'expense', title: 'Önceki Dönem Devreden Eksi Bakiye', amount: 20000, currency: 'TRY',
      category: 'Diğer Gider', due_date: today, payment_method: 'bank',
      notes: `[Devir:${prevYm}] Dönem kapatma devri`, is_paid: false
    });
    const [maas] = await S.addTransaction({
      type: 'income', title: 'Maaş', amount: 100000, currency: 'TRY',
      category: 'Maaş', due_date: today, payment_method: 'bank', is_paid: false
    });

    // -20k [Devir] ve -20k Ek Hesap aynı borç: Hero +80k olmalı (+60k değil!)
    let bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 80000, 0.01, 'Pre-tick [Devir:] + OD balance must be +80000 (not +60000)');

    await S.togglePaid(maas.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Ek Hesap should drop to 0');
    bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, 80000, 0.01, 'Post-tick [Devir:] + OD balance must STAY +80000');
  });

  // ==================== 8. AUDIT 22-FIX REGRESSION TESTS ====================
  await test('Overdraft/Edge', 'Prior KMH -25k + 50k salary + 40k paid bills yields -15k (not 0)', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const A = w.AnalyticsService;
    const today = S.todayISO();
    const ym = A.getCurrentPeriodYm(today);

    const od = X.saveAsset({ name: 'Ek Hesap', asset_type: 'overdraft', quantity: 25000, credit_limit: 60000, monthly_rate: 4.25, currency: 'TRY' });
    const [salary] = await S.addTransaction({
      type: 'income', title: 'Maaş', amount: 50000, currency: 'TRY',
      category: 'Maaş', due_date: today, payment_method: 'bank', is_paid: false
    });
    await S.addTransaction({
      type: 'expense', title: 'Ödenen Faturalar', amount: 40000, currency: 'TRY',
      category: 'Faturalar', due_date: today, payment_method: 'bank', is_paid: true
    });

    let bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, -15000, 0.01, 'Pre-tick effectiveRemaining must be -15000');

    await S.togglePaid(salary.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'KMH must be paid down to 0');
    bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, -15000, 0.01, 'Post-tick effectiveRemaining must stay -15000');
  });

  await test('Overdraft/Edge', 'Unpaid planned deficit: -10k KMH + 30k unpaid income + 40k unpaid expense = -20k', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const A = w.AnalyticsService;
    const today = S.todayISO();
    const ym = A.getCurrentPeriodYm(today);

    X.saveAsset({ name: 'Ek Hesap', asset_type: 'overdraft', quantity: 10000, credit_limit: 50000, monthly_rate: 4.25, currency: 'TRY' });
    await S.addTransaction({
      type: 'income', title: 'Planlı Gelir', amount: 30000, currency: 'TRY',
      category: 'Maaş', due_date: today, payment_method: 'bank', is_paid: false
    });
    await S.addTransaction({
      type: 'expense', title: 'Planlı Gider', amount: 40000, currency: 'TRY',
      category: 'Kira', due_date: today, payment_method: 'bank', is_paid: false
    });

    const bal = X.computePeriodBalanceWithOverdraft(S.getLocalTransactions(), ym, 'TRY');
    assertClose(bal.effectiveRemaining, -20000, 0.01, 'Planned deficit with -10k KMH must be -20000');
  });

  await test('Currencies', 'Locale rate parsing, case normalization, tryThreshold, and XSS symbol sanitization', (w) => {
    const C = w.CurrencyService;
    C.setManualRate('GA', '3.450,50');
    assertClose(C.getRates().GA, 3450.5, 0.001, 'Turkish formatted manual rate should parse to 3450.5');

    C.setManualRate('usd', '36,50');
    assertClose(C.convert(100, 'usd', 'TRY'), 3650, 0.01, 'Lowercase usd code should normalize and convert to 3650');

    const thr = C.tryThreshold(1, 'USD');
    assertClose(thr, 1 / 36.5, 0.0001, 'tryThreshold(1, USD) should scale by TRY/USD rate');

    const badFmt = C.format(12.34, '<script>X</script>');
    assert(!badFmt.includes('<') && !badFmt.includes('>'), 'format() must strip HTML chars from unknown currency code');
  });

  await test('Storage', 'updateTransaction updates type (single) and preserves amount on pending/paid future rows', async (w) => {
    const S = w.StorageService;
    const [first, second, third] = await S.addTransaction({
      type: 'expense', title: 'Elektrik', amount: 500, currency: 'TRY',
      category: 'Faturalar', due_date: '2026-04-10', payment_method: 'bank',
      recurrence: 'monthly', recurrence_count: 3
    });

    // Tekil tür değişimi
    await S.updateTransaction(first.id, { type: 'income', title: 'Elektrik İade', amount: 500 }, 'single');
    assertEq(S.getLocalTransactions().find((t) => t.id === first.id).type, 'income', 'Single update must apply updates.type');

    // Gelecek satırlardan biri [TutarBekleniyor], biri ödenmiş olsun
    await S.updateTransaction(second.id, { amount: 650, notes: '[TutarBekleniyor]' }, 'single');
    await S.togglePaid(third.id);
    await S.updateTransaction(first.id, { type: 'expense', amount: 900, title: 'Elektrik Yeni' }, 'future');

    const txs = S.getLocalTransactions();
    const s2 = txs.find((t) => t.id === second.id);
    const s3 = txs.find((t) => t.id === third.id);
    assertEq(s2.title, 'Elektrik Yeni', 'Title should propagate on future scope');
    assertClose(s2.amount, 650, 0.01, '[TutarBekleniyor] row amount must NOT be overwritten by future scope');
    assertClose(s3.amount, 500, 0.01, 'Paid future row amount must NOT be overwritten by future scope');
  });

  await test('Storage', 'recordPartialPayment rejects already-paid and zero-amount transactions', async (w) => {
    const S = w.StorageService;
    const [paidTx] = await S.addTransaction({
      type: 'expense', title: 'Ödenmiş', amount: 1000, currency: 'TRY',
      category: 'Faturalar', due_date: '2026-04-10', payment_method: 'bank', is_paid: true
    });
    let threwPaid = false;
    try { await S.recordPartialPayment(paidTx.id, 100); } catch (e) { threwPaid = true; }
    assert(threwPaid, 'recordPartialPayment must throw for already-paid transaction');

    const [zeroTx] = await S.addTransaction({
      type: 'expense', title: 'Sıfır', amount: 0, currency: 'TRY',
      category: 'Faturalar', due_date: '2026-04-10', payment_method: 'bank', is_paid: false
    });
    let threwZero = false;
    try { await S.recordPartialPayment(zeroTx.id, 50); } catch (e) { threwZero = true; }
    assert(threwZero, 'recordPartialPayment must throw for zero-amount transaction');
  });

  await test('Storage', 'trimSeriesFromEnd stops at first paid tail item and reverses partial income offsets', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const od = X.saveAsset({ name: 'Ek Hesap', asset_type: 'overdraft', quantity: 5000, credit_limit: 20000, monthly_rate: 4, currency: 'TRY' });

    const created = await S.addTransaction({
      type: 'income', title: 'Danışmanlık', amount: 4000, currency: 'TRY',
      category: 'Ek Gelir', due_date: '2026-05-01', payment_method: 'bank',
      recurrence: 'monthly', repeat_count: 4
    });
    const seriesId = created[0].series_id;

    // 2. satır tamamen ödenmiş, 4. satır kısmi ödenmiş (OD'den düşmüş)
    await S.togglePaid(created[1].id);
    const odAfter2 = X.getOverdraftAccounts().find((a) => a.id === od.id).quantity;
    assertClose(odAfter2, 1000, 0.01, 'Paid 2nd row should reduce OD from 5000 to 1000');

    await S.recordPartialPayment(created[3].id, 1000, '2026-08-01');
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Partial payment on 4th row should reduce OD to 0');

    // 3 satır silmek iste -> 2. satır ödenmiş olduğundan sadece kesintisiz ödenmemiş kuyruk (3 ve 4) silinmeli
    await S.trimSeriesFromEnd(seriesId, 3);
    const remaining = S.getLocalTransactions().filter((t) => t.series_id === seriesId);
    assertEq(remaining.length, 2, 'trimSeriesFromEnd must stop at first paid row from tail');
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 1000, 0.01, 'Trimming partially paid income must reverse its OD offset');
  });

  await test('Storage', 'deleteTransaction reverses [OdCekim:...] overdraft draw on Ek Hesap', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    const od = X.saveAsset({ name: 'Ek Hesap', asset_type: 'overdraft', quantity: 3000, credit_limit: 20000, monthly_rate: 4, currency: 'TRY' });

    const [tx] = await S.addTransaction({
      type: 'expense', title: 'Nakit Çekim', amount: 3000, currency: 'TRY',
      category: 'Diğer Gider', due_date: '2026-05-02', payment_method: 'bank',
      notes: w.TxMeta.compose({ overdraftDraw: { assetId: od.id, amount: 3000, currency: 'TRY' } }), is_paid: true
    });
    await S.deleteTransaction(tx.id);
    assertClose(X.getOverdraftAccounts().find((a) => a.id === od.id).quantity, 0, 0.01, 'Deleting [OdCekim:] tx must reverse OD draw');
  });

  await test('Storage', 'importActiveGroupData remaps cross-group UUID collisions without overwriting other group', async (w) => {
    const S = w.StorageService;
    const g1 = S.getActiveGroupId();
    const sharedId = '11111111-1111-4111-8111-111111111111';
    const [origTx] = await S.addTransaction({
      id: sharedId, type: 'expense', title: 'Grup1 İşlem', amount: 100, currency: 'TRY',
      category: 'Diğer Gider', due_date: '2026-05-01', payment_method: 'bank'
    });
    const allBefore = S.getLocalTransactions();
    const origId = origTx.id;

    const g2 = await S.createGroup('İkinci Grup', 'TRY');
    await S.setActiveGroup(g2.id);
    await S.importActiveGroupData({
      transactions: [{
        id: origId,
        type: 'expense',
        title: 'Grup2 Çakışan İşlem',
        amount: 999,
        currency: 'TRY',
        category: 'Diğer Gider',
        due_date: '2026-05-05',
        payment_method: 'bank'
      }]
    });

    const g2Txs = S.getLocalTransactions();
    assertEq(g2Txs.length, 1, 'Group 2 should import 1 transaction');
    assert(g2Txs[0].id !== origId, 'Colliding UUID must be remapped in Group 2');

    await S.setActiveGroup(g1);
    const g1Tx = S.getLocalTransactions().find((t) => t.id === origId);
    assert(g1Tx && g1Tx.title === 'Grup1 İşlem' && g1Tx.amount === 100, 'Group 1 transaction must remain untouched');
    assert(allBefore.length === 1, 'Baseline Group 1 count check');
  });

  await test('Storage', 'signOut wipes SETTINGS and PIN lockout/hash keys', async (w) => {
    const S = w.StorageService;
    const X = w.ExtensionsService;
    w.localStorage.setItem('artieksi_settings_v1', JSON.stringify({ theme: 'dark', periodStartDay: 15 }));
    w.localStorage.setItem('artieksi_pin_lockout_v1', JSON.stringify({ failCount: 3, lockedUntil: Date.now() + 60000 }));
    await X.setPin('1234');
    assert(X.isPinEnabled(), 'PIN should be enabled before signOut');

    await S.signOut();
    assertEq(w.localStorage.getItem('artieksi_settings_v1'), null, 'SETTINGS must be cleared on signOut');
    assertEq(w.localStorage.getItem('artieksi_pin_lockout_v1'), null, 'PIN lockout must be cleared on signOut');
    assertEq(X.isPinEnabled(), false, 'PIN must be disabled after signOut');
  });

  await test('Parsers', 'Turkish I->ı folding in classifier, dates, repayment filter, and reversed installments', (w) => {
    const X = w.ExtensionsService;
    const cls = X.classifyTransactionTitle('MIGROS TICARET A.S.', 'expense');
    assertEq(cls.category, 'Market & Gıda', 'Uppercase ASCII MIGROS should classify as Market & Gıda');
    assertEq(cls.uncertain, false, 'MIGROS should not be marked uncertain');

    assertEq(X.parseTurkishDate('15 NISAN 2026'), '2026-04-15', '15 NISAN 2026 must parse');
    assertEq(X.parseTurkishDate('15 EKIM 2026'), '2026-10-15', '15 EKIM 2026 must parse');

    // ISTANBULKART ODEME borç ödemesi olarak düşülmemeli
    const mkLine = (page, y, text, cells) => ({ page, y, text, cells });
    const stmt = X.parsePdfVisualLines([
      mkLine(1, 800, 'Hesap Kesim Tarihi: 10.05.2026 Son Ödeme Tarihi: 20.05.2026', [{ text: 'Hesap Kesim Tarihi: 10.05.2026 Son Ödeme Tarihi: 20.05.2026', x0: 20, x1: 350, cx: 185 }]),
      mkLine(1, 760, 'Tarih Açıklama Tutar', [{ text: 'Tarih', x0: 20, x1: 60, cx: 40 }, { text: 'Açıklama', x0: 70, x1: 240, cx: 155 }, { text: 'Tutar', x0: 350, x1: 420, cx: 385 }]),
      mkLine(1, 730, '10.04.2026 ISTANBULKART ODEME 250,00 TL', [{ text: '10.04.2026', x0: 20, x1: 65, cx: 42 }, { text: 'ISTANBULKART ODEME', x0: 70, x1: 230, cx: 150 }, { text: '250,00 TL', x0: 350, x1: 420, cx: 385 }]),
      mkLine(1, 710, '11.04.2026 ABC MAGAZA 6/4.TAKSIT 1.200,00 TL', [{ text: '11.04.2026', x0: 20, x1: 65, cx: 42 }, { text: 'ABC MAGAZA 6/4.TAKSIT', x0: 70, x1: 230, cx: 150 }, { text: '1.200,00 TL', x0: 350, x1: 420, cx: 385 }])
    ], 'card');
    const ikIdx = stmt.dataRows.findIndex((r) => /ISTANBULKART/i.test(r[1]));
    assert(ikIdx >= 0 && !stmt.rowFlags[ikIdx].preUnchecked, 'ISTANBULKART ODEME must NOT be dropped/unchecked as repayment');
    const instIdxRow = stmt.dataRows.findIndex((r) => /ABC/i.test(r[1]));
    assert(instIdxRow >= 0 && stmt.rowFlags[instIdxRow].instIdx === 4 && stmt.rowFlags[instIdxRow].instTot === 6, `6/4.TAKSIT should parse as 4/6, got ${JSON.stringify(stmt.rowFlags[instIdxRow])}`);
  });

  await test('Parsers', 'parseTurkishNumber handles trailing minus, currency prefix, parens, and 3-decimal values', (w) => {
    const X = w.ExtensionsService;
    assertClose(X.parseTurkishNumber('1.250,50- TL'), -1250.5, 0.001, 'Trailing minus');
    assertClose(X.parseTurkishNumber('TL -1.250,50'), -1250.5, 0.001, 'Prefix currency with minus');
    assertClose(X.parseTurkishNumber('(1.250,50) TL'), -1250.5, 0.001, 'Parenthesized negative');
    assertClose(X.parseTurkishNumber('0,500'), 0.5, 0.001, '3-decimal fraction');
  });

  await test('Parsers', 'HTML parser skips Bakiye column; PDF parser ignores FX rate line for statementTotal', (w) => {
    const X = w.ExtensionsService;
    const html = `
      <table>
        <tr><th>Tarih</th><th>Açıklama</th><th>Tutar</th><th>Bakiye</th></tr>
        <tr><td>12.04.2026</td><td>Market Alışverişi</td><td>450,00 TL</td><td>12.345,67 TL</td></tr>
      </table>`;
    const parsedHtml = X.parseHtmlStatementText(html);
    assertEq(parsedHtml.dataRows.length, 1, 'HTML table should yield 1 row');
    assertClose(Math.abs(X.parseTurkishNumber(parsedHtml.dataRows[0][2])), 450, 0.01, 'HTML parser must skip Bakiye column and pick 450.00');

    const mkLine = (page, y, text, cells) => ({ page, y, text, cells });
    const parsedPdf = X.parsePdfVisualLines([
      mkLine(1, 800, 'Dönem İçi Kur: 1 USD = 36,50 TL', [{ text: 'Dönem İçi Kur: 1 USD = 36,50 TL', x0: 20, x1: 280, cx: 150 }]),
      mkLine(1, 740, 'Tarih Açıklama Tutar', [{ text: 'Tarih', x0: 20, x1: 60, cx: 40 }, { text: 'Açıklama', x0: 70, x1: 200, cx: 135 }, { text: 'Tutar', x0: 350, x1: 420, cx: 385 }]),
      mkLine(1, 710, '12.04.2026 MARKET 500,00 TL', [{ text: '12.04.2026', x0: 20, x1: 65, cx: 42 }, { text: 'MARKET', x0: 70, x1: 200, cx: 135 }, { text: '500,00 TL', x0: 350, x1: 420, cx: 385 }])
    ], 'card');
    assert(parsedPdf.statementTotal === null || Math.abs(parsedPdf.statementTotal - 36.5) > 0.01, 'FX rate line 1 USD = 36,50 TL must NOT hijack statementTotal');
  });

  await test('Parsers', 'RFC-4180 CSV parser handles quoted multi-line descriptions and dual Borç/Alacak columns', (w) => {
    const X = w.ExtensionsService;
    const csv = [
      'Tarih;Açıklama;Borç;Alacak',
      '12.04.2026;"Market\nŞube 2";"350,00";""',
      '13.04.2026;"Maaş İade";"";"1.200,00"'
    ].join('\n');
    const res = X.parseDelimitedText(csv);
    assertEq(res.dataRows.length, 2, 'Quoted multi-line CSV row must stay as 2 data rows');
    assert(res.suggested.debitCol >= 0 && res.suggested.creditCol >= 0, 'Dual Borç/Alacak columns must be detected');
    assert(res.dataRows[0][1].includes('Şube 2'), 'Multi-line description must be preserved');
  });

  await test('Analytics', 'getCardCycleSummary advances to open cycle after closed cycle statement bill is paid', async (w) => {
    const S = w.StorageService;
    const A = w.AnalyticsService;
    const card = await S.saveCard({ name: 'Bonus', bank: 'Garanti', credit_limit: 50000, cutoff_day: 10, due_day: 20, currency: 'TRY', color: '#10b981' });

    // Önceki dönem ekstresi (kesim 2026-03-10, son ödeme 2026-03-20) ödendi
    await S.addTransaction({
      type: 'expense', title: 'Bonus Ekstre', amount: 5000, currency: 'TRY',
      category: 'Kredi Kartı', due_date: '2026-03-20', payment_method: 'card',
      card_id: card.id,
      notes: w.TxMeta.compose({ statementItems: [{ title: 'Market', category: 'Market & Gıda', amount: 5000, date: '2026-03-01', type: 'expense' }] }),
      is_paid: true
    });
    // Yeni açık dönem harcaması (2026-03-15, son ödeme aralığı içinde ama tekil harcama!)
    await S.addTransaction({
      type: 'expense', title: 'Kafe', amount: 400, currency: 'TRY',
      category: 'Yeme & İçme', due_date: '2026-03-15', payment_method: 'card',
      card_id: card.id, is_paid: false
    });

    const sum = A.getCardCycleSummary(card, S.getLocalTransactions(), '2026-03-16');
    assertEq(sum.cycleEnd, '2026-04-10', 'Paid closed statement must advance active cycle to next cutoff (2026-04-10)');
    assertClose(sum.cycleUnpaid, 400, 0.01, 'Open cycle purchase should appear in active open cycle');
  });

  await test('Analytics', 'calculateSavingsPlan anchors past start_date to at least today', (w) => {
    const A = w.AnalyticsService;
    const plan = A.calculateSavingsPlan({
      target_amount: 100000,
      current_amount: 0,
      monthly_contribution: 10000,
      annual_inflation: 0,
      annual_return: 0,
      start_date: '2020-01-01'
    });
    const curYear = new Date().getFullYear();
    const matchYear = String(plan.targetDateText || '').match(/\b(20\d{2})\b/);
    assert(matchYear && Number(matchYear[1]) >= curYear, `Target date must not be in the past, got ${plan.targetDateText}`);
  });

  await test('Analytics', 'detectSubscriptionsAndHikes excludes future scheduled rows so current hike is detected', (w) => {
    const A = w.AnalyticsService;
    const curYm = A.getCurrentPeriodYm();
    const prev1 = A.shiftMonthKey(curYm, -2);
    const prev2 = A.shiftMonthKey(curYm, -1);
    const nextYm = A.shiftMonthKey(curYm, 1);

    const txs = [
      { id: '1', type: 'expense', title: 'Netflix', amount: 100, currency: 'TRY', category: 'Abonelik', due_date: `${prev1}-10`, payment_method: 'card', is_paid: true },
      { id: '2', type: 'expense', title: 'Netflix', amount: 100, currency: 'TRY', category: 'Abonelik', due_date: `${prev2}-10`, payment_method: 'card', is_paid: true },
      { id: '3', type: 'expense', title: 'Netflix', amount: 200, currency: 'TRY', category: 'Abonelik', due_date: `${curYm}-10`, payment_method: 'card', is_paid: false },
      { id: '4', type: 'expense', title: 'Netflix', amount: 200, currency: 'TRY', category: 'Abonelik', due_date: `${nextYm}-10`, payment_method: 'card', is_paid: false }
    ];
    const res = A.detectSubscriptionsAndHikes(txs, 'TRY');
    const nf = res.items.find((i) => /netflix/i.test(i.title));
    assert(nf && nf.isHiked === true, 'Current-month price hike must be detected even with future scheduled row present');
    assertClose(nf.latestAmount, 200, 0.01, 'Latest amount should be 200');
  });

  await test('Analytics', 'getNextMonthCardLoadEstimate skips avgSpotSpend when card has imported statement in nextYm', (w) => {
    const A = w.AnalyticsService;
    const curYm = '2026-04';
    const nextYm = '2026-05';
    const card = { id: 'c1', name: 'Axess', credit_limit: 50000, cutoff_day: 1, due_day: 15, currency: 'TRY' };
    const txs = [
      { id: 's1', type: 'expense', title: 'Market', amount: 2000, currency: 'TRY', category: 'Market & Gıda', due_date: '2026-02-10', payment_method: 'card', card_id: 'c1', is_paid: true },
      { id: 's2', type: 'expense', title: 'Market', amount: 2000, currency: 'TRY', category: 'Market & Gıda', due_date: '2026-03-10', payment_method: 'card', card_id: 'c1', is_paid: true },
      { id: 's3', type: 'expense', title: 'Market', amount: 2000, currency: 'TRY', category: 'Market & Gıda', due_date: '2026-04-10', payment_method: 'card', card_id: 'c1', is_paid: true },
      {
        id: 'st1', type: 'expense', title: 'Axess Ekstre', amount: 4500, currency: 'TRY',
        category: 'Kredi Kartı', due_date: `${nextYm}-15`, payment_method: 'card', card_id: 'c1',
        notes: w.TxMeta.compose({ statementItems: [{ title: 'Peşin Harcama', category: 'Market & Gıda', amount: 4500, date: `${curYm}-20`, type: 'expense' }] }),
        is_paid: false
      }
    ];
    const est = A.getNextMonthCardLoadEstimate(txs, [card], curYm, 'TRY');
    assertClose(est.totalAvgSpotSpend, 0, 0.01, 'avgSpotSpend must be 0 when card already has an imported statement in nextYm');
    assert(est.totalScheduledNextMonth >= 4500, 'Imported statement in nextYm should still be counted in scheduled load');
  });

  await test('Security/Config', 'exportCSV neutralizes leading-space and newline formula injection', (w) => {
    w._resetLastDownload();
    w.ExportService.exportCSV([
      { id: '1', type: 'expense', title: ' =1+1', amount: 10, currency: 'TRY', category: 'Diğer Gider', due_date: '2026-04-10', payment_method: 'bank', notes: '\n=1+1', is_paid: false }
    ], null);
    const csv = w._getLastDownload().blob.textContent;
    assert(csv.includes("'=1+1") || csv.includes("' =1+1"), 'Leading-space formula must be neutralized in CSV');
    assert(!csv.includes('"\n=1+1"'), 'Leading-newline formula must be neutralized in CSV');
  });

  await test('Security/Config', 'exportICS strips CRLF from UID and skips invalid dates', (w) => {
    w._resetLastDownload();
    const count = w.ExportService.exportICS([
      { id: 'bad\r\nUID:injected', type: 'expense', title: 'Test', amount: 100, currency: 'TRY', category: 'Faturalar', due_date: '2099-05-01', payment_method: 'bank', is_paid: false },
      { id: 'invalid-date', type: 'expense', title: 'Bozuk Tarih', amount: 50, currency: 'TRY', category: 'Faturalar', due_date: '2099-99-99', payment_method: 'bank', is_paid: false }
    ]);
    assertEq(count, 1, 'Invalid date entry must be skipped by exportICS');
    const ics = w._getLastDownload().blob.textContent;
    assert(!/UID:[^\n]*\r\nUID:injected/.test(ics), 'CRLF in UID must be stripped');
    assert(ics.includes('badUID:injected') || !ics.includes('injected\r\n'), 'Sanitized UID must stay on one line');
  });

  await test('Security/Config', 'setGroupRawState sanitizes malicious asset fields', (w) => {
    const X = w.ExtensionsService;
    const gid = w.StorageService.getActiveGroupId();
    X.setGroupRawState(gid, {
      assets: [{
        id: 'a1', name: '<img src=x onerror=alert(1)>', asset_type: 'overdraft',
        quantity: -500, credit_limit: NaN, monthly_rate: -10, currency: 'bad<cur>'
      }]
    });
    const assets = X.getAssets(gid);
    assertEq(assets.length, 1, 'Asset should be stored after sanitization');
    assertClose(assets[0].quantity, 0, 0.001, 'Negative quantity must be clamped to >= 0');
    assertEq(assets[0].credit_limit, 0, 'NaN credit_limit must sanitize to 0');
    assertEq(assets[0].currency, 'TRY', 'Invalid currency must fall back to TRY');
  });

  await test('Security/Config', 'setPin/verifyPin uses salted PBKDF2 format (pbkdf2_100k$...)', async (w) => {
    const X = w.ExtensionsService;
    await X.setPin('4829');
    const stored = w.localStorage.getItem('artieksi_pin_hash_v36') || '';
    assert(stored.startsWith('pbkdf2_100k$'), `PIN hash must use salted PBKDF2 format, got ${stored.slice(0, 20)}`);
    assertEq(stored.split('$').length, 3, 'PBKDF2 hash must contain algorithm, salt, and digest');
    assertEq(await X.verifyPin('4829'), true, 'Correct PIN must verify');
    assertEq(await X.verifyPin('0000'), false, 'Wrong PIN must fail');
  });

  await test('Security/Config', 'Static checks: CSS, SW caches, SQL RBAC, manifest, a11y dialogs, safeColor', () => {
    const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
    assert(/\.seg-control\s*\{[^}]*grid-auto-flow\s*:\s*column/.test(css), 'CSS .seg-control must use grid-auto-flow: column');

    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert(sw.includes('APP_CACHE') && sw.includes('CDN_CACHE') && sw.includes('API_CACHE'), 'sw.js must separate APP_CACHE, CDN_CACHE, API_CACHE');

    const sql = fs.readFileSync(path.join(ROOT, 'supabase_schema.sql'), 'utf8');
    assert(/REVOKE ALL ON FUNCTION/i.test(sql), 'supabase_schema.sql must revoke public function execution');
    assert(/create policy\s+"?group_update"?/i.test(sql), 'supabase_schema.sql must define owner-only group_update policy');

    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
    assert(Boolean(manifest.id), 'manifest.json must define id');
    assert(manifest.icons.some((i) => i.purpose === 'any') && manifest.icons.some((i) => i.purpose === 'maskable'), 'manifest.json must separate any and maskable icons');

    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert((html.match(/role="dialog"\s+aria-modal="true"/g) || []).length >= 15, 'index.html modals must carry role="dialog" aria-modal="true"');

    const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    assert(appJs.includes('safeColor(card.color'), 'js/app.js must sanitize card.color with safeColor(...)');
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\n========== ARTIEKSI TEST SUITE: ${passed} PASS / ${failed} FAIL (Total: ${results.length}) ==========\n`);
  for (const r of results) {
    console.log(`[${r.status}] [${r.category}] ${r.name}${r.detail ? '\n       -> ' + r.detail : ''}`);
  }
  process.exit(failed > 0 ? 1 : 0);
})();
