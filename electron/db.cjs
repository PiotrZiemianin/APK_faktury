const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const DATA_DIR = path.join(__dirname, '..', 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const COMPANIES_FILE = path.join(DATA_DIR, 'companies.json');
const RECOVERY_TXT = path.join(DATA_DIR, 'KLUCZ_RATUNKOWY_OWNER.txt');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

let SQL = null;
const dbCache = new Map();

const DEFAULT_COMPANIES = [
  {
    id: 'faktuflow_demo',
    name: 'FaktuFlow Handlowy Sp. z o.o.',
    nip: '5261040828',
    city: 'Warszawa',
    address: 'ul. Prosta 51, 00-838 Warszawa',
    dbFile: 'faktuflow_demo.sqlite',
    licensedSeats: 5,
  },
  {
    id: 'alfa_market',
    name: 'Alfa-Market Ziemianin & Fiedor s.c.',
    nip: '6762451190',
    city: 'Kraków',
    address: 'ul. Kamieńskiego 11, 30-644 Kraków',
    dbFile: 'alfa_market.sqlite',
    licensedSeats: 3,
  },
];

function getCompanies() {
  if (!fs.existsSync(COMPANIES_FILE)) {
    fs.writeFileSync(COMPANIES_FILE, JSON.stringify(DEFAULT_COMPANIES, null, 2), 'utf8');
  }
  return JSON.parse(fs.readFileSync(COMPANIES_FILE, 'utf8'));
}

function addCompany({ name, nip, city, address }) {
  const companies = getCompanies();
  const slug =
    'firma_' +
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 18) +
    '_' +
    Date.now().toString().slice(-4);
  const entry = {
    id: slug,
    name,
    nip: nip || '0000000000',
    city: city || 'Warszawa',
    address: address || 'ul. Handlowa 1',
    dbFile: `${slug}.sqlite`,
    licensedSeats: 5,
  };
  companies.push(entry);
  fs.writeFileSync(COMPANIES_FILE, JSON.stringify(companies, null, 2), 'utf8');
  return entry;
}

function persistDb(companyId) {
  const entry = dbCache.get(companyId);
  if (!entry) return;
  const data = entry.db.export();
  fs.writeFileSync(entry.filePath, Buffer.from(data));
}

function queryAll(db, sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function queryOne(db, sql, params = []) {
  const rows = queryAll(db, sql, params);
  return rows[0] || null;
}

function runSql(companyId, db, sql, params = [], autoSave = true) {
  db.run(sql, params);
  if (autoSave) persistDb(companyId);
}

async function ensureSql() {
  if (!SQL) {
    SQL = await initSqlJs();
  }
  return SQL;
}

async function getDb(companyId = 'faktuflow_demo') {
  await ensureSql();
  const companies = getCompanies();
  const company = companies.find((c) => c.id === companyId) || companies[0];
  const cid = company.id;

  if (dbCache.has(cid)) {
    return { db: dbCache.get(cid).db, company, companyId: cid };
  }

  const filePath = path.join(DATA_DIR, company.dbFile);
  let db;
  const isNew = !fs.existsSync(filePath);
  if (!isNew) {
    const buf = fs.readFileSync(filePath);
    db = new SQL.Database(buf);
  } else {
    db = new SQL.Database();
  }

  dbCache.set(cid, { db, filePath });

  if (isNew) {
    initSchemaAndSeed(cid, db, company);
    persistDb(cid);
  }

  return { db, company, companyId: cid };
}

function initSchemaAndSeed(companyId, db, company) {
  db.run(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      login TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      password TEXT NOT NULL,
      pin TEXT NOT NULL,
      card_code TEXT NOT NULL,
      role TEXT NOT NULL,
      position TEXT NOT NULL,
      active INTEGER DEFAULT 1,
      last_login TEXT
    );

    CREATE TABLE IF NOT EXISTS password_reset_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_login TEXT NOT NULL,
      note TEXT,
      status TEXT DEFAULT 'OPEN',
      created_at TEXT NOT NULL,
      resolved_by TEXT
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT UNIQUE NOT NULL,
      ean TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT DEFAULT 'szt.',
      vat_rate INTEGER DEFAULT 23,
      purchase_price_net REAL NOT NULL,
      sale_price_net REAL NOT NULL,
      sale_price_gross REAL NOT NULL,
      stock_main REAL DEFAULT 0,
      stock_warehouse REAL DEFAULT 0,
      stock_gallery REAL DEFAULT 0,
      min_stock REAL DEFAULT 5,
      batch_no TEXT,
      serial_no TEXT,
      expiry_date TEXT,
      web_description TEXT,
      last_sold_at TEXT
    );

    CREATE TABLE IF NOT EXISTS contractors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      nip TEXT,
      address TEXT,
      city TEXT,
      postal_code TEXT,
      email TEXT,
      phone TEXT,
      discount_percent REAL DEFAULT 0,
      credit_limit REAL DEFAULT 0,
      current_balance REAL DEFAULT 0,
      loyalty_card TEXT,
      loyalty_points INTEGER DEFAULT 0,
      loyalty_tier TEXT DEFAULT 'Standard'
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_number TEXT UNIQUE NOT NULL,
      doc_type TEXT NOT NULL,
      contractor_id INTEGER,
      contractor_name TEXT NOT NULL,
      contractor_nip TEXT,
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      total_net REAL NOT NULL,
      total_vat REAL NOT NULL,
      total_gross REAL NOT NULL,
      discount_percent REAL DEFAULT 0,
      payment_method TEXT DEFAULT 'Przelew',
      payment_status TEXT DEFAULT 'PAID',
      paid_amount REAL DEFAULT 0,
      status TEXT DEFAULT 'APPROVED',
      ksef_status TEXT DEFAULT 'NOT_APPLICABLE',
      ksef_number TEXT,
      ksef_upo TEXT,
      cyclic_interval TEXT,
      related_doc_number TEXT,
      cashier_name TEXT,
      notes TEXT,
      items_json TEXT NOT NULL,
      email_sent_at TEXT
    );

    CREATE TABLE IF NOT EXISTS warehouse_docs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_number TEXT UNIQUE NOT NULL,
      doc_type TEXT NOT NULL,
      contractor_name TEXT,
      source_branch TEXT,
      target_branch TEXT,
      issue_date TEXT NOT NULL,
      total_net REAL DEFAULT 0,
      created_by TEXT,
      ksef_source_number TEXT,
      notes TEXT,
      items_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ksef_incoming (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ksef_number TEXT UNIQUE NOT NULL,
      supplier_name TEXT NOT NULL,
      supplier_nip TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      total_net REAL NOT NULL,
      total_gross REAL NOT NULL,
      imported_pz_number TEXT,
      items_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS finance_ops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      op_number TEXT UNIQUE NOT NULL,
      op_type TEXT NOT NULL,
      contractor_name TEXT NOT NULL,
      contractor_nip TEXT,
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      op_date TEXT NOT NULL,
      matched_doc_id INTEGER,
      matched_doc_number TEXT,
      status TEXT DEFAULT 'UNMATCHED'
    );

    CREATE TABLE IF NOT EXISTS inventories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inv_number TEXT UNIQUE NOT NULL,
      branch TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_by TEXT NOT NULL,
      approved_by TEXT,
      status TEXT DEFAULT 'OPEN',
      items_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dev_type TEXT NOT NULL,
      name TEXT NOT NULL,
      connection_port TEXT NOT NULL,
      status TEXT DEFAULT 'CONNECTED',
      auto_send_amount INTEGER DEFAULT 1,
      config_json TEXT
    );
  `);

  const recoveryKey = 'FF-RATUNEK-2026-9X4K-77M2';
  if (!fs.existsSync(RECOVERY_TXT)) {
    fs.writeFileSync(
      RECOVERY_TXT,
      [
        '============================================================',
        '  FAKTUFLOW - LOKALNY KLUCZ RATUNKOWY GŁÓWNEGO ADMINISTRATORA',
        '============================================================',
        `Wygenerowano podczas pierwszej instalacji: ${new Date().toISOString()}`,
        `Klucz ratunkowy Właściciela: ${recoveryKey}`,
        '',
        'Przechowuj ten klucz w bezpiecznym miejscu.',
        'Służy do odzyskania dostępu przez Głównego Administratora (login: admin)',
        'w oknie "Zapomniałem hasła" na ekranie startowym FaktuFlow.',
      ].join('\r\n'),
      'utf8'
    );
  }

  const defaultSettings = [
    ['company_name', company.name],
    ['company_nip', company.nip],
    ['company_address', company.address],
    ['company_city', company.city],
    ['recovery_key', recoveryKey],
    ['offline_mode', 'false'],
    ['ksef_env', 'PRODUKCYJNE (ksef.mf.gov.pl)'],
    ['ksef_cert_name', 'Certyfikat Kwalifikowany Pieczęci KSeF — Ważny do 2028-12-31'],
    ['ksef_token', 'KSEF-TOKEN-5261040828-PROD-A91F82C4'],
    ['ksef_auto_send', 'true'],
    ['lan_mode', 'true'],
    ['lan_port', '4570'],
    ['max_cashier_discount', '10'],
  ];
  for (const [k, v] of defaultSettings) {
    db.run(`INSERT INTO settings (key, value) VALUES (?, ?)`, [k, v]);
  }

  // Users covering all 4 roles from the PDF
  const users = [
    ['admin', 'Piotr Ziemianin', 'admin123', '1111', 'CARD-001', 'OWNER', 'Główny Administrator (Właściciel)'],
    ['kierownik', 'Bartłomiej Fiedor', 'kier123', '2222', 'CARD-002', 'MANAGER', 'Kierownik Sklepu i Magazynu'],
    ['kasjer', 'Anna Nowak', 'kasa123', '3333', 'CARD-003', 'CASHIER', 'Sprzedawca / Kasjer POS'],
    ['kasjer2', 'Marek Wiśniewski', 'kasa123', '3434', 'CARD-006', 'CASHIER', 'Sprzedawca Zmianowy POS'],
    ['magazyn', 'Tomasz Kowalski', 'mag123', '4444', 'CARD-004', 'WAREHOUSE', 'Starszy Magazynier'],
    ['ksiegowosc', 'Biuro Rachunkowe Profit', 'ksieg123', '5555', 'CARD-005', 'ACCOUNTANT', 'Księgowość / Biuro Rachunkowe'],
  ];
  for (const u of users) {
    db.run(
      `INSERT INTO users (login, full_name, password, pin, card_code, role, position, active, last_login)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [...u, '2026-12-11 08:15']
    );
  }

  // Products (SKU, EAN, VAT, purchase & sale prices, multi-branch stocks, batches/serials/expiry, slow-movers, low-stock alerts)
  const products = [
    [
      'NARZ-001',
      '5901234000011',
      'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55',
      'Elektronarzędzia',
      'szt.',
      23,
      480.0,
      650.0,
      799.5,
      14,
      28,
      6,
      8,
      'PARTIA-2026/10',
      'SN-BSH-88412',
      '',
      'Profesjonalna wiertarko-wkrętarka akumulatorowa 18V z silnikiem bezszczotkowym 55 Nm.',
      '2026-12-10',
    ],
    [
      'NARZ-002',
      '5901234000028',
      'Szlifierka kątowa Makita GA5030R 125mm 720W',
      'Elektronarzędzia',
      'szt.',
      23,
      185.0,
      260.0,
      319.8,
      3,
      4,
      1,
      10,
      'PARTIA-2026/11',
      'SN-MAK-19203',
      '',
      'Kompaktowa szlifierka kątowa 125mm z funkcją anty-restart.',
      '2026-12-11',
    ],
    [
      'NARZ-003',
      '5901234000035',
      'Zestaw bitów i wierteł DeWalt Extreme 100 el.',
      'Elektronarzędzia',
      'kpl.',
      23,
      68.0,
      105.0,
      129.15,
      25,
      50,
      12,
      15,
      'PARTIA-2026/09',
      '',
      '',
      'Kompletny zestaw 100 akcesoriów w walizce ToughCase+.',
      '2026-12-11',
    ],
    [
      'IT-001',
      '5901234000042',
      'Czytnik kodów kreskowych Zebra DS2208 2D USB',
      'Sprzęt POS i IT',
      'szt.',
      23,
      310.0,
      440.0,
      541.2,
      2,
      5,
      0,
      6,
      'PARTIA-IT-04',
      'SN-ZBR-9921',
      '',
      'Szybki skaner kodów 1D/2D z podstawką do stanowisk kasowych POS.',
      '2026-12-09',
    ],
    [
      'IT-002',
      '5901234000059',
      'Rolki termiczne do drukarki fiskalnej 57mm x 30m (10 szt.)',
      'Sprzęt POS i IT',
      'opak.',
      23,
      19.0,
      32.0,
      39.36,
      42,
      120,
      18,
      25,
      'PARTIA-ROL-12',
      '',
      '2029-06-30',
      'Bezpyłowe rolki papieru termicznego BPA-Free do kas i terminali.',
      '2026-12-11',
    ],
    [
      'BHP-001',
      '5901234000066',
      'Rękawice robocze powlekane nitrylem Urgent (para)',
      'Artykuły BHP',
      'para',
      23,
      2.8,
      5.5,
      6.77,
      90,
      300,
      45,
      50,
      'PARTIA-BHP-08',
      '',
      '',
      'Wytrzymałe rękawice ochronne odporne na oleje i ścieranie.',
      '2026-12-11',
    ],
    [
      'BHP-002',
      '5901234000073',
      'Kask ochronny przemysłowy 3M Peltor z regulacją',
      'Artykuły BHP',
      'szt.',
      23,
      42.0,
      69.0,
      84.87,
      18,
      35,
      4,
      10,
      'PARTIA-BHP-02',
      '',
      '2028-03-15',
      'Wentylowany hełm ochronny zgodny z normą EN 397.',
      '2026-09-20',
    ],
    [
      'CHEM-001',
      '5901234000080',
      'Piana montażowa niskoprężna Soudal 750ml',
      'Chemia techniczna',
      'szt.',
      23,
      17.5,
      26.0,
      31.98,
      4,
      10,
      2,
      20,
      'LOT-SOU-221',
      '',
      '2027-01-15',
      'Całoroczna piana poliuretanowa pistoletowa o wysokiej wydajności.',
      '2026-12-10',
    ],
    [
      'CHEM-002',
      '5901234000097',
      'Preparat wielofunkcyjny WD-40 Smart Straw 450ml',
      'Chemia techniczna',
      'szt.',
      23,
      16.0,
      24.39,
      30.0,
      36,
      80,
      15,
      20,
      'LOT-WD40-91',
      '',
      '2030-12-31',
      'Środek smarujący, odrdzewiający i wypierający wilgoć z aplikatorem.',
      '2026-12-11',
    ],
    [
      'AGRO-001',
      '5901234000103',
      'Ziemia uniwersalna ogrodowa BIO 50L',
      'Ogród i Sezon',
      'worek',
      8,
      12.0,
      19.0,
      20.52,
      44,
      90,
      0,
      15,
      'LOT-BIO-03',
      '',
      '2027-09-01',
      'Podłoże organiczne wzbogacone humusem.',
      '2026-08-14',
    ],
    [
      'USL-001',
      '5901234000998',
      'Usługa serwisowa / przegląd elektronarzędzi',
      'Usługi',
      'usł.',
      23,
      40.0,
      120.0,
      147.6,
      999,
      999,
      999,
      0,
      '',
      '',
      '',
      'Kompleksowa diagnostyka, czyszczenie i wymiana szczotek węglowych.',
      '2026-12-08',
    ],
  ];

  for (const p of products) {
    db.run(
      `INSERT INTO products (
        sku, ean, name, category, unit, vat_rate, purchase_price_net, sale_price_net, sale_price_gross,
        stock_main, stock_warehouse, stock_gallery, min_stock, batch_no, serial_no, expiry_date, web_description, last_sold_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p
    );
  }

  // Contractors (B2B, DETAL, DOSTAWCA + loyalty cards + trade credit limits)
  const contractors = [
    [
      'B2B',
      'Budimex Inżynieria Sp. z o.o.',
      '5260200995',
      'ul. Siedmiogrodzka 9',
      'Warszawa',
      '01-204',
      'zakupy@budimex-demo.pl',
      '+48 22 623 60 00',
      8,
      50000,
      6143.85,
      'LOYAL-VIP-001',
      4820,
      'VIP (Złoty 8%)',
    ],
    [
      'B2B',
      'Instal-Tech Montaże S.A.',
      '6793081122',
      'ul. Zakopiańska 105',
      'Kraków',
      '30-418',
      'faktury@instaltech.pl',
      '+48 12 411 88 20',
      5,
      20000,
      2398.5,
      'LOYAL-B2B-002',
      1950,
      'Srebrny (5%)',
    ],
    [
      'DETAL',
      'Janusz Malinowski (Stały Klient)',
      '',
      'ul. Kwiatowa 14/3',
      'Warszawa',
      '02-512',
      'j.malinowski@poczta.pl',
      '+48 602 331 904',
      3,
      0,
      0,
      'KARTA-990012',
      740,
      'Karta Stałego Klienta (3%)',
    ],
    [
      'DETAL',
      'Karolina Zielińska',
      '',
      'ul. Słoneczna 8',
      'Piaseczno',
      '05-500',
      'karolina.z@example.pl',
      '+48 509 112 440',
      5,
      0,
      0,
      'KARTA-990045',
      1620,
      'Srebrny (5%)',
    ],
    [
      'DOSTAWCA',
      'Pol-Narzędzia Dystrybucja Sp. z o.o.',
      '7792304411',
      'ul. Magazynowa 22',
      'Poznań',
      '61-315',
      'zamowienia@polnarzedzia.pl',
      '+48 61 877 20 10',
      0,
      100000,
      -4920.0,
      '',
      0,
      'Dostawca Strategiczny',
    ],
    [
      'DOSTAWCA',
      'Soudal Chemia Budowlana Sp. z o.o.',
      '5221003344',
      'ul. Przemysłowa 4',
      'Cząstków Mazowiecki',
      '05-152',
      'b2b@soudal-dystrybucja.pl',
      '+48 22 785 90 00',
      0,
      40000,
      0,
      '',
      0,
      'Dostawca',
    ],
  ];

  for (const c of contractors) {
    db.run(
      `INSERT INTO contractors (
        type, name, nip, address, city, postal_code, email, phone,
        discount_percent, credit_limit, current_balance, loyalty_card, loyalty_points, loyalty_tier
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      c
    );
  }

  // Sales & Invoicing documents (PA, FV sent to KSeF, FV overdue, FV in offline queue, FP, FKOR pending approval, ZK, SZKIC_AI)
  const docs = [
    {
      doc_number: 'FV/2026/12/001',
      doc_type: 'FV',
      contractor_id: 1,
      contractor_name: 'Budimex Inżynieria Sp. z o.o.',
      contractor_nip: '5260200995',
      issue_date: '2026-11-18',
      due_date: '2026-12-02',
      total_net: 4995.0,
      total_vat: 1148.85,
      total_gross: 6143.85,
      discount_percent: 8,
      payment_method: 'Przelew 14 dni',
      payment_status: 'UNPAID',
      paid_amount: 0,
      status: 'APPROVED',
      ksef_status: 'SENT',
      ksef_number: '5261040828-20261118-A49F1C-01',
      ksef_upo: 'UPO-KSEF-20261118-992811',
      cyclic_interval: '',
      related_doc_number: '',
      cashier_name: 'Piotr Ziemianin',
      notes: 'Dostawa na budowę Metro Warszawa — faktura przeterminowana (do sparowania z bankiem)',
      items: [
        { sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 6, unit: 'szt.', priceNet: 650, vatRate: 23 },
        { sku: 'NARZ-003', name: 'Zestaw bitów i wierteł DeWalt Extreme 100 el.', qty: 10, unit: 'kpl.', priceNet: 109.5, vatRate: 23 },
      ],
      email_sent_at: '2026-11-18 14:22',
    },
    {
      doc_number: 'FV/2026/12/002',
      doc_type: 'FV',
      contractor_id: 2,
      contractor_name: 'Instal-Tech Montaże S.A.',
      contractor_nip: '6793081122',
      issue_date: '2026-12-08',
      due_date: '2026-12-22',
      total_net: 1950.0,
      total_vat: 448.5,
      total_gross: 2398.5,
      discount_percent: 5,
      payment_method: 'Przelew 14 dni',
      payment_status: 'UNPAID',
      paid_amount: 0,
      status: 'APPROVED',
      ksef_status: 'SENT',
      ksef_number: '5261040828-20261208-C88B2E-02',
      ksef_upo: 'UPO-KSEF-20261208-441029',
      cyclic_interval: '',
      related_doc_number: '',
      cashier_name: 'Anna Nowak',
      notes: 'Zamówienie B2B ze stałym rabatem 5%',
      items: [
        { sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 3, unit: 'szt.', priceNet: 650, vatRate: 23 },
      ],
      email_sent_at: '2026-12-08 11:05',
    },
    {
      doc_number: 'FV/2026/12/003',
      doc_type: 'FV',
      contractor_id: 1,
      contractor_name: 'Budimex Inżynieria Sp. z o.o.',
      contractor_nip: '5260200995',
      issue_date: '2026-12-11',
      due_date: '2026-12-25',
      total_net: 780.0,
      total_vat: 179.4,
      total_gross: 959.4,
      discount_percent: 0,
      payment_method: 'Karta płatnicza',
      payment_status: 'PAID',
      paid_amount: 959.4,
      status: 'APPROVED',
      ksef_status: 'OFFLINE_QUEUE',
      ksef_number: '',
      ksef_upo: '',
      cyclic_interval: '',
      related_doc_number: '',
      cashier_name: 'Anna Nowak',
      notes: 'Wystawiono podczas chwilowej przerwy łączności — oczekuje w kolejce KSeF',
      items: [
        { sku: 'NARZ-002', name: 'Szlifierka kątowa Makita GA5030R 125mm 720W', qty: 3, unit: 'szt.', priceNet: 260, vatRate: 23 },
      ],
      email_sent_at: '',
    },
    {
      doc_number: 'PA/2026/12/0104',
      doc_type: 'PA',
      contractor_id: 3,
      contractor_name: 'Janusz Malinowski (Stały Klient)',
      contractor_nip: '',
      issue_date: '2026-12-11',
      due_date: '2026-12-11',
      total_net: 153.89,
      total_vat: 35.39,
      total_gross: 189.28,
      discount_percent: 3,
      payment_method: 'Terminal płatniczy (Karta/BLIK)',
      payment_status: 'PAID',
      paid_amount: 189.28,
      status: 'APPROVED',
      ksef_status: 'NOT_APPLICABLE',
      ksef_number: '',
      ksef_upo: '',
      cyclic_interval: '',
      related_doc_number: '',
      cashier_name: 'Anna Nowak',
      notes: 'Paragon fiskalny z kartą lojalnościową KARTA-990012 (+18 pkt)',
      items: [
        { sku: 'NARZ-003', name: 'Zestaw bitów i wierteł DeWalt Extreme 100 el.', qty: 1, unit: 'kpl.', priceNet: 105, vatRate: 23 },
        { sku: 'CHEM-002', name: 'Preparat wielofunkcyjny WD-40 Smart Straw 450ml', qty: 2, unit: 'szt.', priceNet: 24.44, vatRate: 23 },
      ],
      email_sent_at: '',
    },
    {
      doc_number: 'FKOR/2026/12/001',
      doc_type: 'FKOR',
      contractor_id: 2,
      contractor_name: 'Instal-Tech Montaże S.A.',
      contractor_nip: '6793081122',
      issue_date: '2026-12-11',
      due_date: '2026-12-18',
      total_net: -260.0,
      total_vat: -59.8,
      total_gross: -319.8,
      discount_percent: 0,
      payment_method: 'Przelew',
      payment_status: 'UNPAID',
      paid_amount: 0,
      status: 'PENDING_APPROVAL',
      ksef_status: 'READY',
      ksef_number: '',
      ksef_upo: '',
      cyclic_interval: '',
      related_doc_number: 'FV/2026/12/002',
      cashier_name: 'Anna Nowak',
      notes: 'Zwrot 1 szt. uszkodzonego opakowania — wymaga zatwierdzenia przez Kierownika',
      items: [
        { sku: 'NARZ-002', name: 'Szlifierka kątowa Makita GA5030R 125mm 720W (Zwrot)', qty: -1, unit: 'szt.', priceNet: 260, vatRate: 23 },
      ],
      email_sent_at: '',
    },
    {
      doc_number: 'FCYK/2026/12/001',
      doc_type: 'FCYK',
      contractor_id: 1,
      contractor_name: 'Budimex Inżynieria Sp. z o.o.',
      contractor_nip: '5260200995',
      issue_date: '2026-12-01',
      due_date: '2026-12-15',
      total_net: 600.0,
      total_vat: 138.0,
      total_gross: 738.0,
      discount_percent: 0,
      payment_method: 'Przelew 14 dni',
      payment_status: 'PAID',
      paid_amount: 738.0,
      status: 'APPROVED',
      ksef_status: 'SENT',
      ksef_number: '5261040828-20261201-F77D12-09',
      ksef_upo: 'UPO-KSEF-20261201-118004',
      cyclic_interval: 'Co miesiąc (1. dzień miesiąca)',
      related_doc_number: '',
      cashier_name: 'Bartłomiej Fiedor',
      notes: 'Stała umowa serwisowa elektronarzędzi B2B (faktura cykliczna)',
      items: [
        { sku: 'USL-001', name: 'Usługa serwisowa / przegląd elektronarzędzi (abonament)', qty: 5, unit: 'usł.', priceNet: 120, vatRate: 23 },
      ],
      email_sent_at: '2026-12-01 08:00',
    },
    {
      doc_number: 'ZK/2026/12/015',
      doc_type: 'ZK',
      contractor_id: 4,
      contractor_name: 'Karolina Zielińska',
      contractor_nip: '',
      issue_date: '2026-12-11',
      due_date: '2026-12-14',
      total_net: 702.0,
      total_vat: 161.46,
      total_gross: 863.46,
      discount_percent: 5,
      payment_method: 'Płatność przy odbiorze w sklepie',
      payment_status: 'UNPAID',
      paid_amount: 0,
      status: 'APPROVED',
      ksef_status: 'NOT_APPLICABLE',
      ksef_number: '',
      ksef_upo: '',
      cyclic_interval: '',
      related_doc_number: '',
      cashier_name: 'Marek Wiśniewski',
      notes: 'Zamówienie od klienta z rezerwacją towaru — gotowe do wydania na kasie POS',
      items: [
        { sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 1, unit: 'szt.', priceNet: 650, vatRate: 23 },
        { sku: 'CHEM-001', name: 'Piana montażowa niskoprężna Soudal 750ml', qty: 2, unit: 'szt.', priceNet: 26, vatRate: 23 },
      ],
      email_sent_at: '',
    },
    {
      doc_number: 'FV-SZKIC/2026/12/AI-01',
      doc_type: 'FV',
      contractor_id: 2,
      contractor_name: 'Instal-Tech Montaże S.A.',
      contractor_nip: '6793081122',
      issue_date: '2026-12-11',
      due_date: '2026-12-25',
      total_net: 1300.0,
      total_vat: 299.0,
      total_gross: 1599.0,
      discount_percent: 0,
      payment_method: 'Przelew 14 dni',
      payment_status: 'UNPAID',
      paid_amount: 0,
      status: 'SZKIC_AI',
      ksef_status: 'READY',
      ksef_number: '',
      ksef_upo: '',
      cyclic_interval: '',
      related_doc_number: '',
      cashier_name: 'Asystent AI FaktuFlow',
      notes: 'Szkic wygenerowany przez Asystenta AI — WYMAGA ZATWIERDZENIA PRZEZ CZŁOWIEKA',
      items: [
        { sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 2, unit: 'szt.', priceNet: 650, vatRate: 23 },
      ],
      email_sent_at: '',
    },
  ];

  for (const d of docs) {
    db.run(
      `INSERT INTO documents (
        doc_number, doc_type, contractor_id, contractor_name, contractor_nip, issue_date, due_date,
        total_net, total_vat, total_gross, discount_percent, payment_method, payment_status, paid_amount,
        status, ksef_status, ksef_number, ksef_upo, cyclic_interval, related_doc_number, cashier_name, notes, items_json, email_sent_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.doc_number,
        d.doc_type,
        d.contractor_id,
        d.contractor_name,
        d.contractor_nip,
        d.issue_date,
        d.due_date,
        d.total_net,
        d.total_vat,
        d.total_gross,
        d.discount_percent,
        d.payment_method,
        d.payment_status,
        d.paid_amount,
        d.status,
        d.ksef_status,
        d.ksef_number,
        d.ksef_upo,
        d.cyclic_interval,
        d.related_doc_number,
        d.cashier_name,
        d.notes,
        JSON.stringify(d.items),
        d.email_sent_at,
      ]
    );
  }

  // Warehouse docs (PZ, WZ, MM, RW)
  const whDocs = [
    [
      'PZ/2026/12/001',
      'PZ',
      'Pol-Narzędzia Dystrybucja Sp. z o.o.',
      'Dostawca zewnętrzny',
      'Magazyn Centralny',
      '2026-12-05',
      4800.0,
      'Tomasz Kowalski',
      '7792304411-20261205-KSEF-881',
      'Dostawa elektronarzędzi Bosch',
      JSON.stringify([{ sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 10, priceNet: 480 }]),
    ],
    [
      'WZ/2026/12/001',
      'WZ',
      'Instal-Tech Montaże S.A.',
      'Sklep Główny',
      'Klient B2B',
      '2026-12-08',
      1950.0,
      'Tomasz Kowalski',
      '',
      'Wydanie do faktury FV/2026/12/002',
      JSON.stringify([{ sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 3, priceNet: 650 }]),
    ],
    [
      'MM/2026/12/001',
      'MM',
      'Przesunięcie wewnętrzne',
      'Magazyn Centralny',
      'Sklep Główny',
      '2026-12-09',
      1440.0,
      'Tomasz Kowalski',
      '',
      'Zatowarowanie półek sklepowych przed weekendem',
      JSON.stringify([{ sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 3, priceNet: 480 }]),
    ],
    [
      'RW/2026/12/001',
      'RW',
      'Potrzeby własne sklepu',
      'Sklep Główny',
      'Stanowiska POS 1-3',
      '2026-12-10',
      38.0,
      'Tomasz Kowalski',
      '',
      'Pobranie rolek termicznych na kasy fiskalne',
      JSON.stringify([{ sku: 'IT-002', name: 'Rolki termiczne do drukarki fiskalnej 57mm x 30m (10 szt.)', qty: 2, priceNet: 19 }]),
    ],
  ];
  for (const w of whDocs) {
    db.run(
      `INSERT INTO warehouse_docs (
        doc_number, doc_type, contractor_name, source_branch, target_branch, issue_date,
        total_net, created_by, ksef_source_number, notes, items_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      w
    );
  }

  // Incoming purchase invoices from KSeF waiting to be converted into PZ
  const ksefIn = [
    [
      '7792304411-20261211-KSEF-IN-901',
      'Pol-Narzędzia Dystrybucja Sp. z o.o.',
      '7792304411',
      'FZ/12/2026/884',
      '2026-12-11',
      2910.0,
      3579.3,
      '',
      JSON.stringify([
        { sku: 'NARZ-002', name: 'Szlifierka kątowa Makita GA5030R 125mm 720W', qty: 10, priceNet: 185 },
        { sku: 'IT-001', name: 'Czytnik kodów kreskowych Zebra DS2208 2D USB', qty: 3, priceNet: 310 },
        { sku: 'BHP-001', name: 'Rękawice robocze powlekane nitrylem Urgent (para)', qty: 46, priceNet: 2.83 },
      ]),
    ],
    [
      '5221003344-20261210-KSEF-IN-412',
      'Soudal Chemia Budowlana Sp. z o.o.',
      '5221003344',
      'FS/2026/44190',
      '2026-12-10',
      525.0,
      645.75,
      '',
      JSON.stringify([
        { sku: 'CHEM-001', name: 'Piana montażowa niskoprężna Soudal 750ml', qty: 30, priceNet: 17.5 },
      ]),
    ],
  ];
  for (const ki of ksefIn) {
    db.run(
      `INSERT INTO ksef_incoming (
        ksef_number, supplier_name, supplier_nip, invoice_number, issue_date, total_net, total_gross, imported_pz_number, items_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ki
    );
  }

  // Finance operations (KP, KW, and unmatched incoming bank transfers ready for automatic pairing!)
  const finOps = [
    [
      'KP/2026/12/001',
      'KP',
      'Utarg kasowy POS - Zmiana poranna',
      '',
      'Wpłata gotówki ze sprzedaży detalicznej PA/2026/12/0101-0104',
      1420.5,
      '2026-12-11',
      null,
      'PA/2026/12/0104',
      'MATCHED',
    ],
    [
      'KW/2026/12/001',
      'KW',
      'Kurier DPD Polska',
      '5260204110',
      'Opłata pobraniowa za materiały eksploatacyjne biura',
      184.0,
      '2026-12-10',
      null,
      '',
      'MATCHED',
    ],
    [
      'WB/2026/12/108',
      'BANK_IN',
      'Budimex Inżynieria Sp. z o.o.',
      '5260200995',
      'Zapłata za fakturę FV/2026/12/001 - dostawa elektronarzędzi',
      6143.85,
      '2026-12-11',
      null,
      '',
      'UNMATCHED',
    ],
    [
      'WB/2026/12/109',
      'BANK_IN',
      'Instal-Tech Montaże S.A.',
      '6793081122',
      'Przelew za FV/2026/12/002 NIP 6793081122',
      2398.5,
      '2026-12-11',
      null,
      '',
      'UNMATCHED',
    ],
  ];
  for (const fo of finOps) {
    db.run(
      `INSERT INTO finance_ops (
        op_number, op_type, contractor_name, contractor_nip, title, amount, op_date, matched_doc_id, matched_doc_number, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      fo
    );
  }

  // Devices (POS fiscal printer, barcode scanner, payment terminal, collector)
  const devices = [
    ['FISCAL_PRINTER', 'Drukarka fiskalna Posnet Thermal XL2 Online', 'COM3 (115200 bps) / LAN', 'CONNECTED', 1, '{"nipOnReceipt":true}'],
    ['BARCODE_SCANNER', 'Czytnik kodów kreskowych Zebra DS2208 2D', 'USB HID Keyboard / COM4', 'CONNECTED', 1, '{"prefix":"","suffix":"ENTER"}'],
    ['PAYMENT_TERMINAL', 'Terminal płatniczy Ingenico Lane 3000 (eService)', 'LAN 192.168.1.45:9100 (ECR-EFT)', 'CONNECTED', 1, '{"autoSendAmount":true,"blik":true}'],
    ['DATA_COLLECTOR', 'Kolektor magazynowy Honeywell ScanPal EDA52', 'Wi-Fi LAN Sync', 'CONNECTED', 0, '{"liveInventory":true}'],
  ];
  for (const dv of devices) {
    db.run(
      `INSERT INTO devices (dev_type, name, connection_port, status, auto_send_amount, config_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
      dv
    );
  }
}

function createBackup(companyId) {
  const entry = dbCache.get(companyId);
  if (!entry) throw new Error('Baza podmiotu nie jest otwarta');
  persistDb(companyId);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupName = `${companyId}_backup_${stamp}.sqlite`;
  const dest = path.join(BACKUP_DIR, backupName);
  fs.copyFileSync(entry.filePath, dest);
  const stat = fs.statSync(dest);
  return {
    fileName: backupName,
    fullPath: dest,
    sizeBytes: stat.size,
    createdAt: new Date().toISOString(),
  };
}

function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.sqlite'))
    .map((f) => {
      const fullPath = path.join(BACKUP_DIR, f);
      const st = fs.statSync(fullPath);
      return {
        fileName: f,
        fullPath,
        sizeBytes: st.size,
        createdAt: st.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function restoreBackup(companyId, backupFileName) {
  await ensureSql();
  const src = path.join(BACKUP_DIR, path.basename(backupFileName));
  if (!fs.existsSync(src)) throw new Error('Nie znaleziono pliku kopii zapasowej');
  const companies = getCompanies();
  const company = companies.find((c) => c.id === companyId) || companies[0];
  const dest = path.join(DATA_DIR, company.dbFile);
  fs.copyFileSync(src, dest);
  const buf = fs.readFileSync(dest);
  const db = new SQL.Database(buf);
  dbCache.set(company.id, { db, filePath: dest });
  return true;
}

module.exports = {
  DATA_DIR,
  BACKUP_DIR,
  RECOVERY_TXT,
  getCompanies,
  addCompany,
  getDb,
  persistDb,
  queryAll,
  queryOne,
  runSql,
  createBackup,
  listBackups,
  restoreBackup,
};
