import {
  Contractor,
  FinanceOperation,
  KsefIncomingInvoice,
  Product,
  ROLE_LABELS,
  SalesDocument,
  SectionId,
  UserRole,
} from './types';

export interface SmartAiContext {
  companyName: string;
  companyNip: string;
  offlineMode: boolean;
  userRole: UserRole;
  userName: string;
  products: Product[];
  contractors: Contractor[];
  documents: SalesDocument[];
  financeOps: FinanceOperation[];
  ksefIncoming: KsefIncomingInvoice[];
  history?: { role: 'user' | 'assistant'; text: string }[];
}

export interface SmartAiAction {
  type:
    | 'CREATE_DRAFT'
    | 'AUTO_PAIR_BANK'
    | 'FLUSH_KSEF'
    | 'IMPORT_KSEF_PZ'
    | 'UPDATE_PRODUCT_DESC'
    | 'CREATE_MM_TRANSFER';
  payload?: any;
}

export interface SmartAiResult {
  reply: string;
  navigateTo?: SectionId;
  action?: SmartAiAction;
}

export interface LlmConfig {
  provider: 'LOCAL_NLU' | 'GEMINI' | 'OPENAI' | 'OLLAMA';
  apiKey: string;
  model: string;
  endpoint?: string;
}

const PL_NUMBER_WORDS: Record<string, number> = {
  jeden: 1,
  jedna: 1,
  jedno: 1,
  dwa: 2,
  dwie: 2,
  trzy: 3,
  cztery: 4,
  piec: 5,
  szesc: 6,
  siedem: 7,
  osiem: 8,
  dziewiec: 9,
  dziesiec: 10,
  jedenascie: 11,
  dwanascie: 12,
  pietnascie: 15,
  dwadziescia: 20,
  trzydziesci: 30,
  piecdziesiat: 50,
  sto: 100,
};

export function normPl(str: string): string {
  return (str || '')
    .toLowerCase()
    .replace(/ą/g, 'a')
    .replace(/ć/g, 'c')
    .replace(/ę/g, 'e')
    .replace(/ł/g, 'l')
    .replace(/ń/g, 'n')
    .replace(/ó/g, 'o')
    .replace(/ś/g, 's')
    .replace(/ź/g, 'z')
    .replace(/ż/g, 'z');
}

function stemToken(word: string): string {
  const w = normPl(word).replace(/[^a-z0-9-]/g, '');
  if (w.length <= 4) return w;
  // Strip common Polish inflection endings so "wiertarek", "wiertarki", "wiertarkę" -> "wiertar"
  return w
    .replace(/(ami|ach|om|ow|ie|em|ej|ego|emu|ych|ymi|ka|ki|ke|ko|ku|ce|ek|ow|iu|ia|ie|y|a|e|i|u|o)$/, '')
    .slice(0, 8);
}

function scoreProductMatch(queryNorm: string, queryStems: string[], p: Product): number {
  const skuNorm = normPl(p.sku);
  if (queryNorm.includes(skuNorm) || queryNorm.includes(p.ean)) return 100;

  const prodWords = normPl(`${p.name} ${p.category}`)
    .split(/[\s,/()-]+/)
    .filter((w) => w.length >= 3);
  const prodStems = prodWords.map(stemToken);

  let score = 0;
  for (const qs of queryStems) {
    if (qs.length < 3) continue;
    for (const pw of prodWords) {
      if (pw === qs || pw.startsWith(qs) || qs.startsWith(pw)) {
        score += 18;
      }
    }
    for (const ps of prodStems) {
      if (ps.length >= 3 && (ps === qs || ps.startsWith(qs) || qs.startsWith(ps))) {
        score += 12;
      }
    }
  }
  return score;
}

function findMatchingProducts(query: string, products: Product[]): Product[] {
  const qNorm = normPl(query);
  const stopWords = new Set([
    'ile', 'mamy', 'jest', 'jaka', 'jaki', 'jakie', 'cena', 'kosztuje', 'stan', 'stanie',
    'magazynie', 'sklepie', 'pokaz', 'sprawdz', 'towar', 'produkt', 'sztuk', 'sztuki',
    'wystaw', 'zrob', 'stworz', 'fakture', 'szkic', 'zamowienie', 'proforme', 'dla', 'opis',
  ]);
  const qStems = qNorm
    .split(/[\s,?.!]+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w))
    .map(stemToken);

  const scored = products
    .map((p) => ({ p, score: scoreProductMatch(qNorm, qStems, p) }))
    .filter((x) => x.score >= 12)
    .sort((a, b) => b.score - a.score);

  if (!scored.length) return [];
  const topScore = scored[0].score;
  return scored.filter((x) => x.score >= Math.max(15, topScore * 0.55)).map((x) => x.p);
}

function findMatchingContractor(query: string, contractors: Contractor[]): Contractor | null {
  const qNorm = normPl(query);
  const qStems = qNorm
    .split(/[\s,?.!]+/)
    .filter((w) => w.length >= 3)
    .map(stemToken);

  let best: { c: Contractor; score: number } | null = null;
  for (const c of contractors) {
    let score = 0;
    if (c.nip && qNorm.includes(c.nip)) score += 100;
    if (c.loyalty_card && qNorm.includes(normPl(c.loyalty_card))) score += 100;

    const cWords = normPl(c.name)
      .split(/[\s,.-]+/)
      .filter((w) => w.length >= 3 && !['spolka', 'zoo', 'detal', 'staly', 'klient'].includes(w));

    for (const cw of cWords) {
      const cs = stemToken(cw);
      if (qNorm.includes(cw)) score += 35;
      else if (cs.length >= 4 && qStems.some((qs) => qs.startsWith(cs) || cs.startsWith(qs))) score += 24;
    }

    if (score >= 20 && (!best || score > best.score)) {
      best = { c, score };
    }
  }
  return best ? best.c : null;
}

function findMatchingDocument(query: string, docs: SalesDocument[]): SalesDocument | null {
  const qUpper = query.toUpperCase();
  const exact = docs.find((d) => qUpper.includes(d.doc_number.toUpperCase()));
  if (exact) return exact;

  // Match partial e.g. "fakturę 001" or "fkor" or "zk 015"
  const numMatch = query.match(/\b(0\d{2,3}|\d{3,4})\b/);
  if (numMatch) {
    const found = docs.find((d) => d.doc_number.endsWith(numMatch[1]));
    if (found) return found;
  }
  return null;
}

function parseMultiLineItems(query: string, products: Product[], fallbackProduct: Product | null) {
  // Splits by " i ", " oraz ", "," to allow e.g. "3 wiertarki Bosch i 5 pian Soudal"
  const segments = query.split(/\s+(?:i|oraz|\+)\s+|,/i);
  const items: { product: Product; qty: number }[] = [];

  for (const seg of segments) {
    const segNorm = normPl(seg);
    const matched = findMatchingProducts(seg, products)[0];
    if (!matched) continue;

    let qty = 1;
    const digitMatch = segNorm.match(/(\d+(?:[.,]\d+)?)\s*(?:szt|kpl|opak|par|work|usl|x)?/);
    if (digitMatch) {
      qty = Math.max(1, Math.round(parseFloat(digitMatch[1].replace(',', '.'))));
    } else {
      for (const [word, val] of Object.entries(PL_NUMBER_WORDS)) {
        if (new RegExp(`\\b${word}\\b`).test(segNorm)) {
          qty = val;
          break;
        }
      }
    }

    const existing = items.find((x) => x.product.id === matched.id);
    if (existing) existing.qty += qty;
    else items.push({ product: matched, qty });
  }

  if (items.length === 0 && fallbackProduct) {
    const qNorm = normPl(query);
    const digitMatch = qNorm.match(/(\d+)/);
    let qty = digitMatch ? Math.max(1, parseInt(digitMatch[1], 10)) : 1;
    for (const [word, val] of Object.entries(PL_NUMBER_WORDS)) {
      if (new RegExp(`\\b${word}\\b`).test(qNorm)) {
        qty = val;
        break;
      }
    }
    items.push({ product: fallbackProduct, qty });
  }

  return items;
}

function recoverContextFromHistory(ctx: SmartAiContext) {
  let lastProduct: Product | null = null;
  let lastContractor: Contractor | null = null;
  const recent = [...(ctx.history || [])].reverse().slice(0, 6);
  for (const msg of recent) {
    if (!lastProduct) {
      const mp = findMatchingProducts(msg.text, ctx.products);
      if (mp.length) lastProduct = mp[0];
    }
    if (!lastContractor) {
      const mc = findMatchingContractor(msg.text, ctx.contractors);
      if (mc) lastContractor = mc;
    }
  }
  return { lastProduct, lastContractor };
}

/**
 * Główny lokalny silnik NLU i analityki ERP — odpowiada swobodnie na pytania o bazę,
 * liczy marże/VAT, pamięta kontekst rozmowy i wykonuje operacje (szkice, parowanie, KSeF, MM).
 */
export function processSmartLocalAi(prompt: string, ctx: SmartAiContext): SmartAiResult {
  const raw = (prompt || '').trim();
  const q = normPl(raw);
  const isOperational = ctx.userRole === 'CASHIER' || ctx.userRole === 'WAREHOUSE';
  const isReadOnly = ctx.userRole === 'ACCOUNTANT';
  const memory = recoverContextFromHistory(ctx);

  // 0. Greeting / Capabilities / Who are you
  if (
    /^(czesc|hej|witaj|witam|dzien dobry|siema|halo|pomoc|help|co potrafisz|kim jestes|jak dzialasz)\b/.test(q) &&
    q.split(/\s+/).length <= 5
  ) {
    return {
      reply:
        `Dzień dobry, **${ctx.userName}**! Pracuję na żywych danych podmiotu **${ctx.companyName}**.\n\n` +
        `Możesz pytać mnie własnymi słowami o dowolne dane z systemu, np.:\n` +
        `• **Towary i stany:** *"Ile mamy szlifierek Makita i w których oddziałach?"*, *"Jaka jest cena i marża na wiertarce?"*, *"Czego brakuje na sklepie?"*\n` +
        `• **Kontrahenci:** *"Jakie zadłużenie i rabat ma Budimex?"*, *"Ile punktów lojalnościowych ma Malinowski?"*\n` +
        `• **Dokumenty z wieloma pozycjami:** *"Zrób szkic faktury dla Instal-Tech na 3 szlifierki i 5 pian Soudal"*, *"Wystaw proformę dla Budimexu na 2 czytniki Zebra"*\n` +
        `• **Finanse, KSeF i kalkulacje:** *"Kto zalega z płatnościami?"*, *"Sparuj przelewy bankowe"*, *"Policz brutto i marżę: zakup 200 netto, sprzedaż 290 netto"*\n` +
        `• **E-commerce i Magazyn:** *"Napisz opis internetowy dla kasku 3M"*, *"Przesuń 4 sztuki Makita z magazynu na sklep"*`,
    };
  }

  // 1. Built-in Trade / VAT / Margin Math Calculator
  if (
    (q.includes('policz') || q.includes('oblicz') || q.includes('ile to') || q.includes('kalkulator')) &&
    /\d/.test(q)
  ) {
    const nums = (raw.match(/\d+(?:[.,]\d+)?/g) || []).map((n) => parseFloat(n.replace(',', '.')));
    if (nums.length >= 2 && (q.includes('marz') || q.includes('narzut') || (q.includes('zakup') && q.includes('sprzed')))) {
      const buy = nums[0];
      const sell = nums[1];
      const profit = sell - buy;
      const margin = sell > 0 ? (profit / sell) * 100 : 0;
      const markup = buy > 0 ? (profit / buy) * 100 : 0;
      return {
        reply:
          `**Kalkulacja handlowa (zakup ${buy.toFixed(2)} zł netto → sprzedaż ${sell.toFixed(2)} zł netto):**\n` +
          `• Zysk jednostkowy netto: **${profit.toFixed(2)} zł**\n` +
          `• Marża handlowa: **${margin.toFixed(2)}%** | Narzut: **${markup.toFixed(2)}%**\n` +
          `• Cena sprzedaży brutto (23% VAT): **${(sell * 1.23).toFixed(2)} zł**`,
      };
    }
    if (nums.length >= 1 && (q.includes('brutto') || q.includes('netto') || q.includes('vat'))) {
      const amount = nums[0];
      const rate = nums[1] && [23, 8, 5, 0].includes(nums[1]) ? nums[1] : 23;
      if (q.includes('z brutto') || q.includes('ile netto')) {
        const net = amount / (1 + rate / 100);
        const vat = amount - net;
        return {
          reply: `Dla kwoty **${amount.toFixed(2)} zł brutto** (stawka VAT ${rate}%):\n• Netto: **${net.toFixed(2)} zł**\n• Kwota VAT: **${vat.toFixed(2)} zł**`,
        };
      }
      const vat = amount * (rate / 100);
      const gross = amount + vat;
      return {
        reply: `Dla kwoty **${amount.toFixed(2)} zł netto** (stawka VAT ${rate}%):\n• Kwota VAT: **${vat.toFixed(2)} zł**\n• Brutto: **${gross.toFixed(2)} zł**`,
      };
    }
  }

  // 2. Direct Navigation Commands
  const isNavVerb =
    /^(otworz|przejdz|wlacz|pokaz modul|pokaz zakladke|idz do|uruchom)\b/.test(q) && q.split(/\s+/).length <= 6;
  if (isNavVerb) {
    const navMap: { keys: string[]; sec: SectionId; name: string }[] = [
      { keys: ['pos', 'kase', 'kasa', 'stanowisko kasowe', 'paragon'], sec: 'pos', name: 'Stanowisko Kasowe POS' },
      { keys: ['sprzedaz', 'rejestr sprzedazy'], sec: 'sales', name: 'Sprzedaż (Rejestr)' },
      { keys: ['magazyn', 'asortyment', 'kartotek', 'inwentaryzac'], sec: 'warehouse', name: 'Magazyn i Asortyment' },
      { keys: ['faktur', 'ksef'], sec: 'invoicing', name: 'Fakturowanie i KSeF' },
      { keys: ['kontrahen', 'klient', 'lojalnosc'], sec: 'contractors', name: 'Kontrahenci i Lojalność' },
      { keys: ['finans', 'rozrachun', 'bank', 'kasow'], sec: 'finance', name: 'Finanse i Rozrachunki' },
      { keys: ['raport', 'jpk', 'zestawieni', 'analiz'], sec: 'reports', name: 'Raporty i Eksport JPK' },
      { keys: ['ustawieni', 'administrac', 'operator', 'kopi', 'sprzet'], sec: 'admin', name: 'Administracja i Sprzęt' },
    ];
    for (const n of navMap) {
      if (n.keys.some((k) => q.includes(k))) {
        return { reply: `Przełączam widok na moduł **${n.name}**.`, navigateTo: n.sec };
      }
    }
  }

  // 3. Action: Automatic Bank Transfer Pairing via AI command
  if (
    (q.includes('sparuj') || q.includes('rozlicz przelew') || q.includes('polacz przelew')) &&
    (q.includes('przelew') || q.includes('bank') || q.includes('faktur'))
  ) {
    if (isOperational || isReadOnly) {
      return { reply: 'Twoja rola nie posiada uprawnień do księgowania i parowania wyciągów bankowych.' };
    }
    return {
      reply: 'Uruchamiam automatyczne parowanie przelewów przychodzących z nierozliczonymi fakturami sprzedaży...',
      navigateTo: 'finance',
      action: { type: 'AUTO_PAIR_BANK' },
    };
  }

  // 4. Action: Flush KSeF Offline Queue or Convert Incoming KSeF to PZ
  if (
    (q.includes('wyslij') || q.includes('wypchnij') || q.includes('opróżnij') || q.includes('oproznij')) &&
    q.includes('ksef')
  ) {
    if (ctx.offlineMode) {
      return {
        reply:
          'System pracuje obecnie w **Trybie Offline24**. Wyłącz najpierw Tryb Offline na górnym pasku narzędziowym, a następnie wyślę oczekującą kolejkę do KSeF.',
      };
    }
    return {
      reply: 'Przesyłam oczekujące faktury z kolejki Offline24 do bramki KSeF 2.0 i pobieram poświadczenia UPO...',
      navigateTo: 'invoicing',
      action: { type: 'FLUSH_KSEF' },
    };
  }

  if (
    (q.includes('przyjmij') || q.includes('utworz pz') || q.includes('przekonwertuj')) &&
    q.includes('ksef')
  ) {
    const pendingInc = ctx.ksefIncoming.find((k) => !k.imported_pz_number);
    if (!pendingInc) {
      return { reply: 'Wszystkie odebrane faktury zakupowe z KSeF zostały już przyjęte dokumentami PZ.' };
    }
    return {
      reply: `Przyjmuję fakturę zakupową **${pendingInc.invoice_number}** od **${pendingInc.supplier_name}** (${pendingInc.total_gross.toFixed(2)} zł brutto) na Magazyn Centralny jako dokument **PZ**...`,
      navigateTo: 'invoicing',
      action: { type: 'IMPORT_KSEF_PZ', payload: { id: pendingInc.id } },
    };
  }

  // 5. Action: Warehouse Inter-branch Transfer (MM) via natural language
  if ((q.includes('przesun') || q.includes('przerzuc') || q.includes('przenies')) && (q.includes('magazyn') || q.includes('sklep') || q.includes('galeri'))) {
    if (isReadOnly) return { reply: 'Rola Księgowość nie może wystawiać dokumentów magazynowych MM.' };
    const prod = findMatchingProducts(raw, ctx.products)[0] || memory.lastProduct;
    if (!prod) {
      return { reply: 'Podaj nazwę lub symbol SKU towaru, który chcesz przesunąć między oddziałami (np. *"Przesuń 5 sztuk Makita z magazynu na sklep"*).' };
    }
    const qtyMatch = q.match(/(\d+)/);
    const qty = qtyMatch ? Math.max(1, parseInt(qtyMatch[1], 10)) : 3;
    const toMain = q.includes('na sklep') || q.includes('do sklepu');
    const sourceBranch = toMain ? 'Magazyn Centralny' : 'Sklep Główny';
    const targetBranch = toMain ? 'Sklep Główny' : 'Magazyn Centralny';
    return {
      reply: `Wystawiam dokument przesunięcia międzymagazynowego **MM**: **${prod.name}** × ${qty} ${prod.unit} (${sourceBranch} → ${targetBranch}).`,
      navigateTo: 'warehouse',
      action: {
        type: 'CREATE_MM_TRANSFER',
        payload: {
          doc_type: 'MM',
          contractor_name: 'Przesunięcie wewnętrzne AI',
          source_branch: sourceBranch,
          target_branch: targetBranch,
          notes: `Polecenie AI: "${raw}"`,
          items: [{ sku: prod.sku, name: prod.name, qty, priceNet: prod.purchase_price_net ?? prod.sale_price_net }],
        },
      },
    };
  }

  // 6. Action: Generate E-Commerce Product Description via Chat
  if (
    (q.includes('opis') || q.includes('allegro') || q.includes('sklepu internetowego') || q.includes('e-commerce')) &&
    (q.includes('napisz') || q.includes('wygeneruj') || q.includes('stworz') || q.includes('zrob') || q.includes('dla'))
  ) {
    const prod = findMatchingProducts(raw, ctx.products)[0] || memory.lastProduct;
    if (!prod) {
      return { reply: 'Wskaż towar z kartoteki, dla którego mam napisać opis (np. *"Napisz opis do internetu dla kasku 3M"*).' };
    }
    return {
      reply: `Generuję i zapisuję w kartotece nowy opis handlowy e-commerce dla produktu **${prod.name} (${prod.sku})**...`,
      action: { type: 'UPDATE_PRODUCT_DESC', payload: { productId: prod.id } },
    };
  }

  // 7. Action: Multi-Item Invoice / Proforma / Order Draft Creation (ALWAYS SZKIC_AI requiring human approval!)
  const isCreateDocIntent =
    (q.includes('wystaw') ||
      q.includes('szkic') ||
      q.includes('stworz') ||
      q.includes('zrob') ||
      q.includes('przygotuj') ||
      q.includes('nowa faktur') ||
      q.includes('nowe zamowien')) &&
    (q.includes('faktur') || q.includes('proform') || q.includes('zamowien') || q.includes('zaliczk') || q.includes('szkic'));

  if (isCreateDocIntent) {
    if (isReadOnly) {
      return { reply: 'Twoja rola (Księgowość) posiada dostęp wyłącznie do podglądu i eksportu — nie można tworzyć szkiców sprzedaży.' };
    }

    const contractor = findMatchingContractor(raw, ctx.contractors) || memory.lastContractor || ctx.contractors[0];
    const lineItems = parseMultiLineItems(raw, ctx.products, memory.lastProduct || ctx.products[0]);

    let docType: SalesDocument['doc_type'] = 'FV';
    let docLabel = 'Faktura VAT';
    if (q.includes('proform')) {
      docType = 'FP';
      docLabel = 'Faktura Proforma';
    } else if (q.includes('zamowien')) {
      docType = 'ZK';
      docLabel = 'Zamówienie od klienta';
    } else if (q.includes('zaliczk')) {
      docType = 'FZAL';
      docLabel = 'Faktura Zaliczkowa';
    }

    const mappedItems = lineItems.map((li) => ({
      sku: li.product.sku,
      name: li.product.name,
      qty: li.qty,
      unit: li.product.unit,
      priceNet: li.product.sale_price_net,
      vatRate: li.product.vat_rate,
    }));

    const summaryLines = lineItems
      .map((li) => `• **${li.product.name}** × ${li.qty} ${li.product.unit} (${li.product.sale_price_gross.toFixed(2)} zł brutto/szt.)`)
      .join('\n');

    return {
      reply:
        `Przygotowuję szkic dokumentu **${docLabel}** dla kontrahenta **${contractor.name}**${contractor.nip ? ` (NIP: ${contractor.nip})` : ''}:\n` +
        `${summaryLines}\n\n` +
        `Dokument otrzyma status **SZKIC_AI** — zgodnie z wymogami bezpieczeństwa musisz go osobiście zatwierdzić na liście przed wysyłką do KSeF.`,
      navigateTo: docType === 'ZK' ? 'sales' : 'invoicing',
      action: {
        type: 'CREATE_DRAFT',
        payload: {
          doc_type: docType,
          contractor_id: contractor.id,
          contractor_name: contractor.name,
          contractor_nip: contractor.nip || '',
          discount_percent: contractor.discount_percent || 0,
          payment_method: 'Przelew 14 dni',
          payment_status: 'UNPAID',
          is_ai_draft: true,
          notes: `Szkic AI z polecenia: "${raw}" — WYMAGA ZATWIERDZENIA PRZEZ CZŁOWIEKA`,
          items: mappedItems,
        },
      },
    };
  }

  // 8. Query: Specific Document Lookup (e.g. "Pokaż FV/2026/12/001", "Jaki status ma faktura 003?")
  const matchedDoc = findMatchingDocument(raw, ctx.documents);
  if (matchedDoc) {
    const itemsDesc = matchedDoc.items.map((i) => `${i.name} (${i.qty} ${i.unit || 'szt.'})`).join(', ');
    return {
      reply:
        `**Dokument ${matchedDoc.doc_number}** (${matchedDoc.doc_type}):\n` +
        `• Kontrahent: **${matchedDoc.contractor_name}** ${matchedDoc.contractor_nip ? `(NIP: ${matchedDoc.contractor_nip})` : ''}\n` +
        `• Data wystawienia: ${matchedDoc.issue_date} | Termin płatności: ${matchedDoc.due_date}\n` +
        `• Kwota netto: ${matchedDoc.total_net.toFixed(2)} zł | Brutto: **${matchedDoc.total_gross.toFixed(2)} zł**\n` +
        `• Płatność: **${matchedDoc.payment_status === 'PAID' ? 'OPŁACONY' : 'NIEOPŁACONY'}** (${matchedDoc.payment_method})\n` +
        `• Status zatwierdzenia: **${matchedDoc.status}** | KSeF: **${matchedDoc.ksef_number || matchedDoc.ksef_status}**\n` +
        `• Pozycje: ${itemsDesc}`,
    };
  }

  // 9. Query: Specific Contractor Lookup (e.g. "Co kupował Budimex?", "Jaki rabat i saldo ma Instal-Tech?", "Punkty Malinowskiego")
  const matchedContractor = findMatchingContractor(raw, ctx.contractors);
  if (
    matchedContractor &&
    (q.includes('kontrahen') ||
      q.includes('klient') ||
      q.includes('rabat') ||
      q.includes('limit') ||
      q.includes('sald') ||
      q.includes('dlug') ||
      q.includes('zadluz') ||
      q.includes('punkt') ||
      q.includes('kart') ||
      q.includes('kupow') ||
      q.includes('histori') ||
      q.includes('faktur') ||
      q.includes('nip') ||
      q.split(/\s+/).length <= 5)
  ) {
    const cDocs = ctx.documents.filter(
      (d) => d.contractor_id === matchedContractor.id || d.contractor_name === matchedContractor.name
    );
    const totalSpent = cDocs.reduce((s, d) => s + d.total_gross, 0);
    const unpaidDocs = cDocs.filter((d) => d.payment_status !== 'PAID' && d.status === 'APPROVED');

    return {
      reply:
        `**Kartoteka kontrahenta: ${matchedContractor.name}** (${matchedContractor.type})\n` +
        `• NIP: ${matchedContractor.nip || 'Klient detaliczny'} | Adres: ${matchedContractor.address}, ${matchedContractor.city}\n` +
        `• Stały rabat indywidualny: **${matchedContractor.discount_percent}%**\n` +
        `• Program lojalnościowy: **${matchedContractor.loyalty_points} pkt** (${matchedContractor.loyalty_tier} ${matchedContractor.loyalty_card ? `• karta ${matchedContractor.loyalty_card}` : ''})\n` +
        `• Wykorzystany kredyt kupiecki: **${matchedContractor.current_balance.toFixed(2)} zł** z limitu **${matchedContractor.credit_limit.toFixed(2)} zł**\n` +
        `• Historia w systemie: **${cDocs.length} dok.** na łączną kwotę **${totalSpent.toFixed(2)} zł brutto** (nierozliczone: ${unpaidDocs.length})`,
    };
  }

  // 10. Query: Specific Product(s) Lookup + Pronoun Follow-up ("A jaka jest jej cena?", "Ile mamy szlifierek?")
  const matchedProds = findMatchingProducts(raw, ctx.products);
  const usesFollowUpPronoun = /\b(jej|jego|tego|ten|ta|tym|niej|niego)\b/.test(q);
  const targetProducts =
    matchedProds.length > 0
      ? matchedProds
      : usesFollowUpPronoun && memory.lastProduct && (q.includes('cen') || q.includes('stan') || q.includes('ile') || q.includes('marz') || q.includes('vat') || q.includes('parti'))
      ? [memory.lastProduct]
      : [];

  if (
    targetProducts.length > 0 &&
    !q.includes('zalegaj') &&
    !q.includes('brakuje') &&
    !q.includes('prognoz')
  ) {
    const lines = targetProducts.slice(0, 3).map((p) => {
      const totalStock = p.stock_main + p.stock_warehouse + p.stock_gallery;
      const priceInfo = isOperational
        ? `Cena sprzedaży: **${p.sale_price_net.toFixed(2)} zł netto / ${p.sale_price_gross.toFixed(2)} zł brutto** (VAT ${p.vat_rate}%)`
        : `Zakup: ${(p.purchase_price_net ?? 0).toFixed(2)} zł netto | Sprzedaż: **${p.sale_price_net.toFixed(2)} zł netto / ${p.sale_price_gross.toFixed(2)} zł brutto** (Marża: **${p.margin_percent ?? (((p.sale_price_net - (p.purchase_price_net ?? 0)) / p.sale_price_net) * 100).toFixed(1)}%**)`;
      return (
        `**${p.name}** (SKU: \`${p.sku}\`, EAN: \`${p.ean}\`)\n` +
        `• ${priceInfo}\n` +
        `• Stany: Łącznie **${totalStock} ${p.unit}** (Sklep Główny: **${p.stock_main}**, Magazyn Centralny: **${p.stock_warehouse}**, Galeria: **${p.stock_gallery}**, próg min.: ${p.min_stock})\n` +
        `• Partia: ${p.batch_no || 'brak'} ${p.expiry_date ? `| Ważność: ${p.expiry_date}` : ''} | Ostatnia sprzedaż: ${p.last_sold_at || 'brak'}`
      );
    });
    return { reply: lines.join('\n\n') };
  }

  // 11. Query: Low Stock / Shortages / Weekend Forecast
  if (
    q.includes('brakuje') ||
    q.includes('braki') ||
    q.includes('niski stan') ||
    q.includes('minimaln') ||
    q.includes('prognoz') ||
    q.includes('zatowarow') ||
    q.includes('weekend') ||
    q.includes('domowic') ||
    q.includes('zamowic do magazynu')
  ) {
    const low = ctx.products.filter((p) => p.min_stock > 0 && p.stock_main <= p.min_stock);
    if (!low.length) {
      return { reply: 'Wszystkie towary na Sklepie Głównym znajdują się obecnie powyżej stanów minimalnych.' };
    }
    const list = low
      .map(
        (p) =>
          `• **${p.name}** (${p.sku}): na sklepie **${p.stock_main} ${p.unit}** (min. ${p.min_stock}), w magazynie centralnym: ${p.stock_warehouse} → sugerowane zamówienie u dostawcy: **+${Math.max(15, p.min_stock * 3 - p.stock_warehouse)} ${p.unit}**`
      )
      .join('\n');
    return {
      reply: `**Braki magazynowe i prognoza zatowarowania (${low.length} poz. poniżej minimum na sklepie):**\n${list}`,
    };
  }

  // 12. Query: Dead Stock / Slow-Moving / Expiry Dates
  if (q.includes('zalegaj') || q.includes('nie schodz') || q.includes('wolno') || q.includes('rotacj') || q.includes('waznosc') || q.includes('termin')) {
    const slow = ctx.products.filter((p) => p.category !== 'Usługi' && p.last_sold_at && p.last_sold_at < '2026-11-01');
    const expiring = ctx.products.filter((p) => p.expiry_date && p.expiry_date <= '2027-03-01');
    return {
      reply:
        `**Analiza towarów zalegających i terminów ważności:**\n` +
        `• Towary nierotujące (>40 dni bez sprzedaży): **${slow.length}**\n` +
        slow.map((p) => `  – **${p.name}** (${p.sku}): ostatnia sprzedaż ${p.last_sold_at}, zapas ${p.stock_main + p.stock_warehouse} ${p.unit} (zalecana przecena -12%)`).join('\n') +
        `\n• Partie z krótkim terminem ważności:\n` +
        (expiring.map((p) => `  – **${p.name}** (partia ${p.batch_no}): ważna do **${p.expiry_date}**`).join('\n') || '  – Brak zagrożonych partii.'),
    };
  }

  // 13. Query: Overdue Invoices / Debtors / Unmatched Bank Transfers
  if (
    q.includes('przetermin') ||
    q.includes('zalega') ||
    q.includes('nieoplacon') ||
    q.includes('dluzni') ||
    q.includes('naleznosc') ||
    q.includes('przelew') ||
    q.includes('anomali') ||
    q.includes('alert')
  ) {
    const today = '2026-12-11';
    const unpaid = ctx.documents.filter((d) => d.status === 'APPROVED' && d.payment_status !== 'PAID' && d.total_gross > 0);
    const overdue = unpaid.filter((d) => d.due_date < today);
    const unmatchedBank = ctx.financeOps.filter((f) => f.status === 'UNMATCHED' && f.op_type === 'BANK_IN');
    const pendingDocs = ctx.documents.filter((d) => d.status !== 'APPROVED');

    return {
      reply:
        `**Stan rozrachunków, płatności i alertów operacyjnych:**\n` +
        `• Wszystkie nieopłacone faktury: **${unpaid.length}** na kwotę **${unpaid.reduce((s, d) => s + d.total_gross, 0).toFixed(2)} zł**\n` +
        `• W tym **przeterminowane**: **${overdue.length}** (${overdue.map((d) => `${d.doc_number} — ${d.contractor_name}: **${d.total_gross.toFixed(2)} zł**, termin ${d.due_date}`).join('; ') || 'brak'})\n` +
        (!isOperational
          ? `• Niesparowane przelewy przychodzące na wyciągu bankowym: **${unmatchedBank.length}** (napisz *"Sparuj przelewy z fakturami"*, aby rozliczyć je automatycznie)\n`
          : '') +
        `• Dokumenty oczekujące na zatwierdzenie człowieka (Szkice AI / Korekty): **${pendingDocs.length}**`,
    };
  }

  // 14. Query: Sales Turnover, Profit, Margin, Best Cashier, Best Products
  if (
    q.includes('obrot') ||
    q.includes('sprzedaz') ||
    q.includes('utarg') ||
    q.includes('zarobil') ||
    q.includes('zysk') ||
    q.includes('marz') ||
    q.includes('rentown') ||
    q.includes('kasjer') ||
    q.includes('najlepiej') ||
    q.includes('raport') ||
    q.includes('podsumow')
  ) {
    const approved = ctx.documents.filter(
      (d) => d.status === 'APPROVED' && ['FV', 'PA', 'FZAL', 'FKOR', 'FCYK'].includes(d.doc_type)
    );
    const revNet = approved.reduce((s, d) => s + d.total_net, 0);
    const revGross = approved.reduce((s, d) => s + d.total_gross, 0);

    const byCashier = new Map<string, number>();
    for (const d of approved) {
      byCashier.set(d.cashier_name || 'System', (byCashier.get(d.cashier_name || 'System') || 0) + d.total_gross);
    }
    const topCashiers = Array.from(byCashier.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, val]) => `${name} (${val.toFixed(2)} zł)`)
      .join(', ');

    if (isOperational) {
      return {
        reply:
          `**Podsumowanie sprzedaży (widok operacyjny):**\n` +
          `• Liczba zatwierdzonych dokumentów sprzedaży: **${approved.length}**\n` +
          `• Łączny obrót brutto: **${revGross.toFixed(2)} zł** (netto: ${revNet.toFixed(2)} zł)\n` +
          `• Wyniki operatorów: ${topCashiers}\n` +
          `*(Informacje o kosztach zakupu, marży i zysku netto firmy są zastrzeżone dla Kierownika i Właściciela).*`,
      };
    }

    const costMap = new Map<string, number>();
    ctx.products.forEach((p) => costMap.set(p.sku, p.purchase_price_net ?? p.sale_price_net * 0.72));
    let totalCost = 0;
    for (const d of approved) {
      for (const it of d.items) {
        totalCost += Number(it.qty) * (costMap.get(it.sku) ?? Number(it.priceNet) * 0.72);
      }
    }
    const profit = revNet - totalCost;
    const marginPct = revNet > 0 ? (profit / revNet) * 100 : 0;

    return {
      reply:
        `**Raport finansowo-sprzedażowy na zawołanie (${ctx.companyName}):**\n` +
        `• Zatwierdzone dokumenty sprzedaży: **${approved.length}**\n` +
        `• Przychód netto: **${revNet.toFixed(2)} zł** | Brutto: **${revGross.toFixed(2)} zł**\n` +
        `• Szacowany zysk netto (marża kwotowa): **${profit.toFixed(2)} zł** (średnia marża: **${marginPct.toFixed(1)}%**)\n` +
        `• Ranking sprzedaży wg operatorów: ${topCashiers}`,
    };
  }

  // 15. Query: KSeF Status / QR Codes / Offline24 explanation
  if (q.includes('ksef') || q.includes('upo') || q.includes('qr') || q.includes('offline')) {
    const sent = ctx.documents.filter((d) => d.ksef_status === 'SENT').length;
    const queued = ctx.documents.filter((d) => d.ksef_status === 'OFFLINE_QUEUE').length;
    const incPending = ctx.ksefIncoming.filter((k) => !k.imported_pz_number).length;
    return {
      reply:
        `**Status integracji z Krajowym Systemem e-Faktur (KSeF 2.0):**\n` +
        `• Tryb pracy bramki: **${ctx.offlineMode ? 'TRYB AWARYJNY OFFLINE24 (2 kody QR: OFFLINE + CERTYFIKAT)' : 'ONLINE (1 kod QR weryfikacyjny z numerem KSeF)'}**\n` +
        `• Faktury zarejestrowane z UPO: **${sent}**\n` +
        `• Faktury oczekujące w kolejce Offline24: **${queued}**\n` +
        `• Faktury zakupowe z KSeF gotowe do przyjęcia jako dokument PZ: **${incPending}**`,
    };
  }

  // 16. Query: Permissions / Shortcuts / How-to questions
  if (q.includes('uprawnien') || q.includes('rola') || q.includes('skrot') || q.includes('klawisz') || q.includes('jak ')) {
    return {
      reply:
        `**Informacja systemowa dla operatora ${ctx.userName}:**\n` +
        `• Twoja aktywna rola: **${ROLE_LABELS[ctx.userRole]}**\n` +
        `• Skróty klawiszowe ERP: **F1** Kasa POS, **F2** Sprzedaż, **F3** Magazyn, **F4** KSeF, **F6** Kontrahenci, **F7** Finanse, **F8** Raporty JPK, **Insert** Nowy dokument/kartoteka, **F5** Odśwież, **F9** Panel AI, **Esc** Zamknij okno.\n` +
        `• Aby wystawić dokument przez AI, napisz np.: *"Wystaw szkic faktury dla Budimex na 2 wiertarki i 5 rękawic"*.`,
    };
  }

  // 17. Intelligent Contextual Fallback (lists matching entities or full live snapshot instead of canned message!)
  const allTotalGross = ctx.documents
    .filter((d) => d.status === 'APPROVED')
    .reduce((s, d) => s + d.total_gross, 0)
    .toFixed(2);

  return {
    reply:
      `Nie znalazłem dokładnego dopasowania dla zapytania *"${raw}"*, ale sprawdziłem bieżący stan bazy **${ctx.companyName}**:\n` +
      `• Kartoteka towarowa: **${ctx.products.length} pozycji SKU** (np. ${ctx.products.slice(0, 3).map((p) => p.sku).join(', ')})\n` +
      `• Kontrahenci: **${ctx.contractors.length}** (${ctx.contractors.slice(0, 3).map((c) => c.name.split(' ')[0]).join(', ')})\n` +
      `• Dokumenty sprzedaży: **${ctx.documents.length}** (obrót zatwierdzony: **${allTotalGross} zł brutto**)\n\n` +
      `Spróbuj zapytać np. o konkretny towar (*"Ile kosztuje Makita?"*), klienta (*"Jakie saldo ma Budimex?"*), kalkulację (*"Policz marżę: zakup 150, sprzedaż 220"*) lub polecenie (*"Przesuń 3 sztuki Zebra z magazynu na sklep"*).`,
  };
}

/**
 * Opcjonalne wywołanie prawdziwego modelu LLM (Google Gemini / OpenAI / lokalna Ollama)
 * wzbogacone o pełny kontekst żywej bazy SQLite firmy oraz obsługę akcji w FaktuFlow!
 */
export async function callExternalLlmWithErpContext(
  prompt: string,
  ctx: SmartAiContext,
  llm: LlmConfig
): Promise<SmartAiResult> {
  const isOperational = ctx.userRole === 'CASHIER' || ctx.userRole === 'WAREHOUSE';

  // First check if local engine detected an executable database action (draft creation, pairing, MM, KSeF flush)
  const localCheck = processSmartLocalAi(prompt, ctx);

  const productsSummary = ctx.products
    .map(
      (p) =>
        `${p.sku} | ${p.name} | EAN:${p.ean} | Netto:${p.sale_price_net}zl Brutto:${p.sale_price_gross}zl VAT:${p.vat_rate}%` +
        (!isOperational ? ` Zakup:${p.purchase_price_net}zl` : '') +
        ` | Sklep:${p.stock_main} Magazyn:${p.stock_warehouse} Min:${p.min_stock}`
    )
    .join('\n');

  const contractorsSummary = ctx.contractors
    .map(
      (c) =>
        `${c.name} (${c.type}) | NIP:${c.nip || 'brak'} | Rabat:${c.discount_percent}% | Saldo:${c.current_balance}/${c.credit_limit}zl | Pkt:${c.loyalty_points}`
    )
    .join('\n');

  const docsSummary = ctx.documents
    .slice(0, 15)
    .map(
      (d) =>
        `${d.doc_number} (${d.doc_type}) | ${d.contractor_name} | Brutto:${d.total_gross}zl | Platnosc:${d.payment_status} | Status:${d.status} | KSeF:${d.ksef_status}`
    )
    .join('\n');

  const systemInstruction =
    `Jesteś wbudowanym Asystentem AI w polskim programie handlowo-magazynowym ERP "FaktuFlow" (styl Subiekt/Optima).\n` +
    `Podmiot: ${ctx.companyName} (NIP: ${ctx.companyNip}). Zalogowany operator: ${ctx.userName}, rola: ${ROLE_LABELS[ctx.userRole]}.\n` +
    (isOperational
      ? `WAŻNE: Operator ma rolę operacyjną — NIE podawaj cen zakupu ani zysków/marż firmy.\n`
      : '') +
    `Odpowiadaj zwięźle, konkretnie, po polsku, korzystając z aktualnych danych z bazy SQLite poniżej:\n\n` +
    `--- ASORTYMENT ---\n${productsSummary}\n\n` +
    `--- KONTRAHENCI ---\n${contractorsSummary}\n\n` +
    `--- DOKUMENTY ---\n${docsSummary}\n` +
    (localCheck.action
      ? `\nUWAGA SYSTEMOWA: System FaktuFlow wykonał już w tle akcję "${localCheck.action.type}" dla tego polecenia — potwierdź to krótko użytkownikowi i przypomnij, że szkice wymagają zatwierdzenia przez człowieka.`
      : '');

  const recentMsgs = (ctx.history || []).slice(-6);

  if (llm.provider === 'GEMINI') {
    const model = llm.model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(llm.apiKey)}`;
    const contents = [
      ...recentMsgs.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text }],
      })),
      { role: 'user', parts: [{ text: prompt }] },
    ];
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: { temperature: 0.25 },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `Błąd Gemini API (${res.status})`);
    }
    const text =
      data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') ||
      localCheck.reply;
    return {
      reply: text,
      navigateTo: localCheck.navigateTo,
      action: localCheck.action,
    };
  }

  if (llm.provider === 'OPENAI') {
    const model = llm.model || 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${llm.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        messages: [
          { role: 'system', content: systemInstruction },
          ...recentMsgs.map((m) => ({ role: m.role, content: m.text })),
          { role: 'user', content: prompt },
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `Błąd OpenAI API (${res.status})`);
    }
    return {
      reply: data?.choices?.[0]?.message?.content || localCheck.reply,
      navigateTo: localCheck.navigateTo,
      action: localCheck.action,
    };
  }

  if (llm.provider === 'OLLAMA') {
    const endpoint = (llm.endpoint || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    const model = llm.model || 'llama3.2';
    const res = await fetch(`${endpoint}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: 'system', content: systemInstruction },
          ...recentMsgs.map((m) => ({ role: m.role, content: m.text })),
          { role: 'user', content: prompt },
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`Błąd połączenia z lokalną Ollamą (${res.status})`);
    return {
      reply: data?.message?.content || localCheck.reply,
      navigateTo: localCheck.navigateTo,
      action: localCheck.action,
    };
  }

  return localCheck;
}
