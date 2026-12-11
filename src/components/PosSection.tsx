import React, { useMemo, useState } from 'react';
import {
  Barcode,
  CheckCircle2,
  CreditCard,
  FileText,
  MapPin,
  Minus,
  Percent,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  WifiOff,
  ArrowRightLeft,
} from 'lucide-react';
import { api } from '../api';
import { BootstrapData, Product, SalesDocument, UserAccount } from '../types';

interface Props {
  data: BootstrapData;
  user: UserAccount;
  initialTab?: 'POS' | 'LIST';
  onRefresh: () => Promise<void>;
  onPrintDoc: (doc: SalesDocument) => void;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface CartItem {
  product: Product;
  qty: number;
}

export const PosSection: React.FC<Props> = ({
  data,
  user,
  initialTab = 'POS',
  onRefresh,
  onPrintDoc,
  notify,
}) => {
  const [tab, setTab] = useState<'POS' | 'LIST'>(initialTab);

  // Sales list state (upper table + lower detail pane)
  const [listFilter, setListFilter] = useState<string>('ALL');
  const [listSearch, setListSearch] = useState<string>('');
  const [selectedDocId, setSelectedDocId] = useState<number | null>(data.documents[0]?.id || null);

  // POS state
  const [eanInput, setEanInput] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('WSZYSTKIE');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isReturnMode, setIsReturnMode] = useState(false);
  const [selectedContractorId, setSelectedContractorId] = useState<number | null>(null);
  const [loyaltySearch, setLoyaltySearch] = useState('');
  const [discountPct, setDiscountPct] = useState<number>(0);
  const [managerApprovedBy, setManagerApprovedBy] = useState<string>('');
  const [docType, setDocType] = useState<'PA' | 'FV' | 'FZAL' | 'ZK'>('PA');
  const [nipOnReceipt, setNipOnReceipt] = useState('');

  // Branch stock modal
  const [branchPreviewProd, setBranchPreviewProd] = useState<Product | null>(null);

  // Payment Terminal & Manager PIN modals
  const [showTerminalModal, setShowTerminalModal] = useState(false);
  const [terminalStep, setTerminalStep] = useState<'SELECT' | 'SENDING' | 'DONE'>('SELECT');
  const [paymentMethod, setPaymentMethod] = useState<'TERMINAL_CARD' | 'BLIK' | 'CASH'>('TERMINAL_CARD');
  const [cashGiven, setCashGiven] = useState<string>('');

  const [showManagerPinModal, setShowManagerPinModal] = useState(false);
  const [managerPin, setManagerPin] = useState('');

  const categories = useMemo(() => {
    const set = new Set<string>(['WSZYSTKIE']);
    data.products.forEach((p) => set.add(p.category));
    return Array.from(set);
  }, [data.products]);

  const filteredPosProducts = useMemo(() => {
    return data.products.filter((p) => {
      const catOk = categoryFilter === 'WSZYSTKIE' || p.category === categoryFilter;
      if (!catOk) return false;
      if (!eanInput.trim()) return true;
      const q = eanInput.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.ean.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [data.products, categoryFilter, eanInput]);

  const selectedContractor = useMemo(
    () => data.contractors.find((c) => c.id === selectedContractorId) || null,
    [data.contractors, selectedContractorId]
  );

  const addToCart = (prod: Product) => {
    const delta = isReturnMode ? -1 : 1;
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === prod.id);
      if (existing) {
        const nextQty = existing.qty + delta;
        if (nextQty === 0) return prev.filter((c) => c.product.id !== prod.id);
        return prev.map((c) => (c.product.id === prod.id ? { ...c, qty: nextQty } : c));
      }
      return [...prev, { product: prod, qty: delta }];
    });
  };

  const handleBarcodeEnter = (e: React.FormEvent) => {
    e.preventDefault();
    const q = eanInput.trim();
    if (!q) return;
    const exact = data.products.find(
      (p) => p.ean === q || p.sku.toLowerCase() === q.toLowerCase()
    );
    if (exact) {
      addToCart(exact);
      setEanInput('');
      notify(`Zeskanowano: ${exact.name}`, 'info');
    }
  };

  const handleScanLoyaltyCard = () => {
    const q = loyaltySearch.trim().toUpperCase();
    if (!q) return;
    const found = data.contractors.find(
      (c) => c.loyalty_card.toUpperCase() === q || c.nip === q || c.name.toUpperCase().includes(q)
    );
    if (found) {
      setSelectedContractorId(found.id);
      setDiscountPct(found.discount_percent || 0);
      notify(`Przypisano klienta: ${found.name} (Rabat karty: ${found.discount_percent}%)`, 'success');
      setLoyaltySearch('');
    } else {
      notify('Nie znaleziono karty stałego klienta ani NIP kontrahenta.', 'error');
    }
  };

  const totals = useMemo(() => {
    const factor = 1 - Math.min(Math.max(discountPct, 0), 90) / 100;
    let net = 0;
    let vat = 0;
    for (const item of cart) {
      const lNet = item.qty * item.product.sale_price_net * factor;
      const lVat = lNet * (item.product.vat_rate / 100);
      net += lNet;
      vat += lVat;
    }
    const gross = net + vat;
    return {
      net: Number(net.toFixed(2)),
      vat: Number(vat.toFixed(2)),
      gross: Number(gross.toFixed(2)),
    };
  }, [cart, discountPct]);

  const maxCashierDisc = Number(data.settings.max_cashier_discount || 10);
  const needsManagerOverride =
    user.role === 'CASHIER' && discountPct > maxCashierDisc && !managerApprovedBy;

  const startCheckout = () => {
    if (!cart.length) {
      notify('Koszyk kasowy jest pusty — dodaj lub zeskanuj towar.', 'error');
      return;
    }
    if (needsManagerOverride) {
      setShowManagerPinModal(true);
      return;
    }
    setTerminalStep('SELECT');
    setCashGiven(Math.max(0, totals.gross).toFixed(2));
    setShowTerminalModal(true);
  };

  const finalizeSale = async (methodLabel: string) => {
    try {
      if (paymentMethod !== 'CASH') {
        setTerminalStep('SENDING');
        await new Promise((r) => setTimeout(r, 950));
      }
      const effectiveType = isReturnMode && totals.gross < 0 ? 'FKOR' : docType;
      const res = await api.createDocument({
        doc_type: effectiveType,
        contractor_id: selectedContractor?.id || null,
        contractor_name:
          selectedContractor?.name ||
          (nipOnReceipt ? `Nabywca NIP ${nipOnReceipt}` : 'Klient Detaliczny (Paragon)'),
        contractor_nip: selectedContractor?.nip || nipOnReceipt,
        discount_percent: discountPct,
        manager_override: Boolean(managerApprovedBy),
        payment_method: methodLabel,
        payment_status: effectiveType === 'ZK' ? 'UNPAID' : 'PAID',
        notes: managerApprovedBy
          ? `Rabat zatwierdzony przez: ${managerApprovedBy}`
          : isReturnMode
          ? 'Zwrot na stanowisku POS'
          : 'Sprzedaż na stanowisku POS',
        items: cart.map((c) => ({
          sku: c.product.sku,
          name: c.product.name,
          qty: c.qty,
          unit: c.product.unit,
          priceNet: c.product.sale_price_net,
          vatRate: c.product.vat_rate,
        })),
      });

      setTerminalStep('DONE');
      await onRefresh();
      setTimeout(() => {
        setShowTerminalModal(false);
        setCart([]);
        setIsReturnMode(false);
        setManagerApprovedBy('');
        notify(`Wystawiono i zafiskalizowano dokument ${res.document.doc_number}`, 'success');
        onPrintDoc(res.document);
      }, 650);
    } catch (err: any) {
      setShowTerminalModal(false);
      if (err.requiresManagerPin) {
        setShowManagerPinModal(true);
      }
      notify(err.message, 'error');
    }
  };

  const handleManagerPinVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.verifyManagerPin(managerPin);
      setManagerApprovedBy(res.approvedBy);
      setManagerPin('');
      setShowManagerPinModal(false);
      notify(`Autoryzowano wysoki rabat (${res.approvedBy})`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  // Filtered sales documents list
  const salesDocs = useMemo(() => {
    return data.documents.filter((d) => {
      if (listFilter !== 'ALL' && d.doc_type !== listFilter) return false;
      if (!listSearch.trim()) return true;
      const q = listSearch.toLowerCase();
      return (
        d.doc_number.toLowerCase().includes(q) ||
        d.contractor_name.toLowerCase().includes(q) ||
        (d.contractor_nip || '').includes(q)
      );
    });
  }, [data.documents, listFilter, listSearch]);

  const selectedDoc = useMemo(
    () => salesDocs.find((d) => d.id === selectedDocId) || salesDocs[0] || null,
    [salesDocs, selectedDocId]
  );

  const handleQuickCorrection = async (src: SalesDocument) => {
    try {
      const res = await api.createDocument({
        doc_type: 'FKOR',
        contractor_id: src.contractor_id,
        contractor_name: src.contractor_name,
        contractor_nip: src.contractor_nip,
        related_doc_number: src.doc_number,
        payment_method: src.payment_method,
        payment_status: 'UNPAID',
        notes: `Korekta zwrotu do dokumentu ${src.doc_number}`,
        items: src.items.map((it) => ({
          ...it,
          qty: -Math.abs(Number(it.qty)),
        })),
      });
      await onRefresh();
      notify(
        res.document.status === 'PENDING_APPROVAL'
          ? `Utworzono korektę ${res.document.doc_number} — oczekuje na zatwierdzenie Kierownika.`
          : `Wystawiono i zatwierdzono korektę ${res.document.doc_number}.`,
        'info'
      );
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="h-full flex flex-col gap-3">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('POS')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              tab === 'POS' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <ShoppingCart className="w-4 h-4" /> Tryb Kasowy (POS Dotykowy)
          </button>
          <button
            type="button"
            onClick={() => setTab('LIST')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              tab === 'LIST' ? 'bg-indigo-600 text-white shadow' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" /> Rejestr Dokumentów Sprzedaży i Zamówień ({data.documents.length})
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {data.settings.offline_mode === 'true' && (
            <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 font-semibold flex items-center gap-1">
              <WifiOff className="w-3.5 h-3.5" /> Praca ciągła POS w Trybie Offline
            </span>
          )}
          <span className="text-slate-400">
            Drukarka fiskalna: <strong className="text-emerald-400">ONLINE</strong> • Terminal:{' '}
            <strong className="text-emerald-400">ECR-EFT AKTYWNY</strong>
          </span>
        </div>
      </div>

      {tab === 'POS' ? (
        /* TOUCH POS WORKSTATION */
        <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-3">
          {/* Left 7 cols: Barcode Scanner + Category Tiles + Touch Product Grid */}
          <div className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col min-h-0">
            <form onSubmit={handleBarcodeEnter} className="flex gap-2 mb-3">
              <div className="relative flex-1">
                <Barcode className="w-4 h-4 text-emerald-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={eanInput}
                  onChange={(e) => setEanInput(e.target.value)}
                  placeholder="Zeskanuj czytnikiem kod EAN / wpisz nazwę lub SKU i naciśnij Enter..."
                  className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl pl-10 pr-4 py-2 text-sm text-white focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const sample = data.products[Math.floor(Math.random() * (data.products.length - 1))];
                  if (sample) {
                    addToCart(sample);
                    notify(`Czytnik Zebra DS2208: zeskanowano EAN ${sample.ean}`, 'info');
                  }
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Barcode className="w-4 h-4" /> Symuluj skan EAN
              </button>
            </form>

            {/* Touch Categories */}
            <div className="flex gap-1.5 overflow-x-auto pb-2 mb-2">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Product Touch Tiles */}
            <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2.5 pr-1 content-start">
              {filteredPosProducts.map((p) => {
                const lowStock = p.min_stock > 0 && p.stock_main <= p.min_stock;
                return (
                  <div
                    key={p.id}
                    className="bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-indigo-500/60 rounded-xl p-3 flex flex-col justify-between transition group"
                  >
                    <div
                      onClick={() => addToCart(p)}
                      className="cursor-pointer flex-1 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
                          <span>{p.sku}</span>
                          <span>VAT {p.vat_rate}%</span>
                        </div>
                        <div className="text-xs font-bold text-white leading-snug line-clamp-2 mb-2 group-hover:text-indigo-300">
                          {p.name}
                        </div>
                      </div>
                      <div className="flex items-end justify-between mt-1">
                        <div>
                          <div className="text-[10px] text-slate-500">Cena brutto</div>
                          <div className="text-base font-black text-emerald-400">
                            {p.sale_price_gross.toFixed(2)} zł
                          </div>
                        </div>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                            lowStock ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          Sklep: {p.stock_main} {p.unit}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setBranchPreviewProd(p)}
                      className="mt-2 pt-1.5 border-t border-slate-800/80 text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <MapPin className="w-3 h-3" /> Stany w innych oddziałach (
                      {p.stock_main + p.stock_warehouse + p.stock_gallery})
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 5 cols: POS Receipt Cart, Loyalty/Customer, Discount, Return toggle & Terminal Checkout */}
          <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-col min-h-0 justify-between">
            {/* Customer & Loyalty Card Bar */}
            <div className="space-y-2 mb-2">
              <div className="flex gap-1.5">
                <select
                  value={selectedContractorId || ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    setSelectedContractorId(id);
                    const c = data.contractors.find((x) => x.id === id);
                    if (c) setDiscountPct(c.discount_percent || 0);
                  }}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="">Klient detaliczny (anonimowy)</option>
                  {data.contractors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.loyalty_card ? `[${c.loyalty_card} • -${c.discount_percent}%]` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setIsReturnMode((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer border ${
                    isReturnMode
                      ? 'bg-rose-600 border-rose-500 text-white'
                      : 'bg-slate-950 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" /> {isReturnMode ? 'TRYB ZWROTU' : 'Zwrot'}
                </button>
              </div>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={loyaltySearch}
                  onChange={(e) => setLoyaltySearch(e.target.value)}
                  placeholder="Karta stałego klienta (np. KARTA-990012) lub NIP..."
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleScanLoyaltyCard}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 text-xs font-semibold cursor-pointer"
                >
                  Użyj karty
                </button>
              </div>
            </div>

            {/* Cart Lines */}
            <div className="flex-1 overflow-y-auto bg-slate-950 border border-slate-800 rounded-xl p-2 space-y-1.5 my-1">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-500 text-xs py-10">
                  <ShoppingCart className="w-8 h-8 mb-2 opacity-40" />
                  Kliknij kafelek towaru lub zeskanuj kod EAN czytnikiem
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.product.id}
                    className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="font-semibold text-white truncate">{item.product.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {item.product.sale_price_gross.toFixed(2)} zł × {item.qty} {item.product.unit}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev
                              .map((c) => (c.product.id === item.product.id ? { ...c, qty: c.qty - 1 } : c))
                              .filter((c) => c.qty !== 0)
                          )
                        }
                        className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span
                        className={`w-7 text-center font-bold ${
                          item.qty < 0 ? 'text-rose-400' : 'text-white'
                        }`}
                      >
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((c) => (c.product.id === item.product.id ? { ...c, qty: c.qty + 1 } : c))
                          )
                        }
                        className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <div className="w-20 text-right font-bold text-emerald-400">
                        {(item.qty * item.product.sale_price_gross).toFixed(2)} zł
                      </div>
                      <button
                        type="button"
                        onClick={() => setCart((prev) => prev.filter((c) => c.product.id !== item.product.id))}
                        className="text-slate-500 hover:text-rose-400 pl-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Document Type, Discount & Grand Total */}
            <div className="space-y-2.5 pt-2">
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    ['PA', 'Paragon'],
                    ['FV', 'Faktura VAT'],
                    ['FZAL', 'Zaliczkowa'],
                    ['ZK', 'Zamówienie'],
                  ] as const
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setDocType(code)}
                    className={`py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      docType === code
                        ? 'bg-indigo-600 border-indigo-500 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5">
                  <Percent className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-[11px] text-slate-400">Rabat %:</span>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={discountPct}
                    onChange={(e) => {
                      setDiscountPct(Number(e.target.value));
                      setManagerApprovedBy('');
                    }}
                    className="w-14 bg-transparent text-right text-xs font-bold text-white focus:outline-none"
                  />
                </div>
                <input
                  type="text"
                  value={nipOnReceipt}
                  onChange={(e) => setNipOnReceipt(e.target.value)}
                  placeholder="NIP na paragonie (opcjonalnie)"
                  className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                />
              </div>

              {needsManagerOverride && (
                <div className="text-[11px] text-amber-300 bg-amber-950/50 border border-amber-700/50 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                  <span>Rabat &gt;{maxCashierDisc}% wymaga PIN-u Kierownika</span>
                  <button
                    type="button"
                    onClick={() => setShowManagerPinModal(true)}
                    className="underline font-bold cursor-pointer"
                  >
                    Autoryzuj PIN
                  </button>
                </div>
              )}

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between">
                <div className="text-xs text-slate-400 space-y-0.5">
                  <div>Netto: {totals.net.toFixed(2)} zł</div>
                  <div>VAT: {totals.vat.toFixed(2)} zł</div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">Do zapłaty brutto</div>
                  <div className="text-2xl font-black text-emerald-400">{totals.gross.toFixed(2)} PLN</div>
                </div>
              </div>

              <button
                type="button"
                onClick={startCheckout}
                className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <CreditCard className="w-5 h-5" />
                ZAPŁAĆ I FISKALIZUJ (TERMINAL / GOTÓWKA)
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* SALES DOCUMENTS TABLE (UPPER) + DETAILS PANE (LOWER) */
        <div className="flex-1 min-h-0 flex flex-col gap-3">
          {/* Upper Table */}
          <div className="flex-[3] min-h-0 bg-slate-900 border border-slate-800 rounded-xl flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  ['ALL', 'Wszystkie'],
                  ['PA', 'Paragony (PA)'],
                  ['FV', 'Faktury VAT (FV)'],
                  ['FZAL', 'Zaliczkowe'],
                  ['FKOR', 'Korekty (FKOR)'],
                  ['ZK', 'Zamówienia (ZK)'],
                ].map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setListFilter(code)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      listFilter === code ? 'bg-indigo-600 text-white' : 'bg-slate-950 text-slate-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  placeholder="Szukaj numeru, klienta, NIP..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 sticky top-0">
                  <tr>
                    <th className="p-2.5">Numer dokumentu</th>
                    <th className="p-2.5">Typ</th>
                    <th className="p-2.5">Kontrahent</th>
                    <th className="p-2.5">Data</th>
                    <th className="p-2.5 text-right">Brutto</th>
                    <th className="p-2.5">Płatność</th>
                    <th className="p-2.5">Status / KSeF</th>
                  </tr>
                </thead>
                <tbody>
                  {salesDocs.map((d) => {
                    const active = selectedDoc?.id === d.id;
                    return (
                      <tr
                        key={d.id}
                        onClick={() => setSelectedDocId(d.id)}
                        className={`border-b border-slate-800/70 cursor-pointer transition ${
                          active ? 'bg-indigo-600/20 text-white' : 'hover:bg-slate-800/50 text-slate-300'
                        }`}
                      >
                        <td className="p-2.5 font-mono font-bold">{d.doc_number}</td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded bg-slate-800 font-semibold">{d.doc_type}</span>
                        </td>
                        <td className="p-2.5 font-medium">{d.contractor_name}</td>
                        <td className="p-2.5">{d.issue_date}</td>
                        <td className="p-2.5 text-right font-bold">{d.total_gross.toFixed(2)} zł</td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              d.payment_status === 'PAID'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {d.payment_status === 'PAID' ? 'OPŁACONY' : 'DO ZAPŁATY'}
                          </span>
                        </td>
                        <td className="p-2.5">
                          {d.status !== 'APPROVED' ? (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                              {d.status === 'SZKIC_AI' ? 'SZKIC AI (DO AKCEPTACJI)' : 'KOREKTA DO AKCEPTACJI'}
                            </span>
                          ) : d.ksef_status === 'SENT' ? (
                            <span className="text-emerald-400 font-mono text-[11px]">KSeF OK</span>
                          ) : d.ksef_status === 'OFFLINE_QUEUE' ? (
                            <span className="text-amber-400 text-[11px]">Kolejka Offline KSeF</span>
                          ) : (
                            <span className="text-slate-500 text-[11px]">Fiskalny / Lokalny</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Lower Details Pane */}
          <div className="flex-[2] min-h-0 bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-y-auto">
            {selectedDoc ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div>
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <span>Szczegóły dokumentu: {selectedDoc.doc_number}</span>
                      <span className="text-xs text-slate-400">({selectedDoc.contractor_name})</span>
                    </div>
                    <div className="text-xs text-slate-400">
                      Wystawił: {selectedDoc.cashier_name} • Płatność: {selectedDoc.payment_method} • Uwagi:{' '}
                      {selectedDoc.notes || 'brak'}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedDoc.status !== 'APPROVED' &&
                      (selectedDoc.status === 'SZKIC_AI' || ['OWNER', 'MANAGER'].includes(user.role)) && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.approveDocument(selectedDoc.id);
                            await onRefresh();
                            notify(`Zatwierdzono dokument ${selectedDoc.doc_number}`, 'success');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Zatwierdź dokument
                        </button>
                      )}
                    {selectedDoc.doc_type === 'ZK' && (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await api.convertDocument(selectedDoc.id, 'PA');
                            await onRefresh();
                            notify(`Zamówienie zrealizowane paragonem ${r.docNumber}`, 'success');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" /> Wydaj jako Paragon
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await api.convertDocument(selectedDoc.id, 'FV');
                            await onRefresh();
                            notify(`Zamówienie przekształcone w fakturę ${r.docNumber}`, 'success');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" /> Przekształć w Fakturę VAT
                        </button>
                      </>
                    )}
                    {['FV', 'PA'].includes(selectedDoc.doc_type) && selectedDoc.status === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => handleQuickCorrection(selectedDoc)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600/20 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Wystaw korektę zwrotu
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPrintDoc(selectedDoc)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> Wydruk / PDF
                    </button>
                  </div>
                </div>

                <table className="w-full text-xs">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-1.5 text-left">SKU</th>
                      <th className="py-1.5 text-left">Pozycja</th>
                      <th className="py-1.5 text-right">Ilość</th>
                      <th className="py-1.5 text-right">Cena netto</th>
                      <th className="py-1.5 text-right">VAT</th>
                      <th className="py-1.5 text-right">Wartość brutto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDoc.items.map((it, i) => {
                      const gross = Number(it.qty) * Number(it.priceNet) * (1 + Number(it.vatRate ?? 23) / 100);
                      return (
                        <tr key={i} className="border-b border-slate-800/50">
                          <td className="py-1.5 font-mono text-slate-400">{it.sku}</td>
                          <td className="py-1.5 text-white">{it.name}</td>
                          <td className="py-1.5 text-right">{it.qty}</td>
                          <td className="py-1.5 text-right">{Number(it.priceNet).toFixed(2)} zł</td>
                          <td className="py-1.5 text-right">{it.vatRate ?? 23}%</td>
                          <td className="py-1.5 text-right font-semibold">{gross.toFixed(2)} zł</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-xs text-slate-500">Wybierz dokument z tabeli powyżej, aby zobaczyć szczegóły.</div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Podgląd stanów w innych punktach sprzedaży firmy */}
      {branchPreviewProd && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="text-sm font-bold text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-indigo-400" />
              Dostępność w punktach sprzedaży firmy
            </div>
            <div className="text-xs text-slate-300 font-semibold">{branchPreviewProd.name}</div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span>Sklep Główny (bieżące stanowisko POS)</span>
                <strong className="text-emerald-400">
                  {branchPreviewProd.stock_main} {branchPreviewProd.unit}
                </strong>
              </div>
              <div className="flex justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span>Magazyn Centralny</span>
                <strong className="text-indigo-300">
                  {branchPreviewProd.stock_warehouse} {branchPreviewProd.unit}
                </strong>
              </div>
              <div className="flex justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span>Punkt Handlowy Galeria</span>
                <strong className="text-indigo-300">
                  {branchPreviewProd.stock_gallery} {branchPreviewProd.unit}
                </strong>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setBranchPreviewProd(null)}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                Zamknij
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Komunikacja z Terminalem Płatniczym ECR-EFT / Gotówka */}
      {showTerminalModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-emerald-400" />
              Finalizacja płatności — {totals.gross.toFixed(2)} PLN
            </h3>

            {terminalStep === 'SELECT' && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ['TERMINAL_CARD', 'Terminal: Karta'],
                    ['BLIK', 'Terminal: BLIK'],
                    ['CASH', 'Gotówka'],
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setPaymentMethod(k as any)}
                      className={`py-3 px-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        paymentMethod === k
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {paymentMethod === 'CASH' ? (
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2 text-xs">
                    <label className="block text-slate-400">Otrzymana gotówka od klienta (PLN):</label>
                    <input
                      type="number"
                      step="0.01"
                      value={cashGiven}
                      onChange={(e) => setCashGiven(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-base font-bold text-white"
                    />
                    <div className="flex justify-between pt-1 text-sm">
                      <span className="text-slate-400">Reszta do wydania:</span>
                      <strong className="text-amber-400">
                        {Math.max(0, (parseFloat(cashGiven) || 0) - totals.gross).toFixed(2)} PLN
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div className="bg-slate-950 border border-emerald-800/50 rounded-xl p-3 text-xs text-slate-300">
                    Kwota <strong>{totals.gross.toFixed(2)} PLN</strong> zostanie automatycznie przesłana protokołem ECR-EFT na terminal płatniczy{' '}
                    <span className="text-emerald-400 font-semibold">Ingenico Lane 3000</span> bez ręcznego przepisywania.
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowTerminalModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Anuluj
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      finalizeSale(
                        paymentMethod === 'CASH'
                          ? 'Gotówka w kasie'
                          : paymentMethod === 'BLIK'
                          ? 'Terminal płatniczy (BLIK)'
                          : 'Terminal płatniczy (Karta)'
                      )
                    }
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                  >
                    {paymentMethod === 'CASH' ? 'Zatwierdź gotówkę i drukuj' : 'Wyślij kwotę na terminal'}
                  </button>
                </div>
              </>
            )}

            {terminalStep === 'SENDING' && (
              <div className="py-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-full border-4 border-emerald-500 border-t-transparent animate-spin mx-auto" />
                <div className="text-sm font-bold text-white">
                  Przesłano {totals.gross.toFixed(2)} PLN na terminal Ingenico...
                </div>
                <div className="text-xs text-slate-400">Oczekiwanie na zbliżenie karty / kod BLIK klienta</div>
              </div>
            )}

            {terminalStep === 'DONE' && (
              <div className="py-8 text-center space-y-2">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <div className="text-sm font-bold text-emerald-300">Transakcja zaakceptowana • Fiskalizacja OK</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Autoryzacja wysokiego rabatu PIN-em Kierownika */}
      {showManagerPinModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form
            onSubmit={handleManagerPinVerify}
            className="bg-slate-900 border border-amber-600/60 rounded-2xl max-w-sm w-full p-6 space-y-4"
          >
            <div className="text-sm font-bold text-amber-300 flex items-center gap-2">
              <UserCheck className="w-5 h-5" />
              Wymagana autoryzacja Kierownika
            </div>
            <p className="text-xs text-slate-300">
              Nadanie rabatu <strong>{discountPct}%</strong> przekracza limit stanowiska kasowego ({maxCashierDisc}%). Poproś Kierownika (PIN: <code>2222</code>) lub Właściciela (PIN: <code>1111</code>) o podanie kodu PIN:
            </p>
            <input
              type="password"
              value={managerPin}
              onChange={(e) => setManagerPin(e.target.value)}
              placeholder="Kod PIN Kierownika..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-center font-mono text-lg text-white"
              autoFocus
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowManagerPinModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                Zatwierdź rabat
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
