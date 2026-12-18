import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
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

  const [listFilter, setListFilter] = useState<string>('ALL');
  const [listSearch, setListSearch] = useState<string>('');
  const [selectedDocId, setSelectedDocId] = useState<number | null>(data.documents[0]?.id || null);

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

  const [branchPreviewProd, setBranchPreviewProd] = useState<Product | null>(null);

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
    const exact = data.products.find((p) => p.ean === q || p.sku.toLowerCase() === q.toLowerCase());
    if (exact) {
      addToCart(exact);
      setEanInput('');
      notify(`Dodano z czytnika: ${exact.name}`, 'info');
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
      notify(`Przypisano kontrahenta: ${found.name} (Rabat: ${found.discount_percent}%)`, 'success');
      setLoyaltySearch('');
    } else {
      notify('Nie odnaleziono karty lojalnościowej ani NIP.', 'error');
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
      notify('Brak pozycji na paragonie / dokumencie.', 'error');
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
        await new Promise((r) => setTimeout(r, 850));
      }
      const effectiveType = isReturnMode && totals.gross < 0 ? 'FKOR' : docType;
      const res = await api.createDocument({
        doc_type: effectiveType,
        contractor_id: selectedContractor?.id || null,
        contractor_name:
          selectedContractor?.name ||
          (nipOnReceipt ? `Nabywca NIP ${nipOnReceipt}` : 'Sprzedaż detaliczna (Paragon)'),
        contractor_nip: selectedContractor?.nip || nipOnReceipt,
        discount_percent: discountPct,
        manager_override: Boolean(managerApprovedBy),
        payment_method: methodLabel,
        payment_status: effectiveType === 'ZK' ? 'UNPAID' : 'PAID',
        notes: managerApprovedBy
          ? `Rabat autoryzowany przez: ${managerApprovedBy}`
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
        notify(`Zatwierdzono i zafiskalizowano: ${res.document.doc_number}`, 'success');
        onPrintDoc(res.document);
      }, 550);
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
      notify(`Rabat zatwierdzony (${res.approvedBy})`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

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
          ? `Utworzono korektę ${res.document.doc_number} (do akceptacji Kierownika).`
          : `Zarejestrowano korektę ${res.document.doc_number}.`,
        'info'
      );
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Classic Sub-toolbar */}
      <div className="erp-panel px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 bg-[#f5f7fa]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('POS')}
            className={tab === 'POS' ? 'erp-btn-primary' : 'erp-btn'}
          >
            <ShoppingCart className="w-3.5 h-3.5" /> Stanowisko Kasowe POS
          </button>
          <button
            type="button"
            onClick={() => setTab('LIST')}
            className={tab === 'LIST' ? 'erp-btn-primary' : 'erp-btn'}
          >
            <FileText className="w-3.5 h-3.5" /> Rejestr Dokumentów Sprzedaży i Zamówień ({data.documents.length})
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#475569]">
          {data.settings.offline_mode === 'true' && (
            <span className="erp-badge-warn flex items-center gap-1">
              <WifiOff className="w-3 h-3" /> Praca lokalna Offline
            </span>
          )}
          <span>
            Drukarka fiskalna: <strong className="text-[#1f5932]">Posnet ONLINE</strong> • Terminal:{' '}
            <strong className="text-[#1f5932]">ECR-EFT Gotowy</strong>
          </span>
        </div>
      </div>

      {tab === 'POS' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-2">
          {/* Left 7 cols: Barcode input + Categories + Product Tiles */}
          <div className="xl:col-span-7 erp-panel flex flex-col min-h-0 overflow-hidden">
            <div className="erp-panel-header flex items-center justify-between">
              <span>Wybór asortymentu i obsługa czytnika kodów EAN</span>
              <span className="text-[11px] font-normal text-[#475569]">Magazyn: Sklep Główny</span>
            </div>

            <div className="p-2.5 flex-1 flex flex-col min-h-0">
              <form onSubmit={handleBarcodeEnter} className="flex gap-1.5 mb-2">
                <div className="relative flex-1">
                  <Barcode className="w-4 h-4 text-[#1d467d] absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={eanInput}
                    onChange={(e) => setEanInput(e.target.value)}
                    placeholder="Zeskanuj kod kreskowy EAN lub wpisz symbol SKU / nazwę..."
                    className="erp-input w-full !pl-8"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const sample = data.products[Math.floor(Math.random() * (data.products.length - 1))];
                    if (sample) {
                      addToCart(sample);
                      notify(`Czytnik EAN: ${sample.ean} (${sample.name})`, 'info');
                    }
                  }}
                  className="erp-btn shrink-0"
                >
                  <Barcode className="w-3.5 h-3.5 text-[#1d467d]" /> Symuluj czytnik EAN
                </button>
              </form>

              <div className="flex gap-1 overflow-x-auto pb-2 mb-1.5 border-b border-[#e1e6ed]">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={categoryFilter === cat ? 'erp-btn-primary !py-1' : 'erp-btn !py-1'}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2 pr-1 content-start">
                {filteredPosProducts.map((p) => {
                  const lowStock = p.min_stock > 0 && p.stock_main <= p.min_stock;
                  return (
                    <div
                      key={p.id}
                      className="bg-[#f8fafc] hover:bg-[#edf3fb] border border-[#c5ccd6] hover:border-[#1d467d] rounded-[2px] p-2.5 flex flex-col justify-between transition"
                    >
                      <div
                        onClick={() => addToCart(p)}
                        className="cursor-pointer flex-1 flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center justify-between text-[10px] font-mono text-[#64748b] mb-1">
                            <span>{p.sku}</span>
                            <span>VAT {p.vat_rate}%</span>
                          </div>
                          <div className="text-xs font-bold text-[#1e242b] leading-snug line-clamp-2 mb-2">
                            {p.name}
                          </div>
                        </div>
                        <div className="flex items-end justify-between border-t border-[#e1e6ed] pt-1.5">
                          <div>
                            <div className="text-[10px] text-[#64748b]">Brutto</div>
                            <div className="text-sm font-black text-[#1f5932]">
                              {p.sale_price_gross.toFixed(2)} zł
                            </div>
                          </div>
                          <span className={lowStock ? 'erp-badge-danger' : 'erp-badge-neutral'}>
                            Stan: {p.stock_main} {p.unit}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setBranchPreviewProd(p)}
                        className="mt-1.5 pt-1 border-t border-[#e1e6ed] text-[10px] text-[#1d467d] hover:underline flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <MapPin className="w-3 h-3" /> Inne oddziały ({p.stock_main + p.stock_warehouse + p.stock_gallery})
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right 5 cols: Receipt Cart & Payment */}
          <div className="xl:col-span-5 erp-panel flex flex-col min-h-0 overflow-hidden">
            <div className="erp-panel-header flex items-center justify-between">
              <span>Bieżący dokument kasowy</span>
              <button
                type="button"
                onClick={() => setIsReturnMode((v) => !v)}
                className={isReturnMode ? 'erp-btn-danger !py-0.5 !px-2' : 'erp-btn !py-0.5 !px-2'}
              >
                <RotateCcw className="w-3 h-3" /> {isReturnMode ? 'TRYB ZWROTU AKTYWNY' : 'Tryb zwrotu'}
              </button>
            </div>

            <div className="p-2.5 flex-1 flex flex-col min-h-0 justify-between">
              {/* Customer & Loyalty */}
              <div className="space-y-1.5 mb-2">
                <select
                  value={selectedContractorId || ''}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    setSelectedContractorId(id);
                    const c = data.contractors.find((x) => x.id === id);
                    if (c) setDiscountPct(c.discount_percent || 0);
                  }}
                  className="erp-input w-full"
                >
                  <option value="">Klient detaliczny (sprzedaż paragonowa)</option>
                  {data.contractors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.loyalty_card ? `[${c.loyalty_card} • rabat ${c.discount_percent}%]` : ''}
                    </option>
                  ))}
                </select>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={loyaltySearch}
                    onChange={(e) => setLoyaltySearch(e.target.value)}
                    placeholder="Karta klienta (np. KARTA-990012) lub NIP..."
                    className="erp-input flex-1"
                  />
                  <button type="button" onClick={handleScanLoyaltyCard} className="erp-btn">
                    Zastosuj kartę
                  </button>
                </div>
              </div>

              {/* Receipt Lines Table */}
              <div className="flex-1 overflow-y-auto border border-[#b8c2cf] bg-white rounded-[2px] my-1">
                {cart.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-[#64748b] text-xs py-10">
                    <ShoppingCart className="w-7 h-7 mb-1.5 opacity-40" />
                    Brak pozycji — wybierz towar z listy lub użyj czytnika EAN
                  </div>
                ) : (
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Pozycja</th>
                        <th className="text-center">Ilość</th>
                        <th className="text-right">Brutto</th>
                        <th className="w-6"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map((item) => (
                        <tr key={item.product.id}>
                          <td>
                            <div className="font-semibold truncate max-w-[180px]">{item.product.name}</div>
                            <div className="text-[10px] text-[#64748b]">
                              {item.product.sale_price_gross.toFixed(2)} zł / {item.product.unit}
                            </div>
                          </td>
                          <td>
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setCart((prev) =>
                                    prev
                                      .map((c) => (c.product.id === item.product.id ? { ...c, qty: c.qty - 1 } : c))
                                      .filter((c) => c.qty !== 0)
                                  )
                                }
                                className="erp-btn !p-1"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span
                                className={`w-6 text-center font-bold ${
                                  item.qty < 0 ? 'text-[#8c2020]' : 'text-[#1e242b]'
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
                                className="erp-btn !p-1"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="text-right font-bold">
                            {(item.qty * item.product.sale_price_gross).toFixed(2)} zł
                          </td>
                          <td>
                            <button
                              type="button"
                              onClick={() => setCart((prev) => prev.filter((c) => c.product.id !== item.product.id))}
                              className="text-[#8c2020] hover:opacity-75 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Totals & Checkout */}
              <div className="space-y-2 pt-2">
                <div className="grid grid-cols-4 gap-1">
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
                      className={docType === code ? 'erp-btn-primary justify-center !py-1' : 'erp-btn justify-center !py-1'}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <div className="flex items-center justify-between erp-input">
                    <span className="text-[11px] text-[#475569] flex items-center gap-1">
                      <Percent className="w-3 h-3 text-[#1d467d]" /> Rabat %:
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={80}
                      value={discountPct}
                      onChange={(e) => {
                        setDiscountPct(Number(e.target.value));
                        setManagerApprovedBy('');
                      }}
                      className="w-12 text-right font-bold focus:outline-none"
                    />
                  </div>
                  <input
                    type="text"
                    value={nipOnReceipt}
                    onChange={(e) => setNipOnReceipt(e.target.value)}
                    placeholder="NIP na paragonie"
                    className="erp-input"
                  />
                </div>

                {needsManagerOverride && (
                  <div className="p-2 rounded-[2px] bg-[#fdf3e1] border border-[#dfc088] text-[#784b08] text-[11px] flex items-center justify-between">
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

                <div className="bg-[#f3f5f8] border border-[#b8c2cf] rounded-[2px] p-2.5 flex items-center justify-between">
                  <div className="text-xs text-[#475569]">
                    <div>Wartość netto: {totals.net.toFixed(2)} zł</div>
                    <div>Podatek VAT: {totals.vat.toFixed(2)} zł</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase font-bold text-[#475569]">Do zapłaty brutto</div>
                    <div className="text-xl font-black text-[#1d467d]">{totals.gross.toFixed(2)} PLN</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={startCheckout}
                  className="erp-btn-success w-full justify-center !py-2.5 !text-sm"
                >
                  <CreditCard className="w-4 h-4" /> Zatwierdź płatność i fiskalizuj (Terminal / Gotówka)
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* UPPER DATA GRID + LOWER DETAIL PANE */
        <div className="flex-1 min-h-0 flex flex-col gap-2">
          <div className="flex-[3] min-h-0 erp-panel flex flex-col overflow-hidden">
            <div className="p-2 bg-[#f5f7fa] border-b border-[#b8c2cf] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 flex-wrap">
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
                    className={listFilter === code ? 'erp-btn-primary !py-1' : 'erp-btn !py-1'}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  placeholder="Filtruj po numerze, kontrahencie, NIP..."
                  className="erp-input w-full !pl-8"
                />
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Numer dokumentu</th>
                    <th>Typ</th>
                    <th>Kontrahent / Nabywca</th>
                    <th>Data wystawienia</th>
                    <th className="text-right">Netto</th>
                    <th className="text-right">Brutto</th>
                    <th>Rozliczenie</th>
                    <th>Status KSeF / Akceptacja</th>
                  </tr>
                </thead>
                <tbody>
                  {salesDocs.map((d) => {
                    const active = selectedDoc?.id === d.id;
                    return (
                      <tr
                        key={d.id}
                        onClick={() => setSelectedDocId(d.id)}
                        onDoubleClick={() => onPrintDoc(d)}
                        className={`cursor-pointer ${active ? 'erp-row-selected' : ''}`}
                      >
                        <td className="font-mono font-bold">{d.doc_number}</td>
                        <td>
                          <span className="erp-badge-neutral">{d.doc_type}</span>
                        </td>
                        <td>{d.contractor_name}</td>
                        <td>{d.issue_date}</td>
                        <td className="text-right">{d.total_net.toFixed(2)} zł</td>
                        <td className="text-right font-bold">{d.total_gross.toFixed(2)} zł</td>
                        <td>
                          <span className={d.payment_status === 'PAID' ? 'erp-badge-ok' : 'erp-badge-warn'}>
                            {d.payment_status === 'PAID' ? 'Opłacony' : 'Należność'}
                          </span>
                        </td>
                        <td>
                          {d.status !== 'APPROVED' ? (
                            <span className="erp-badge-warn">
                              {d.status === 'SZKIC_AI' ? 'Szkic AI (do zatwierdzenia)' : 'Korekta do akceptacji'}
                            </span>
                          ) : d.ksef_status === 'SENT' ? (
                            <span className="erp-badge-ok">KSeF UPO OK</span>
                          ) : d.ksef_status === 'OFFLINE_QUEUE' ? (
                            <span className="erp-badge-warn">Kolejka Offline24</span>
                          ) : (
                            <span className="text-[#64748b]">Fiskalny / Lokalny</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex-[2] min-h-0 erp-panel flex flex-col overflow-hidden">
            <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
              <span>
                Podgląd pozycji dokumentu: {selectedDoc ? `${selectedDoc.doc_number} (${selectedDoc.contractor_name})` : '—'}
              </span>
              {selectedDoc && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedDoc.status !== 'APPROVED' &&
                    (selectedDoc.status === 'SZKIC_AI' || ['OWNER', 'MANAGER'].includes(user.role)) && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.approveDocument(selectedDoc.id);
                          await onRefresh();
                          notify(`Zatwierdzono dokument ${selectedDoc.doc_number}`, 'success');
                        }}
                        className="erp-btn-success !py-1"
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
                          notify(`Zrealizowano paragonem ${r.docNumber}`, 'success');
                        }}
                        className="erp-btn !py-1"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" /> Realizuj jako Paragon
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await api.convertDocument(selectedDoc.id, 'FV');
                          await onRefresh();
                          notify(`Wystawiono fakturę ${r.docNumber}`, 'success');
                        }}
                        className="erp-btn !py-1"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" /> Wystaw Fakturę VAT
                      </button>
                    </>
                  )}
                  {['FV', 'PA'].includes(selectedDoc.doc_type) && selectedDoc.status === 'APPROVED' && (
                    <button
                      type="button"
                      onClick={() => handleQuickCorrection(selectedDoc)}
                      className="erp-btn-danger !py-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Wystaw korektę zwrotu
                    </button>
                  )}
                  <button type="button" onClick={() => onPrintDoc(selectedDoc)} className="erp-btn-primary !py-1">
                    <Printer className="w-3.5 h-3.5" /> Wydruk / PDF z QR
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto">
              {selectedDoc ? (
                <div>
                  <div className="px-3 py-1.5 bg-[#f8fafc] border-b border-[#e1e6ed] text-xs text-[#475569]">
                    Wystawił: <strong>{selectedDoc.cashier_name}</strong> • Forma płatności:{' '}
                    <strong>{selectedDoc.payment_method}</strong> • Uwagi: {selectedDoc.notes || 'brak'}
                  </div>
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Symbol SKU</th>
                        <th>Nazwa towaru / usługi</th>
                        <th className="text-right">Ilość</th>
                        <th className="text-right">Cena netto</th>
                        <th className="text-right">Stawka VAT</th>
                        <th className="text-right">Wartość brutto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedDoc.items.map((it, i) => {
                        const gross = Number(it.qty) * Number(it.priceNet) * (1 + Number(it.vatRate ?? 23) / 100);
                        return (
                          <tr key={i}>
                            <td className="font-mono">{it.sku}</td>
                            <td>{it.name}</td>
                            <td className="text-right">{it.qty}</td>
                            <td className="text-right">{Number(it.priceNet).toFixed(2)} zł</td>
                            <td className="text-right">{it.vatRate ?? 23}%</td>
                            <td className="text-right font-bold">{gross.toFixed(2)} zł</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-4 text-xs text-[#64748b]">Zaznacz dokument w tabeli powyżej.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Stany w oddziałach */}
      {branchPreviewProd && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#8e9bab] rounded-[3px] max-w-md w-full shadow-lg overflow-hidden">
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Stany magazynowe w oddziałach firmy
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="font-bold text-[#1e242b]">{branchPreviewProd.name}</div>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Lokalizacja / Magazyn</th>
                    <th className="text-right">Dostępny stan</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Sklep Główny (bieżąca kasa)</td>
                    <td className="text-right font-bold">
                      {branchPreviewProd.stock_main} {branchPreviewProd.unit}
                    </td>
                  </tr>
                  <tr>
                    <td>Magazyn Centralny</td>
                    <td className="text-right font-bold">
                      {branchPreviewProd.stock_warehouse} {branchPreviewProd.unit}
                    </td>
                  </tr>
                  <tr>
                    <td>Punkt Handlowy Galeria</td>
                    <td className="text-right font-bold">
                      {branchPreviewProd.stock_gallery} {branchPreviewProd.unit}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="flex justify-end">
                <button type="button" onClick={() => setBranchPreviewProd(null)} className="erp-btn-primary">
                  Zamknij
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Terminal płatniczy ECR-EFT / Gotówka */}
      {showTerminalModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#8e9bab] rounded-[3px] max-w-md w-full shadow-lg overflow-hidden">
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Rozliczenie transakcji POS — Do zapłaty: {totals.gross.toFixed(2)} PLN
            </div>
            <div className="p-4 space-y-3 text-xs">
              {terminalStep === 'SELECT' && (
                <>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      ['TERMINAL_CARD', 'Terminal: Karta'],
                      ['BLIK', 'Terminal: BLIK'],
                      ['CASH', 'Gotówka'],
                    ].map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setPaymentMethod(k as any)}
                        className={paymentMethod === k ? 'erp-btn-primary justify-center !py-2.5' : 'erp-btn justify-center !py-2.5'}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {paymentMethod === 'CASH' ? (
                    <div className="bg-[#f4f6f9] border border-[#c5ccd6] p-3 space-y-2">
                      <label className="block font-semibold">Kwota otrzymana od klienta (PLN):</label>
                      <input
                        type="number"
                        step="0.01"
                        value={cashGiven}
                        onChange={(e) => setCashGiven(e.target.value)}
                        className="erp-input w-full !text-base font-bold"
                      />
                      <div className="flex justify-between pt-1 text-sm">
                        <span>Reszta do wydania:</span>
                        <strong className="text-[#1f5932]">
                          {Math.max(0, (parseFloat(cashGiven) || 0) - totals.gross).toFixed(2)} PLN
                        </strong>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[#e8eff8] border border-[#9cb6db] p-3 text-[#143766]">
                      Kwota <strong>{totals.gross.toFixed(2)} PLN</strong> zostanie automatycznie przesłana na terminal{' '}
                      <strong>Ingenico Lane 3000 (ECR-EFT)</strong>.
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setShowTerminalModal(false)} className="erp-btn">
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
                      className="erp-btn-success"
                    >
                      {paymentMethod === 'CASH' ? 'Zatwierdź gotówkę i drukuj' : 'Prześlij kwotę na terminal'}
                    </button>
                  </div>
                </>
              )}

              {terminalStep === 'SENDING' && (
                <div className="py-6 text-center space-y-2">
                  <div className="w-9 h-9 rounded-full border-4 border-[#1d467d] border-t-transparent animate-spin mx-auto" />
                  <div className="font-bold">Komunikacja z terminalem Ingenico ({totals.gross.toFixed(2)} PLN)...</div>
                  <div className="text-[#64748b]">Oczekiwanie na autoryzację karty / BLIK</div>
                </div>
              )}

              {terminalStep === 'DONE' && (
                <div className="py-6 text-center space-y-2 text-[#1f5932]">
                  <CheckCircle2 className="w-10 h-10 mx-auto" />
                  <div className="font-bold">Płatność zatwierdzona • Wydruk fiskalny zakończony</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: PIN Kierownika */}
      {showManagerPinModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleManagerPinVerify}
            className="bg-white border border-[#8e9bab] rounded-[3px] max-w-sm w-full shadow-lg overflow-hidden"
          >
            <div className="bg-[#784b08] text-white px-4 py-2 text-xs font-bold flex items-center gap-1.5">
              <UserCheck className="w-4 h-4" /> Autoryzacja Kierownika (wysoki rabat)
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p>
                Rabat <strong>{discountPct}%</strong> przekracza uprawnienia kasjera ({maxCashierDisc}%). Wprowadź kod PIN Kierownika (<code>2222</code>) lub Właściciela (<code>1111</code>):
              </p>
              <input
                type="password"
                value={managerPin}
                onChange={(e) => setManagerPin(e.target.value)}
                placeholder="Kod PIN..."
                className="erp-input w-full text-center font-mono !text-base"
                autoFocus
                required
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowManagerPinModal(false)} className="erp-btn">
                  Anuluj
                </button>
                <button type="submit" className="erp-btn-primary">
                  Autoryzuj
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
