import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  FileCheck2,
  FileCode2,
  FilePlus2,
  Mail,
  PackageCheck,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { api, downloadTextFile } from '../api';
import { verifyWhiteListVat, WhiteListVatCheck } from '../polishErpHelpers';
import { BootstrapData, SalesDocument, UserAccount } from '../types';

interface Props {
  data: BootstrapData;
  user: UserAccount;
  insertTrigger?: number;
  onRefresh: () => Promise<void>;
  onPrintDoc: (doc: SalesDocument) => void;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const InvoicingKsefSection: React.FC<Props> = ({
  data,
  user,
  insertTrigger = 0,
  onRefresh,
  onPrintDoc,
  notify,
}) => {
  const [tab, setTab] = useState<'OUTGOING' | 'INCOMING_KSEF'>('OUTGOING');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<number | null>(
    data.documents.find((d) => d.doc_type !== 'PA')?.id || null
  );
  const [xmlPreview, setXmlPreview] = useState<{ docNum: string; xml: string } | null>(null);
  const [showCreator, setShowCreator] = useState<boolean>(false);
  const [whiteListResult, setWhiteListResult] = useState<WhiteListVatCheck | null>(null);

  const [form, setForm] = useState({
    doc_type: 'FV' as 'FV' | 'FP' | 'FKOR' | 'FCYK' | 'FZAL',
    nip: '5260200995',
    contractor_name: 'Budimex Inżynieria Sp. z o.o.',
    address: 'ul. Siedmiogrodzka 9, 01-204 Warszawa',
    email: 'zakupy@budimex-demo.pl',
    due_days: 14,
    payment_method: 'Przelew 14 dni',
    payment_status: 'UNPAID' as 'PAID' | 'UNPAID',
    cyclic_interval: 'Co miesiąc (1. dzień miesiąca)',
    auto_email: true,
    sku: data.products[0]?.sku || 'NARZ-001',
    qty: 2,
    discount_percent: 0,
    notes: '',
  });

  const isReadOnly = user.role === 'ACCOUNTANT';

  useEffect(() => {
    if (insertTrigger > 0 && !isReadOnly) {
      setShowCreator(true);
    }
  }, [insertTrigger, isReadOnly]);

  const invoices = useMemo(() => {
    return data.documents.filter((d) => {
      if (d.doc_type === 'PA') return false;
      if (typeFilter !== 'ALL' && d.doc_type !== typeFilter) return false;
      return true;
    });
  }, [data.documents, typeFilter]);

  const selectedInvoice = useMemo(
    () => invoices.find((d) => d.id === selectedId) || invoices[0] || null,
    [invoices, selectedId]
  );

  const offlineQueueCount = useMemo(
    () => data.documents.filter((d) => d.ksef_status === 'OFFLINE_QUEUE').length,
    [data.documents]
  );

  const handleGusLookup = async () => {
    try {
      const res = await api.lookupGus(form.nip);
      setForm((prev) => ({
        ...prev,
        nip: res.data.nip,
        contractor_name: res.data.name,
        address: `${res.data.address}, ${res.data.postal_code} ${res.data.city}`,
      }));
      notify(`Pobrano dane z rejestru ${res.source}: ${res.data.name}`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleWhiteListCheck = () => {
    try {
      const check = verifyWhiteListVat(form.nip);
      setWhiteListResult(check);
      notify(`Biała Lista VAT MF: Podatnik CZYNNY (ID: ${check.requestId})`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const estimatedGross = useMemo(() => {
    const prod = data.products.find((p) => p.sku === form.sku);
    if (!prod) return 0;
    return Number(form.qty) * prod.sale_price_gross * (1 - (form.discount_percent || 0) / 100);
  }, [data.products, form.sku, form.qty, form.discount_percent]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = data.products.find((p) => p.sku === form.sku) || data.products[0];
    if (!prod) return;
    try {
      const existingContractor = data.contractors.find((c) => c.nip && c.nip === form.nip.replace(/\D/g, ''));
      const mppNote =
        estimatedGross >= 15000 ? 'Mechanizm Podzielonej Płatności (Split Payment)' : '';
      const combinedNotes = [form.notes, mppNote].filter(Boolean).join(' | ');

      const res = await api.createDocument({
        doc_type: form.doc_type,
        contractor_id: existingContractor?.id || null,
        contractor_name: form.contractor_name,
        contractor_nip: form.nip.replace(/\D/g, ''),
        due_days: form.due_days,
        discount_percent: form.discount_percent,
        payment_method: form.payment_method,
        payment_status: form.payment_status,
        cyclic_interval: form.doc_type === 'FCYK' ? form.cyclic_interval : '',
        notes: combinedNotes,
        items: [
          {
            sku: prod.sku,
            name: prod.name,
            qty: form.doc_type === 'FKOR' ? -Math.abs(Number(form.qty)) : Number(form.qty),
            unit: prod.unit,
            priceNet: prod.sale_price_net,
            vatRate: prod.vat_rate,
          },
        ],
      });

      if (form.auto_email && form.email) {
        await api.sendInvoiceEmail(res.document.id, form.email);
      }

      await onRefresh();
      setShowCreator(false);
      setWhiteListResult(null);
      setSelectedId(res.document.id);
      notify(`Zarejestrowano fakturę ${res.document.doc_number}`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleViewXml = async (doc: SalesDocument, download = false) => {
    try {
      const res = await api.getKsefXml(doc.id);
      if (download) {
        downloadTextFile(`KSeF_FA2_${doc.doc_number.replace(/\//g, '_')}.xml`, res.xml, 'application/xml');
        notify('Zapisano strukturę FA(2) XML KSeF.', 'success');
      } else {
        setXmlPreview({ docNum: doc.doc_number, xml: res.xml });
      }
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Classic Sub-toolbar */}
      <div className="erp-panel px-3 py-1.5 bg-[#f5f7fa] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('OUTGOING')}
            className={tab === 'OUTGOING' ? 'erp-btn-primary' : 'erp-btn'}
          >
            <FileCheck2 className="w-3.5 h-3.5" /> Rejestr Faktur Sprzedaży i KSeF 2.0 ({invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('INCOMING_KSEF')}
            className={tab === 'INCOMING_KSEF' ? 'erp-btn-primary' : 'erp-btn'}
          >
            <Download className="w-3.5 h-3.5" /> Faktury Zakupowe z KSeF → Dokumenty PZ ({data.ksefIncoming.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {offlineQueueCount > 0 && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const r = await api.flushKsefQueue();
                  await onRefresh();
                  notify(`Wysłano ${r.sentCount} faktur z kolejki Offline24 do KSeF i pobrano UPO.`, 'success');
                } catch (err: any) {
                  notify(err.message, 'error');
                }
              }}
              className="erp-btn !bg-[#fdf3e1] !border-[#dfc088] !text-[#784b08]"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Wyślij kolejkę Offline24 do KSeF ({offlineQueueCount})
            </button>
          )}
          {!isReadOnly && (
            <button type="button" onClick={() => setShowCreator(true)} className="erp-btn-primary">
              <FilePlus2 className="w-3.5 h-3.5" /> [Ins] Wystaw Fakturę (GUS / Biała Lista / KSeF)
            </button>
          )}
        </div>
      </div>

      {tab === 'OUTGOING' ? (
        <div className="flex-1 min-h-0 flex flex-col gap-2">
          <div className="flex-[3] min-h-0 erp-panel flex flex-col overflow-hidden">
            <div className="p-2 bg-[#f5f7fa] border-b border-[#b8c2cf] flex flex-wrap items-center gap-1">
              {[
                ['ALL', 'Wszystkie dokumenty'],
                ['FV', 'Faktury VAT'],
                ['FP', 'Proformy'],
                ['FKOR', 'Korekty'],
                ['FCYK', 'Faktury cykliczne'],
                ['FZAL', 'Zaliczkowe'],
              ].map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setTypeFilter(code)}
                  className={typeFilter === code ? 'erp-btn-primary !py-1' : 'erp-btn !py-1'}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Numer dokumentu</th>
                    <th>Typ</th>
                    <th>Kontrahent (Nabywca)</th>
                    <th>NIP</th>
                    <th>Data wystawienia</th>
                    <th className="text-right">Netto</th>
                    <th className="text-right">Brutto</th>
                    <th>Status KSeF 2.0</th>
                    <th>Numer referencyjny KSeF</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => {
                    const active = selectedInvoice?.id === inv.id;
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => setSelectedId(inv.id)}
                        onDoubleClick={() => onPrintDoc(inv)}
                        className={`cursor-pointer ${active ? 'erp-row-selected' : ''}`}
                      >
                        <td className="font-mono font-bold">{inv.doc_number}</td>
                        <td>
                          <span className="erp-badge-neutral">{inv.doc_type}</span>
                        </td>
                        <td>{inv.contractor_name}</td>
                        <td className="font-mono text-[#475569]">{inv.contractor_nip || '—'}</td>
                        <td>{inv.issue_date}</td>
                        <td className="text-right">{inv.total_net.toFixed(2)} zł</td>
                        <td className="text-right font-bold">{inv.total_gross.toFixed(2)} zł</td>
                        <td>
                          {inv.status === 'SZKIC_AI' ? (
                            <span className="erp-badge-warn">Szkic AI — do zatwierdzenia</span>
                          ) : inv.status === 'PENDING_APPROVAL' ? (
                            <span className="erp-badge-warn">Wymaga akceptacji Kierownika</span>
                          ) : inv.ksef_status === 'SENT' ? (
                            <span className="erp-badge-ok">Przyjęto w KSeF (UPO)</span>
                          ) : inv.ksef_status === 'OFFLINE_QUEUE' ? (
                            <span className="erp-badge-warn">Kolejka Offline24 (2x QR)</span>
                          ) : (
                            <span className="erp-badge-neutral">{inv.ksef_status}</span>
                          )}
                        </td>
                        <td className="font-mono text-[11px] text-[#1f5932]">
                          {inv.ksef_number || 'Oczekuje na nadanie'}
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
            <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
              <span>
                Szczegóły faktury: {selectedInvoice ? `${selectedInvoice.doc_number} — ${selectedInvoice.contractor_name}` : '—'}
              </span>
              {selectedInvoice && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {!isReadOnly && selectedInvoice.status !== 'APPROVED' && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const r = await api.approveDocument(selectedInvoice.id);
                          await onRefresh();
                          notify(`Zatwierdzono dokument: ${r.docNumber}`, 'success');
                        } catch (err: any) {
                          notify(err.message, 'error');
                        }
                      }}
                      className="erp-btn-success !py-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Zatwierdź dokument
                    </button>
                  )}

                  {!isReadOnly &&
                    selectedInvoice.status === 'APPROVED' &&
                    selectedInvoice.ksef_status !== 'SENT' &&
                    selectedInvoice.doc_type !== 'FP' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await api.sendToKsef(selectedInvoice.id);
                          await onRefresh();
                          notify(
                            r.queued ? r.message! : `Przesłano do KSeF! Numer: ${r.ksefNumber}`,
                            r.queued ? 'info' : 'success'
                          );
                        }}
                        className="erp-btn-primary !py-1"
                      >
                        <CloudUpload className="w-3.5 h-3.5" /> Wyślij do KSeF i pobierz UPO
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => handleViewXml(selectedInvoice, false)}
                    className="erp-btn !py-1"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-[#1d467d]" /> Struktura XML FA(2)
                  </button>

                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.sendInvoiceEmail(selectedInvoice.id, 'faktury@kontrahent.pl');
                        await onRefresh();
                        notify(`Wysłano wizualizację PDF na e-mail klienta.`, 'success');
                      }}
                      className="erp-btn !py-1"
                    >
                      <Mail className="w-3.5 h-3.5" /> Wyślij e-mail PDF
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onPrintDoc(selectedInvoice)}
                    className="erp-btn-primary !py-1"
                  >
                    <Printer className="w-3.5 h-3.5" /> Wizualizacja PDF + QR KSeF
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-auto">
              {selectedInvoice && (
                <div>
                  <div className="px-3 py-1.5 bg-[#f8fafc] border-b border-[#e1e6ed] text-xs text-[#475569]">
                    {selectedInvoice.ksef_number
                      ? `Numer KSeF: ${selectedInvoice.ksef_number} • Poświadczenie UPO: ${selectedInvoice.ksef_upo}`
                      : 'Tryb Offline24 / Przed wysyłką — wizualizacja PDF zawiera podwójny kod QR (OFFLINE + CERTYFIKAT)'}
                    {selectedInvoice.cyclic_interval && ` • Cykl: ${selectedInvoice.cyclic_interval}`}
                    {selectedInvoice.email_sent_at && ` • E-mail: ${selectedInvoice.email_sent_at}`}
                  </div>
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Symbol SKU</th>
                        <th>Nazwa towaru / usługi</th>
                        <th className="text-right">Ilość</th>
                        <th className="text-right">Cena netto</th>
                        <th className="text-right">Stawka VAT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedInvoice.items.map((it, i) => (
                        <tr key={i}>
                          <td className="font-mono">{it.sku}</td>
                          <td>{it.name}</td>
                          <td className="text-right">
                            {it.qty} {it.unit || 'szt.'}
                          </td>
                          <td className="text-right">{Number(it.priceNet).toFixed(2)} zł</td>
                          <td className="text-right">{it.vatRate ?? 23}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 erp-panel flex flex-col overflow-hidden">
          <div className="erp-panel-header">
            Faktury zakupowe odebrane z Krajowego Systemu e-Faktur (automatyczne generowanie dokumentów PZ)
          </div>
          <div className="flex-1 overflow-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Numer KSeF dostawcy</th>
                  <th>Numer faktury</th>
                  <th>Dostawca</th>
                  <th>NIP</th>
                  <th>Data</th>
                  <th className="text-right">Brutto</th>
                  <th>Pozycje towarowe</th>
                  <th className="text-right">Operacja magazynowa</th>
                </tr>
              </thead>
              <tbody>
                {data.ksefIncoming.map((inc) => (
                  <tr key={inc.id}>
                    <td className="font-mono font-bold text-[#1d467d]">{inc.ksef_number}</td>
                    <td className="font-mono">{inc.invoice_number}</td>
                    <td className="font-semibold">{inc.supplier_name}</td>
                    <td className="font-mono">{inc.supplier_nip}</td>
                    <td>{inc.issue_date}</td>
                    <td className="text-right font-bold">{inc.total_gross.toFixed(2)} PLN</td>
                    <td className="text-[11px] text-[#475569]">
                      {inc.items.map((i) => `${i.sku} (${i.qty} szt.)`).join(', ')}
                    </td>
                    <td className="text-right">
                      {inc.imported_pz_number ? (
                        <span className="erp-badge-ok">Przyjęto: {inc.imported_pz_number}</span>
                      ) : (
                        !isReadOnly && (
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await api.createPzFromKsefIncoming(inc.id);
                              await onRefresh();
                              notify(`Wygenerowano przyjęcie magazynowe ${r.pzNumber}`, 'success');
                            }}
                            className="erp-btn-success !py-1"
                          >
                            <PackageCheck className="w-3.5 h-3.5" /> Utwórz dokument PZ
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: Kreator Faktury z GUS + Białą Listą VAT + Split Payment */}
      {showCreator && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateInvoice}
            className="bg-white border border-[#8e9bab] rounded-[3px] max-w-xl w-full shadow-lg overflow-hidden"
          >
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Wystawianie faktury (Integracja GUS REGON • Biała Lista VAT MF • KSeF 2.0)
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Rodzaj dokumentu:</label>
                  <select
                    value={form.doc_type}
                    onChange={(e) => setForm({ ...form, doc_type: e.target.value as any })}
                    className="erp-input w-full"
                  >
                    <option value="FV">Faktura VAT (FV → KSeF)</option>
                    <option value="FP">Faktura Proforma (FP)</option>
                    <option value="FZAL">Faktura Zaliczkowa (FZAL → KSeF)</option>
                    <option value="FKOR">Faktura Korygująca (FKOR → KSeF)</option>
                    <option value="FCYK">Faktura Cykliczna (harmonogram)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">NIP Nabywcy:</label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={form.nip}
                      onChange={(e) => {
                        setForm({ ...form, nip: e.target.value });
                        setWhiteListResult(null);
                      }}
                      className="erp-input flex-1 font-mono"
                    />
                    <button type="button" onClick={handleGusLookup} className="erp-btn" title="Pobierz dane z GUS">
                      <Search className="w-3.5 h-3.5 text-[#1d467d]" /> GUS
                    </button>
                    <button
                      type="button"
                      onClick={handleWhiteListCheck}
                      className="erp-btn"
                      title="Weryfikuj czynnego podatnika VAT na Białej Liście MF"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-[#1f5932]" /> Biała Lista
                    </button>
                  </div>
                </div>
              </div>

              {whiteListResult && (
                <div className="p-2.5 bg-[#e6f3ea] border border-[#9fc9ac] text-[#1f5932] text-[11px] space-y-0.5">
                  <div className="font-bold">
                    Wykaz Podatników VAT MF: Status VAT = {whiteListResult.statusVat.toUpperCase()} (zweryfikowano {whiteListResult.checkedAt})
                  </div>
                  <div className="font-mono">Rachunek rozliczeniowy: {whiteListResult.iban}</div>
                  <div className="font-mono text-[10px]">ID zapytania MF: {whiteListResult.requestId}</div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Nazwa kontrahenta:</label>
                  <input
                    type="text"
                    value={form.contractor_name}
                    onChange={(e) => setForm({ ...form, contractor_name: e.target.value })}
                    className="erp-input w-full"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Adres siedziby:</label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="erp-input w-full"
                  />
                </div>
              </div>

              {form.doc_type === 'FCYK' && (
                <div>
                  <label className="block font-semibold mb-1">Harmonogram cykliczny:</label>
                  <select
                    value={form.cyclic_interval}
                    onChange={(e) => setForm({ ...form, cyclic_interval: e.target.value })}
                    className="erp-input w-full"
                  >
                    <option>Co miesiąc (1. dzień miesiąca)</option>
                    <option>Co miesiąc (ostatni dzień roboczy)</option>
                    <option>Co kwartał</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Pozycja towarowa / usługowa:</label>
                  <select
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    className="erp-input w-full"
                  >
                    {data.products.map((p) => (
                      <option key={p.id} value={p.sku}>
                        {p.name} ({p.sale_price_net.toFixed(2)} zł netto)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Ilość:</label>
                  <input
                    type="number"
                    min={1}
                    value={form.qty}
                    onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })}
                    className="erp-input w-full"
                  />
                </div>
              </div>

              {estimatedGross >= 15000 && (
                <div className="p-2 bg-[#fdf3e1] border border-[#dfc088] text-[#784b08] text-[11px] font-semibold">
                  Wartość brutto ({estimatedGross.toFixed(2)} PLN) przekracza 15 000 PLN — system automatycznie doda obowiązkową adnotację „Mechanizm Podzielonej Płatności (Split Payment)”.
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Rozliczenie:</label>
                  <select
                    value={form.payment_status}
                    onChange={(e) => setForm({ ...form, payment_status: e.target.value as any })}
                    className="erp-input w-full"
                  >
                    <option value="UNPAID">Przelew 14 dni</option>
                    <option value="PAID">Zapłacono</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold mb-1">Adres e-mail do wysyłki PDF:</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="erp-input w-full"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.auto_email}
                  onChange={(e) => setForm({ ...form, auto_email: e.target.checked })}
                />
                Wyślij e-fakturę PDF na e-mail oraz prześlij strukturę FA(2) do bramki KSeF
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#e1e6ed]">
                <button type="button" onClick={() => setShowCreator(false)} className="erp-btn">
                  Anuluj
                </button>
                <button type="submit" className="erp-btn-primary">
                  Zatwierdź i wystaw fakturę
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: XML FA(2) */}
      {xmlPreview && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#8e9bab] rounded-[3px] max-w-2xl w-full shadow-lg overflow-hidden">
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold flex items-center justify-between">
              <span>Struktura logiczna KSeF FA(2) XML — {xmlPreview.docNum}</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(`FA2_${xmlPreview.docNum.replace(/\//g, '_')}.xml`, xmlPreview.xml, 'application/xml')
                  }
                  className="erp-btn !py-0.5 !px-2 !text-[11px]"
                >
                  Zapisz plik XML
                </button>
                <button
                  type="button"
                  onClick={() => setXmlPreview(null)}
                  className="erp-btn !py-0.5 !px-2 !text-[11px]"
                >
                  Zamknij
                </button>
              </div>
            </div>
            <div className="p-3 bg-[#f4f6f9]">
              <pre className="bg-white border border-[#c5ccd6] p-3 text-[11px] font-mono text-[#1e293b] max-h-96 overflow-auto">
                {xmlPreview.xml}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
