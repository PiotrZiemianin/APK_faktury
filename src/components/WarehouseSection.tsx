import React, { useEffect, useMemo, useState } from 'react';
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
  insertTrigger?: number;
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

export const WarehouseSection: React.FC<Props> = ({ data, user, insertTrigger = 0, onRefresh, notify }) => {
  const [tab, setTab] = useState<'SKU' | 'DOCS' | 'IMPORT' | 'INVENTORY'>('SKU');
  const isOperational = user.role === 'CASHIER' || user.role === 'WAREHOUSE';
  const canEditPrices = user.role === 'OWNER' || user.role === 'MANAGER';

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

  const [importFormat, setImportFormat] = useState<'XML' | 'CSV'>('XML');
  const [importSupplier, setImportSupplier] = useState('Pol-Narzędzia Dystrybucja EDI');
  const [importContent, setImportContent] = useState(SAMPLE_DELIVERY_XML);

  const [invBranch, setInvBranch] = useState('Sklep Główny');
  const [invScanInput, setInvScanInput] = useState('');
  const [countedMap, setCountedMap] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    data.products.forEach((p) => {
      if (p.category !== 'Usługi') initial[p.sku] = p.stock_main;
    });
    return initial;
  });

  useEffect(() => {
    if (insertTrigger > 0 && user.role !== 'CASHIER') {
      if (tab === 'DOCS') setShowWhCreator(true);
      else setShowNewProdModal(true);
    }
  }, [insertTrigger]);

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
      notify(`Dodano towar do kartoteki: ${newProd.sku}`, 'success');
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
      notify(`Zatwierdzono dokument magazynowy ${res.docNumber}`, 'success');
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
      notify(`Zaimportowano ${res.importedCount} poz. -> dokument ${res.pzNumber}`, 'success');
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
      notify('Nie odnaleziono kodu EAN / SKU w kartotece.', 'error');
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
        `Zatwierdzono arkusz ${res.invNumber} (PW: ${res.surplusCount}, RW: ${res.shortageCount})`,
        'success'
      );
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const selectedWhDoc =
    data.warehouseDocs.find((w) => w.id === selectedWhDocId) || data.warehouseDocs[0] || null;

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Classic Sub-toolbar */}
      <div className="erp-panel px-3 py-1.5 bg-[#f5f7fa] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('SKU')}
            className={tab === 'SKU' ? 'erp-btn-primary' : 'erp-btn'}
          >
            <Boxes className="w-3.5 h-3.5" /> Kartoteka Towarów i Usług ({data.products.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('DOCS')}
            className={tab === 'DOCS' ? 'erp-btn-primary' : 'erp-btn'}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" /> Dokumenty PZ / WZ / RW / PW / MM ({data.warehouseDocs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('IMPORT')}
            className={tab === 'IMPORT' ? 'erp-btn-primary' : 'erp-btn'}
          >
            <FileUp className="w-3.5 h-3.5" /> Import Dostaw (XML / EDI / CSV)
          </button>
          <button
            type="button"
            onClick={() => setTab('INVENTORY')}
            className={tab === 'INVENTORY' ? 'erp-btn-primary' : 'erp-btn'}
          >
            <ClipboardCheck className="w-3.5 h-3.5" /> Inwentaryzacja z Czytnikiem
          </button>
        </div>

        {lowStockCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setTab('SKU');
              setOnlyAlerts((v) => !v);
            }}
            className="erp-badge-danger flex items-center gap-1 cursor-pointer !py-1 !px-2.5"
          >
            <AlertTriangle className="w-3.5 h-3.5" /> Stany poniżej minimum: {lowStockCount}
          </button>
        )}
      </div>

      {tab === 'SKU' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2">
          <div className="flex-[3] min-h-0 erp-panel flex flex-col overflow-hidden">
            <div className="p-2 bg-[#f5f7fa] border-b border-[#b8c2cf] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="relative w-72">
                  <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Szukaj nazwy, SKU, kodu EAN, grupy..."
                    className="erp-input w-full !pl-8"
                  />
                </div>
                <label className="flex items-center gap-1.5 text-xs text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyAlerts}
                    onChange={(e) => setOnlyAlerts(e.target.checked)}
                  />
                  Pokaż tylko braki magazynowe
                </label>
              </div>

              {user.role !== 'CASHIER' && (
                <button type="button" onClick={() => setShowNewProdModal(true)} className="erp-btn-primary">
                  <PackagePlus className="w-3.5 h-3.5" /> [Ins] Dodaj kartotekę SKU
                </button>
              )}
            </div>

            <div className="flex-1 overflow-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Symbol SKU</th>
                    <th>Kod EAN</th>
                    <th>Nazwa towaru / usługi</th>
                    <th>Grupa</th>
                    <th className="text-right">VAT</th>
                    {!isOperational && <th className="text-right">Cena zakupu</th>}
                    <th className="text-right">Cena netto</th>
                    <th className="text-right">Cena brutto</th>
                    {!isOperational && <th className="text-right">Marża</th>}
                    <th className="text-right">Sklep</th>
                    <th className="text-right">Magazyn</th>
                    <th>Partia / Termin</th>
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
                        className={`cursor-pointer ${active ? 'erp-row-selected' : ''}`}
                      >
                        <td className="font-mono font-bold">{p.sku}</td>
                        <td className="font-mono text-[#475569]">{p.ean}</td>
                        <td>{p.name}</td>
                        <td>{p.category}</td>
                        <td className="text-right">{p.vat_rate}%</td>
                        {!isOperational && <td className="text-right">{p.purchase_price_net?.toFixed(2)} zł</td>}
                        <td className="text-right">{p.sale_price_net.toFixed(2)} zł</td>
                        <td className="text-right font-bold text-[#1f5932]">{p.sale_price_gross.toFixed(2)} zł</td>
                        {!isOperational && <td className="text-right font-semibold">{p.margin_percent}%</td>}
                        <td className={`text-right font-bold ${low ? 'text-[#8c2020]' : ''}`}>
                          {p.stock_main} {low && '(!)'}
                        </td>
                        <td className="text-right">{p.stock_warehouse}</td>
                        <td className="text-[11px] text-[#475569]">
                          {p.batch_no || '—'} {p.expiry_date ? `(ważne: ${p.expiry_date})` : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Lower Details */}
          <div className="flex-[2] min-h-0 erp-panel flex flex-col overflow-hidden">
            <div className="erp-panel-header flex items-center justify-between">
              <span>
                Karta szczegółowa towaru: {selectedProduct ? `${selectedProduct.name} [${selectedProduct.sku}]` : '—'}
              </span>
              {isOperational && (
                <span className="erp-badge-neutral">Uprawnienia operacyjne (ceny zakupu i marże ukryte)</span>
              )}
            </div>
            <div className="p-3 flex-1 overflow-y-auto">
              {selectedProduct && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                  <div className="lg:col-span-7 space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="p-2 bg-[#f8fafc] border border-[#c5ccd6]">
                        <div className="text-[#64748b]">Sklep Główny</div>
                        <div className="text-sm font-bold">
                          {selectedProduct.stock_main} {selectedProduct.unit} (min. {selectedProduct.min_stock})
                        </div>
                      </div>
                      <div className="p-2 bg-[#f8fafc] border border-[#c5ccd6]">
                        <div className="text-[#64748b]">Magazyn Centralny</div>
                        <div className="text-sm font-bold">
                          {selectedProduct.stock_warehouse} {selectedProduct.unit}
                        </div>
                      </div>
                      <div className="p-2 bg-[#f8fafc] border border-[#c5ccd6]">
                        <div className="text-[#64748b]">Punkt Galeria</div>
                        <div className="text-sm font-bold">
                          {selectedProduct.stock_gallery} {selectedProduct.unit}
                        </div>
                      </div>
                    </div>
                    <div className="text-[#475569]">
                      Partia: <strong>{selectedProduct.batch_no || 'Brak'}</strong> • Nr seryjny:{' '}
                      <strong>{selectedProduct.serial_no || 'Brak'}</strong> • Data ważności:{' '}
                      <strong>{selectedProduct.expiry_date || 'Bezterminowo'}</strong>
                    </div>
                    <div className="p-2.5 bg-[#f8fafc] border border-[#c5ccd6]">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-[#1e293b]">Opis handlowy / internetowy (e-commerce):</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.generateProductDescription(selectedProduct.id);
                            await onRefresh();
                            notify('Wygenerowano opis produktu za pomocą Asystenta AI.', 'success');
                          }}
                          className="erp-btn !py-0.5 !px-2 !text-[11px]"
                        >
                          <Sparkles className="w-3 h-3 text-[#1d467d]" /> Generuj opis AI
                        </button>
                      </div>
                      <p className="text-[#334155]">{selectedProduct.web_description || 'Brak opisu.'}</p>
                    </div>
                  </div>

                  <div className="lg:col-span-5 bg-[#f4f6f9] border border-[#c5ccd6] p-3 space-y-2">
                    <div className="font-bold text-[#1e293b]">Kalkulacja cen i progu minimalnego</div>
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
                          notify(`Zapisano nową kalkulację cen dla ${selectedProduct.sku}`, 'success');
                        }}
                        key={selectedProduct.id}
                        className="space-y-2"
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[#475569] mb-0.5">Cena zakupu netto:</label>
                            <input
                              name="purchase_price_net"
                              type="number"
                              step="0.01"
                              defaultValue={selectedProduct.purchase_price_net ?? 0}
                              className="erp-input w-full"
                            />
                          </div>
                          <div>
                            <label className="block text-[#475569] mb-0.5">Cena sprzedaży netto:</label>
                            <input
                              name="sale_price_net"
                              type="number"
                              step="0.01"
                              defaultValue={selectedProduct.sale_price_net}
                              className="erp-input w-full"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[#475569] mb-0.5">Stan minimalny (ostrzegawczy):</label>
                          <input
                            name="min_stock"
                            type="number"
                            defaultValue={selectedProduct.min_stock}
                            className="erp-input w-full"
                          />
                        </div>
                        <button type="submit" className="erp-btn-primary w-full justify-center">
                          Zapisz kartotekę
                        </button>
                      </form>
                    ) : (
                      <div className="text-[#475569] py-3">
                        Edycja cen sprzedaży wymaga uprawnień <strong>Kierownika</strong> lub <strong>Właściciela</strong>.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'DOCS' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2">
          <div className="flex-[3] min-h-0 erp-panel flex flex-col overflow-hidden">
            <div className="p-2 bg-[#f5f7fa] border-b border-[#b8c2cf] flex items-center justify-between">
              <span className="text-xs font-bold text-[#1e293b]">
                Rejestr obrotu magazynowego (PZ, WZ, RW, PW, MM)
              </span>
              <button type="button" onClick={() => setShowWhCreator(true)} className="erp-btn-primary">
                + [Ins] Wystaw dokument magazynowy
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Numer dokumentu</th>
                    <th>Typ</th>
                    <th>Kontrahent / Tytuł</th>
                    <th>Magazyn źródłowy</th>
                    <th>Magazyn docelowy</th>
                    <th>Data</th>
                    <th>Źródło KSeF</th>
                  </tr>
                </thead>
                <tbody>
                  {data.warehouseDocs.map((w) => (
                    <tr
                      key={w.id}
                      onClick={() => setSelectedWhDocId(w.id)}
                      className={`cursor-pointer ${selectedWhDoc?.id === w.id ? 'erp-row-selected' : ''}`}
                    >
                      <td className="font-mono font-bold">{w.doc_number}</td>
                      <td>
                        <span className="erp-badge-neutral">{w.doc_type}</span>
                      </td>
                      <td>{w.contractor_name}</td>
                      <td>{w.source_branch}</td>
                      <td>{w.target_branch}</td>
                      <td>{w.issue_date}</td>
                      <td className="font-mono text-[#1f5932]">{w.ksef_source_number || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex-[2] min-h-0 erp-panel flex flex-col overflow-hidden">
            <div className="erp-panel-header">
              Pozycje dokumentu magazynowego: {selectedWhDoc ? `${selectedWhDoc.doc_number} (${selectedWhDoc.notes || 'brak uwag'})` : '—'}
            </div>
            <div className="flex-1 overflow-auto">
              {selectedWhDoc && (
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Symbol SKU</th>
                      <th>Nazwa asortymentu</th>
                      <th className="text-right">Ilość</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedWhDoc.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="font-mono">{it.sku}</td>
                        <td>{it.name}</td>
                        <td className="text-right font-bold">{it.qty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'IMPORT' && (
        <div className="flex-1 erp-panel flex flex-col overflow-hidden">
          <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
            <span>Automatyczny import dostaw z plików zewnętrznych (XML, EDI, Arkusze CSV)</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setImportFormat('XML');
                  setImportContent(SAMPLE_DELIVERY_XML);
                }}
                className="erp-btn !py-0.5"
              >
                Wzór XML / EDI
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportFormat('CSV');
                  setImportContent(SAMPLE_DELIVERY_CSV);
                }}
                className="erp-btn !py-0.5"
              >
                Wzór CSV
              </button>
              <label className="erp-btn !py-0.5">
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
          <div className="p-4 space-y-3 text-xs overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Dostawca na dokumencie PZ:</label>
                <input
                  type="text"
                  value={importSupplier}
                  onChange={(e) => setImportSupplier(e.target.value)}
                  className="erp-input w-full"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Format danych wejściowych:</label>
                <select
                  value={importFormat}
                  onChange={(e) => setImportFormat(e.target.value as any)}
                  className="erp-input w-full"
                >
                  <option value="XML">XML / EDI Hurtownia</option>
                  <option value="CSV">Arkusz CSV (SKU;ILOŚĆ;CENA)</option>
                </select>
              </div>
            </div>

            <textarea
              rows={9}
              value={importContent}
              onChange={(e) => setImportContent(e.target.value)}
              className="erp-input w-full font-mono"
            />

            <button type="button" onClick={handleImportDelivery} className="erp-btn-success">
              Importuj dostawę i wygeneruj dokument PZ
            </button>
          </div>
        </div>
      )}

      {tab === 'INVENTORY' && (
        <div className="flex-1 min-h-0 erp-panel flex flex-col overflow-hidden">
          <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
            <span>Arkusz spisu z natury z obsługą czytnika EAN (bez zamykania sprzedaży)</span>
            <div className="flex items-center gap-2">
              <select
                value={invBranch}
                onChange={(e) => setInvBranch(e.target.value)}
                className="erp-input !py-1"
              >
                <option>Sklep Główny</option>
                <option>Magazyn Centralny</option>
                <option>Punkt Galeria</option>
              </select>
              <button type="button" onClick={handleApproveInventory} className="erp-btn-success !py-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Zatwierdź inwentaryzację (PW/RW)
              </button>
            </div>
          </div>

          <form onSubmit={handleInventoryScan} className="p-2 bg-[#f5f7fa] border-b border-[#b8c2cf] flex gap-2">
            <div className="relative flex-1">
              <Barcode className="w-4 h-4 text-[#1d467d] absolute left-2.5 top-2" />
              <input
                type="text"
                value={invScanInput}
                onChange={(e) => setInvScanInput(e.target.value)}
                placeholder="Zeskanuj kod EAN lub wpisz symbol SKU (+1 szt.)..."
                className="erp-input w-full !pl-8"
              />
            </div>
            <button type="submit" className="erp-btn-primary">
              Zlicz pozycję
            </button>
          </form>

          <div className="flex-1 overflow-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Symbol SKU</th>
                  <th>Kod EAN</th>
                  <th>Nazwa towaru</th>
                  <th className="text-right">Stan księgowy</th>
                  <th className="text-right">Stan spisany</th>
                  <th className="text-right">Różnica inwentaryzacyjna</th>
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
                      <tr key={p.id}>
                        <td className="font-mono font-bold">{p.sku}</td>
                        <td className="font-mono text-[#475569]">{p.ean}</td>
                        <td>{p.name}</td>
                        <td className="text-right">{expected}</td>
                        <td className="text-right">
                          <input
                            type="number"
                            value={counted}
                            onChange={(e) =>
                              setCountedMap((prev) => ({ ...prev, [p.sku]: Number(e.target.value) }))
                            }
                            className="erp-input w-20 text-right font-bold !py-0.5"
                          />
                        </td>
                        <td className="text-right">
                          {diff > 0 ? (
                            <span className="erp-badge-ok">+{diff} (Nadwyżka PW)</span>
                          ) : diff < 0 ? (
                            <span className="erp-badge-danger">{diff} (Niedobór RW)</span>
                          ) : (
                            <span className="text-[#64748b]">0 (Zgodny)</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: Nowy towar */}
      {showNewProdModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateProduct}
            className="bg-white border border-[#8e9bab] rounded-[3px] max-w-lg w-full shadow-lg overflow-hidden"
          >
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Nowa kartoteka towarowa / usługowa (SKU)
            </div>
            <div className="p-4 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Symbol SKU:</label>
                  <input
                    type="text"
                    value={newProd.sku}
                    onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })}
                    placeholder="np. NARZ-010"
                    className="erp-input w-full"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kod kreskowy EAN:</label>
                  <input
                    type="text"
                    value={newProd.ean}
                    onChange={(e) => setNewProd({ ...newProd, ean: e.target.value })}
                    className="erp-input w-full font-mono"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Nazwa asortymentu:</label>
                <input
                  type="text"
                  value={newProd.name}
                  onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                  className="erp-input w-full"
                  required
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Grupa towarowa:</label>
                  <input
                    type="text"
                    value={newProd.category}
                    onChange={(e) => setNewProd({ ...newProd, category: e.target.value })}
                    className="erp-input w-full"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Stawka VAT:</label>
                  <select
                    value={newProd.vat_rate}
                    onChange={(e) => setNewProd({ ...newProd, vat_rate: Number(e.target.value) })}
                    className="erp-input w-full"
                  >
                    <option value={23}>23%</option>
                    <option value={8}>8%</option>
                    <option value={5}>5%</option>
                    <option value={0}>0%</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Stan minimalny:</label>
                  <input
                    type="number"
                    value={newProd.min_stock}
                    onChange={(e) => setNewProd({ ...newProd, min_stock: Number(e.target.value) })}
                    className="erp-input w-full"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Cena zakupu netto (PLN):</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newProd.purchase_price_net}
                    onChange={(e) => setNewProd({ ...newProd, purchase_price_net: Number(e.target.value) })}
                    className="erp-input w-full"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Cena sprzedaży netto (PLN):</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newProd.sale_price_net}
                    onChange={(e) => setNewProd({ ...newProd, sale_price_net: Number(e.target.value) })}
                    className="erp-input w-full"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Numer partii:</label>
                  <input
                    type="text"
                    value={newProd.batch_no}
                    onChange={(e) => setNewProd({ ...newProd, batch_no: e.target.value })}
                    className="erp-input w-full"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Data ważności:</label>
                  <input
                    type="date"
                    value={newProd.expiry_date}
                    onChange={(e) => setNewProd({ ...newProd, expiry_date: e.target.value })}
                    className="erp-input w-full"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewProdModal(false)} className="erp-btn">
                  Anuluj
                </button>
                <button type="submit" className="erp-btn-primary">
                  Zapisz w kartotece
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Dokument magazynowy */}
      {showWhCreator && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateWhDoc}
            className="bg-white border border-[#8e9bab] rounded-[3px] max-w-md w-full shadow-lg overflow-hidden"
          >
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Wystawianie dokumentu magazynowego
            </div>
            <div className="p-4 space-y-2.5 text-xs">
              <div>
                <label className="block font-semibold mb-1">Typ dokumentu:</label>
                <select
                  value={whForm.doc_type}
                  onChange={(e) => setWhForm({ ...whForm, doc_type: e.target.value as any })}
                  className="erp-input w-full"
                >
                  <option value="PZ">PZ — Przyjęcie zewnętrzne (+stan)</option>
                  <option value="WZ">WZ — Wydanie zewnętrzne (-stan)</option>
                  <option value="MM">MM — Przesunięcie międzymagazynowe</option>
                  <option value="RW">RW — Rozchód wewnętrzny (-stan)</option>
                  <option value="PW">PW — Przychód wewnętrzny (+stan)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Z magazynu:</label>
                  <select
                    value={whForm.source_branch}
                    onChange={(e) => setWhForm({ ...whForm, source_branch: e.target.value })}
                    className="erp-input w-full"
                  >
                    <option>Magazyn Centralny</option>
                    <option>Sklep Główny</option>
                    <option>Punkt Galeria</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Do magazynu:</label>
                  <select
                    value={whForm.target_branch}
                    onChange={(e) => setWhForm({ ...whForm, target_branch: e.target.value })}
                    className="erp-input w-full"
                  >
                    <option>Sklep Główny</option>
                    <option>Magazyn Centralny</option>
                    <option>Punkt Galeria</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Asortyment:</label>
                <select
                  value={whForm.sku}
                  onChange={(e) => setWhForm({ ...whForm, sku: e.target.value })}
                  className="erp-input w-full"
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
                  <label className="block font-semibold mb-1">Ilość:</label>
                  <input
                    type="number"
                    min={1}
                    value={whForm.qty}
                    onChange={(e) => setWhForm({ ...whForm, qty: Number(e.target.value) })}
                    className="erp-input w-full"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kontrahent / Uwagi:</label>
                  <input
                    type="text"
                    value={whForm.contractor_name}
                    onChange={(e) => setWhForm({ ...whForm, contractor_name: e.target.value })}
                    className="erp-input w-full"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowWhCreator(false)} className="erp-btn">
                  Anuluj
                </button>
                <button type="submit" className="erp-btn-primary">
                  Zatwierdź dokument
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
