import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Barcode,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  FileUp,
  PackagePlus,
  Search,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';
import { BootstrapData, Product, UserAccount } from '../types';

interface Props {
  data: BootstrapData;
  user: UserAccount;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const SAMPLE_DELIVERY_XML = `<delivery supplier="Pol-Narzędzia EDI XML">
  <item sku="NARZ-002" qty="12" price="184.00" />
  <item sku="IT-001" qty="6" price="305.00" />
  <item sku="CHEM-001" qty="24" price="17.20" />
</delivery>`;

const SAMPLE_DELIVERY_CSV = `SKU;ILOSC;CENA_ZAKUPU_NETTO
NARZ-001;5;475.00
BHP-001;50;2.70
CHEM-002;20;15.80`;

export const WarehouseSection: React.FC<Props> = ({ data, user, onRefresh, notify }) => {
  const [tab, setTab] = useState<'SKU' | 'DOCS' | 'IMPORT' | 'INVENTORY'>('SKU');
  const isOperational = user.role === 'CASHIER' || user.role === 'WAREHOUSE';
  const canEditPrices = user.role === 'OWNER' || user.role === 'MANAGER';

  // SKU state
  const [search, setSearch] = useState('');
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [selectedProdId, setSelectedProdId] = useState<number | null>(data.products[0]?.id || null);
  const [showNewProdModal, setShowNewProdModal] = useState(false);
  const [newProd, setNewProd] = useState({
    sku: '',
    ean: '5901234000888',
    name: '',
    category: 'Elektronarzędzia',
    unit: 'szt.',
    vat_rate: 23,
    purchase_price_net: 100,
    sale_price_net: 150,
    stock_main: 5,
    stock_warehouse: 15,
    min_stock: 5,
    batch_no: 'PARTIA-2026/12',
    serial_no: '',
    expiry_date: '',
  });

  // Warehouse Docs state
  const [selectedWhDocId, setSelectedWhDocId] = useState<number | null>(data.warehouseDocs[0]?.id || null);
  const [showWhCreator, setShowWhCreator] = useState(false);
  const [whForm, setWhForm] = useState({
    doc_type: 'PZ' as 'PZ' | 'WZ' | 'RW' | 'PW' | 'MM',
    contractor_name: 'Pol-Narzędzia Dystrybucja Sp. z o.o.',
    source_branch: 'Magazyn Centralny',
    target_branch: 'Sklep Główny',
    sku: data.products[0]?.sku || 'NARZ-001',
    qty: 5,
    notes: '',
  });

  // Import state
  const [importFormat, setImportFormat] = useState<'XML' | 'CSV'>('XML');
  const [importSupplier, setImportSupplier] = useState('Pol-Narzędzia Dystrybucja EDI');
  const [importContent, setImportContent] = useState(SAMPLE_DELIVERY_XML);

  // Quick Barcode Inventory state
  const [invBranch, setInvBranch] = useState('Sklep Główny');
  const [invScanInput, setInvScanInput] = useState('');
  const [countedMap, setCountedMap] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    data.products.forEach((p) => {
      if (p.category !== 'Usługi') initial[p.sku] = p.stock_main;
    });
    return initial;
  });

  const filteredProducts = useMemo(() => {
    return data.products.filter((p) => {
      if (onlyAlerts && !(p.min_stock > 0 && p.stock_main <= p.min_stock)) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.ean.includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [data.products, search, onlyAlerts]);

  const selectedProduct: Product | null = useMemo(
    () => filteredProducts.find((p) => p.id === selectedProdId) || filteredProducts[0] || null,
    [filteredProducts, selectedProdId]
  );

  const lowStockCount = useMemo(
    () => data.products.filter((p) => p.min_stock > 0 && p.stock_main <= p.min_stock).length,
    [data.products]
  );

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createProduct(newProd);
      await onRefresh();
      setShowNewProdModal(false);
      notify(`Dodano nowy indeks towarowy ${newProd.sku}`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleCreateWhDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = data.products.find((p) => p.sku === whForm.sku);
    if (!prod) return;
    try {
      const res = await api.createWarehouseDoc({
        doc_type: whForm.doc_type,
        contractor_name: whForm.contractor_name,
        source_branch: whForm.source_branch,
        target_branch: whForm.target_branch,
        notes: whForm.notes,
        items: [
          {
            sku: prod.sku,
            name: prod.name,
            qty: Number(whForm.qty),
            priceNet: prod.purchase_price_net ?? prod.sale_price_net,
          },
        ],
      });
      await onRefresh();
      setShowWhCreator(false);
      notify(`Zarejestrowano dokument magazynowy ${res.docNumber}`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleImportDelivery = async () => {
    try {
      const res = await api.importDeliveryFile({
        format: importFormat,
        supplierName: importSupplier,
        content: importContent,
      });
      await onRefresh();
      notify(`Zaimportowano ${res.importedCount} pozycji -> utworzono dokument ${res.pzNumber}`, 'success');
      setTab('DOCS');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleInventoryScan = (e: React.FormEvent) => {
    e.preventDefault();
    const q = invScanInput.trim();
    if (!q) return;
    const prod = data.products.find((p) => p.ean === q || p.sku.toLowerCase() === q.toLowerCase());
    if (prod) {
      setCountedMap((prev) => ({ ...prev, [prod.sku]: (prev[prod.sku] ?? 0) + 1 }));
      setInvScanInput('');
      notify(`Zliczono +1 szt.: ${prod.name}`, 'info');
    } else {
      notify('Nieznany kod EAN / SKU podczas inwentaryzacji.', 'error');
    }
  };

  const handleApproveInventory = async () => {
    try {
      const col = invBranch.includes('Magazyn')
        ? 'stock_warehouse'
        : invBranch.includes('Galeria')
        ? 'stock_gallery'
        : 'stock_main';

      const items = data.products
        .filter((p) => p.category !== 'Usługi')
        .map((p) => ({
          sku: p.sku,
          name: p.name,
          expectedQty: Number((p as any)[col] || 0),
          countedQty: Number(countedMap[p.sku] ?? (p as any)[col] ?? 0),
        }));

      const res = await api.submitInventory({ branch: invBranch, items });
      await onRefresh();
      notify(
        `Zatwierdzono inwentaryzację ${res.invNumber} (Nadwyżki PW: ${res.surplusCount}, Niedobory RW: ${res.shortageCount})`,
        'success'
      );
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const selectedWhDoc =
    data.warehouseDocs.find((w) => w.id === selectedWhDocId) || data.warehouseDocs[0] || null;

  return (
    <div className="h-full flex flex-col gap-3">
      {/* Section Header Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('SKU')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === 'SKU' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Boxes className="w-4 h-4" /> Kartoteka Asortymentu ({data.products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('DOCS')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === 'DOCS' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <ArrowLeftRight className="w-4 h-4" /> Dokumenty PZ / WZ / RW / PW / MM ({data.warehouseDocs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('IMPORT')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === 'IMPORT' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <FileUp className="w-4 h-4" /> Import Dostaw (XML / EDI / CSV)
          </button>
          <button
            type="button"
            onClick={() => setTab('INVENTORY')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === 'INVENTORY' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" /> Szybka Inwentaryzacja z Czytnikiem
          </button>
        </div>

        {lowStockCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setTab('SKU');
              setOnlyAlerts((v) => !v);
            }}
            className="px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5" /> Alerty stanów minimalnych: {lowStockCount}
          </button>
        )}
      </div>

      {tab === 'SKU' && (
        <div className="flex-1 min-h-0 flex flex-col gap-3">
          {/* Upper SKU Table */}
          <div className="flex-[3] min-h-0 bg-slate-900 border border-slate-800 rounded-xl flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="relative w-72">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Szukaj po nazwie, SKU, kodzie EAN, grupie..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white"
                  />
                </div>
                <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyAlerts}
                    onChange={(e) => setOnlyAlerts(e.target.checked)}
                    className="rounded"
                  />
                  Tylko stany poniżej minimum
                </label>
              </div>

              {user.role !== 'CASHIER' && (
                <button
                  type="button"
                  onClick={() => setShowNewProdModal(true)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <PackagePlus className="w-4 h-4" /> Dodaj towar / usługę (SKU)
                </button>
              )}
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 sticky top-0">
                  <tr>
                    <th className="p-2.5">Symbol SKU</th>
                    <th className="p-2.5">Kod EAN</th>
                    <th className="p-2.5">Nazwa towaru / usługi</th>
                    <th className="p-2.5">Grupa</th>
                    <th className="p-2.5 text-right">VAT</th>
                    {!isOperational && <th className="p-2.5 text-right">Zakup netto</th>}
                    <th className="p-2.5 text-right">Sprzedaż netto</th>
                    <th className="p-2.5 text-right">Brutto</th>
                    {!isOperational && <th className="p-2.5 text-right">Marża</th>}
                    <th className="p-2.5 text-right">Sklep</th>
                    <th className="p-2.5 text-right">Magazyn</th>
                    <th className="p-2.5">Partia / Ważność</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((p) => {
                    const low = p.min_stock > 0 && p.stock_main <= p.min_stock;
                    const active = selectedProduct?.id === p.id;
                    return (
                      <tr
                        key={p.id}
                        onClick={() => setSelectedProdId(p.id)}
                        className={`border-b border-slate-800/70 cursor-pointer ${
                          active ? 'bg-indigo-600/20 text-white' : 'hover:bg-slate-800/40 text-slate-300'
                        }`}
                      >
                        <td className="p-2.5 font-mono font-bold">{p.sku}</td>
                        <td className="p-2.5 font-mono text-slate-400">{p.ean}</td>
                        <td className="p-2.5 font-medium">{p.name}</td>
                        <td className="p-2.5">{p.category}</td>
                        <td className="p-2.5 text-right">{p.vat_rate}%</td>
                        {!isOperational && (
                          <td className="p-2.5 text-right text-slate-400">
                            {p.purchase_price_net?.toFixed(2)} zł
                          </td>
                        )}
                        <td className="p-2.5 text-right">{p.sale_price_net.toFixed(2)} zł</td>
                        <td className="p-2.5 text-right font-bold text-emerald-400">
                          {p.sale_price_gross.toFixed(2)} zł
                        </td>
                        {!isOperational && (
                          <td className="p-2.5 text-right text-indigo-300 font-semibold">{p.margin_percent}%</td>
                        )}
                        <td className={`p-2.5 text-right font-bold ${low ? 'text-rose-400' : 'text-white'}`}>
                          {p.stock_main} {low && '⚠'}
                        </td>
                        <td className="p-2.5 text-right">{p.stock_warehouse}</td>
                        <td className="p-2.5 text-[11px] text-slate-400">
                          {p.batch_no || '–'} {p.expiry_date ? `(do ${p.expiry_date})` : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Lower Detail Pane */}
          <div className="flex-[2] min-h-0 bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-y-auto">
            {selectedProduct && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-white">
                      Szczegóły kartoteki: {selectedProduct.name} ({selectedProduct.sku})
                    </h4>
                    {isOperational && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                        Widok operacyjny (ceny zakupu i marże ukryte)
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-slate-400">Sklep Główny</div>
                      <div className="text-base font-bold text-white">
                        {selectedProduct.stock_main} {selectedProduct.unit} (min. {selectedProduct.min_stock})
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-slate-400">Magazyn Centralny</div>
                      <div className="text-base font-bold text-indigo-300">
                        {selectedProduct.stock_warehouse} {selectedProduct.unit}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                      <div className="text-slate-400">Punkt Galeria</div>
                      <div className="text-base font-bold text-indigo-300">
                        {selectedProduct.stock_gallery} {selectedProduct.unit}
                      </div>
                    </div>
                  </div>
                  <div className="text-slate-400">
                    Partia: <strong className="text-slate-200">{selectedProduct.batch_no || 'Brak'}</strong> • Nr
                    seryjny: <strong className="text-slate-200">{selectedProduct.serial_no || 'Brak'}</strong> • Data
                    ważności: <strong className="text-slate-200">{selectedProduct.expiry_date || 'Bezterminowo'}</strong>
                  </div>
                  <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold text-indigo-300">
                        Opis produktu do internetu (e-commerce):
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.generateProductDescription(selectedProduct.id);
                          await onRefresh();
                          notify('Asystent AI wygenerował i zapisał nowy opis e-commerce.', 'success');
                        }}
                        className="text-[11px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" /> Generuj opis przez AI
                      </button>
                    </div>
                    <p className="text-slate-300 leading-relaxed">{selectedProduct.web_description || 'Brak opisu.'}</p>
                  </div>
                </div>

                {/* Quick Price Edit for Manager/Owner */}
                <div className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs space-y-2.5">
                  <div className="font-bold text-slate-200">Zarządzanie ceną i progiem minimalnym</div>
                  {canEditPrices ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const fd = new FormData(e.currentTarget);
                        await api.updateProduct(selectedProduct.id, {
                          ...selectedProduct,
                          sale_price_net: Number(fd.get('sale_price_net')),
                          purchase_price_net: Number(fd.get('purchase_price_net')),
                          min_stock: Number(fd.get('min_stock')),
                        });
                        await onRefresh();
                        notify(`Zaktualizowano cennik dla ${selectedProduct.sku}`, 'success');
                      }}
                      key={selectedProduct.id}
                      className="space-y-2"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-slate-400 mb-1">Cena zakupu netto</label>
                          <input
                            name="purchase_price_net"
                            type="number"
                            step="0.01"
                            defaultValue={selectedProduct.purchase_price_net ?? 0}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Cena sprzedaży netto</label>
                          <input
                            name="sale_price_net"
                            type="number"
                            step="0.01"
                            defaultValue={selectedProduct.sale_price_net}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Stan minimalny (alert)</label>
                        <input
                          name="min_stock"
                          type="number"
                          defaultValue={selectedProduct.min_stock}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
                      >
                        Zapisz zmiany cenowe
                      </button>
                    </form>
                  ) : (
                    <div className="text-slate-400 py-4">
                      Zmiana cen sprzedaży jest dostępna wyłącznie dla ról <strong>Administrator / Kierownik</strong> oraz{' '}
                      <strong>Właściciel</strong>.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'DOCS' && (
        <div className="flex-1 min-h-0 flex flex-col gap-3">
          <div className="flex-[3] min-h-0 bg-slate-900 border border-slate-800 rounded-xl flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-800 flex items-center justify-between">
              <div className="text-xs font-bold text-slate-300">
                Rejestr dokumentów magazynowych: Przyjęcia (PZ), Wydania (WZ), Rozchody/Przychody (RW/PW), Przesunięcia (MM)
              </div>
              <button
                type="button"
                onClick={() => setShowWhCreator(true)}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
              >
                + Wystaw dokument PZ / WZ / RW / PW / MM
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 sticky top-0">
                  <tr>
                    <th className="p-2.5">Numer</th>
                    <th className="p-2.5">Typ</th>
                    <th className="p-2.5">Kontrahent / Opis</th>
                    <th className="p-2.5">Z magazynu</th>
                    <th className="p-2.5">Do magazynu</th>
                    <th className="p-2.5">Data</th>
                    <th className="p-2.5">Powiązanie KSeF</th>
                  </tr>
                </thead>
                <tbody>
                  {data.warehouseDocs.map((w) => (
                    <tr
                      key={w.id}
                      onClick={() => setSelectedWhDocId(w.id)}
                      className={`border-b border-slate-800/70 cursor-pointer ${
                        selectedWhDoc?.id === w.id ? 'bg-indigo-600/20 text-white' : 'hover:bg-slate-800/40 text-slate-300'
                      }`}
                    >
                      <td className="p-2.5 font-mono font-bold">{w.doc_number}</td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 rounded bg-slate-800 font-bold">{w.doc_type}</span>
                      </td>
                      <td className="p-2.5">{w.contractor_name}</td>
                      <td className="p-2.5">{w.source_branch}</td>
                      <td className="p-2.5">{w.target_branch}</td>
                      <td className="p-2.5">{w.issue_date}</td>
                      <td className="p-2.5 font-mono text-emerald-400 text-[11px]">{w.ksef_source_number || '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex-[2] min-h-0 bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-y-auto text-xs">
            {selectedWhDoc && (
              <div className="space-y-2">
                <div className="font-bold text-white text-sm">
                  Pozycje dokumentu {selectedWhDoc.doc_number} ({selectedWhDoc.notes || 'Brak uwag'})
                </div>
                <div className="text-slate-400">Utworzył: {selectedWhDoc.created_by}</div>
                <table className="w-full">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-1 text-left">SKU</th>
                      <th className="py-1 text-left">Towar</th>
                      <th className="py-1 text-right">Ilość</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedWhDoc.items.map((it, idx) => (
                      <tr key={idx} className="border-b border-slate-800/50">
                        <td className="py-1.5 font-mono">{it.sku}</td>
                        <td className="py-1.5 text-white">{it.name}</td>
                        <td className="py-1.5 text-right font-bold">{it.qty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'IMPORT' && (
        <div className="flex-1 bg-slate-900 border border-slate-800 rounded-xl p-5 overflow-y-auto space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">
                Automatyczny import dostaw z plików (XML, EDI, Arkusze CSV)
              </h3>
              <p className="text-slate-400">
                Wczytaj plik dostawy od hurtowni — system automatycznie rozpozna kody SKU/EAN, zwiększy stany i wystawi dokument PZ.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setImportFormat('XML');
                  setImportContent(SAMPLE_DELIVERY_XML);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-indigo-300 font-semibold cursor-pointer"
              >
                Załaduj przykład XML/EDI
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportFormat('CSV');
                  setImportContent(SAMPLE_DELIVERY_CSV);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-emerald-300 font-semibold cursor-pointer"
              >
                Załaduj przykład Arkusza CSV
              </button>
              <label className="px-3 py-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 font-semibold cursor-pointer">
                Wczytaj plik z dysku...
                <input
                  type="file"
                  accept=".xml,.csv,.txt,.edi"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      const txt = String(reader.result || '');
                      setImportFormat(txt.trim().startsWith('<') ? 'XML' : 'CSV');
                      setImportContent(txt);
                    };
                    reader.readAsText(f);
                  }}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">Nazwa dostawcy na dokumencie PZ</label>
              <input
                type="text"
                value={importSupplier}
                onChange={(e) => setImportSupplier(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Format parsera</label>
              <select
                value={importFormat}
                onChange={(e) => setImportFormat(e.target.value as any)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="XML">XML / EDI Hurtownia</option>
                <option value="CSV">Arkusz kalkulacyjny CSV (SKU;ILOŚĆ;CENA)</option>
              </select>
            </div>
          </div>

          <textarea
            rows={9}
            value={importContent}
            onChange={(e) => setImportContent(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 font-mono text-xs text-emerald-300"
          />

          <button
            type="button"
            onClick={handleImportDelivery}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
          >
            Przetwórz plik dostawy i wygeneruj dokument PZ
          </button>
        </div>
      )}

      {tab === 'INVENTORY' && (
        <div className="flex-1 min-h-0 bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col gap-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">
                Szybka inwentaryzacja z czytnikiem kodów (bez zamykania sklepu)
              </h3>
              <p className="text-slate-400">
                Skanuj towary na półce — system na bieżąco wylicza różnice i automatycznie wystawia dokumenty PW/RW po akceptacji Kierownika.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={invBranch}
                onChange={(e) => setInvBranch(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
              >
                <option>Sklep Główny</option>
                <option>Magazyn Centralny</option>
                <option>Punkt Galeria</option>
              </select>
              <button
                type="button"
                onClick={handleApproveInventory}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" /> Zatwierdź arkusz i wyrównaj stany
              </button>
            </div>
          </div>

          <form onSubmit={handleInventoryScan} className="flex gap-2">
            <div className="relative flex-1">
              <Barcode className="w-4 h-4 text-emerald-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={invScanInput}
                onChange={(e) => setInvScanInput(e.target.value)}
                placeholder="Zeskanuj kod EAN lub wpisz SKU, aby zliczyć +1 szt. w spisie z natury..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-semibold cursor-pointer"
            >
              Zlicz skan
            </button>
          </form>

          <div className="flex-1 overflow-auto">
            <table className="w-full text-left">
              <thead className="bg-slate-950 text-slate-400 sticky top-0">
                <tr>
                  <th className="p-2">SKU</th>
                  <th className="p-2">Kod EAN</th>
                  <th className="p-2">Nazwa towaru</th>
                  <th className="p-2 text-right">Stan w systemie</th>
                  <th className="p-2 text-right">Spisano czytnikiem</th>
                  <th className="p-2 text-right">Różnica</th>
                </tr>
              </thead>
              <tbody>
                {data.products
                  .filter((p) => p.category !== 'Usługi')
                  .map((p) => {
                    const expected = invBranch.includes('Magazyn')
                      ? p.stock_warehouse
                      : invBranch.includes('Galeria')
                      ? p.stock_gallery
                      : p.stock_main;
                    const counted = countedMap[p.sku] ?? expected;
                    const diff = counted - expected;
                    return (
                      <tr key={p.id} className="border-b border-slate-800/60">
                        <td className="p-2 font-mono font-bold">{p.sku}</td>
                        <td className="p-2 font-mono text-slate-400">{p.ean}</td>
                        <td className="p-2 text-white">{p.name}</td>
                        <td className="p-2 text-right">{expected}</td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            value={counted}
                            onChange={(e) =>
                              setCountedMap((prev) => ({ ...prev, [p.sku]: Number(e.target.value) }))
                            }
                            className="w-20 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-right text-white font-bold"
                          />
                        </td>
                        <td
                          className={`p-2 text-right font-bold ${
                            diff > 0 ? 'text-emerald-400' : diff < 0 ? 'text-rose-400' : 'text-slate-500'
                          }`}
                        >
                          {diff > 0 ? `+${diff} (PW)` : diff < 0 ? `${diff} (RW)` : '0 (Zgodny)'}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: Dodawanie nowego towaru SKU */}
      {showNewProdModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateProduct}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-3 text-xs"
          >
            <h3 className="text-base font-bold text-white">Nowy towar / usługa w kartotece asortymentu</h3>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Symbol SKU</label>
                <input
                  type="text"
                  value={newProd.sku}
                  onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })}
                  placeholder="np. NARZ-010"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Kod kreskowy EAN</label>
                <input
                  type="text"
                  value={newProd.ean}
                  onChange={(e) => setNewProd({ ...newProd, ean: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Nazwa towaru</label>
              <input
                type="text"
                value={newProd.name}
                onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                required
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Grupa towarowa</label>
                <input
                  type="text"
                  value={newProd.category}
                  onChange={(e) => setNewProd({ ...newProd, category: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Stawka VAT %</label>
                <select
                  value={newProd.vat_rate}
                  onChange={(e) => setNewProd({ ...newProd, vat_rate: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option value={23}>23%</option>
                  <option value={8}>8%</option>
                  <option value={5}>5%</option>
                  <option value={0}>0%</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Stan minimalny</label>
                <input
                  type="number"
                  value={newProd.min_stock}
                  onChange={(e) => setNewProd({ ...newProd, min_stock: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Cena zakupu netto (PLN)</label>
                <input
                  type="number"
                  step="0.01"
                  value={newProd.purchase_price_net}
                  onChange={(e) => setNewProd({ ...newProd, purchase_price_net: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Cena sprzedaży netto (PLN)</label>
                <input
                  type="number"
                  step="0.01"
                  value={newProd.sale_price_net}
                  onChange={(e) => setNewProd({ ...newProd, sale_price_net: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Numer partii</label>
                <input
                  type="text"
                  value={newProd.batch_no}
                  onChange={(e) => setNewProd({ ...newProd, batch_no: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Data ważności (opcjonalnie)</label>
                <input
                  type="date"
                  value={newProd.expiry_date}
                  onChange={(e) => setNewProd({ ...newProd, expiry_date: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewProdModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer"
              >
                Zapisz w kartotece
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Wystawianie dokumentu magazynowego PZ / WZ / RW / PW / MM */}
      {showWhCreator && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateWhDoc}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-3 text-xs"
          >
            <h3 className="text-base font-bold text-white">Nowy dokument magazynowy</h3>
            <div>
              <label className="block text-slate-400 mb-1">Typ operacji magazynowej</label>
              <select
                value={whForm.doc_type}
                onChange={(e) => setWhForm({ ...whForm, doc_type: e.target.value as any })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
              >
                <option value="PZ">PZ — Przyjęcie zewnętrzne od dostawcy (+stan)</option>
                <option value="WZ">WZ — Wydanie zewnętrzne dla klienta (-stan)</option>
                <option value="MM">MM — Przesunięcie międzymagazynowe między oddziałami</option>
                <option value="RW">RW — Rozchód wewnętrzny (-stan)</option>
                <option value="PW">PW — Przychód wewnętrzny (+stan)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Oddział źródłowy</label>
                <select
                  value={whForm.source_branch}
                  onChange={(e) => setWhForm({ ...whForm, source_branch: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option>Magazyn Centralny</option>
                  <option>Sklep Główny</option>
                  <option>Punkt Galeria</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Oddział docelowy</label>
                <select
                  value={whForm.target_branch}
                  onChange={(e) => setWhForm({ ...whForm, target_branch: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option>Sklep Główny</option>
                  <option>Magazyn Centralny</option>
                  <option>Punkt Galeria</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Towar</label>
              <select
                value={whForm.sku}
                onChange={(e) => setWhForm({ ...whForm, sku: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
              >
                {data.products.map((p) => (
                  <option key={p.id} value={p.sku}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Ilość</label>
                <input
                  type="number"
                  min={1}
                  value={whForm.qty}
                  onChange={(e) => setWhForm({ ...whForm, qty: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Kontrahent / Opis</label>
                <input
                  type="text"
                  value={whForm.contractor_name}
                  onChange={(e) => setWhForm({ ...whForm, contractor_name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowWhCreator(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer"
              >
                Zatwierdź dokument
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
