import React from 'react';
import { Printer, X, CheckCircle2, FileCode2 } from 'lucide-react';
import { CompanyInfo, SalesDocument } from '../types';

interface Props {
  doc: SalesDocument | null;
  company: CompanyInfo;
  onClose: () => void;
  onDownloadXml?: (docId: number) => void;
}

export const DocumentPrintModal: React.FC<Props> = ({ doc, company, onClose, onDownloadXml }) => {
  if (!doc) return null;

  const isReceipt = doc.doc_type === 'PA';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="text-sm font-bold text-white">
            Podgląd wydruku PDF / Fiskalnego: <span className="text-indigo-400">{doc.doc_number}</span>
          </div>
          <div className="flex items-center gap-2">
            {doc.ksef_status !== 'NOT_APPLICABLE' && onDownloadXml && (
              <button
                type="button"
                onClick={() => onDownloadXml(doc.id)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-indigo-300 flex items-center gap-1.5 cursor-pointer"
              >
                <FileCode2 className="w-4 h-4" /> Pobierz FA(2) XML KSeF
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Drukuj / Zapisz PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 bg-slate-200 max-h-[80vh] overflow-y-auto">
          <div
            id="printable-document"
            className={`bg-white text-slate-900 shadow-lg mx-auto ${
              isReceipt ? 'max-w-sm p-6 font-mono text-xs' : 'max-w-2xl p-8 text-xs'
            }`}
          >
            {isReceipt ? (
              /* Fiscal Receipt Layout */
              <div className="space-y-2">
                <div className="text-center border-b border-dashed border-slate-400 pb-2">
                  <div className="font-bold text-sm">{company.name}</div>
                  <div>{company.address}</div>
                  <div>NIP: {company.nip}</div>
                  <div className="mt-1 font-bold tracking-widest">PARAGON FISKALNY</div>
                  <div>Nr: {doc.doc_number} | {doc.issue_date}</div>
                </div>
                <div className="space-y-1 border-b border-dashed border-slate-400 pb-2">
                  {doc.items.map((it, idx) => {
                    const gross = Number(it.priceNet) * (1 + (Number(it.vatRate ?? 23) / 100));
                    const line = gross * Number(it.qty);
                    return (
                      <div key={idx}>
                        <div className="font-semibold truncate">{it.name}</div>
                        <div className="flex justify-between">
                          <span>
                            {it.qty} x {gross.toFixed(2)} ({it.vatRate ?? 23}%)
                          </span>
                          <span>{line.toFixed(2)} PLN</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {doc.discount_percent > 0 && (
                  <div className="flex justify-between text-slate-700">
                    <span>Rabat klienta:</span>
                    <span>-{doc.discount_percent}%</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-base border-b border-dashed border-slate-400 pb-2">
                  <span>SUMA PLN:</span>
                  <span>{doc.total_gross.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>PTU VAT:</span>
                  <span>{doc.total_vat.toFixed(2)} PLN</span>
                </div>
                <div className="flex justify-between">
                  <span>Płatność:</span>
                  <span>{doc.payment_method}</span>
                </div>
                <div className="flex justify-between">
                  <span>Kasjer:</span>
                  <span>{doc.cashier_name}</span>
                </div>
                <div className="text-center pt-3 text-[10px] text-slate-500">
                  *** DZIĘKUJEMY I ZAPRASZAMY PONOWNIE ***
                  <br />
                  POSNET THERMAL XL2 ONLINE • EAO 992817261
                </div>
              </div>
            ) : (
              /* Structured e-Faktura VAT / KSeF Layout */
              <div className="space-y-5">
                <div className="flex justify-between items-start border-b-2 border-slate-900 pb-4">
                  <div>
                    <div className="text-xl font-black tracking-tight text-indigo-900">FaktuFlow e-Faktura</div>
                    <div className="text-sm font-bold mt-1">{doc.doc_number}</div>
                    <div className="text-slate-600">
                      Data wystawienia: <strong>{doc.issue_date}</strong> | Termin płatności: <strong>{doc.due_date}</strong>
                    </div>
                  </div>
                  <div className="text-right">
                    {doc.ksef_number ? (
                      <div className="inline-block bg-emerald-50 border border-emerald-400 rounded-lg px-3 py-1.5 text-right">
                        <div className="text-[10px] font-bold text-emerald-800 flex items-center justify-end gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> ZAREJESTROWANO W KSeF
                        </div>
                        <div className="font-mono text-[11px] font-bold text-slate-900">{doc.ksef_number}</div>
                        <div className="font-mono text-[10px] text-slate-600">UPO: {doc.ksef_upo}</div>
                      </div>
                    ) : (
                      <div className="inline-block bg-amber-50 border border-amber-400 rounded-lg px-3 py-1.5 text-[11px] font-semibold text-amber-900">
                        Status KSeF: {doc.ksef_status} ({doc.status})
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-6">
                  <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-500 mb-1">Sprzedawca</div>
                    <div className="font-bold text-sm">{company.name}</div>
                    <div>{company.address}</div>
                    <div className="font-semibold mt-1">NIP: {company.nip}</div>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-500 mb-1">Nabywca</div>
                    <div className="font-bold text-sm">{doc.contractor_name}</div>
                    {doc.contractor_nip && <div className="font-semibold mt-1">NIP: {doc.contractor_nip}</div>}
                    <div className="text-slate-600 mt-1">Forma płatności: {doc.payment_method}</div>
                  </div>
                </div>

                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-white text-left">
                      <th className="p-2">Lp.</th>
                      <th className="p-2">Nazwa towaru / usługi</th>
                      <th className="p-2 text-right">Ilość</th>
                      <th className="p-2 text-right">Cena netto</th>
                      <th className="p-2 text-right">VAT</th>
                      <th className="p-2 text-right">Wartość netto</th>
                      <th className="p-2 text-right">Brutto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.items.map((it, idx) => {
                      const factor = 1 - (doc.discount_percent || 0) / 100;
                      const net = Number(it.qty) * Number(it.priceNet) * factor;
                      const gross = net * (1 + Number(it.vatRate ?? 23) / 100);
                      return (
                        <tr key={idx} className="border-b border-slate-200">
                          <td className="p-2">{idx + 1}</td>
                          <td className="p-2 font-medium">{it.name}</td>
                          <td className="p-2 text-right">
                            {it.qty} {it.unit || 'szt.'}
                          </td>
                          <td className="p-2 text-right">{Number(it.priceNet).toFixed(2)} zł</td>
                          <td className="p-2 text-right">{it.vatRate ?? 23}%</td>
                          <td className="p-2 text-right">{net.toFixed(2)} zł</td>
                          <td className="p-2 text-right font-semibold">{gross.toFixed(2)} zł</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div className="flex justify-between items-end pt-2">
                  <div className="text-[11px] text-slate-600 space-y-1">
                    <div>Wystawił(a): <strong>{doc.cashier_name}</strong></div>
                    {doc.discount_percent > 0 && <div>Uwzględniono rabat: {doc.discount_percent}%</div>}
                    {doc.notes && <div>Uwagi: {doc.notes}</div>}
                  </div>
                  <div className="bg-slate-900 text-white p-4 rounded-xl min-w-56 space-y-1">
                    <div className="flex justify-between text-slate-300">
                      <span>Razem netto:</span>
                      <span>{doc.total_net.toFixed(2)} PLN</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Kwota VAT:</span>
                      <span>{doc.total_vat.toFixed(2)} PLN</span>
                    </div>
                    <div className="flex justify-between text-base font-bold border-t border-slate-700 pt-1">
                      <span>DO ZAPŁATY:</span>
                      <span>{doc.total_gross.toFixed(2)} PLN</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
