import {
  ensureCloudHydrated,
  markCloudSeeded,
  notifyLocalWrite,
  pushKeyToCloud,
  shouldSeedCloudOnFirstBoot,
} from './cloudSync';
import {
  BackupEntry,
  BootstrapData,
  CompanyInfo,
  Contractor,
  FinanceOperation,
  HardwareDevice,
  InventorySheet,
  KsefIncomingInvoice,
  PasswordResetRequest,
  Product,
  SalesDocument,
  UserAccount,
  WarehouseDoc,
} from './types';

interface StoredUser extends UserAccount {
  password: string;
}

interface StoredCompanyDb {
  settings: Record<string, string>;
  users: StoredUser[];
  resetRequests: PasswordResetRequest[];
  products: Product[];
  contractors: Contractor[];
  documents: SalesDocument[];
  warehouseDocs: WarehouseDoc[];
  ksefIncoming: KsefIncomingInvoice[];
  financeOps: FinanceOperation[];
  inventories: InventorySheet[];
  devices: HardwareDevice[];
  backups: { meta: BackupEntry; snapshot: string }[];
}

const STORAGE_COMPANIES_KEY = 'faktuflow_web_companies_v1';
const STORAGE_DB_PREFIX = 'faktuflow_web_db_v1_';

const DEFAULT_COMPANIES: CompanyInfo[] = [
  {
    id: 'faktuflow_demo',
    name: 'FaktuFlow Handlowy Sp. z o.o.',
    nip: '5261040828',
    city: 'Warszawa',
    address: 'ul. Prosta 51, 00-838 Warszawa',
    dbFile: 'faktuflow_demo.sqlite (Web Storage)',
    licensedSeats: 5,
  },
  {
    id: 'alfa_market',
    name: 'Alfa-Market Ziemianin & Fiedor s.c.',
    nip: '6762451190',
    city: 'Kraków',
    address: 'ul. Kamieńskiego 11, 30-644 Kraków',
    dbFile: 'alfa_market.sqlite (Web Storage)',
    licensedSeats: 3,
  },
];

const GUS_MOCK_DIRECTORY: Record<
  string,
  { name: string; nip: string; regon: string; address: string; postal_code: string; city: string }
> = {
  '5260200995': {
    name: 'Budimex Inżynieria Sp. z o.o.',
    nip: '5260200995',
    regon: '010732630',
    address: 'ul. Siedmiogrodzka 9',
    postal_code: '01-204',
    city: 'Warszawa',
  },
  '6793081122': {
    name: 'Instal-Tech Montaże S.A.',
    nip: '6793081122',
    regon: '357120944',
    address: 'ul. Zakopiańska 105',
    postal_code: '30-418',
    city: 'Kraków',
  },
  '7740001454': {
    name: 'ORLEN Spółka Akcyjna',
    nip: '7740001454',
    regon: '610188201',
    address: 'ul. Chemików 7',
    postal_code: '09-411',
    city: 'Płock',
  },
  '5250007738': {
    name: 'Allegro.pl Sp. z o.o.',
    nip: '5250007738',
    regon: '365331553',
    address: 'ul. Wierzbięcice 1B',
    postal_code: '61-569',
    city: 'Poznań',
  },
};

function createSeedDb(company: CompanyInfo): StoredCompanyDb {
  return {
    settings: {
      company_name: company.name,
      company_nip: company.nip,
      company_address: company.address,
      company_city: company.city,
      recovery_key: 'FF-RATUNEK-2026-9X4K-77M2',
      offline_mode: 'false',
      ksef_env: 'PRODUKCYJNE (ksef.mf.gov.pl)',
      ksef_cert_name: 'Certyfikat Kwalifikowany Pieczęci KSeF - Ważny do 2028-12-31',
      ksef_token: 'KSEF-TOKEN-5261040828-PROD-A91F82C4',
      ksef_auto_send: 'true',
      lan_mode: 'true',
      lan_port: '4570',
      max_cashier_discount: '10',
    },
    users: [
      {
        id: 1,
        login: 'admin',
        full_name: 'Piotr Ziemianin',
        password: 'admin123',
        pin: '1111',
        card_code: 'CARD-001',
        role: 'OWNER',
        position: 'Główny Administrator (Właściciel)',
        active: 1,
        last_login: '2026-12-11 08:15',
      },
      {
        id: 2,
        login: 'kierownik',
        full_name: 'Bartłomiej Fiedor',
        password: 'kier123',
        pin: '2222',
        card_code: 'CARD-002',
        role: 'MANAGER',
        position: 'Kierownik Sklepu i Magazynu',
        active: 1,
        last_login: '2026-12-11 08:15',
      },
      {
        id: 3,
        login: 'kasjer',
        full_name: 'Anna Nowak',
        password: 'kasa123',
        pin: '3333',
        card_code: 'CARD-003',
        role: 'CASHIER',
        position: 'Sprzedawca / Kasjer POS',
        active: 1,
        last_login: '2026-12-11 08:15',
      },
      {
        id: 4,
        login: 'kasjer2',
        full_name: 'Marek Wiśniewski',
        password: 'kasa123',
        pin: '3434',
        card_code: 'CARD-006',
        role: 'CASHIER',
        position: 'Sprzedawca Zmianowy POS',
        active: 1,
        last_login: '2026-12-11 08:15',
      },
      {
        id: 5,
        login: 'magazyn',
        full_name: 'Tomasz Kowalski',
        password: 'mag123',
        pin: '4444',
        card_code: 'CARD-004',
        role: 'WAREHOUSE',
        position: 'Starszy Magazynier',
        active: 1,
        last_login: '2026-12-11 08:15',
      },
      {
        id: 6,
        login: 'ksiegowosc',
        full_name: 'Biuro Rachunkowe Profit',
        password: 'ksieg123',
        pin: '5555',
        card_code: 'CARD-005',
        role: 'ACCOUNTANT',
        position: 'Księgowość / Biuro Rachunkowe',
        active: 1,
        last_login: '2026-12-11 08:15',
      },
    ],
    resetRequests: [],
    products: [
      {
        id: 1,
        sku: 'NARZ-001',
        ean: '5901234000011',
        name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55',
        category: 'Elektronarzędzia',
        unit: 'szt.',
        vat_rate: 23,
        purchase_price_net: 480,
        sale_price_net: 650,
        sale_price_gross: 799.5,
        stock_main: 14,
        stock_warehouse: 28,
        stock_gallery: 6,
        min_stock: 8,
        batch_no: 'PARTIA-2026/10',
        serial_no: 'SN-BSH-88412',
        expiry_date: '',
        web_description: 'Profesjonalna wiertarko-wkrętarka akumulatorowa 18V z silnikiem bezszczotkowym 55 Nm.',
        last_sold_at: '2026-12-10',
      },
      {
        id: 2,
        sku: 'NARZ-002',
        ean: '5901234000028',
        name: 'Szlifierka kątowa Makita GA5030R 125mm 720W',
        category: 'Elektronarzędzia',
        unit: 'szt.',
        vat_rate: 23,
        purchase_price_net: 185,
        sale_price_net: 260,
        sale_price_gross: 319.8,
        stock_main: 3,
        stock_warehouse: 4,
        stock_gallery: 1,
        min_stock: 10,
        batch_no: 'PARTIA-2026/11',
        serial_no: 'SN-MAK-19203',
        expiry_date: '',
        web_description: 'Kompaktowa szlifierka kątowa 125mm z funkcją anty-restart.',
        last_sold_at: '2026-12-11',
      },
      {
        id: 3,
        sku: 'NARZ-003',
        ean: '5901234000035',
        name: 'Zestaw bitów i wierteł DeWalt Extreme 100 el.',
        category: 'Elektronarzędzia',
        unit: 'kpl.',
        vat_rate: 23,
        purchase_price_net: 68,
        sale_price_net: 105,
        sale_price_gross: 129.15,
        stock_main: 25,
        stock_warehouse: 50,
        stock_gallery: 12,
        min_stock: 15,
        batch_no: 'PARTIA-2026/09',
        serial_no: '',
        expiry_date: '',
        web_description: 'Kompletny zestaw 100 akcesoriów w walizce ToughCase+.',
        last_sold_at: '2026-12-11',
      },
      {
        id: 4,
        sku: 'IT-001',
        ean: '5901234000042',
        name: 'Czytnik kodów kreskowych Zebra DS2208 2D USB',
        category: 'Sprzęt POS i IT',
        unit: 'szt.',
        vat_rate: 23,
        purchase_price_net: 310,
        sale_price_net: 440,
        sale_price_gross: 541.2,
        stock_main: 2,
        stock_warehouse: 5,
        stock_gallery: 0,
        min_stock: 6,
        batch_no: 'PARTIA-IT-04',
        serial_no: 'SN-ZBR-9921',
        expiry_date: '',
        web_description: 'Szybki skaner kodów 1D/2D z podstawką do stanowisk kasowych POS.',
        last_sold_at: '2026-12-09',
      },
      {
        id: 5,
        sku: 'IT-002',
        ean: '5901234000059',
        name: 'Rolki termiczne do drukarki fiskalnej 57mm x 30m (10 szt.)',
        category: 'Sprzęt POS i IT',
        unit: 'opak.',
        vat_rate: 23,
        purchase_price_net: 19,
        sale_price_net: 32,
        sale_price_gross: 39.36,
        stock_main: 42,
        stock_warehouse: 120,
        stock_gallery: 18,
        min_stock: 25,
        batch_no: 'PARTIA-ROL-12',
        serial_no: '',
        expiry_date: '2029-06-30',
        web_description: 'Bezpyłowe rolki papieru termicznego BPA-Free do kas i terminali.',
        last_sold_at: '2026-12-11',
      },
      {
        id: 6,
        sku: 'BHP-001',
        ean: '5901234000066',
        name: 'Rękawice robocze powlekane nitrylem Urgent (para)',
        category: 'Artykuły BHP',
        unit: 'para',
        vat_rate: 23,
        purchase_price_net: 2.8,
        sale_price_net: 5.5,
        sale_price_gross: 6.77,
        stock_main: 90,
        stock_warehouse: 300,
        stock_gallery: 45,
        min_stock: 50,
        batch_no: 'PARTIA-BHP-08',
        serial_no: '',
        expiry_date: '',
        web_description: 'Wytrzymałe rękawice ochronne odporne na oleje i ścieranie.',
        last_sold_at: '2026-12-11',
      },
      {
        id: 7,
        sku: 'BHP-002',
        ean: '5901234000073',
        name: 'Kask ochronny przemysłowy 3M Peltor z regulacją',
        category: 'Artykuły BHP',
        unit: 'szt.',
        vat_rate: 23,
        purchase_price_net: 42,
        sale_price_net: 69,
        sale_price_gross: 84.87,
        stock_main: 18,
        stock_warehouse: 35,
        stock_gallery: 4,
        min_stock: 10,
        batch_no: 'PARTIA-BHP-02',
        serial_no: '',
        expiry_date: '2028-03-15',
        web_description: 'Wentylowany hełm ochronny zgodny z normą EN 397.',
        last_sold_at: '2026-09-20',
      },
      {
        id: 8,
        sku: 'CHEM-001',
        ean: '5901234000080',
        name: 'Piana montażowa niskoprężna Soudal 750ml',
        category: 'Chemia techniczna',
        unit: 'szt.',
        vat_rate: 23,
        purchase_price_net: 17.5,
        sale_price_net: 26,
        sale_price_gross: 31.98,
        stock_main: 4,
        stock_warehouse: 10,
        stock_gallery: 2,
        min_stock: 20,
        batch_no: 'LOT-SOU-221',
        serial_no: '',
        expiry_date: '2027-01-15',
        web_description: 'Całoroczna piana poliuretanowa pistoletowa o wysokiej wydajności.',
        last_sold_at: '2026-12-10',
      },
      {
        id: 9,
        sku: 'CHEM-002',
        ean: '5901234000097',
        name: 'Preparat wielofunkcyjny WD-40 Smart Straw 450ml',
        category: 'Chemia techniczna',
        unit: 'szt.',
        vat_rate: 23,
        purchase_price_net: 16,
        sale_price_net: 24.39,
        sale_price_gross: 30,
        stock_main: 36,
        stock_warehouse: 80,
        stock_gallery: 15,
        min_stock: 20,
        batch_no: 'LOT-WD40-91',
        serial_no: '',
        expiry_date: '2030-12-31',
        web_description: 'Środek smarujący, odrdzewiający i wypierający wilgoć z aplikatorem.',
        last_sold_at: '2026-12-11',
      },
      {
        id: 10,
        sku: 'AGRO-001',
        ean: '5901234000103',
        name: 'Ziemia uniwersalna ogrodowa BIO 50L',
        category: 'Ogród i Sezon',
        unit: 'worek',
        vat_rate: 8,
        purchase_price_net: 12,
        sale_price_net: 19,
        sale_price_gross: 20.52,
        stock_main: 44,
        stock_warehouse: 90,
        stock_gallery: 0,
        min_stock: 15,
        batch_no: 'LOT-BIO-03',
        serial_no: '',
        expiry_date: '2027-09-01',
        web_description: 'Podłoże organiczne wzbogacone humusem.',
        last_sold_at: '2026-08-14',
      },
      {
        id: 11,
        sku: 'USL-001',
        ean: '5901234000998',
        name: 'Usługa serwisowa / przegląd elektronarzędzi',
        category: 'Usługi',
        unit: 'usł.',
        vat_rate: 23,
        purchase_price_net: 40,
        sale_price_net: 120,
        sale_price_gross: 147.6,
        stock_main: 999,
        stock_warehouse: 999,
        stock_gallery: 999,
        min_stock: 0,
        batch_no: '',
        serial_no: '',
        expiry_date: '',
        web_description: 'Kompleksowa diagnostyka, czyszczenie i wymiana szczotek węglowych.',
        last_sold_at: '2026-12-08',
      },
    ],
    contractors: [
      {
        id: 1,
        type: 'B2B',
        name: 'Budimex Inżynieria Sp. z o.o.',
        nip: '5260200995',
        address: 'ul. Siedmiogrodzka 9',
        city: 'Warszawa',
        postal_code: '01-204',
        email: 'zakupy@budimex-demo.pl',
        phone: '+48 22 623 60 00',
        discount_percent: 8,
        credit_limit: 50000,
        current_balance: 6143.85,
        loyalty_card: 'LOYAL-VIP-001',
        loyalty_points: 4820,
        loyalty_tier: 'VIP (Złoty 8%)',
      },
      {
        id: 2,
        type: 'B2B',
        name: 'Instal-Tech Montaże S.A.',
        nip: '6793081122',
        address: 'ul. Zakopiańska 105',
        city: 'Kraków',
        postal_code: '30-418',
        email: 'faktury@instaltech.pl',
        phone: '+48 12 411 88 20',
        discount_percent: 5,
        credit_limit: 20000,
        current_balance: 2398.5,
        loyalty_card: 'LOYAL-B2B-002',
        loyalty_points: 1950,
        loyalty_tier: 'Srebrny (5%)',
      },
      {
        id: 3,
        type: 'DETAL',
        name: 'Janusz Malinowski (Stały Klient)',
        nip: '',
        address: 'ul. Kwiatowa 14/3',
        city: 'Warszawa',
        postal_code: '02-512',
        email: 'j.malinowski@poczta.pl',
        phone: '+48 602 331 904',
        discount_percent: 3,
        credit_limit: 0,
        current_balance: 0,
        loyalty_card: 'KARTA-990012',
        loyalty_points: 740,
        loyalty_tier: 'Karta Stałego Klienta (3%)',
      },
      {
        id: 4,
        type: 'DETAL',
        name: 'Karolina Zielińska',
        nip: '',
        address: 'ul. Słoneczna 8',
        city: 'Piaseczno',
        postal_code: '05-500',
        email: 'karolina.z@example.pl',
        phone: '+48 509 112 440',
        discount_percent: 5,
        credit_limit: 0,
        current_balance: 0,
        loyalty_card: 'KARTA-990045',
        loyalty_points: 1620,
        loyalty_tier: 'Srebrny (5%)',
      },
      {
        id: 5,
        type: 'DOSTAWCA',
        name: 'Pol-Narzędzia Dystrybucja Sp. z o.o.',
        nip: '7792304411',
        address: 'ul. Magazynowa 22',
        city: 'Poznań',
        postal_code: '61-315',
        email: 'zamowienia@polnarzedzia.pl',
        phone: '+48 61 877 20 10',
        discount_percent: 0,
        credit_limit: 100000,
        current_balance: 0,
        loyalty_card: '',
        loyalty_points: 0,
        loyalty_tier: 'Dostawca Strategiczny',
      },
    ],
    documents: [
      {
        id: 1,
        doc_number: 'FV/2026/12/001',
        doc_type: 'FV',
        contractor_id: 1,
        contractor_name: 'Budimex Inżynieria Sp. z o.o.',
        contractor_nip: '5260200995',
        issue_date: '2026-11-18',
        due_date: '2026-12-02',
        total_net: 4995,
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
        notes: 'Dostawa na budowę Metro Warszawa - faktura przeterminowana',
        items: [
          { sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 6, unit: 'szt.', priceNet: 650, vatRate: 23 },
          { sku: 'NARZ-003', name: 'Zestaw bitów i wierteł DeWalt Extreme 100 el.', qty: 10, unit: 'kpl.', priceNet: 109.5, vatRate: 23 },
        ],
        email_sent_at: '2026-11-18 14:22',
      },
      {
        id: 2,
        doc_number: 'FV/2026/12/002',
        doc_type: 'FV',
        contractor_id: 2,
        contractor_name: 'Instal-Tech Montaże S.A.',
        contractor_nip: '6793081122',
        issue_date: '2026-12-08',
        due_date: '2026-12-22',
        total_net: 1950,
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
        items: [{ sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 3, unit: 'szt.', priceNet: 650, vatRate: 23 }],
        email_sent_at: '2026-12-08 11:05',
      },
      {
        id: 3,
        doc_number: 'FV/2026/12/003',
        doc_type: 'FV',
        contractor_id: 1,
        contractor_name: 'Budimex Inżynieria Sp. z o.o.',
        contractor_nip: '5260200995',
        issue_date: '2026-12-11',
        due_date: '2026-12-25',
        total_net: 780,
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
        notes: 'Oczekuje w kolejce awaryjnej KSeF',
        items: [{ sku: 'NARZ-002', name: 'Szlifierka kątowa Makita GA5030R 125mm 720W', qty: 3, unit: 'szt.', priceNet: 260, vatRate: 23 }],
        email_sent_at: '',
      },
      {
        id: 4,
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
        notes: 'Paragon fiskalny z kartą KARTA-990012',
        items: [
          { sku: 'NARZ-003', name: 'Zestaw bitów i wierteł DeWalt Extreme 100 el.', qty: 1, unit: 'kpl.', priceNet: 105, vatRate: 23 },
          { sku: 'CHEM-002', name: 'Preparat wielofunkcyjny WD-40 Smart Straw 450ml', qty: 2, unit: 'szt.', priceNet: 24.44, vatRate: 23 },
        ],
        email_sent_at: '',
      },
      {
        id: 5,
        doc_number: 'FKOR/2026/12/001',
        doc_type: 'FKOR',
        contractor_id: 2,
        contractor_name: 'Instal-Tech Montaże S.A.',
        contractor_nip: '6793081122',
        issue_date: '2026-12-11',
        due_date: '2026-12-18',
        total_net: -260,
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
        notes: 'Zwrot 1 szt. - wymaga zatwierdzenia Kierownika',
        items: [{ sku: 'NARZ-002', name: 'Szlifierka kątowa Makita GA5030R 125mm 720W (Zwrot)', qty: -1, unit: 'szt.', priceNet: 260, vatRate: 23 }],
        email_sent_at: '',
      },
      {
        id: 6,
        doc_number: 'FV-SZKIC/2026/12/001',
        doc_type: 'FV',
        contractor_id: 2,
        contractor_name: 'Instal-Tech Montaże S.A.',
        contractor_nip: '6793081122',
        issue_date: '2026-12-11',
        due_date: '2026-12-25',
        total_net: 1300,
        total_vat: 299,
        total_gross: 1599,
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
        notes: 'Szkic wygenerowany przez Asystenta AI - WYMAGA ZATWIERDZENIA PRZEZ CZŁOWIEKA',
        items: [{ sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 2, unit: 'szt.', priceNet: 650, vatRate: 23 }],
        email_sent_at: '',
      },
    ],
    warehouseDocs: [
      {
        id: 1,
        doc_number: 'PZ/2026/12/001',
        doc_type: 'PZ',
        contractor_name: 'Pol-Narzędzia Dystrybucja Sp. z o.o.',
        source_branch: 'Dostawca zewnętrzny',
        target_branch: 'Magazyn Centralny',
        issue_date: '2026-12-05',
        total_net: 4800,
        created_by: 'Tomasz Kowalski',
        ksef_source_number: '7792304411-20261205-KSEF-881',
        notes: 'Dostawa elektronarzędzi Bosch',
        items: [{ sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 10, priceNet: 480 }],
      },
      {
        id: 2,
        doc_number: 'MM/2026/12/001',
        doc_type: 'MM',
        contractor_name: 'Przesunięcie wewnętrzne',
        source_branch: 'Magazyn Centralny',
        target_branch: 'Sklep Główny',
        issue_date: '2026-12-09',
        total_net: 1440,
        created_by: 'Tomasz Kowalski',
        ksef_source_number: '',
        notes: 'Zatowarowanie półek sklepowych przed weekendem',
        items: [{ sku: 'NARZ-001', name: 'Wiertarko-wkrętarka udarowa Bosch GSB 18V-55', qty: 3, priceNet: 480 }],
      },
    ],
    ksefIncoming: [
      {
        id: 1,
        ksef_number: '7792304411-20261211-KSEF-IN-901',
        supplier_name: 'Pol-Narzędzia Dystrybucja Sp. z o.o.',
        supplier_nip: '7792304411',
        invoice_number: 'FZ/12/2026/884',
        issue_date: '2026-12-11',
        total_net: 2910,
        total_gross: 3579.3,
        imported_pz_number: '',
        items: [
          { sku: 'NARZ-002', name: 'Szlifierka kątowa Makita GA5030R 125mm 720W', qty: 10, priceNet: 185 },
          { sku: 'IT-001', name: 'Czytnik kodów kreskowych Zebra DS2208 2D USB', qty: 3, priceNet: 310 },
        ],
      },
    ],
    financeOps: [
      {
        id: 1,
        op_number: 'KP/2026/12/001',
        op_type: 'KP',
        contractor_name: 'Utarg kasowy POS - Zmiana poranna',
        contractor_nip: '',
        title: 'Wpłata gotówki ze sprzedaży detalicznej',
        amount: 1420.5,
        op_date: '2026-12-11',
        matched_doc_id: null,
        matched_doc_number: 'PA/2026/12/0104',
        status: 'MATCHED',
      },
      {
        id: 2,
        op_number: 'WB/2026/12/108',
        op_type: 'BANK_IN',
        contractor_name: 'Budimex Inżynieria Sp. z o.o.',
        contractor_nip: '5260200995',
        title: 'Zapłata za fakturę FV/2026/12/001 - dostawa elektronarzędzi',
        amount: 6143.85,
        op_date: '2026-12-11',
        matched_doc_id: null,
        matched_doc_number: '',
        status: 'UNMATCHED',
      },
      {
        id: 3,
        op_number: 'WB/2026/12/109',
        op_type: 'BANK_IN',
        contractor_name: 'Instal-Tech Montaże S.A.',
        contractor_nip: '6793081122',
        title: 'Przelew za FV/2026/12/002 NIP 6793081122',
        amount: 2398.5,
        op_date: '2026-12-11',
        matched_doc_id: null,
        matched_doc_number: '',
        status: 'UNMATCHED',
      },
    ],
    inventories: [],
    devices: [
      {
        id: 1,
        dev_type: 'FISCAL_PRINTER',
        name: 'Drukarka fiskalna Posnet Thermal XL2 Online',
        connection_port: 'COM3 (115200 bps) / LAN',
        status: 'CONNECTED',
        auto_send_amount: 1,
      },
      {
        id: 2,
        dev_type: 'BARCODE_SCANNER',
        name: 'Czytnik kodów kreskowych Zebra DS2208 2D',
        connection_port: 'USB HID Keyboard / COM4',
        status: 'CONNECTED',
        auto_send_amount: 1,
      },
      {
        id: 3,
        dev_type: 'PAYMENT_TERMINAL',
        name: 'Terminal płatniczy Ingenico Lane 3000 (eService)',
        connection_port: 'LAN 192.168.1.45:9100 (ECR-EFT)',
        status: 'CONNECTED',
        auto_send_amount: 1,
      },
      {
        id: 4,
        dev_type: 'DATA_COLLECTOR',
        name: 'Kolektor magazynowy Honeywell ScanPal EDA52',
        connection_port: 'Wi-Fi LAN Sync',
        status: 'CONNECTED',
        auto_send_amount: 0,
      },
    ],
    backups: [],
  };
}

function loadCompanies(): CompanyInfo[] {
  const raw = localStorage.getItem(STORAGE_COMPANIES_KEY);
  if (!raw) {
    const seeded = JSON.stringify(DEFAULT_COMPANIES);
    localStorage.setItem(STORAGE_COMPANIES_KEY, seeded);
    if (shouldSeedCloudOnFirstBoot()) {
      void pushKeyToCloud(STORAGE_COMPANIES_KEY, seeded);
    }
    return DEFAULT_COMPANIES;
  }
  return JSON.parse(raw);
}

function saveCompanies(list: CompanyInfo[]) {
  const raw = JSON.stringify(list);
  localStorage.setItem(STORAGE_COMPANIES_KEY, raw);
  notifyLocalWrite(STORAGE_COMPANIES_KEY, raw);
}

function loadDb(companyId: string): { db: StoredCompanyDb; company: CompanyInfo } {
  const companies = loadCompanies();
  const company = companies.find((c) => c.id === companyId) || companies[0];
  const key = STORAGE_DB_PREFIX + company.id;
  const raw = localStorage.getItem(key);
  if (!raw) {
    const seeded = createSeedDb(company);
    const str = JSON.stringify(seeded);
    localStorage.setItem(key, str);
    if (shouldSeedCloudOnFirstBoot()) {
      void pushKeyToCloud(key, str);
      markCloudSeeded();
    }
    return { db: seeded, company };
  }
  return { db: JSON.parse(raw), company };
}

function saveDb(companyId: string, db: StoredCompanyDb) {
  const key = STORAGE_DB_PREFIX + companyId;
  const raw = JSON.stringify(db);
  localStorage.setItem(key, raw);
  notifyLocalWrite(key, raw);
}

function genKsef(nip: string) {
  const cleanNip = (nip || '5261040828').replace(/\D/g, '').padEnd(10, '0').slice(0, 10);
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const hex = Math.random().toString(16).substring(2, 8).toUpperCase();
  return `${cleanNip}-${d}-${hex}-${Math.floor(10 + Math.random() * 89)}`;
}

function nextNum(existing: string[], prefix: string) {
  const ym = '2026/12';
  let max = 0;
  for (const num of existing) {
    if (num.startsWith(`${prefix}/${ym}/`)) {
      const n = parseInt(num.split('/').pop()?.replace(/\D/g, '') || '0', 10);
      if (n > max) max = n;
    }
  }
  return `${prefix}/${ym}/${String(max + 1).padStart(3, '0')}`;
}

export function createBrowserBackend(getCtx: () => { companyId: string; user: UserAccount | null }) {
  return {
    async getCompanies() {
      await ensureCloudHydrated();
      return {
        companies: loadCompanies(),
        lanIps: [window.location.hostname || 'github-pages-web'],
        port: Number(window.location.port || 443),
        dataDir: 'Przeglądarka Web (localStorage)',
      };
    },

    async createCompany(payload: { name: string; nip: string; city: string; address: string }) {
      const companies = loadCompanies();
      const slug = 'firma_' + Date.now().toString().slice(-5);
      const company: CompanyInfo = {
        id: slug,
        name: payload.name,
        nip: payload.nip || '0000000000',
        city: payload.city || 'Warszawa',
        address: payload.address || 'ul. Handlowa 1',
        dbFile: `${slug}.sqlite (Web Storage)`,
        licensedSeats: 5,
      };
      companies.push(company);
      saveCompanies(companies);
      loadDb(company.id);
      return { company, companies };
    },

    async getLoginUsers(companyId: string) {
      await ensureCloudHydrated();
      const { db, company } = loadDb(companyId);
      const users = db.users
        .filter((u) => u.active === 1)
        .map(({ password: _p, ...rest }) => rest);
      return { company, users, offlineMode: db.settings.offline_mode === 'true' };
    },

    async loginStandard(companyId: string, login: string, password: string) {
      const { db, company } = loadDb(companyId);
      const found = db.users.find(
        (u) => u.login.toLowerCase() === login.trim().toLowerCase() && u.password === password
      );
      if (!found) throw new Error('Nieprawidłowy login lub hasło pracownika.');
      if (!found.active) throw new Error('Konto pracownika jest zablokowane.');
      found.last_login = new Date().toISOString().slice(0, 16).replace('T', ' ');
      saveDb(company.id, db);
      const { password: _p, ...user } = found;
      return { user, company };
    },

    async loginPinOrCard(companyId: string, payload: { pin?: string; cardCode?: string }) {
      const { db, company } = loadDb(companyId);
      const found = db.users.find(
        (u) =>
          u.active === 1 &&
          (payload.cardCode
            ? u.card_code.toUpperCase() === payload.cardCode.trim().toUpperCase()
            : u.pin === String(payload.pin || '').trim())
      );
      if (!found) throw new Error('Nieprawidłowy kod PIN lub nieznana karta pracownicza.');
      const { password: _p, ...user } = found;
      return { user, company };
    },

    async verifyManagerPin(pin: string) {
      const { companyId } = getCtx();
      const { db } = loadDb(companyId);
      const mgr = db.users.find(
        (u) => u.active === 1 && (u.role === 'OWNER' || u.role === 'MANAGER') && u.pin === String(pin)
      );
      if (!mgr) throw new Error('Kod PIN nie należy do Kierownika ani Właściciela.');
      return { ok: true, approvedBy: mgr.full_name };
    },

    async forgotPasswordRequest(companyId: string, login: string, note: string) {
      const { db, company } = loadDb(companyId);
      const u = db.users.find((x) => x.login.toLowerCase() === login.trim().toLowerCase());
      if (!u) throw new Error('Nie znaleziono konta o podanym loginie.');
      if (u.role === 'OWNER') {
        throw new Error('Konto Właściciela odzyskuje się za pomocą lokalnego Klucza Ratunkowego.');
      }
      db.resetRequests.unshift({
        id: Date.now(),
        user_login: u.login,
        note: note || 'Prośba o reset hasła z ekranu logowania',
        status: 'OPEN',
        created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
      });
      saveDb(company.id, db);
      return {
        ok: true,
        message: `Zgłoszenie resetu dla konta "${u.login}" zostało przekazane Administratorowi.`,
      };
    },

    async recoverOwnerWithKey(companyId: string, recoveryKey: string, newPassword: string, newPin: string) {
      const { db, company } = loadDb(companyId);
      if (recoveryKey.trim() !== db.settings.recovery_key) {
        throw new Error('Nieprawidłowy lokalny klucz ratunkowy instalacji!');
      }
      const owner = db.users.find((u) => u.role === 'OWNER');
      if (owner) {
        owner.password = newPassword;
        owner.pin = newPin || '1111';
        saveDb(company.id, db);
      }
      return {
        ok: true,
        message: 'Dostęp odzyskany! Ustawiono nowe hasło i PIN dla Głównego Administratora (admin).',
      };
    },

    async getBootstrap(): Promise<BootstrapData> {
      await ensureCloudHydrated();
      const { companyId, user } = getCtx();
      const role = user?.role || 'OWNER';
      const isOperational = role === 'CASHIER' || role === 'WAREHOUSE';
      const canManageUsers = role === 'OWNER' || role === 'MANAGER';
      const { db, company } = loadDb(companyId);

      const settings = { ...db.settings };
      if (role !== 'OWNER') {
        delete settings.recovery_key;
        delete settings.ksef_token;
      }

      const products = db.products.map((p) => {
        if (isOperational) {
          return { ...p, purchase_price_net: null, margin_hidden: true };
        }
        const m =
          p.sale_price_net > 0
            ? Number((((p.sale_price_net - (p.purchase_price_net || 0)) / p.sale_price_net) * 100).toFixed(1))
            : 0;
        return { ...p, margin_percent: m };
      });

      return {
        company,
        companyId: company.id,
        settings,
        products,
        contractors: db.contractors,
        documents: [...db.documents].sort((a, b) => b.id - a.id),
        warehouseDocs: [...db.warehouseDocs].sort((a, b) => b.id - a.id),
        ksefIncoming: db.ksefIncoming,
        financeOps: isOperational ? [] : [...db.financeOps].sort((a, b) => b.id - a.id),
        inventories: db.inventories,
        devices: db.devices,
        users: canManageUsers ? db.users.map(({ password: _p, ...u }) => u) : [],
        resetRequests: canManageUsers ? db.resetRequests : [],
        backups: role === 'OWNER' ? db.backups.map((b) => b.meta) : [],
        lanIps: [window.location.hostname || 'web-mode'],
        port: Number(window.location.port || 443),
      };
    },

    async lookupGus(nip: string) {
      const clean = String(nip || '').replace(/\D/g, '');
      if (clean.length !== 10) throw new Error('Numer NIP musi składać się dokładnie z 10 cyfr.');
      if (GUS_MOCK_DIRECTORY[clean]) {
        return { source: 'GUS REGON BIR1', data: GUS_MOCK_DIRECTORY[clean] };
      }
      return {
        source: 'GUS REGON BIR1',
        data: {
          name: `Przedsiębiorstwo Handlowe "Partner-${clean.slice(-4)}" Sp. z o.o.`,
          nip: clean,
          regon: clean.slice(0, 9),
          address: `ul. Gospodarcza ${(parseInt(clean.slice(2, 4), 10) % 70) + 1}`,
          postal_code: '00-844',
          city: 'Warszawa',
        },
      };
    },

    async createDocument(payload: any) {
      const { companyId, user } = getCtx();
      const role = user?.role || 'OWNER';
      if (role === 'ACCOUNTANT') throw new Error('Rola Księgowość posiada wyłącznie dostęp do podglądu i eksportu.');
      const { db, company } = loadDb(companyId);

      const maxDisc = parseFloat(db.settings.max_cashier_discount || '10');
      if (role === 'CASHIER' && Number(payload.discount_percent || 0) > maxDisc && !payload.manager_override) {
        const err: any = new Error(`Rabat powyżej ${maxDisc}% wymaga autoryzacji PIN-em Kierownika.`);
        err.requiresManagerPin = true;
        throw err;
      }

      const factor = 1 - Math.min(Math.max(Number(payload.discount_percent || 0), 0), 90) / 100;
      let net = 0;
      let vat = 0;
      for (const it of payload.items || []) {
        const lNet = Number(it.qty) * Number(it.priceNet) * factor;
        net += lNet;
        vat += lNet * (Number(it.vatRate ?? 23) / 100);
      }
      net = Number(net.toFixed(2));
      vat = Number(vat.toFixed(2));
      const gross = Number((net + vat).toFixed(2));

      const docType = payload.doc_type || 'FV';
      const isAi = Boolean(payload.is_ai_draft);
      const docNumber = nextNum(
        db.documents.map((d) => d.doc_number),
        isAi ? `${docType}-SZKIC` : docType
      );
      const today = new Date().toISOString().slice(0, 10);

      let status: SalesDocument['status'] = 'APPROVED';
      if (isAi) status = 'SZKIC_AI';
      else if (docType === 'FKOR' && role !== 'OWNER' && role !== 'MANAGER') status = 'PENDING_APPROVAL';

      const isKsefDoc = ['FV', 'FZAL', 'FKOR', 'FCYK'].includes(docType);
      const isOffline = db.settings.offline_mode === 'true';
      let ksefStatus: SalesDocument['ksef_status'] = 'NOT_APPLICABLE';
      let ksefNumber = '';
      let ksefUpo = '';

      if (isKsefDoc) {
        if (status !== 'APPROVED') ksefStatus = 'READY';
        else if (isOffline) ksefStatus = 'OFFLINE_QUEUE';
        else {
          ksefStatus = 'SENT';
          ksefNumber = genKsef(db.settings.company_nip);
          ksefUpo = `UPO-KSEF-${today.replace(/-/g, '')}-${Math.floor(100000 + Math.random() * 899999)}`;
        }
      }

      const created: SalesDocument = {
        id: Date.now(),
        doc_number: docNumber,
        doc_type: docType,
        contractor_id: payload.contractor_id || null,
        contractor_name: payload.contractor_name || 'Klient Detaliczny',
        contractor_nip: payload.contractor_nip || '',
        issue_date: today,
        due_date: today,
        total_net: net,
        total_vat: vat,
        total_gross: gross,
        discount_percent: Number(payload.discount_percent || 0),
        payment_method: payload.payment_method || 'Gotówka',
        payment_status: payload.payment_status || 'PAID',
        paid_amount: payload.payment_status === 'PAID' ? gross : 0,
        status,
        ksef_status: ksefStatus,
        ksef_number: ksefNumber,
        ksef_upo: ksefUpo,
        cyclic_interval: payload.cyclic_interval || '',
        related_doc_number: payload.related_doc_number || '',
        cashier_name: isAi ? 'Asystent AI FaktuFlow' : user?.full_name || 'System',
        notes: payload.notes || '',
        items: payload.items || [],
        email_sent_at: '',
      };

      db.documents.push(created);

      if (status === 'APPROVED' && ['PA', 'FV', 'FKOR'].includes(docType)) {
        for (const it of created.items) {
          const p = db.products.find((x) => x.sku === it.sku);
          if (p && p.category !== 'Usługi') {
            p.stock_main -= Number(it.qty);
            p.last_sold_at = today;
          }
        }
        if (created.contractor_id) {
          const c = db.contractors.find((x) => x.id === created.contractor_id);
          if (c) {
            c.loyalty_points += Math.max(0, Math.floor(gross / 10));
            if (created.payment_status !== 'PAID') c.current_balance += gross;
          }
        }
      }

      saveDb(company.id, db);
      return { document: created };
    },

    async approveDocument(id: number) {
      const { companyId, user } = getCtx();
      const { db, company } = loadDb(companyId);
      const doc = db.documents.find((d) => d.id === id);
      if (!doc) throw new Error('Nie znaleziono dokumentu.');
      if (doc.doc_number.includes('-SZKIC')) {
        doc.doc_number = nextNum(
          db.documents.map((d) => d.doc_number),
          doc.doc_type
        );
      }
      doc.status = 'APPROVED';
      if (['FV', 'FZAL', 'FKOR', 'FCYK'].includes(doc.doc_type)) {
        if (db.settings.offline_mode === 'true') {
          doc.ksef_status = 'OFFLINE_QUEUE';
        } else {
          doc.ksef_status = 'SENT';
          doc.ksef_number = genKsef(db.settings.company_nip);
          doc.ksef_upo = `UPO-KSEF-20261211-${Math.floor(100000 + Math.random() * 899999)}`;
        }
      }
      doc.notes = `${doc.notes ? doc.notes + ' | ' : ''}Zatwierdzono przez: ${user?.full_name || 'Użytkownik'}`;
      saveDb(company.id, db);
      return { ok: true, docNumber: doc.doc_number, ksefStatus: doc.ksef_status, ksefNumber: doc.ksef_number };
    },

    async convertDocument(id: number, targetType: 'FV' | 'PA') {
      const { companyId } = getCtx();
      const { db } = loadDb(companyId);
      const src = db.documents.find((d) => d.id === id);
      if (!src) throw new Error('Brak dokumentu źródłowego.');
      const res = await this.createDocument({
        doc_type: targetType,
        contractor_id: src.contractor_id,
        contractor_name: src.contractor_name,
        contractor_nip: src.contractor_nip,
        discount_percent: src.discount_percent,
        payment_method: src.payment_method,
        payment_status: 'PAID',
        related_doc_number: src.doc_number,
        notes: `Wystawiono na podstawie ${src.doc_number}`,
        items: src.items,
      });
      return { ok: true, docNumber: res.document.doc_number };
    },

    async sendInvoiceEmail(id: number, email: string) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const doc = db.documents.find((d) => d.id === id);
      if (doc) {
        doc.email_sent_at = `${now} (${email})`;
        saveDb(company.id, db);
      }
      return { ok: true, sentAt: now };
    },

    async sendToKsef(id: number) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const doc = db.documents.find((d) => d.id === id);
      if (!doc) throw new Error('Nie znaleziono dokumentu.');
      if (db.settings.offline_mode === 'true') {
        doc.ksef_status = 'OFFLINE_QUEUE';
        saveDb(company.id, db);
        return { queued: true, message: 'Tryb offline - faktura dodana do kolejki KSeF.' };
      }
      doc.ksef_status = 'SENT';
      doc.ksef_number = genKsef(db.settings.company_nip);
      doc.ksef_upo = `UPO-KSEF-20261211-${Math.floor(100000 + Math.random() * 899999)}`;
      saveDb(company.id, db);
      return { ok: true, ksefNumber: doc.ksef_number, upo: doc.ksef_upo };
    },

    async flushKsefQueue() {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      if (db.settings.offline_mode === 'true') {
        throw new Error('Wyłącz najpierw Tryb Offline na górnym pasku.');
      }
      let count = 0;
      for (const d of db.documents) {
        if (d.ksef_status === 'OFFLINE_QUEUE' && d.status === 'APPROVED') {
          d.ksef_status = 'SENT';
          d.ksef_number = genKsef(db.settings.company_nip);
          d.ksef_upo = `UPO-KSEF-20261211-${Math.floor(100000 + Math.random() * 899999)}`;
          count++;
        }
      }
      saveDb(company.id, db);
      return { ok: true, sentCount: count };
    },

    async getKsefXml(id: number) {
      const { companyId } = getCtx();
      const { db } = loadDb(companyId);
      const doc = db.documents.find((d) => d.id === id);
      if (!doc) throw new Error('Brak dokumentu');
      const rowsXml = doc.items
        .map(
          (it, i) => `    <FaWiersz>
      <NrWierszaFa>${i + 1}</NrWierszaFa>
      <P_7>${it.name}</P_7>
      <P_8A>${it.unit || 'szt.'}</P_8A>
      <P_8B>${it.qty}</P_8B>
      <P_9A>${Number(it.priceNet).toFixed(2)}</P_9A>
      <P_12>${it.vatRate ?? 23}</P_12>
    </FaWiersz>`
        )
        .join('\n');
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Faktura xmlns="http://crd.gov.pl/wzor/2023/06/29/12648/">
  <Naglowek>
    <KodFormularza kodSystemowy="FA (2)" wersjaSchemy="1-0E">FA</KodFormularza>
    <SystemInfo>FaktuFlow ERP</SystemInfo>
  </Naglowek>
  <Podmiot1><NIP>${db.settings.company_nip}</NIP><Nazwa>${db.settings.company_name}</Nazwa></Podmiot1>
  <Podmiot2><NIP>${doc.contractor_nip || 'BRAK'}</NIP><Nazwa>${doc.contractor_name}</Nazwa></Podmiot2>
  <Fa>
    <KodWaluty>PLN</KodWaluty>
    <P_1>${doc.issue_date}</P_1>
    <P_2>${doc.doc_number}</P_2>
    <P_15>${doc.total_gross.toFixed(2)}</P_15>
${rowsXml}
  </Fa>
</Faktura>`;
      return { xml, ksefNumber: doc.ksef_number, upo: doc.ksef_upo };
    },

    async createPzFromKsefIncoming(id: number) {
      const { companyId, user } = getCtx();
      const { db, company } = loadDb(companyId);
      const inc = db.ksefIncoming.find((x) => x.id === id);
      if (!inc) throw new Error('Nie znaleziono faktury KSeF.');
      const pzNum = nextNum(
        db.warehouseDocs.map((w) => w.doc_number),
        'PZ'
      );
      inc.imported_pz_number = pzNum;
      for (const it of inc.items) {
        const p = db.products.find((x) => x.sku === it.sku);
        if (p) p.stock_warehouse += Number(it.qty);
      }
      db.warehouseDocs.push({
        id: Date.now(),
        doc_number: pzNum,
        doc_type: 'PZ',
        contractor_name: inc.supplier_name,
        source_branch: 'KSeF Dostawca',
        target_branch: 'Magazyn Centralny',
        issue_date: new Date().toISOString().slice(0, 10),
        total_net: inc.total_net,
        created_by: user?.full_name || 'System',
        ksef_source_number: inc.ksef_number,
        notes: `Automatyczne przyjęcie z faktury KSeF ${inc.invoice_number}`,
        items: inc.items,
      });
      saveDb(company.id, db);
      return { ok: true, pzNumber: pzNum };
    },

    async createProduct(p: any) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const vat = Number(p.vat_rate ?? 23);
      const saleNet = Number(p.sale_price_net || 0);
      db.products.push({
        id: Date.now(),
        sku: p.sku,
        ean: p.ean || '5900000000000',
        name: p.name,
        category: p.category || 'Ogólne',
        unit: p.unit || 'szt.',
        vat_rate: vat,
        purchase_price_net: Number(p.purchase_price_net || 0),
        sale_price_net: saleNet,
        sale_price_gross: Number((saleNet * (1 + vat / 100)).toFixed(2)),
        stock_main: Number(p.stock_main || 0),
        stock_warehouse: Number(p.stock_warehouse || 0),
        stock_gallery: 0,
        min_stock: Number(p.min_stock || 5),
        batch_no: p.batch_no || '',
        serial_no: p.serial_no || '',
        expiry_date: p.expiry_date || '',
        web_description: p.web_description || '',
        last_sold_at: new Date().toISOString().slice(0, 10),
      });
      saveDb(company.id, db);
      return { ok: true };
    },

    async updateProduct(id: number, p: any) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const target = db.products.find((x) => x.id === id);
      if (target) {
        target.sale_price_net = Number(p.sale_price_net);
        target.purchase_price_net = Number(p.purchase_price_net);
        target.sale_price_gross = Number((target.sale_price_net * (1 + target.vat_rate / 100)).toFixed(2));
        target.min_stock = Number(p.min_stock);
        saveDb(company.id, db);
      }
      return { ok: true };
    },

    async createWarehouseDoc(payload: any) {
      const { companyId, user } = getCtx();
      const { db, company } = loadDb(companyId);
      const docNumber = nextNum(
        db.warehouseDocs.map((w) => w.doc_number),
        payload.doc_type
      );
      const colOf = (b: string) =>
        b.includes('Magazyn') ? 'stock_warehouse' : b.includes('Galeria') ? 'stock_gallery' : 'stock_main';
      let net = 0;
      for (const it of payload.items || []) {
        const prod = db.products.find((p) => p.sku === it.sku);
        const qty = Number(it.qty || 0);
        net += qty * Number(it.priceNet || 0);
        if (prod) {
          if (payload.doc_type === 'PZ' || payload.doc_type === 'PW') prod[colOf(payload.target_branch)] += qty;
          else if (payload.doc_type === 'WZ' || payload.doc_type === 'RW') prod[colOf(payload.source_branch)] -= qty;
          else if (payload.doc_type === 'MM') {
            prod[colOf(payload.source_branch)] -= qty;
            prod[colOf(payload.target_branch)] += qty;
          }
        }
      }
      db.warehouseDocs.push({
        id: Date.now(),
        doc_number: docNumber,
        doc_type: payload.doc_type,
        contractor_name: payload.contractor_name,
        source_branch: payload.source_branch,
        target_branch: payload.target_branch,
        issue_date: new Date().toISOString().slice(0, 10),
        total_net: net,
        created_by: user?.full_name || 'System',
        ksef_source_number: '',
        notes: payload.notes || '',
        items: payload.items || [],
      });
      saveDb(company.id, db);
      return { ok: true, docNumber };
    },

    async importDeliveryFile(payload: { format: string; supplierName: string; content: string }) {
      const { companyId } = getCtx();
      const { db } = loadDb(companyId);
      const parsed: { key: string; qty: number; priceNet: number }[] = [];
      if (payload.format === 'XML' || payload.content.trim().startsWith('<')) {
        const re = /<item[^>]*sku="([^"]+)"[^>]*qty="([^"]+)"[^>]*price="([^"]+)"/gi;
        let m;
        while ((m = re.exec(payload.content)) !== null) {
          parsed.push({ key: m[1], qty: parseFloat(m[2]), priceNet: parseFloat(m[3]) });
        }
      } else {
        for (const line of payload.content.split(/\r?\n/)) {
          const t = line.trim();
          if (!t || t.toLowerCase().startsWith('sku')) continue;
          const parts = t.split(/[;,|]/);
          if (parts.length >= 2) {
            parsed.push({ key: parts[0].trim(), qty: parseFloat(parts[1]) || 1, priceNet: parseFloat(parts[2]) || 0 });
          }
        }
      }
      const items = [];
      for (const pi of parsed) {
        const prod = db.products.find((p) => p.sku === pi.key || p.ean === pi.key);
        if (prod) {
          items.push({
            sku: prod.sku,
            name: prod.name,
            qty: pi.qty,
            priceNet: pi.priceNet || prod.purchase_price_net || prod.sale_price_net,
          });
        }
      }
      if (!items.length) throw new Error('Nie znaleziono pasujących kodów SKU/EAN w pliku.');
      const r = await this.createWarehouseDoc({
        doc_type: 'PZ',
        contractor_name: payload.supplierName,
        source_branch: 'Import EDI/XML',
        target_branch: 'Magazyn Centralny',
        notes: `Automatyczny import dostawy (${payload.format})`,
        items,
      });
      return { ok: true, pzNumber: r.docNumber, importedCount: items.length };
    },

    async submitInventory(payload: { branch: string; items: any[] }) {
      const { companyId, user } = getCtx();
      if (!['OWNER', 'MANAGER'].includes(user?.role || 'OWNER')) {
        throw new Error('Zatwierdzenie inwentaryzacji wymaga roli Kierownika lub Właściciela.');
      }
      const { db, company } = loadDb(companyId);
      const col = payload.branch.includes('Magazyn')
        ? 'stock_warehouse'
        : payload.branch.includes('Galeria')
        ? 'stock_gallery'
        : 'stock_main';
      let surplusCount = 0;
      let shortageCount = 0;
      for (const it of payload.items) {
        const p = db.products.find((x) => x.sku === it.sku);
        if (!p) continue;
        const diff = Number(it.countedQty) - Number(p[col]);
        if (diff > 0) surplusCount++;
        if (diff < 0) shortageCount++;
        p[col] = Number(it.countedQty);
      }
      const invNumber = nextNum(
        db.inventories.map((i) => i.inv_number),
        'INW'
      );
      const sheet: InventorySheet = {
        id: Date.now(),
        inv_number: invNumber,
        branch: payload.branch,
        created_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
        created_by: user?.full_name || 'System',
        approved_by: user?.full_name || 'System',
        status: 'APPROVED',
        items: payload.items,
      };
      db.inventories.push(sheet);
      saveDb(company.id, db);
      return { ok: true, invNumber, surplusCount, shortageCount };
    },

    async createContractor(c: any) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const created: Contractor = {
        id: Date.now(),
        type: c.type || 'B2B',
        name: c.name,
        nip: (c.nip || '').replace(/\D/g, ''),
        address: c.address || '',
        city: c.city || 'Warszawa',
        postal_code: c.postal_code || '00-001',
        email: c.email || '',
        phone: c.phone || '',
        discount_percent: Number(c.discount_percent || 0),
        credit_limit: Number(c.credit_limit || 0),
        current_balance: 0,
        loyalty_card: c.type !== 'DOSTAWCA' ? `KARTA-${Math.floor(100000 + Math.random() * 899999)}` : '',
        loyalty_points: 0,
        loyalty_tier: c.loyalty_tier || 'Standard',
      };
      db.contractors.push(created);
      saveDb(company.id, db);
      return { ok: true };
    },

    async updateContractor(id: number, c: any) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const idx = db.contractors.findIndex((x) => x.id === id);
      if (idx >= 0) {
        db.contractors[idx] = { ...db.contractors[idx], ...c };
        saveDb(company.id, db);
      }
      return { ok: true };
    },

    async createFinanceOp(payload: any) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const prefix = String(payload.op_type).startsWith('BANK') ? 'WB' : payload.op_type;
      const opNumber = nextNum(
        db.financeOps.map((f) => f.op_number),
        prefix
      );
      const op: FinanceOperation = {
        id: Date.now(),
        op_number: opNumber,
        op_type: payload.op_type,
        contractor_name: payload.contractor_name,
        contractor_nip: payload.contractor_nip || '',
        title: payload.title,
        amount: Number(payload.amount || 0),
        op_date: new Date().toISOString().slice(0, 10),
        matched_doc_id: null,
        matched_doc_number: '',
        status: String(payload.op_type).startsWith('BANK') ? 'UNMATCHED' : 'MATCHED',
      };
      db.financeOps.push(op);
      saveDb(company.id, db);
      return { ok: true, opNumber };
    },

    async autoPairBankTransfers() {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const paired: any[] = [];
      for (const op of db.financeOps) {
        if (op.status !== 'UNMATCHED' || op.op_type !== 'BANK_IN') continue;
        const match = db.documents.find(
          (d) =>
            d.payment_status !== 'PAID' &&
            d.status === 'APPROVED' &&
            (op.title.toUpperCase().includes(d.doc_number.toUpperCase()) ||
              Math.abs(op.amount - d.total_gross) < 0.05)
        );
        if (match) {
          match.payment_status = 'PAID';
          match.paid_amount = match.total_gross;
          op.status = 'MATCHED';
          op.matched_doc_id = match.id;
          op.matched_doc_number = match.doc_number;
          paired.push({ transfer: op.op_number, invoice: match.doc_number, amount: op.amount });
        }
      }
      saveDb(company.id, db);
      return { ok: true, pairedCount: paired.length, paired };
    },

    async exportAccountingFile(type: 'JPK_V7M' | 'JPK_FA' | 'CSV' | 'PACKAGE') {
      const { companyId } = getCtx();
      const { db } = loadDb(companyId);
      const docs = db.documents.filter((d) => d.status === 'APPROVED');
      if (type === 'JPK_V7M' || type === 'JPK_FA') {
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<JPK kod="${type}">\n  <Podmiot NIP="${db.settings.company_nip}">${db.settings.company_name}</Podmiot>\n  <LiczbaDokumentow>${docs.length}</LiczbaDokumentow>\n</JPK>`;
        return {
          fileName: `${type}_${db.settings.company_nip}_2026_12.xml`,
          mimeType: 'application/xml',
          content: xml,
        };
      }
      if (type === 'CSV') {
        const lines = docs.map(
          (d) => `${d.doc_number};${d.doc_type};${d.contractor_name};${d.issue_date};${d.total_gross.toFixed(2)}`
        );
        return {
          fileName: `Eksport_Ksiegowy_${db.settings.company_nip}.csv`,
          mimeType: 'text/csv;charset=utf-8',
          content: ['Numer;Typ;Kontrahent;Data;Brutto', ...lines].join('\r\n'),
        };
      }
      return {
        fileName: `Paczka_Biuro_Rachunkowe_${db.settings.company_nip}.json`,
        mimeType: 'application/json',
        content: JSON.stringify({ company: db.settings.company_name, documents: docs, finance: db.financeOps }, null, 2),
      };
    },

    async getAiInsights() {
      const { companyId, user } = getCtx();
      const { db } = loadDb(companyId);
      const isOp = user?.role === 'CASHIER' || user?.role === 'WAREHOUSE';
      const low = db.products.filter((p) => p.min_stock > 0 && p.stock_main + p.stock_warehouse < p.min_stock * 1.3);
      const overdue = db.documents.filter((d) => d.payment_status !== 'PAID' && d.due_date < '2026-12-11');
      return {
        forecast: low.map((p) => ({
          sku: p.sku,
          name: p.name,
          currentTotal: p.stock_main + p.stock_warehouse,
          minStock: p.min_stock,
          suggestedOrderQty: Math.max(15, p.min_stock * 3),
          reason: 'Prognoza wysokiego popytu weekendowego',
        })),
        priceRecs: isOp
          ? []
          : db.products.slice(0, 4).map((p) => ({
              sku: p.sku,
              name: p.name,
              currentNet: p.sale_price_net,
              suggestedNet: Number((p.sale_price_net * 1.04).toFixed(2)),
              action: 'Optymalizacja marży +4%',
            })),
        anomalies: overdue.length
          ? [
              {
                severity: 'HIGH',
                title: `Przeterminowane należności (${overdue.length} dok.)`,
                detail: 'Użyj automatycznego parowania przelewów w sekcji Finanse.',
              },
            ]
          : [],
        slowMovingCount: 2,
      };
    },

    async sendAiPrompt(prompt: string) {
      const { companyId } = getCtx();
      const { db } = loadDb(companyId);
      const lower = prompt.toLowerCase();
      if (lower.includes('pos') || lower.includes('kas')) {
        return { reply: 'Przełączam na **Stanowisko Kasowe POS**.', navigateTo: 'pos' };
      }
      if (lower.includes('magazyn')) {
        return { reply: 'Otwieram sekcję **Magazyn i Asortyment**.', navigateTo: 'warehouse' };
      }
      if (lower.includes('wystaw') || lower.includes('szkic')) {
        const c =
          db.contractors.find((x) => lower.includes(x.name.toLowerCase().split(' ')[0])) || db.contractors[0];
        const p =
          db.products.find((x) =>
            x.name
              .toLowerCase()
              .split(/\s+/)
              .some((w) => w.length > 3 && lower.includes(w))
          ) || db.products[0];
        const m = lower.match(/(\d+)/);
        const qty = m ? Math.max(1, parseInt(m[1], 10)) : 2;
        const created = await this.createDocument({
          doc_type: 'FV',
          contractor_id: c.id,
          contractor_name: c.name,
          contractor_nip: c.nip,
          payment_method: 'Przelew 14 dni',
          payment_status: 'UNPAID',
          is_ai_draft: true,
          notes: `Szkic AI z polecenia: "${prompt}" - WYMAGA ZATWIERDZENIA PRZEZ CZŁOWIEKA`,
          items: [{ sku: p.sku, name: p.name, qty, unit: p.unit, priceNet: p.sale_price_net, vatRate: p.vat_rate }],
        });
        return {
          reply: `Utworzyłem szkic **${created.document.doc_number}** dla **${c.name}** (${p.name} × ${qty} szt.) na kwotę **${created.document.total_gross.toFixed(2)} zł**. Dokument ma status **SZKIC_AI** i oczekuje na Twoje zatwierdzenie.`,
          navigateTo: 'invoicing',
          createdDraft: created.document.doc_number,
        };
      }
      if (lower.includes('prognoz')) {
        return {
          reply:
            '**Prognoza zatowarowania przed weekendem:**\n- Szlifierka Makita GA5030R: zamów +25 szt.\n- Piana montażowa Soudal 750ml: zamów +40 szt.\n- Czytnik Zebra DS2208: zamów +10 szt.',
        };
      }
      return {
        reply: `Baza podmiotu zawiera ${db.documents.length} dokumentów i ${db.products.length} pozycji asortymentowych. Wpisz np. *"Wystaw szkic faktury dla Budimex na 4 wiertarki Bosch"* lub *"Otwórz stanowisko kasowe POS"*.`,
      };
    },

    async generateProductDescription(productId: number) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const p = db.products.find((x) => x.id === productId);
      if (!p) throw new Error('Nie znaleziono produktu');
      const desc = `${p.name} (${p.sku}) - niezawodny produkt z kategorii ${p.category}, dostępny od ręki z szybką wysyłką 24h i pełną e-fakturą KSeF VAT ${p.vat_rate}%.`;
      p.web_description = desc;
      saveDb(company.id, db);
      return { ok: true, description: desc };
    },

    async createUser(payload: any) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      db.users.push({
        id: Date.now(),
        login: payload.login,
        full_name: payload.full_name,
        password: payload.password || 'start123',
        pin: payload.pin || '7777',
        card_code: `CARD-${Math.floor(100 + Math.random() * 899)}`,
        role: payload.role,
        position: payload.position || 'Pracownik',
        active: 1,
        last_login: 'Nowe konto',
      });
      saveDb(company.id, db);
      return { ok: true };
    },

    async resetUserCredentials(id: number, payload: { newPassword?: string; newPin?: string; toggleActive?: boolean }) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const target = db.users.find((u) => u.id === id);
      if (target) {
        if (typeof payload.toggleActive === 'boolean') target.active = payload.toggleActive ? 1 : 0;
        if (payload.newPassword) target.password = payload.newPassword;
        if (payload.newPin) target.pin = payload.newPin;
        db.resetRequests.forEach((r) => {
          if (r.user_login === target.login) r.status = 'RESOLVED';
        });
        saveDb(company.id, db);
      }
      return { ok: true };
    },

    async updateSettings(payload: Record<string, string>) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      Object.assign(db.settings, payload);
      saveDb(company.id, db);
      return { ok: true, settings: db.settings };
    },

    async updateDevice(id: number, payload: any) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const d = db.devices.find((x) => x.id === id);
      if (d) {
        d.connection_port = payload.connection_port;
        saveDb(company.id, db);
      }
      return { ok: true };
    },

    async createBackup() {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const snap = JSON.stringify({ ...db, backups: [] });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const meta: BackupEntry = {
        fileName: `${company.id}_web_backup_${stamp}.sqlite`,
        fullPath: `WebStorage://backups/${company.id}_${stamp}.sqlite`,
        sizeBytes: snap.length,
        createdAt: new Date().toISOString(),
      };
      db.backups.unshift({ meta, snapshot: snap });
      saveDb(company.id, db);
      return { ok: true, backup: meta, backups: db.backups.map((b) => b.meta) };
    },

    async restoreBackup(fileName: string) {
      const { companyId } = getCtx();
      const { db, company } = loadDb(companyId);
      const found = db.backups.find((b) => b.meta.fileName === fileName);
      if (!found) throw new Error('Nie znaleziono kopii zapasowej.');
      const parsed = JSON.parse(found.snapshot);
      parsed.backups = db.backups;
      saveDb(company.id, parsed);
      return { ok: true };
    },
  };
}
