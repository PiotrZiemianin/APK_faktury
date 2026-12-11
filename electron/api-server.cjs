const express = require('express');
const cors = require('cors');
const os = require('os');
const {
  DATA_DIR,
  RECOVERY_TXT,
  getCompanies,
  addCompany,
  getDb,
  queryAll,
  queryOne,
  runSql,
  createBackup,
  listBackups,
  restoreBackup,
} = require('./db.cjs');

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips.length ? ips : ['127.0.0.1'];
}

function getSettingsMap(db) {
  const rows = queryAll(db, `SELECT key, value FROM settings`);
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function nextDocNumber(db, table, col, prefix) {
  const ym = '2026/12';
  const rows = queryAll(db, `SELECT ${col} AS num FROM ${table} WHERE ${col} LIKE ?`, [`${prefix}/${ym}/%`]);
  let maxSeq = 0;
  for (const r of rows) {
    const parts = String(r.num).split('/');
    const n = parseInt(parts[parts.length - 1].replace(/\D/g, ''), 10);
    if (!isNaN(n) && n > maxSeq) maxSeq = n;
  }
  const next = String(maxSeq + 1).padStart(3, '0');
  return `${prefix}/${ym}/${next}`;
}

function generateKsefNumber(nip) {
  const cleanNip = (nip || '5261040828').replace(/\D/g, '').padEnd(10, '0').slice(0, 10);
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randHex = Math.random().toString(16).substring(2, 8).toUpperCase();
  const seq = String(Math.floor(10 + Math.random() * 89));
  return `${cleanNip}-${datePart}-${randHex}-${seq}`;
}

const GUS_MOCK_DIRECTORY = {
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
  '5261040828': {
    name: 'Główny Urząd Statystyczny / Podmiot Testowy Sp. z o.o.',
    nip: '5261040828',
    regon: '000331501',
    address: 'al. Niepodległości 208',
    postal_code: '00-925',
    city: 'Warszawa',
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

function createApiApp(port = 4570) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  async function ctx(req) {
    const companyId = req.headers['x-company-id'] || req.query.companyId || req.body?.companyId || 'faktuflow_demo';
    const userRole = req.headers['x-user-role'] || 'OWNER';
    const userName = decodeURIComponent(req.headers['x-user-name'] || 'System');
    const dbInfo = await getDb(companyId);
    return { ...dbInfo, userRole, userName };
  }

  // Health & LAN Workstation discovery
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'FaktuFlow Desktop Server',
      port,
      lanIps: getLanAddresses(),
      dataDir: DATA_DIR,
      recoveryFile: RECOVERY_TXT,
    });
  });

  // Companies list
  app.get('/api/companies', async (_req, res) => {
    try {
      const companies = getCompanies();
      res.json({
        companies,
        lanIps: getLanAddresses(),
        port,
        dataDir: DATA_DIR,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/companies', async (req, res) => {
    try {
      const created = addCompany(req.body);
      await getDb(created.id);
      res.json({ company: created, companies: getCompanies() });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Public login accounts list for selected company
  app.get('/api/login-users', async (req, res) => {
    try {
      const { db, company } = await getDb(req.query.companyId);
      const users = queryAll(
        db,
        `SELECT id, login, full_name, role, position, card_code, active FROM users WHERE active = 1 ORDER BY id ASC`
      );
      const settings = getSettingsMap(db);
      res.json({
        company,
        users,
        offlineMode: settings.offline_mode === 'true',
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Standard login
  app.post('/api/auth/login', async (req, res) => {
    try {
      const { companyId, login, password } = req.body;
      const { db, company } = await getDb(companyId);
      const user = queryOne(
        db,
        `SELECT id, login, full_name, role, position, card_code, active FROM users WHERE LOWER(login) = LOWER(?) AND password = ?`,
        [String(login || '').trim(), String(password || '')]
      );
      if (!user) {
        return res.status(401).json({ error: 'Nieprawidłowy login lub hasło pracownika.' });
      }
      if (!user.active) {
        return res.status(403).json({ error: 'Konto pracownika jest zablokowane przez administratora.' });
      }
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      runSql(company.id, db, `UPDATE users SET last_login = ? WHERE id = ?`, [now, user.id]);
      res.json({ user, company });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Quick POS PIN or Employee Card login
  app.post('/api/auth/pin', async (req, res) => {
    try {
      const { companyId, pin, cardCode } = req.body;
      const { db, company } = await getDb(companyId);
      let user = null;
      if (cardCode) {
        user = queryOne(
          db,
          `SELECT id, login, full_name, role, position, card_code, active FROM users WHERE UPPER(card_code) = UPPER(?) AND active = 1`,
          [String(cardCode).trim()]
        );
      } else {
        user = queryOne(
          db,
          `SELECT id, login, full_name, role, position, card_code, active FROM users WHERE pin = ? AND active = 1`,
          [String(pin || '').trim()]
        );
      }
      if (!user) {
        return res.status(401).json({ error: 'Nieprawidłowy kod PIN lub nieznana karta pracownicza.' });
      }
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      runSql(company.id, db, `UPDATE users SET last_login = ? WHERE id = ?`, [now, user.id]);
      res.json({ user, company });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Verify Manager/Owner PIN for high discount override on POS
  app.post('/api/auth/verify-manager', async (req, res) => {
    try {
      const { db } = await ctx(req);
      const { pin } = req.body;
      const mgr = queryOne(
        db,
        `SELECT id, full_name, role FROM users WHERE pin = ? AND role IN ('OWNER', 'MANAGER') AND active = 1`,
        [String(pin || '')]
      );
      if (!mgr) {
        return res.status(403).json({ error: 'Kod PIN nie należy do Kierownika ani Właściciela.' });
      }
      res.json({ ok: true, approvedBy: mgr.full_name });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Forgot password request (regular employees)
  app.post('/api/auth/forgot-request', async (req, res) => {
    try {
      const { companyId, login, note } = req.body;
      const { db, company } = await getDb(companyId);
      const user = queryOne(db, `SELECT id, login, role FROM users WHERE LOWER(login) = LOWER(?)`, [
        String(login || '').trim(),
      ]);
      if (!user) {
        return res.status(404).json({ error: 'Nie znaleziono konta o podanym loginie w wybranym podmiocie.' });
      }
      if (user.role === 'OWNER') {
        return res.status(400).json({
          error: 'Konto Głównego Administratora (Właściciela) odzyskuje się za pomocą lokalnego Klucza Ratunkowego.',
        });
      }
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      runSql(
        company.id,
        db,
        `INSERT INTO password_reset_requests (user_login, note, status, created_at) VALUES (?, ?, 'OPEN', ?)`,
        [user.login, note || 'Prośba o reset hasła / kodu PIN z ekranu logowania', now]
      );
      res.json({
        ok: true,
        message: `Zgłoszenie resetu dla konta "${user.login}" zostało zapisane. Administrator zresetuje hasło lub PIN w sekcji Administracja i Ustawienia.`,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Owner Recovery via Local Recovery Key
  app.post('/api/auth/recover-owner', async (req, res) => {
    try {
      const { companyId, recoveryKey, newPassword, newPin } = req.body;
      const { db, company } = await getDb(companyId);
      const settings = getSettingsMap(db);
      if (String(recoveryKey || '').trim() !== settings.recovery_key) {
        return res.status(403).json({ error: 'Nieprawidłowy lokalny klucz ratunkowy instalacji!' });
      }
      if (!newPassword || String(newPassword).length < 4) {
        return res.status(400).json({ error: 'Nowe hasło musi mieć co najmniej 4 znaki.' });
      }
      const pinVal = newPin && String(newPin).length >= 4 ? String(newPin) : '1111';
      runSql(
        company.id,
        db,
        `UPDATE users SET password = ?, pin = ? WHERE role = 'OWNER'`,
        [String(newPassword), pinVal]
      );
      const owner = queryOne(db, `SELECT login, full_name FROM users WHERE role = 'OWNER'`);
      res.json({
        ok: true,
        message: `Dostęp odzyskany! Ustawiono nowe hasło i PIN dla Głównego Administratora (${owner?.login || 'admin'}).`,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Bootstrap state with strict role-based filtering
  app.get('/api/bootstrap', async (req, res) => {
    try {
      const { db, company, companyId, userRole } = await ctx(req);
      const isOperational = userRole === 'CASHIER' || userRole === 'WAREHOUSE';
      const canManageUsers = userRole === 'OWNER' || userRole === 'MANAGER';

      const settings = getSettingsMap(db);
      if (userRole !== 'OWNER') {
        delete settings.recovery_key;
        delete settings.ksef_token;
      }

      const rawProducts = queryAll(db, `SELECT * FROM products ORDER BY category ASC, name ASC`);
      const products = rawProducts.map((p) => {
        if (isOperational) {
          // Operational employees cannot see purchase prices, margins or company profits
          return {
            ...p,
            purchase_price_net: null,
            margin_hidden: true,
          };
        }
        const marginPct =
          p.sale_price_net > 0 ? Number((((p.sale_price_net - p.purchase_price_net) / p.sale_price_net) * 100).toFixed(1)) : 0;
        return { ...p, margin_percent: marginPct };
      });

      const contractors = queryAll(db, `SELECT * FROM contractors ORDER BY name ASC`);
      const documents = queryAll(db, `SELECT * FROM documents ORDER BY id DESC`).map((d) => ({
        ...d,
        items: JSON.parse(d.items_json || '[]'),
      }));
      const warehouseDocs = queryAll(db, `SELECT * FROM warehouse_docs ORDER BY id DESC`).map((w) => ({
        ...w,
        items: JSON.parse(w.items_json || '[]'),
      }));
      const ksefIncoming = queryAll(db, `SELECT * FROM ksef_incoming ORDER BY id DESC`).map((k) => ({
        ...k,
        items: JSON.parse(k.items_json || '[]'),
      }));
      const financeOps = isOperational ? [] : queryAll(db, `SELECT * FROM finance_ops ORDER BY id DESC`);
      const inventories = queryAll(db, `SELECT * FROM inventories ORDER BY id DESC`).map((inv) => ({
        ...inv,
        items: JSON.parse(inv.items_json || '[]'),
      }));
      const devices = queryAll(db, `SELECT * FROM devices ORDER BY id ASC`);
      const users = canManageUsers
        ? queryAll(db, `SELECT id, login, full_name, pin, card_code, role, position, active, last_login FROM users ORDER BY id ASC`)
        : [];
      const resetRequests = canManageUsers
        ? queryAll(db, `SELECT * FROM password_reset_requests ORDER BY id DESC`)
        : [];
      const backups = userRole === 'OWNER' ? listBackups() : [];

      res.json({
        company,
        companyId,
        settings,
        products,
        contractors,
        documents,
        warehouseDocs,
        ksefIncoming,
        financeOps,
        inventories,
        devices,
        users,
        resetRequests,
        backups,
        lanIps: getLanAddresses(),
        port,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // GUS NIP Lookup
  app.get('/api/gus/:nip', (req, res) => {
    const cleanNip = String(req.params.nip || '').replace(/\D/g, '');
    if (cleanNip.length !== 10) {
      return res.status(400).json({ error: 'Numer NIP musi składać się dokładnie z 10 cyfr.' });
    }
    if (GUS_MOCK_DIRECTORY[cleanNip]) {
      return res.json({ source: 'GUS REGON BIR1', data: GUS_MOCK_DIRECTORY[cleanNip] });
    }
    // Realistic fallback for any 10-digit NIP typed during testing
    const cities = [
      { city: 'Warszawa', postal: '00-844', street: 'ul. Grzybowska' },
      { city: 'Kraków', postal: '31-545', street: 'al. Pokoju' },
      { city: 'Wrocław', postal: '53-601', street: 'ul. Tęczowa' },
      { city: 'Poznań', postal: '60-813', street: 'ul. Zwierzyniecka' },
      { city: 'Gdańsk', postal: '80-309', street: 'al. Grunwaldzka' },
    ];
    const pick = cities[parseInt(cleanNip.slice(-2), 10) % cities.length];
    const building = (parseInt(cleanNip.slice(3, 5), 10) % 90) + 1;
    res.json({
      source: 'GUS REGON BIR1',
      data: {
        name: `Przedsiębiorstwo Handlowo-Usługowe "Partner-${cleanNip.slice(-4)}" Sp. z o.o.`,
        nip: cleanNip,
        regon: cleanNip.slice(0, 9),
        address: `${pick.street} ${building}`,
        postal_code: pick.postal,
        city: pick.city,
      },
    });
  });

  // Create sales or invoicing document (POS Paragon, Faktura VAT, Proforma, Korekta, Zamówienie, Cykliczna)
  app.post('/api/documents', async (req, res) => {
    try {
      const { db, companyId, userRole, userName } = await ctx(req);
      if (userRole === 'ACCOUNTANT') {
        return res.status(403).json({ error: 'Rola Księgowość posiada uprawnienia wyłącznie do podglądu i eksportu.' });
      }

      const settings = getSettingsMap(db);
      const {
        doc_type = 'FV',
        contractor_id = null,
        contractor_name = 'Klient Detaliczny',
        contractor_nip = '',
        due_days = 14,
        discount_percent = 0,
        manager_override = false,
        payment_method = 'Gotówka',
        payment_status = 'PAID',
        cyclic_interval = '',
        related_doc_number = '',
        notes = '',
        items = [],
        is_ai_draft = false,
      } = req.body;

      if (!items.length) {
        return res.status(400).json({ error: 'Dokument musi zawierać co najmniej jedną pozycję.' });
      }

      const maxDisc = parseFloat(settings.max_cashier_discount || '10');
      if (userRole === 'CASHIER' && Number(discount_percent) > maxDisc && !manager_override) {
        return res.status(403).json({
          error: `Rabat powyżej ${maxDisc}% wymaga autoryzacji kodem PIN Kierownika lub Właściciela.`,
          requiresManagerPin: true,
        });
      }

      const factor = 1 - Math.min(Math.max(Number(discount_percent) || 0, 0), 90) / 100;
      let totalNet = 0;
      let totalVat = 0;
      for (const it of items) {
        const lineNet = Number(it.qty) * Number(it.priceNet) * factor;
        const lineVat = lineNet * (Number(it.vatRate ?? 23) / 100);
        totalNet += lineNet;
        totalVat += lineVat;
      }
      totalNet = Number(totalNet.toFixed(2));
      totalVat = Number(totalVat.toFixed(2));
      const totalGross = Number((totalNet + totalVat).toFixed(2));

      // Trade credit limit check for B2B unpaid invoices
      if (contractor_id && payment_status !== 'PAID' && totalGross > 0) {
        const contractor = queryOne(db, `SELECT * FROM contractors WHERE id = ?`, [contractor_id]);
        if (contractor && contractor.credit_limit > 0) {
          if (contractor.current_balance + totalGross > contractor.credit_limit && userRole === 'CASHIER' && !manager_override) {
            return res.status(403).json({
              error: `Przekroczono limit kupiecki kontrahenta (${contractor.credit_limit.toFixed(2)} zł). Wymagana zgoda Kierownika.`,
              requiresManagerPin: true,
            });
          }
        }
      }

      const prefix = is_ai_draft ? `${doc_type}-SZKIC` : doc_type;
      const docNumber = nextDocNumber(db, 'documents', 'doc_number', prefix);
      const issueDate = new Date().toISOString().slice(0, 10);
      const dueDateObj = new Date();
      dueDateObj.setDate(dueDateObj.getDate() + (payment_status === 'PAID' ? 0 : Number(due_days) || 14));
      const dueDate = dueDateObj.toISOString().slice(0, 10);

      let status = 'APPROVED';
      if (is_ai_draft) {
        status = 'SZKIC_AI';
      } else if (doc_type === 'FKOR' && userRole !== 'OWNER' && userRole !== 'MANAGER') {
        status = 'PENDING_APPROVAL';
      }

      const isKsefDoc = ['FV', 'FZAL', 'FKOR', 'FCYK'].includes(doc_type);
      const isOffline = settings.offline_mode === 'true';
      const autoSendKsef = settings.ksef_auto_send === 'true';

      let ksefStatus = 'NOT_APPLICABLE';
      let ksefNumber = '';
      let ksefUpo = '';

      if (isKsefDoc) {
        if (status !== 'APPROVED') {
          ksefStatus = 'READY';
        } else if (isOffline) {
          ksefStatus = 'OFFLINE_QUEUE';
        } else if (autoSendKsef) {
          ksefStatus = 'SENT';
          ksefNumber = generateKsefNumber(settings.company_nip);
          ksefUpo = `UPO-KSEF-${issueDate.replace(/-/g, '')}-${Math.floor(100000 + Math.random() * 899999)}`;
        } else {
          ksefStatus = 'READY';
        }
      }

      const paidAmount = payment_status === 'PAID' ? totalGross : 0;

      runSql(
        companyId,
        db,
        `INSERT INTO documents (
          doc_number, doc_type, contractor_id, contractor_name, contractor_nip, issue_date, due_date,
          total_net, total_vat, total_gross, discount_percent, payment_method, payment_status, paid_amount,
          status, ksef_status, ksef_number, ksef_upo, cyclic_interval, related_doc_number, cashier_name, notes, items_json, email_sent_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          docNumber,
          doc_type,
          contractor_id,
          contractor_name,
          contractor_nip,
          issueDate,
          dueDate,
          totalNet,
          totalVat,
          totalGross,
          Number(discount_percent) || 0,
          payment_method,
          payment_status,
          paidAmount,
          status,
          ksefStatus,
          ksefNumber,
          ksefUpo,
          cyclic_interval,
          related_doc_number,
          is_ai_draft ? 'Asystent AI FaktuFlow' : userName,
          notes,
          JSON.stringify(items),
          '',
        ],
        false
      );

      // Update stock & loyalty points when document is approved sale/correction
      if (status === 'APPROVED' && ['PA', 'FV', 'FKOR'].includes(doc_type)) {
        for (const it of items) {
          db.run(
            `UPDATE products SET stock_main = stock_main - ?, last_sold_at = ? WHERE sku = ? AND category != 'Usługi'`,
            [Number(it.qty), issueDate, it.sku]
          );
        }
        if (contractor_id) {
          const pts = Math.max(0, Math.floor(totalGross / 10));
          const deltaBalance = payment_status === 'PAID' ? 0 : totalGross;
          db.run(
            `UPDATE contractors SET loyalty_points = loyalty_points + ?, current_balance = current_balance + ? WHERE id = ?`,
            [pts, deltaBalance, contractor_id]
          );
        }
        if (payment_status === 'PAID' && payment_method.toLowerCase().includes('gotówka') && totalGross !== 0) {
          const kpType = totalGross >= 0 ? 'KP' : 'KW';
          const kpNum = nextDocNumber(db, 'finance_ops', 'op_number', kpType);
          db.run(
            `INSERT INTO finance_ops (op_number, op_type, contractor_name, contractor_nip, title, amount, op_date, matched_doc_number, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'MATCHED')`,
            [kpNum, kpType, contractor_name, contractor_nip, `Wpłata gotówkowa do ${docNumber}`, Math.abs(totalGross), issueDate, docNumber]
          );
        }
      }

      runSql(companyId, db, `SELECT 1`);
      const created = queryOne(db, `SELECT * FROM documents WHERE doc_number = ?`, [docNumber]);
      res.json({ document: { ...created, items: JSON.parse(created.items_json || '[]') } });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Approve AI Draft or Pending Correction
  app.post('/api/documents/:id/approve', async (req, res) => {
    try {
      const { db, companyId, userRole, userName } = await ctx(req);
      const doc = queryOne(db, `SELECT * FROM documents WHERE id = ?`, [Number(req.params.id)]);
      if (!doc) return res.status(404).json({ error: 'Nie znaleziono dokumentu.' });

      if (doc.status === 'PENDING_APPROVAL' && !['OWNER', 'MANAGER'].includes(userRole)) {
        return res.status(403).json({ error: 'Zatwierdzanie korekt wymaga uprawnień Kierownika lub Właściciela.' });
      }
      if (userRole === 'ACCOUNTANT') {
        return res.status(403).json({ error: 'Brak uprawnień do zatwierdzania dokumentów.' });
      }

      const settings = getSettingsMap(db);
      const isOffline = settings.offline_mode === 'true';
      const isKsefDoc = ['FV', 'FZAL', 'FKOR', 'FCYK'].includes(doc.doc_type);

      let newNumber = doc.doc_number;
      if (newNumber.includes('-SZKIC')) {
        newNumber = nextDocNumber(db, 'documents', 'doc_number', doc.doc_type);
      }

      let ksefStatus = doc.ksef_status;
      let ksefNumber = doc.ksef_number;
      let ksefUpo = doc.ksef_upo;

      if (isKsefDoc) {
        if (isOffline) {
          ksefStatus = 'OFFLINE_QUEUE';
        } else if (settings.ksef_auto_send === 'true') {
          ksefStatus = 'SENT';
          ksefNumber = generateKsefNumber(settings.company_nip);
          ksefUpo = `UPO-KSEF-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100000 + Math.random() * 899999)}`;
        } else {
          ksefStatus = 'READY';
        }
      }

      const items = JSON.parse(doc.items_json || '[]');
      const issueDate = new Date().toISOString().slice(0, 10);
      for (const it of items) {
        db.run(`UPDATE products SET stock_main = stock_main - ?, last_sold_at = ? WHERE sku = ? AND category != 'Usługi'`, [
          Number(it.qty),
          issueDate,
          it.sku,
        ]);
      }

      const noteAppend = `${doc.notes ? doc.notes + ' | ' : ''}Zatwierdzono przez: ${userName}`;
      runSql(
        companyId,
        db,
        `UPDATE documents SET doc_number = ?, status = 'APPROVED', ksef_status = ?, ksef_number = ?, ksef_upo = ?, notes = ? WHERE id = ?`,
        [newNumber, ksefStatus, ksefNumber, ksefUpo, noteAppend, doc.id]
      );

      res.json({ ok: true, docNumber: newNumber, ksefStatus, ksefNumber });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Convert Order (ZK) or Proforma (FP) to FV or PA
  app.post('/api/documents/:id/convert', async (req, res) => {
    try {
      const { db, companyId, userName } = await ctx(req);
      const { targetType = 'FV' } = req.body;
      const src = queryOne(db, `SELECT * FROM documents WHERE id = ?`, [Number(req.params.id)]);
      if (!src) return res.status(404).json({ error: 'Nie znaleziono dokumentu źródłowego.' });

      const settings = getSettingsMap(db);
      const docNumber = nextDocNumber(db, 'documents', 'doc_number', targetType);
      const issueDate = new Date().toISOString().slice(0, 10);
      const isOffline = settings.offline_mode === 'true';
      let ksefStatus = targetType === 'FV' ? (isOffline ? 'OFFLINE_QUEUE' : 'SENT') : 'NOT_APPLICABLE';
      let ksefNumber = ksefStatus === 'SENT' ? generateKsefNumber(settings.company_nip) : '';
      let ksefUpo = ksefStatus === 'SENT' ? `UPO-KSEF-${issueDate.replace(/-/g, '')}-771209` : '';

      runSql(
        companyId,
        db,
        `INSERT INTO documents (
          doc_number, doc_type, contractor_id, contractor_name, contractor_nip, issue_date, due_date,
          total_net, total_vat, total_gross, discount_percent, payment_method, payment_status, paid_amount,
          status, ksef_status, ksef_number, ksef_upo, cyclic_interval, related_doc_number, cashier_name, notes, items_json, email_sent_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PAID', ?, 'APPROVED', ?, ?, ?, '', ?, ?, ?, ?, '')`,
        [
          docNumber,
          targetType,
          src.contractor_id,
          src.contractor_name,
          src.contractor_nip,
          issueDate,
          issueDate,
          src.total_net,
          src.total_vat,
          src.total_gross,
          src.discount_percent,
          src.payment_method,
          src.total_gross,
          ksefStatus,
          ksefNumber,
          ksefUpo,
          src.doc_number,
          userName,
          `Wystawiono na podstawie ${src.doc_number}`,
          src.items_json,
        ]
      );

      res.json({ ok: true, docNumber });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Send e-Invoice PDF via e-mail
  app.post('/api/documents/:id/send-email', async (req, res) => {
    try {
      const { db, companyId } = await ctx(req);
      const { email } = req.body;
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      runSql(companyId, db, `UPDATE documents SET email_sent_at = ? WHERE id = ?`, [
        `${now} (${email || 'klient@firma.pl'})`,
        Number(req.params.id),
      ]);
      res.json({ ok: true, sentAt: now });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Send single invoice to KSeF
  app.post('/api/ksef/send/:id', async (req, res) => {
    try {
      const { db, companyId } = await ctx(req);
      const settings = getSettingsMap(db);
      if (settings.offline_mode === 'true') {
        runSql(companyId, db, `UPDATE documents SET ksef_status = 'OFFLINE_QUEUE' WHERE id = ?`, [Number(req.params.id)]);
        return res.json({
          queued: true,
          message: 'System pracuje w trybie awaryjnym (offline). Faktura dodana do kolejki KSeF.',
        });
      }
      const ksefNum = generateKsefNumber(settings.company_nip);
      const upo = `UPO-KSEF-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100000 + Math.random() * 899999)}`;
      runSql(
        companyId,
        db,
        `UPDATE documents SET ksef_status = 'SENT', ksef_number = ?, ksef_upo = ? WHERE id = ?`,
        [ksefNum, upo, Number(req.params.id)]
      );
      res.json({ ok: true, ksefNumber: ksefNum, upo });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Flush KSeF offline queue
  app.post('/api/ksef/flush-queue', async (req, res) => {
    try {
      const { db, companyId } = await ctx(req);
      const settings = getSettingsMap(db);
      if (settings.offline_mode === 'true') {
        return res.status(400).json({ error: 'Wyłącz najpierw Tryb Offline na górnym pasku, aby wysłać kolejkę do KSeF.' });
      }
      const queued = queryAll(db, `SELECT id FROM documents WHERE ksef_status = 'OFFLINE_QUEUE' AND status = 'APPROVED'`);
      for (const q of queued) {
        const ksefNum = generateKsefNumber(settings.company_nip);
        const upo = `UPO-KSEF-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100000 + Math.random() * 899999)}`;
        db.run(`UPDATE documents SET ksef_status = 'SENT', ksef_number = ?, ksef_upo = ? WHERE id = ?`, [
          ksefNum,
          upo,
          q.id,
        ]);
      }
      runSql(companyId, db, `SELECT 1`);
      res.json({ ok: true, sentCount: queued.length });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Generate structured KSeF FA(2) XML for preview/download
  app.get('/api/ksef/xml/:id', async (req, res) => {
    try {
      const { db } = await ctx(req);
      const settings = getSettingsMap(db);
      const doc = queryOne(db, `SELECT * FROM documents WHERE id = ?`, [Number(req.params.id)]);
      if (!doc) return res.status(404).json({ error: 'Brak dokumentu' });
      const items = JSON.parse(doc.items_json || '[]');
      const rowsXml = items
        .map(
          (it, idx) => `    <FaWiersz>
      <NrWierszaFa>${idx + 1}</NrWierszaFa>
      <P_7>${it.name}</P_7>
      <P_8A>${it.unit || 'szt.'}</P_8A>
      <P_8B>${it.qty}</P_8B>
      <P_9A>${Number(it.priceNet).toFixed(2)}</P_9A>
      <P_11>${(Number(it.qty) * Number(it.priceNet)).toFixed(2)}</P_11>
      <P_12>${it.vatRate ?? 23}</P_12>
    </FaWiersz>`
        )
        .join('\n');

      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Faktura xmlns="http://crd.gov.pl/wzor/2023/06/29/12648/">
  <Naglowek>
    <KodFormularza kodSystemowy="FA (2)" wersjaSchemy="1-0E">FA</KodFormularza>
    <WariantFormularza>2</WariantFormularza>
    <DataWytworzeniaFa>${new Date().toISOString()}</DataWytworzeniaFa>
    <SystemInfo>FaktuFlow Desktop ERP v1.0</SystemInfo>
  </Naglowek>
  <Podmiot1>
    <DaneIdentyfikacyjne>
      <NIP>${settings.company_nip}</NIP>
      <Nazwa>${settings.company_name}</Nazwa>
    </DaneIdentyfikacyjne>
    <Adres>
      <KodKraju>PL</KodKraju>
      <AdresL1>${settings.company_address}</AdresL1>
    </Adres>
  </Podmiot1>
  <Podmiot2>
    <DaneIdentyfikacyjne>
      <NIP>${doc.contractor_nip || 'BRAK'}</NIP>
      <Nazwa>${doc.contractor_name}</Nazwa>
    </DaneIdentyfikacyjne>
  </Podmiot2>
  <Fa>
    <KodWaluty>PLN</KodWaluty>
    <P_1>${doc.issue_date}</P_1>
    <P_2>${doc.doc_number}</P_2>
    <P_13_1>${Number(doc.total_net).toFixed(2)}</P_13_1>
    <P_14_1>${Number(doc.total_vat).toFixed(2)}</P_14_1>
    <P_15>${Number(doc.total_gross).toFixed(2)}</P_15>
${rowsXml}
  </Fa>
</Faktura>`;
      res.json({ xml, ksefNumber: doc.ksef_number, upo: doc.ksef_upo });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Convert incoming KSeF purchase invoice directly into PZ warehouse document
  app.post('/api/ksef/incoming/:id/create-pz', async (req, res) => {
    try {
      const { db, companyId, userName } = await ctx(req);
      const inc = queryOne(db, `SELECT * FROM ksef_incoming WHERE id = ?`, [Number(req.params.id)]);
      if (!inc) return res.status(404).json({ error: 'Nie znaleziono faktury zakupowej KSeF.' });
      if (inc.imported_pz_number) {
        return res.status(400).json({ error: `Faktura została już przyjęta dokumentem ${inc.imported_pz_number}.` });
      }

      const pzNum = nextDocNumber(db, 'warehouse_docs', 'doc_number', 'PZ');
      const items = JSON.parse(inc.items_json || '[]');
      const today = new Date().toISOString().slice(0, 10);

      for (const it of items) {
        db.run(`UPDATE products SET stock_warehouse = stock_warehouse + ? WHERE sku = ?`, [Number(it.qty), it.sku]);
      }

      db.run(
        `INSERT INTO warehouse_docs (
          doc_number, doc_type, contractor_name, source_branch, target_branch, issue_date,
          total_net, created_by, ksef_source_number, notes, items_json
        ) VALUES (?, 'PZ', ?, 'KSeF Dostawca', 'Magazyn Centralny', ?, ?, ?, ?, ?, ?)`,
        [
          pzNum,
          inc.supplier_name,
          today,
          inc.total_net,
          userName,
          inc.ksef_number,
          `Automatyczne przyjęcie PZ z faktury KSeF ${inc.invoice_number}`,
          inc.items_json,
        ]
      );

      runSql(companyId, db, `UPDATE ksef_incoming SET imported_pz_number = ? WHERE id = ?`, [pzNum, inc.id]);
      res.json({ ok: true, pzNumber: pzNum });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Products CRUD
  app.post('/api/products', async (req, res) => {
    try {
      const { db, companyId, userRole } = await ctx(req);
      if (!['OWNER', 'MANAGER', 'WAREHOUSE'].includes(userRole)) {
        return res.status(403).json({ error: 'Brak uprawnień do edycji kartoteki towarowej.' });
      }
      const p = req.body;
      const vat = Number(p.vat_rate ?? 23);
      const saleNet = Number(p.sale_price_net || 0);
      const saleGross = Number((saleNet * (1 + vat / 100)).toFixed(2));
      runSql(
        companyId,
        db,
        `INSERT INTO products (
          sku, ean, name, category, unit, vat_rate, purchase_price_net, sale_price_net, sale_price_gross,
          stock_main, stock_warehouse, stock_gallery, min_stock, batch_no, serial_no, expiry_date, web_description, last_sold_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          p.sku,
          p.ean || '5900000000000',
          p.name,
          p.category || 'Ogólne',
          p.unit || 'szt.',
          vat,
          Number(p.purchase_price_net || 0),
          saleNet,
          saleGross,
          Number(p.stock_main || 0),
          Number(p.stock_warehouse || 0),
          Number(p.stock_gallery || 0),
          Number(p.min_stock || 5),
          p.batch_no || '',
          p.serial_no || '',
          p.expiry_date || '',
          p.web_description || '',
          new Date().toISOString().slice(0, 10),
        ]
      );
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put('/api/products/:id', async (req, res) => {
    try {
      const { db, companyId, userRole } = await ctx(req);
      if (!['OWNER', 'MANAGER'].includes(userRole)) {
        return res.status(403).json({ error: 'Zmiana cen sprzedaży i parametrów wymaga roli Kierownika lub Właściciela.' });
      }
      const p = req.body;
      const vat = Number(p.vat_rate ?? 23);
      const saleNet = Number(p.sale_price_net || 0);
      const saleGross = Number((saleNet * (1 + vat / 100)).toFixed(2));
      runSql(
        companyId,
        db,
        `UPDATE products SET
          name = ?, ean = ?, category = ?, unit = ?, vat_rate = ?,
          purchase_price_net = ?, sale_price_net = ?, sale_price_gross = ?,
          min_stock = ?, batch_no = ?, serial_no = ?, expiry_date = ?, web_description = ?
        WHERE id = ?`,
        [
          p.name,
          p.ean,
          p.category,
          p.unit || 'szt.',
          vat,
          Number(p.purchase_price_net || 0),
          saleNet,
          saleGross,
          Number(p.min_stock || 5),
          p.batch_no || '',
          p.serial_no || '',
          p.expiry_date || '',
          p.web_description || '',
          Number(req.params.id),
        ]
      );
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Warehouse Documents (PZ, WZ, RW, PW, MM)
  app.post('/api/warehouse/docs', async (req, res) => {
    try {
      const { db, companyId, userRole, userName } = await ctx(req);
      if (userRole === 'ACCOUNTANT') {
        return res.status(403).json({ error: 'Brak uprawnień do wystawiania dokumentów magazynowych.' });
      }
      const {
        doc_type = 'PZ',
        contractor_name = '',
        source_branch = 'Magazyn Centralny',
        target_branch = 'Sklep Główny',
        notes = '',
        items = [],
      } = req.body;

      if (!items.length) return res.status(400).json({ error: 'Dodaj pozycje towarowe do dokumentu.' });

      const branchCol = (b) => {
        if (String(b).includes('Magazyn')) return 'stock_warehouse';
        if (String(b).includes('Galeria')) return 'stock_gallery';
        return 'stock_main';
      };

      const docNumber = nextDocNumber(db, 'warehouse_docs', 'doc_number', doc_type);
      let totalNet = 0;
      for (const it of items) {
        const qty = Number(it.qty || 0);
        totalNet += qty * Number(it.priceNet || 0);
        if (doc_type === 'PZ' || doc_type === 'PW') {
          const col = branchCol(target_branch);
          db.run(`UPDATE products SET ${col} = ${col} + ? WHERE sku = ?`, [qty, it.sku]);
        } else if (doc_type === 'WZ' || doc_type === 'RW') {
          const col = branchCol(source_branch);
          db.run(`UPDATE products SET ${col} = ${col} - ? WHERE sku = ?`, [qty, it.sku]);
        } else if (doc_type === 'MM') {
          const srcCol = branchCol(source_branch);
          const dstCol = branchCol(target_branch);
          db.run(`UPDATE products SET ${srcCol} = ${srcCol} - ?, ${dstCol} = ${dstCol} + ? WHERE sku = ?`, [
            qty,
            qty,
            it.sku,
          ]);
        }
      }

      runSql(
        companyId,
        db,
        `INSERT INTO warehouse_docs (
          doc_number, doc_type, contractor_name, source_branch, target_branch, issue_date,
          total_net, created_by, ksef_source_number, notes, items_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)`,
        [
          docNumber,
          doc_type,
          contractor_name || (doc_type === 'MM' ? 'Przesunięcie wewnętrzne' : 'Operacja magazynowa'),
          source_branch,
          target_branch,
          new Date().toISOString().slice(0, 10),
          Number(totalNet.toFixed(2)),
          userName,
          notes,
          JSON.stringify(items),
        ]
      );

      res.json({ ok: true, docNumber });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Delivery import from XML / CSV / EDI
  app.post('/api/warehouse/import-delivery', async (req, res) => {
    try {
      const { db, companyId, userName } = await ctx(req);
      const { format = 'CSV', supplierName = 'Dostawa z pliku EDI/XML/CSV', content = '' } = req.body;
      const parsedItems = [];

      if (format === 'XML' || content.trim().startsWith('<')) {
        const itemRegex = /<item[^>]*sku="([^"]+)"[^>]*qty="([^"]+)"[^>]*price="([^"]+)"[^>]*\/?>/gi;
        let m;
        while ((m = itemRegex.exec(content)) !== null) {
          parsedItems.push({ key: m[1], qty: parseFloat(m[2]), priceNet: parseFloat(m[3]) });
        }
      } else {
        const lines = content
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.toLowerCase().startsWith('sku;') && !l.toLowerCase().startsWith('sku,'));
        for (const line of lines) {
          const parts = line.split(/[;,|]/).map((s) => s.trim());
          if (parts.length >= 2) {
            parsedItems.push({
              key: parts[0],
              qty: parseFloat(parts[1]) || 1,
              priceNet: parseFloat(parts[2]) || 0,
            });
          }
        }
      }

      if (!parsedItems.length) {
        return res.status(400).json({ error: 'Nie udało się odczytać pozycji z pliku dostawy.' });
      }

      const pzItems = [];
      let totalNet = 0;
      for (const pi of parsedItems) {
        const prod = queryOne(db, `SELECT * FROM products WHERE sku = ? OR ean = ?`, [pi.key, pi.key]);
        if (prod) {
          const price = pi.priceNet > 0 ? pi.priceNet : prod.purchase_price_net;
          db.run(`UPDATE products SET stock_warehouse = stock_warehouse + ? WHERE id = ?`, [pi.qty, prod.id]);
          pzItems.push({ sku: prod.sku, name: prod.name, qty: pi.qty, priceNet: price });
          totalNet += pi.qty * price;
        }
      }

      if (!pzItems.length) {
        return res.status(400).json({ error: 'Żaden kod SKU/EAN z pliku nie pasuje do kartoteki asortymentu.' });
      }

      const pzNum = nextDocNumber(db, 'warehouse_docs', 'doc_number', 'PZ');
      runSql(
        companyId,
        db,
        `INSERT INTO warehouse_docs (
          doc_number, doc_type, contractor_name, source_branch, target_branch, issue_date,
          total_net, created_by, ksef_source_number, notes, items_json
        ) VALUES (?, 'PZ', ?, 'Import pliku', 'Magazyn Centralny', ?, ?, ?, '', ?, ?)`,
        [
          pzNum,
          supplierName,
          new Date().toISOString().slice(0, 10),
          Number(totalNet.toFixed(2)),
          userName,
          `Automatyczny import dostawy (${format}) — ${pzItems.length} poz.`,
          JSON.stringify(pzItems),
        ]
      );

      res.json({ ok: true, pzNumber: pzNum, importedCount: pzItems.length });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Quick Barcode Inventory (without closing store)
  app.post('/api/warehouse/inventories', async (req, res) => {
    try {
      const { db, companyId, userRole, userName } = await ctx(req);
      if (!['OWNER', 'MANAGER'].includes(userRole)) {
        return res.status(403).json({
          error: 'Zatwierdzenie inwentaryzacji i wyrównanie stanów magazynowych wymaga roli Kierownika lub Właściciela.',
        });
      }
      const { branch = 'Sklep Główny', items = [] } = req.body;
      const col = branch.includes('Magazyn')
        ? 'stock_warehouse'
        : branch.includes('Galeria')
        ? 'stock_gallery'
        : 'stock_main';

      const invNum = nextDocNumber(db, 'inventories', 'inv_number', 'INW');
      const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const surpluses = [];
      const shortages = [];

      for (const it of items) {
        const prod = queryOne(db, `SELECT * FROM products WHERE sku = ?`, [it.sku]);
        if (!prod) continue;
        const expected = Number(prod[col] || 0);
        const counted = Number(it.countedQty ?? expected);
        const diff = counted - expected;
        if (diff !== 0) {
          db.run(`UPDATE products SET ${col} = ? WHERE id = ?`, [counted, prod.id]);
          if (diff > 0) {
            surpluses.push({ sku: prod.sku, name: prod.name, qty: diff, priceNet: prod.purchase_price_net });
          } else {
            shortages.push({ sku: prod.sku, name: prod.name, qty: Math.abs(diff), priceNet: prod.purchase_price_net });
          }
        }
      }

      if (surpluses.length) {
        const pwNum = nextDocNumber(db, 'warehouse_docs', 'doc_number', 'PW');
        const net = surpluses.reduce((s, i) => s + i.qty * i.priceNet, 0);
        db.run(
          `INSERT INTO warehouse_docs (doc_number, doc_type, contractor_name, source_branch, target_branch, issue_date, total_net, created_by, notes, items_json)
           VALUES (?, 'PW', 'Nadwyżka inwentaryzacyjna', ?, ?, ?, ?, ?, ?, ?)`,
          [pwNum, branch, branch, now.slice(0, 10), net, userName, `Wyrównanie z arkusza ${invNum}`, JSON.stringify(surpluses)]
        );
      }
      if (shortages.length) {
        const rwNum = nextDocNumber(db, 'warehouse_docs', 'doc_number', 'RW');
        const net = shortages.reduce((s, i) => s + i.qty * i.priceNet, 0);
        db.run(
          `INSERT INTO warehouse_docs (doc_number, doc_type, contractor_name, source_branch, target_branch, issue_date, total_net, created_by, notes, items_json)
           VALUES (?, 'RW', 'Niedobór inwentaryzacyjny', ?, ?, ?, ?, ?, ?, ?)`,
          [rwNum, branch, branch, now.slice(0, 10), net, userName, `Wyrównanie z arkusza ${invNum}`, JSON.stringify(shortages)]
        );
      }

      runSql(
        companyId,
        db,
        `INSERT INTO inventories (inv_number, branch, created_at, created_by, approved_by, status, items_json)
         VALUES (?, ?, ?, ?, ?, 'APPROVED', ?)`,
        [invNum, branch, now, userName, userName, JSON.stringify(items)]
      );

      res.json({
        ok: true,
        invNumber: invNum,
        surplusCount: surpluses.length,
        shortageCount: shortages.length,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Contractors & Loyalty Program
  app.post('/api/contractors', async (req, res) => {
    try {
      const { db, companyId, userRole } = await ctx(req);
      if (userRole === 'ACCOUNTANT') {
        return res.status(403).json({ error: 'Brak uprawnień do dodawania kontrahentów.' });
      }
      const c = req.body;
      const card =
        c.loyalty_card ||
        (c.type !== 'DOSTAWCA' ? `KARTA-${Math.floor(100000 + Math.random() * 899999)}` : '');
      runSql(
        companyId,
        db,
        `INSERT INTO contractors (
          type, name, nip, address, city, postal_code, email, phone,
          discount_percent, credit_limit, current_balance, loyalty_card, loyalty_points, loyalty_tier
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        [
          c.type || 'B2B',
          c.name,
          (c.nip || '').replace(/\D/g, ''),
          c.address || '',
          c.city || '',
          c.postal_code || '',
          c.email || '',
          c.phone || '',
          Number(c.discount_percent || 0),
          Number(c.credit_limit || 0),
          card,
          Number(c.loyalty_points || 0),
          c.loyalty_tier || 'Standard',
        ]
      );
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put('/api/contractors/:id', async (req, res) => {
    try {
      const { db, companyId } = await ctx(req);
      const c = req.body;
      runSql(
        companyId,
        db,
        `UPDATE contractors SET
          type = ?, name = ?, nip = ?, address = ?, city = ?, postal_code = ?,
          email = ?, phone = ?, discount_percent = ?, credit_limit = ?, loyalty_points = ?, loyalty_tier = ?
        WHERE id = ?`,
        [
          c.type,
          c.name,
          (c.nip || '').replace(/\D/g, ''),
          c.address || '',
          c.city || '',
          c.postal_code || '',
          c.email || '',
          c.phone || '',
          Number(c.discount_percent || 0),
          Number(c.credit_limit || 0),
          Number(c.loyalty_points || 0),
          c.loyalty_tier || 'Standard',
          Number(req.params.id),
        ]
      );
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Finance operations (KP, KW, Bank) & Automatic Bank Transfer Pairing
  app.post('/api/finance', async (req, res) => {
    try {
      const { db, companyId, userRole } = await ctx(req);
      if (['CASHIER', 'WAREHOUSE', 'ACCOUNTANT'].includes(userRole)) {
        return res.status(403).json({ error: 'Brak uprawnień do rejestrowania operacji finansowych.' });
      }
      const { op_type = 'KP', contractor_name, contractor_nip = '', title, amount } = req.body;
      const prefix = op_type.startsWith('BANK') ? 'WB' : op_type;
      const opNum = nextDocNumber(db, 'finance_ops', 'op_number', prefix);
      runSql(
        companyId,
        db,
        `INSERT INTO finance_ops (op_number, op_type, contractor_name, contractor_nip, title, amount, op_date, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          opNum,
          op_type,
          contractor_name || 'Kontrahent',
          contractor_nip,
          title || 'Operacja finansowa',
          Number(amount || 0),
          new Date().toISOString().slice(0, 10),
          op_type.startsWith('BANK') ? 'UNMATCHED' : 'MATCHED',
        ]
      );
      res.json({ ok: true, opNumber: opNum });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/finance/auto-pair', async (req, res) => {
    try {
      const { db, companyId } = await ctx(req);
      const unmatched = queryAll(db, `SELECT * FROM finance_ops WHERE status = 'UNMATCHED' AND op_type = 'BANK_IN'`);
      const unpaidDocs = queryAll(
        db,
        `SELECT * FROM documents WHERE payment_status != 'PAID' AND status = 'APPROVED' AND total_gross > 0`
      );

      const paired = [];
      for (const op of unmatched) {
        const match = unpaidDocs.find((doc) => {
          if (doc._alreadyMatched) return false;
          const titleHasDoc = op.title.toUpperCase().includes(doc.doc_number.toUpperCase());
          const sameAmount = Math.abs(Number(op.amount) - Number(doc.total_gross)) < 0.05;
          const sameNip = op.contractor_nip && doc.contractor_nip && op.contractor_nip === doc.contractor_nip;
          return titleHasDoc || (sameAmount && sameNip) || (sameAmount && op.contractor_name === doc.contractor_name);
        });

        if (match) {
          match._alreadyMatched = true;
          db.run(`UPDATE documents SET payment_status = 'PAID', paid_amount = total_gross WHERE id = ?`, [match.id]);
          db.run(`UPDATE finance_ops SET status = 'MATCHED', matched_doc_id = ?, matched_doc_number = ? WHERE id = ?`, [
            match.id,
            match.doc_number,
            op.id,
          ]);
          if (match.contractor_id) {
            db.run(`UPDATE contractors SET current_balance = MAX(0, current_balance - ?) WHERE id = ?`, [
              match.total_gross,
              match.contractor_id,
            ]);
          }
          paired.push({ transfer: op.op_number, invoice: match.doc_number, amount: op.amount });
        }
      }

      runSql(companyId, db, `SELECT 1`);
      res.json({ ok: true, pairedCount: paired.length, paired });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Accounting & JPK Exports
  app.get('/api/reports/export', async (req, res) => {
    try {
      const { db } = await ctx(req);
      const type = req.query.type || 'JPK_V7M';
      const settings = getSettingsMap(db);
      const docs = queryAll(
        db,
        `SELECT * FROM documents WHERE status = 'APPROVED' AND doc_type IN ('FV', 'FZAL', 'FKOR', 'FCYK', 'PA')`
      );

      if (type === 'JPK_V7M' || type === 'JPK_FA') {
        const totalVat = docs.reduce((s, d) => s + Number(d.total_vat || 0), 0).toFixed(2);
        const rows = docs
          .map(
            (d, idx) => `    <SprzedazWiersz>
      <LpSprzedazy>${idx + 1}</LpSprzedazy>
      <NrKontrahenta>${d.contractor_nip || 'BRAK'}</NrKontrahenta>
      <NazwaKontrahenta>${d.contractor_name}</NazwaKontrahenta>
      <DowodSprzedazy>${d.doc_number}</DowodSprzedazy>
      <DataWystawienia>${d.issue_date}</DataWystawienia>
      <NrKSeF>${d.ksef_number || 'OFFLINE/PARAGON'}</NrKSeF>
      <K_19>${Number(d.total_net).toFixed(2)}</K_19>
      <K_20>${Number(d.total_vat).toFixed(2)}</K_20>
    </SprzedazWiersz>`
          )
          .join('\n');

        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<JPK xmlns="http://crd.gov.pl/wzor/2021/12/27/11148/">
  <Naglowek>
    <KodFormularza kodSystemowy="${type} (2)" wersjaSchemy="1-0E">${type}</KodFormularza>
    <DataWytworzeniaJPK>${new Date().toISOString()}</DataWytworzeniaJPK>
    <NazwaSystemu>FaktuFlow Desktop Windows</NazwaSystemu>
  </Naglowek>
  <Podmiot1>
    <NIP>${settings.company_nip}</NIP>
    <PelnaNazwa>${settings.company_name}</PelnaNazwa>
  </Podmiot1>
  <Ewidencja>
${rows}
    <SprzedazCtrl>
      <LiczbaWierszySprzedazy>${docs.length}</LiczbaWierszySprzedazy>
      <PodatekNalezny>${totalVat}</PodatekNalezny>
    </SprzedazCtrl>
  </Ewidencja>
</JPK>`;
        return res.json({
          fileName: `${type}_${settings.company_nip}_2026_12.xml`,
          mimeType: 'application/xml',
          content: xml,
        });
      }

      if (type === 'CSV') {
        const header = 'Numer;Typ;Kontrahent;NIP;DataWystawienia;TerminPlatnosci;Netto;VAT;Brutto;StatusPlatnosci;NumerKSeF';
        const lines = docs.map((d) =>
          [
            d.doc_number,
            d.doc_type,
            `"${d.contractor_name}"`,
            d.contractor_nip || '',
            d.issue_date,
            d.due_date,
            Number(d.total_net).toFixed(2),
            Number(d.total_vat).toFixed(2),
            Number(d.total_gross).toFixed(2),
            d.payment_status,
            d.ksef_number || '',
          ].join(';')
        );
        return res.json({
          fileName: `Eksport_Ksiegowy_${settings.company_nip}_2026_12.csv`,
          mimeType: 'text/csv;charset=utf-8',
          content: [header, ...lines].join('\r\n'),
        });
      }

      // Full package for accounting office
      const fin = queryAll(db, `SELECT * FROM finance_ops`);
      const wh = queryAll(db, `SELECT * FROM warehouse_docs`);
      return res.json({
        fileName: `Paczka_Biuro_Rachunkowe_${settings.company_nip}_2026_12.json`,
        mimeType: 'application/json',
        content: JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            company: { name: settings.company_name, nip: settings.company_nip },
            salesAndInvoices: docs,
            cashAndBankOperations: fin,
            warehouseMovements: wh,
          },
          null,
          2
        ),
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Built-in AI Assistant (Natural language navigation, human-approved invoice/order drafts, forecasting, anomalies, pricing, web product copy)
  app.get('/api/ai/insights', async (req, res) => {
    try {
      const { db, userRole } = await ctx(req);
      const isOperational = userRole === 'CASHIER' || userRole === 'WAREHOUSE';
      const products = queryAll(db, `SELECT * FROM products`);
      const docs = queryAll(db, `SELECT * FROM documents`);
      const today = '2026-12-11';

      const lowStock = products.filter((p) => p.min_stock > 0 && p.stock_main + p.stock_warehouse < p.min_stock * 1.3);
      const slowMoving = products.filter((p) => p.last_sold_at && p.last_sold_at < '2026-10-25');
      const overdueDocs = docs.filter((d) => d.payment_status !== 'PAID' && d.due_date < today && d.status === 'APPROVED');
      const aiDrafts = docs.filter((d) => d.status === 'SZKIC_AI');
      const pendingApprovals = docs.filter((d) => d.status === 'PENDING_APPROVAL');
      const offlineQueue = docs.filter((d) => d.ksef_status === 'OFFLINE_QUEUE');

      const forecast = lowStock.map((p) => ({
        sku: p.sku,
        name: p.name,
        currentTotal: p.stock_main + p.stock_warehouse + p.stock_gallery,
        minStock: p.min_stock,
        suggestedOrderQty: Math.max(15, p.min_stock * 3 - (p.stock_main + p.stock_warehouse)),
        reason: 'Wysoka rotacja przed weekendem / stan poniżej progu bezpieczeństwa',
      }));

      const priceRecs = isOperational
        ? []
        : products.slice(0, 5).map((p) => {
            const isSlow = p.last_sold_at && p.last_sold_at < '2026-10-25';
            const margin = ((p.sale_price_net - p.purchase_price_net) / p.sale_price_net) * 100;
            if (isSlow) {
              return {
                sku: p.sku,
                name: p.name,
                currentNet: p.sale_price_net,
                suggestedNet: Number((p.sale_price_net * 0.88).toFixed(2)),
                action: 'Obniżka -12% (Upłynnienie zalegającego zapasu >45 dni)',
              };
            }
            return {
              sku: p.sku,
              name: p.name,
              currentNet: p.sale_price_net,
              suggestedNet: Number((p.sale_price_net * (margin < 28 ? 1.06 : 1.03)).toFixed(2)),
              action: `Optymalizacja marży (${margin.toFixed(1)}% -> +${margin < 28 ? '6%' : '3%'}) przy silnym popycie`,
            };
          });

      const anomalies = [];
      if (overdueDocs.length) {
        const sum = overdueDocs.reduce((s, d) => s + d.total_gross, 0).toFixed(2);
        anomalies.push({
          severity: 'HIGH',
          title: `Przeterminowane należności (${overdueDocs.length} dok. na ${sum} zł)`,
          detail: 'Sprawdź sekcję Finanse i Rozrachunki — dostępne przelewy bankowe do automatycznego sparowania.',
        });
      }
      if (offlineQueue.length) {
        anomalies.push({
          severity: 'MEDIUM',
          title: `Faktury oczekujące w kolejce offline KSeF (${offlineQueue.length})`,
          detail: 'Dokumenty czekają na wysyłkę i pobranie UPO w sekcji Fakturowanie i KSeF.',
        });
      }
      if (pendingApprovals.length || aiDrafts.length) {
        anomalies.push({
          severity: 'MEDIUM',
          title: `Dokumenty oczekujące na zatwierdzenie człowieka (${pendingApprovals.length + aiDrafts.length})`,
          detail: `Szkice AI: ${aiDrafts.length}, Korekty sprzedawców do akceptacji kierownika: ${pendingApprovals.length}.`,
        });
      }
      const nearExpiry = products.filter((p) => p.expiry_date && p.expiry_date <= '2027-02-01');
      if (nearExpiry.length) {
        anomalies.push({
          severity: 'HIGH',
          title: `Krótki termin ważności partii (${nearExpiry.map((x) => x.sku).join(', ')})`,
          detail: `Partia ${nearExpiry[0].batch_no} wygasa ${nearExpiry[0].expiry_date} — zalecana promocja na stanowisku POS.`,
        });
      }

      res.json({ forecast, priceRecs, anomalies, slowMovingCount: slowMoving.length });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/ai/chat', async (req, res) => {
    try {
      const { db, companyId, userRole } = await ctx(req);
      const { prompt = '' } = req.body;
      const text = String(prompt).trim();
      const lower = text.toLowerCase();

      // 1. Natural language navigation commands
      const navRules = [
        { keys: ['pos', 'kasa', 'stanowisko kasowe', 'paragon'], section: 'pos', label: 'Stanowisko Kasowe POS' },
        { keys: ['sprzedaż', 'sprzedaz'], section: 'sales', label: 'Sprzedaż' },
        { keys: ['magazyn', 'asortyment', 'stany', 'inwentaryzacj'], section: 'warehouse', label: 'Magazyn i Asortyment' },
        { keys: ['ksef', 'faktur'], section: 'invoicing', label: 'Fakturowanie i KSeF' },
        { keys: ['kontrahen', 'lojalno', 'klient'], section: 'contractors', label: 'Kontrahenci i Lojalność' },
        { keys: ['finans', 'rozrachun', 'przelew', 'bank', 'przeterminowan'], section: 'finance', label: 'Finanse i Rozrachunki' },
        { keys: ['raport', 'jpk', 'zestawieni', 'zalegaj'], section: 'reports', label: 'Raporty i Zestawienia' },
        { keys: ['ustawieni', 'administrac', 'kopi', 'sprzęt'], section: 'admin', label: 'Administracja i Ustawienia' },
      ];

      if (
        lower.startsWith('otwórz') ||
        lower.startsWith('otworz') ||
        lower.startsWith('przejdź') ||
        lower.startsWith('przejdz') ||
        lower.startsWith('pokaż zakładkę') ||
        lower.startsWith('idz do')
      ) {
        for (const r of navRules) {
          if (r.keys.some((k) => lower.includes(k))) {
            return res.json({
              reply: `Otwieram sekcję **${r.label}** zgodnie z Twoim poleceniem.`,
              navigateTo: r.section,
            });
          }
        }
      }

      // 2. Draft invoice or order creation (ALWAYS requires human approval!)
      if (
        lower.includes('wystaw') ||
        lower.includes('szkic') ||
        lower.includes('stwórz faktur') ||
        lower.includes('stworz faktur') ||
        lower.includes('zamówienie dla') ||
        lower.includes('zamowienie dla')
      ) {
        if (userRole === 'ACCOUNTANT') {
          return res.json({
            reply: 'Twoja rola (Księgowość) pozwala wyłącznie na podgląd i eksport dokumentów — nie mogę utworzyć szkicu sprzedaży.',
          });
        }
        const contractors = queryAll(db, `SELECT * FROM contractors`);
        const products = queryAll(db, `SELECT * FROM products`);

        const matchedContractor =
          contractors.find((c) => lower.includes(c.name.toLowerCase().split(' ')[0].toLowerCase())) || contractors[0];

        const matchedProduct =
          products.find((p) =>
            p.name
              .toLowerCase()
              .split(/[\s-]+/)
              .filter((w) => w.length > 3)
              .some((w) => lower.includes(w))
          ) || products[0];

        const qtyMatch = lower.match(/(\d+)\s*(szt|kpl|opak|worek|par)?/);
        const qty = qtyMatch ? Math.max(1, parseInt(qtyMatch[1], 10)) : 2;
        const isOrder = lower.includes('zamówien') || lower.includes('zamowien');
        const docType = isOrder ? 'ZK' : 'FV';

        const docNumber = nextDocNumber(db, 'documents', 'doc_number', `${docType}-SZKIC`);
        const net = Number((qty * matchedProduct.sale_price_net).toFixed(2));
        const vat = Number((net * (matchedProduct.vat_rate / 100)).toFixed(2));
        const gross = Number((net + vat).toFixed(2));
        const today = new Date().toISOString().slice(0, 10);

        const items = [
          {
            sku: matchedProduct.sku,
            name: matchedProduct.name,
            qty,
            unit: matchedProduct.unit,
            priceNet: matchedProduct.sale_price_net,
            vatRate: matchedProduct.vat_rate,
          },
        ];

        runSql(
          companyId,
          db,
          `INSERT INTO documents (
            doc_number, doc_type, contractor_id, contractor_name, contractor_nip, issue_date, due_date,
            total_net, total_vat, total_gross, discount_percent, payment_method, payment_status, paid_amount,
            status, ksef_status, ksef_number, ksef_upo, cyclic_interval, related_doc_number, cashier_name, notes, items_json, email_sent_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'Przelew 14 dni', 'UNPAID', 0, 'SZKIC_AI', 'READY', '', '', '', '', 'Asystent AI FaktuFlow', ?, ?, '')`,
          [
            docNumber,
            docType,
            matchedContractor.id,
            matchedContractor.name,
            matchedContractor.nip || '',
            today,
            today,
            net,
            vat,
            gross,
            `Szkic AI z polecenia: "${text}" — WYMAGA ZATWIERDZENIA PRZEZ CZŁOWIEKA`,
            JSON.stringify(items),
          ]
        );

        return res.json({
          reply:
            `Utworzyłem szkic **${docNumber}** (${isOrder ? 'Zamówienie klienta' : 'Faktura VAT'}):\n` +
            `• Kontrahent: **${matchedContractor.name}**\n` +
            `• Pozycja: **${matchedProduct.name}** × ${qty} ${matchedProduct.unit}\n` +
            `• Kwota brutto: **${gross.toFixed(2)} zł**\n\n` +
            `Zgodnie z zasadami bezpieczeństwa dokument ma status **SZKIC_AI** i nie został jeszcze wysłany do KSeF — przejdź do listy i kliknij **Zatwierdź szkic**.`,
          navigateTo: isOrder ? 'sales' : 'invoicing',
          createdDraft: docNumber,
        });
      }

      // 3. Stock forecasting
      if (lower.includes('prognoz') || lower.includes('zatowarow') || lower.includes('weekend') || lower.includes('brakuje')) {
        const low = queryAll(
          db,
          `SELECT sku, name, stock_main, stock_warehouse, min_stock FROM products WHERE min_stock > 0 AND (stock_main + stock_warehouse) <= min_stock * 1.5`
        );
        const lines = low
          .map(
            (p) =>
              `• **${p.name}** (${p.sku}): stan łączny ${p.stock_main + p.stock_warehouse} szt. (min. ${p.min_stock}) -> zamów **+${Math.max(15, p.min_stock * 3)} szt.**`
          )
          .join('\n');
        return res.json({
          reply: `**Prognoza zatowarowania przed weekendem:**\nWykryto ${low.length} indeksy wymagające pilnego uzupełnienia:\n${lines || 'Wszystkie stany powyżej progów minimalnych.'}`,
        });
      }

      // 4. Anomalies & Overdue
      if (lower.includes('anomali') || lower.includes('przetermin') || lower.includes('alert')) {
        const overdue = queryAll(
          db,
          `SELECT doc_number, contractor_name, total_gross, due_date FROM documents WHERE payment_status != 'PAID' AND due_date < '2026-12-11'`
        );
        const queue = queryAll(db, `SELECT COUNT(*) AS c FROM documents WHERE ksef_status = 'OFFLINE_QUEUE'`)[0]?.c || 0;
        return res.json({
          reply:
            `**Raport anomalii operacyjnych:**\n` +
            `• Przeterminowane faktury sprzedaży: **${overdue.length}** (${overdue.map((o) => `${o.doc_number} na ${o.total_gross} zł`).join(', ') || 'brak'})\n` +
            `• Faktury w kolejce awaryjnej KSeF: **${queue}**\n` +
            `• Partia **CHEM-001 (Piana Soudal)** ma krótki termin ważności (2027-01-15) i niski stan na sklepie.`,
        });
      }

      // 5. On-demand sales summary report
      const docs = queryAll(db, `SELECT total_net, total_gross, doc_type FROM documents WHERE status = 'APPROVED'`);
      const sumGross = docs.reduce((s, d) => s + Number(d.total_gross || 0), 0).toFixed(2);
      res.json({
        reply:
          `Przeanalizowałem bieżącą bazę podmiotu (${docs.length} zatwierdzonych dokumentów o łącznej wartości **${sumGross} zł brutto**).\n\n` +
          `Możesz wydać mi polecenie w języku naturalnym, np.:\n` +
          `• *"Wystaw szkic faktury dla Budimex na 4 wiertarki Bosch"*\n` +
          `• *"Prognoza zatowarowania przed weekendem"*\n` +
          `• *"Wykryj anomalie i przeterminowane płatności"*\n` +
          `• *"Otwórz stanowisko kasowe POS"*`,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // AI E-commerce product description generator
  app.post('/api/ai/describe-product', async (req, res) => {
    try {
      const { db, companyId } = await ctx(req);
      const { productId } = req.body;
      const prod = queryOne(db, `SELECT * FROM products WHERE id = ?`, [Number(productId)]);
      if (!prod) return res.status(404).json({ error: 'Nie znaleziono produktu.' });

      const generated =
        `${prod.name} (SKU: ${prod.sku}, EAN: ${prod.ean}) — sprawdzony produkt z kategorii ${prod.category}, ` +
        `przeznaczony do intensywnego użytku profesjonalnego oraz domowego. Gwarantuje wysoką trwałość, powtarzalną jakość ` +
        `i pełną zgodność z normami bezpieczeństwa. Dostępny od ręki w sieci sprzedaży z szybką wysyłką 24h i pełną fakturą VAT ${prod.vat_rate}% (KSeF).`;

      runSql(companyId, db, `UPDATE products SET web_description = ? WHERE id = ?`, [generated, prod.id]);
      res.json({ ok: true, description: generated });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Administration: Users, Password/PIN resets, Settings, Devices, Backups
  app.post('/api/admin/users', async (req, res) => {
    try {
      const { db, companyId, userRole } = await ctx(req);
      if (!['OWNER', 'MANAGER'].includes(userRole)) {
        return res.status(403).json({ error: 'Brak uprawnień administracyjnych.' });
      }
      const { login, full_name, password, pin, role, position } = req.body;
      if (role === 'OWNER') {
        return res.status(400).json({ error: 'W systemie może istnieć wyłącznie 1 konto Głównego Administratora (Właściciela).' });
      }
      const cardCode = `CARD-${Math.floor(100 + Math.random() * 899)}`;
      runSql(
        companyId,
        db,
        `INSERT INTO users (login, full_name, password, pin, card_code, role, position, active, last_login)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'Nowe konto')`,
        [login, full_name, password || 'start123', pin || '0000', cardCode, role || 'CASHIER', position || 'Pracownik']
      );
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/admin/users/:id/reset-credentials', async (req, res) => {
    try {
      const { db, companyId, userRole, userName } = await ctx(req);
      if (!['OWNER', 'MANAGER'].includes(userRole)) {
        return res.status(403).json({ error: 'Brak uprawnień do resetowania haseł.' });
      }
      const target = queryOne(db, `SELECT * FROM users WHERE id = ?`, [Number(req.params.id)]);
      if (!target) return res.status(404).json({ error: 'Nie znaleziono użytkownika.' });
      if (target.role === 'OWNER' && userRole !== 'OWNER') {
        return res.status(403).json({ error: 'Kierownik nie może resetować hasła Głównego Administratora.' });
      }
      const { newPassword, newPin, toggleActive } = req.body;
      if (typeof toggleActive === 'boolean') {
        if (target.role === 'OWNER') return res.status(400).json({ error: 'Nie można dezaktywować konta Właściciela.' });
        runSql(companyId, db, `UPDATE users SET active = ? WHERE id = ?`, [toggleActive ? 1 : 0, target.id]);
      } else {
        if (newPassword) db.run(`UPDATE users SET password = ? WHERE id = ?`, [String(newPassword), target.id]);
        if (newPin) db.run(`UPDATE users SET pin = ? WHERE id = ?`, [String(newPin), target.id]);
        db.run(`UPDATE password_reset_requests SET status = 'RESOLVED', resolved_by = ? WHERE user_login = ?`, [
          userName,
          target.login,
        ]);
        runSql(companyId, db, `SELECT 1`);
      }
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put('/api/admin/settings', async (req, res) => {
    try {
      const { db, companyId, userRole } = await ctx(req);
      const updates = req.body || {};
      const ownerOnlyKeys = ['ksef_cert_name', 'ksef_token', 'ksef_env', 'lan_mode', 'lan_port'];
      for (const [k, v] of Object.entries(updates)) {
        if (ownerOnlyKeys.includes(k) && userRole !== 'OWNER') {
          return res.status(403).json({ error: 'Konfiguracja certyfikatów KSeF i sieci LAN należy wyłącznie do Właściciela.' });
        }
        db.run(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`, [k, String(v)]);
      }
      runSql(companyId, db, `SELECT 1`);
      res.json({ ok: true, settings: getSettingsMap(db) });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put('/api/admin/devices/:id', async (req, res) => {
    try {
      const { db, companyId } = await ctx(req);
      const { connection_port, status, auto_send_amount } = req.body;
      runSql(
        companyId,
        db,
        `UPDATE devices SET connection_port = ?, status = ?, auto_send_amount = ? WHERE id = ?`,
        [connection_port, status || 'CONNECTED', auto_send_amount ? 1 : 0, Number(req.params.id)]
      );
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/admin/backups', async (req, res) => {
    try {
      const { companyId, userRole } = await ctx(req);
      if (userRole !== 'OWNER') {
        return res.status(403).json({ error: 'Kopie zapasowe bazy danych może wykonywać wyłącznie Główny Administrator.' });
      }
      const backup = createBackup(companyId);
      res.json({ ok: true, backup, backups: listBackups() });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/admin/backups/restore', async (req, res) => {
    try {
      const { companyId, userRole } = await ctx(req);
      if (userRole !== 'OWNER') {
        return res.status(403).json({ error: 'Przywracanie bazy danych wymaga uprawnień Głównego Administratora.' });
      }
      await restoreBackup(companyId, req.body.fileName);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  return app;
}

function startApiServer(port = 4570, bindHost = '0.0.0.0') {
  return new Promise((resolve) => {
    const apiApp = createApiApp(port);
    const server = apiApp
      .listen(port, bindHost, () => {
        console.log(`[FaktuFlow Server] Lokalna baza SQLite i API LAN aktywne na http://127.0.0.1:${port}`);
        resolve({ server, port });
      })
      .on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          console.log(`[FaktuFlow Server] Port ${port} jest już aktywny — używam istniejącej instancji serwera.`);
          resolve({ server: null, port });
        } else {
          console.error(err);
          resolve({ server: null, port });
        }
      });
  });
}

module.exports = { createApiApp, startApiServer, getLanAddresses };
