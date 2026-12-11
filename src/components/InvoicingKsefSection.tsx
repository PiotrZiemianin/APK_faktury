import React, { useMemo, useState } from 'react';
import {
  Building,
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
} from 'lucide-react';
import { api, downloadTextFile } from '../api';
import { BootstrapData, SalesDocument, UserAccount } from '../types';

interface Props {
  data: BootstrapData;
  user: UserAccount;
  openCreatorOnMount?: boolean;
  onRefresh: () => Promise<void>;
  onPrintDoc: (doc: SalesDocument) => void;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const InvoicingKsefSection: React.FC<Props> = ({
  data,
  user,
  openCreatorOnMount = false,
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
  const [showCreator, setShowCreator] = useState<boolean>(openCreatorOnMount);

  // Invoice Creator Form with GUS NIP lookup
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
      notify(`Pobrano dane z bazy ${res.source}: ${res.data.name}`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = data.products.find((p) => p.sku === form.sku) || data.products[0];
    if (!prod) return;
    try {
      const existingContractor = data.contractors.find((c) => c.nip && c.nip === form.nip.replace(/\D/g, ''));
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
        notes: form.notes,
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
      setSelectedId(res.document.id);
      notify(
        `Wystawiono dokument ${res.document.doc_number} (${
          res.document.ksef_status === 'SENT'
            ? `KSeF: ${res.document.ksef_number}`
            : res.document.ksef_status === 'OFFLINE_QUEUE'
            ? 'Dodano do kolejki offline KSeF'
            : 'Zapisano'
        })`,
        'success'
      );
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleViewXml = async (doc: SalesDocument, download = false) => {
    try {
      const res = await api.getKsefXml(doc.id);
      if (download) {
        downloadTextFile(`KSeF_FA2_${doc.doc_number.replace(/\//g, '_')}.xml`, res.xml, 'application/xml');
        notify('Pobrano plik ustrukturyzowany FA(2) XML KSeF.', 'success');
      } else {
        setXmlPreview({ docNum: doc.doc_number, xml: res.xml });
      }
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="h-full flex flex-col gap-3">
      {/* Top KSeF Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('OUTGOING')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === 'OUTGOING' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <FileCheck2 className="w-4 h-4" /> Faktury Sprzedaży, Proformy, Cykliczne i KSeF ({invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('INCOMING_KSEF')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              tab === 'INCOMING_KSEF' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Download className="w-4 h-4" /> Odbiór Faktur Zakupowych z KSeF pod PZ ({data.ksefIncoming.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {offlineQueueCount > 0 && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const r = await api.flushKsefQueue();
                  await onRefresh();
                  notify(`Wysłano ${r.sentCount} faktur z kolejki awaryjnej do KSeF i pobrano UPO!`, 'success');
                } catch (err: any) {
                  notify(err.message, 'error');
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Wyślij kolejkę offline do KSeF ({offlineQueueCount})
            </button>
          )}
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setShowCreator(true)}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" /> Wystaw Fakturę (GUS + KSeF)
            </button>
          )}
        </div>
      </div>

      {tab === 'OUTGOING' ? (
        <div className="flex-1 min-h-0 flex flex-col gap-3">
          {/* Upper Table */}
          <div className="flex-[3] min-h-0 bg-slate-900 border border-slate-800 rounded-xl flex flex-col overflow-hidden">
            <div className="p-3 border-b border-slate-800 flex flex-wrap items-center gap-1.5">
              {[
                ['ALL', 'Wszystkie faktury'],
                ['FV', 'Faktury VAT'],
                ['FP', 'Proforma'],
                ['FKOR', 'Korekty'],
                ['FCYK', 'Faktury cykliczne'],
                ['FZAL', 'Zaliczkowe'],
              ].map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setTypeFilter(code)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    typeFilter === code ? 'bg-indigo-600 text-white' : 'bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 sticky top-0">
                  <tr>
                    <th className="p-2.5">Numer faktury</th>
                    <th className="p-2.5">Typ</th>
                    <th className="p-2.5">Nabywca</th>
                    <th className="p-2.5">NIP</th>
                    <th className="p-2.5">Wystawiono</th>
                    <th className="p-2.5 text-right">Brutto</th>
                    <th className="p-2.5">Status KSeF</th>
                    <th className="p-2.5">Numer KSeF / UPO</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => {
                    const active = selectedInvoice?.id === inv.id;
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => setSelectedId(inv.id)}
                        className={`border-b border-slate-800/70 cursor-pointer ${
                          active ? 'bg-indigo-600/20 text-white' : 'hover:bg-slate-800/40 text-slate-300'
                        }`}
                      >
                        <td className="p-2.5 font-mono font-bold">{inv.doc_number}</td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded bg-slate-800 font-bold">{inv.doc_type}</span>
                        </td>
                        <td className="p-2.5 font-medium">{inv.contractor_name}</td>
                        <td className="p-2.5 font-mono text-slate-400">{inv.contractor_nip || '–'}</td>
                        <td className="p-2.5">{inv.issue_date}</td>
                        <td className="p-2.5 text-right font-bold">{inv.total_gross.toFixed(2)} zł</td>
                        <td className="p-2.5">
                          {inv.status === 'SZKIC_AI' ? (
                            <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px] font-bold">
                              SZKIC AI — DO AKCEPTACJI
                            </span>
                          ) : inv.status === 'PENDING_APPROVAL' ? (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                              WYMAGA ZGODY KIEROWNIKA
                            </span>
                          ) : inv.ksef_status === 'SENT' ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                              PRZYJĘTO W KSeF (UPO)
                            </span>
                          ) : inv.ksef_status === 'OFFLINE_QUEUE' ? (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                              W KOLEJCE OFFLINE
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold">
                              {inv.ksef_status}
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 font-mono text-[11px] text-emerald-400">
                          {inv.ksef_number || 'Oczekuje'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Lower Details Pane */}
          <div className="flex-[2] min-h-0 bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-y-auto text-xs">
            {selectedInvoice && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div>
                    <div className="text-sm font-bold text-white">
                      {selectedInvoice.doc_number} — {selectedInvoice.contractor_name}
                    </div>
                    <div className="text-slate-400">
                      {selectedInvoice.ksef_number
                        ? `Numer KSeF: ${selectedInvoice.ksef_number} • UPO: ${selectedInvoice.ksef_upo}`
                        : 'Dokument nie posiada jeszcze nadanego numeru KSeF'}
                      {selectedInvoice.cyclic_interval && ` • Harmonogram: ${selectedInvoice.cyclic_interval}`}
                      {selectedInvoice.email_sent_at && ` • Wysłano PDF e-mailem: ${selectedInvoice.email_sent_at}`}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isReadOnly && selectedInvoice.status !== 'APPROVED' && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const r = await api.approveDocument(selectedInvoice.id);
                            await onRefresh();
                            notify(`Zatwierdzono dokument jako ${r.docNumber}`, 'success');
                          } catch (err: any) {
                            notify(err.message, 'error');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Zatwierdź przez człowieka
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
                              r.queued ? r.message! : `Wysłano do KSeF! Nadano numer ${r.ksefNumber}`,
                              r.queued ? 'info' : 'success'
                            );
                          }}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <CloudUpload className="w-3.5 h-3.5" /> Wyślij do KSeF i pobierz UPO
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => handleViewXml(selectedInvoice, false)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <FileCode2 className="w-3.5 h-3.5" /> Podgląd FA(2) XML
                    </button>

                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.sendInvoiceEmail(selectedInvoice.id, 'faktury@klient-b2b.pl');
                          await onRefresh();
                          notify(`Wysłano e-fakturę PDF ${selectedInvoice.doc_number} na e-mail klienta.`, 'success');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5" /> Wyślij PDF na e-mail
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onPrintDoc(selectedInvoice)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> e-Faktura PDF
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {selectedInvoice.items.map((it, i) => (
                    <div key={i} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex justify-between">
                      <div>
                        <div className="font-semibold text-white">{it.name}</div>
                        <div className="text-slate-400">
                          {it.qty} {it.unit || 'szt.'} × {Number(it.priceNet).toFixed(2)} zł netto (VAT {it.vatRate ?? 23}%)
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* INCOMING KSeF PURCHASE INVOICES -> AUTOMATIC PZ */
        <div className="flex-1 bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-y-auto space-y-3 text-xs">
          <div>
            <h3 className="text-sm font-bold text-white">
              Faktury zakupowe odebrane automatycznie z Krajowego Systemu e-Faktur (KSeF)
            </h3>
            <p className="text-slate-400">
              Przekształć odebraną fakturę kosztową/towarową jednym kliknięciem w dokument przyjęcia zewnętrznego{' '}
              <strong>PZ</strong> na Magazyn Centralny.
            </p>
          </div>

          <div className="space-y-2.5">
            {data.ksefIncoming.map((inc) => (
              <div
                key={inc.id}
                className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-emerald-400 font-bold">{inc.ksef_number}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold">
                      Faktura dostawcy: {inc.invoice_number}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white">
                    {inc.supplier_name} <span className="text-xs text-slate-400 font-normal">(NIP: {inc.supplier_nip})</span>
                  </div>
                  <div className="text-slate-400">
                    Data wystawienia: {inc.issue_date} • Pozycje:{' '}
                    {inc.items.map((i) => `${i.name} (${i.qty} szt.)`).join(', ')}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-slate-400">Kwota brutto</div>
                    <div className="text-base font-black text-white">{inc.total_gross.toFixed(2)} PLN</div>
                  </div>
                  {inc.imported_pz_number ? (
                    <span className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold">
                      Przyjęto na magazyn: {inc.imported_pz_number}
                    </span>
                  ) : (
                    !isReadOnly && (
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await api.createPzFromKsefIncoming(inc.id);
                          await onRefresh();
                          notify(`Odebrano fakturę z KSeF i utworzono dokument ${r.pzNumber}!`, 'success');
                        }}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <PackageCheck className="w-4 h-4" /> Przyjmij na magazyn jako PZ
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL: Kreator Faktury z pobieraniem danych z GUS po NIP */}
      {showCreator && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateInvoice}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-6 space-y-3 text-xs"
          >
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Building className="w-5 h-5 text-indigo-400" />
              Kreator Faktury z integracją GUS REGON oraz KSeF
            </h3>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Rodzaj dokumentu</label>
                <select
                  value={form.doc_type}
                  onChange={(e) => setForm({ ...form, doc_type: e.target.value as any })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option value="FV">Faktura VAT (FV → KSeF)</option>
                  <option value="FP">Faktura Proforma (FP)</option>
                  <option value="FZAL">Faktura Zaliczkowa (FZAL → KSeF)</option>
                  <option value="FKOR">Faktura Korygująca (FKOR → KSeF)</option>
                  <option value="FCYK">Faktura Cykliczna (harmonogram)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">NIP Kontrahenta (10 cyfr)</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={form.nip}
                    onChange={(e) => setForm({ ...form, nip: e.target.value })}
                    placeholder="np. 7740001454"
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 font-mono text-white"
                  />
                  <button
                    type="button"
                    onClick={handleGusLookup}
                    className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" /> GUS
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Nazwa nabywcy (z GUS)</label>
                <input
                  type="text"
                  value={form.contractor_name}
                  onChange={(e) => setForm({ ...form, contractor_name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Adres siedziby</label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>

            {form.doc_type === 'FCYK' && (
              <div>
                <label className="block text-slate-400 mb-1">Cykl automatycznego wystawiania</label>
                <select
                  value={form.cyclic_interval}
                  onChange={(e) => setForm({ ...form, cyclic_interval: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option>Co miesiąc (1. dzień miesiąca)</option>
                  <option>Co miesiąc (ostatni dzień roboczy)</option>
                  <option>Co kwartał</option>
                </select>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-slate-400 mb-1">Towar / Usługa</label>
                <select
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  {data.products.map((p) => (
                    <option key={p.id} value={p.sku}>
                      {p.name} ({p.sale_price_net.toFixed(2)} zł netto)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Ilość</label>
                <input
                  type="number"
                  min={1}
                  value={form.qty}
                  onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Status płatności</label>
                <select
                  value={form.payment_status}
                  onChange={(e) => setForm({ ...form, payment_status: e.target.value as any })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option value="UNPAID">Przelew odroczony (14 dni)</option>
                  <option value="PAID">Opłacono od ręki</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-slate-400 mb-1">E-mail klienta do automatycznej wysyłki PDF</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-slate-300 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={form.auto_email}
                onChange={(e) => setForm({ ...form, auto_email: e.target.checked })}
              />
              Wyślij automatycznie e-fakturę PDF na adres e-mail klienta oraz prześlij strukturę FA(2) do KSeF
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreator(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
              >
                Wystaw fakturę
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Podgląd ustrukturyzowanego pliku XML KSeF FA(2) */}
      {xmlPreview && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-white">
                Struktura logiczna KSeF FA(2) XML — {xmlPreview.docNum}
              </h4>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(`FA2_${xmlPreview.docNum.replace(/\//g, '_')}.xml`, xmlPreview.xml, 'application/xml')
                  }
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                >
                  Pobierz XML
                </button>
                <button
                  type="button"
                  onClick={() => setXmlPreview(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Zamknij
                </button>
              </div>
            </div>
            <pre className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-[11px] font-mono text-emerald-300 max-h-96 overflow-auto">
              {xmlPreview.xml}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
