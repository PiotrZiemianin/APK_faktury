import React, { useMemo } from 'react';
import { FileCode2, Printer, X } from 'lucide-react';
import { generateKsefQrMatrix, kwotaSlowniePLN } from '../polishErpHelpers';
import { CompanyInfo, SalesDocument } from '../types';

interface Props {
  doc: SalesDocument | null;
  company: CompanyInfo;
  onClose: () => void;
  onDownloadXml?: (docId: number) => void;
}

const QrSvgBox: React.FC<{ payload: string; caption: string; subCaption?: string }> = ({
  payload,
  caption,
  subCaption,
}) => {
  const matrix = useMemo(() => generateKsefQrMatrix(payload), [payload]);
  const size = matrix.length;
  return (
    <div className="inline-flex flex-col items-center border border-slate-400 bg-white p-2 rounded-[2px]">
      <svg width="84" height="84" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges">
        <rect width={size} height={size} fill="#ffffff" />
        {matrix.map((row, r) =>
          row.map((cell, c) =>
            cell ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#000000" /> : null
          )
        )}
      </svg>
      <div className="mt-1 font-mono text-[9px] font-bold text-slate-900 text-center max-w-[130px] break-all leading-tight">
        {caption}
      </div>
      {subCaption && <div className="text-[8px] text-slate-600 text-center">{subCaption}</div>}
    </div>
  );
};

export const DocumentPrintModal: React.FC<Props> = ({ doc, company, onClose, onDownloadXml }) => {
  if (!doc) return null;

  const isReceipt = doc.doc_type === 'PA';
  const requiresSplitPayment = doc.total_gross >= 15000 && Boolean(doc.contractor_nip);

  // Group VAT rates summary table (standard Polish accounting requirement)
  const vatSummary = useMemo(() => {
    const factor = 1 - (doc.discount_percent || 0) / 100;
    const map = new Map<number, { net: number; vat: number; gross: number }>();
    for (const it of doc.items) {
      const rate = Number(it.vatRate ?? 23);
      const net = Number(it.qty) * Number(it.priceNet) * factor;
      const vat = net * (rate / 100);
      const cur = map.get(rate) || { net: 0, vat: 0, gross: 0 };
      cur.net += net;
      cur.vat += vat;
      cur.gross += net + vat;
      map.set(rate, cur);
    }
    return Array.from(map.entries());
  }, [doc]);

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#f3f5f8] border border-[#7c8a9e] rounded-[3px] max-w-4xl w-full shadow-xl overflow-hidden">
        {/* Classic Windows Dialog Titlebar */}
        <div className="px-4 py-2 bg-[#1d467d] text-white flex items-center justify-between">
          <div className="text-xs font-bold">
            Podgląd wydruku dokumentu: {doc.doc_number} (Wizualizacja KSeF 2.0 / PDF)
          </div>
          <div className="flex items-center gap-2">
            {doc.ksef_status !== 'NOT_APPLICABLE' && onDownloadXml && (
              <button
                type="button"
                onClick={() => onDownloadXml(doc.id)}
                className="erp-btn !py-1 !px-2.5 !text-[11px]"
              >
                <FileCode2 className="w-3.5 h-3.5 text-[#1d467d]" /> Pobierz XML FA(2)
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="erp-btn !py-1 !px-2.5 !text-[11px]"
            >
              <Printer className="w-3.5 h-3.5 text-[#1d467d]" /> Drukuj / Zapisz PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="erp-btn !py-1 !px-2 !text-[11px]"
              title="Zamknij [Esc]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="p-6 bg-[#cfd6e0] max-h-[82vh] overflow-y-auto">
          <div
            id="printable-document"
            className={`bg-white text-black border border-slate-400 shadow mx-auto ${
              isReceipt ? 'max-w-sm p-6 font-mono text-xs' : 'max-w-3xl p-8 text-xs'
            }`}
          >
            {isReceipt ? (
              <div className="space-y-2">
                <div className="text-center border-b border-dashed border-slate-500 pb-2">
                  <div className="font-bold text-sm">{company.name}</div>
                  <div>{company.address}</div>
                  <div>NIP: {company.nip}</div>
                  <div className="mt-1 font-bold tracking-widest">PARAGON FISKALNY</div>
                  <div>
                    Nr: {doc.doc_number} | {doc.issue_date}
                  </div>
                </div>
                <div className="space-y-1 border-b border-dashed border-slate-500 pb-2">
                  {doc.items.map((it, idx) => {
                    const gross = Number(it.priceNet) * (1 + Number(it.vatRate ?? 23) / 100);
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
                  <div className="flex justify-between">
                    <span>Rabat klienta:</span>
                    <span>-{doc.discount_percent}%</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-base border-b border-dashed border-slate-500 pb-2">
                  <span>SUMA PLN:</span>
                  <span>{doc.total_gross.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Suma PTU VAT:</span>
                  <span>{doc.total_vat.toFixed(2)} PLN</span>
                </div>
                <div className="flex justify-between">
                  <span>Forma płatności:</span>
                  <span>{doc.payment_method}</span>
                </div>
                <div className="flex justify-between">
                  <span>Kasjer:</span>
                  <span>{doc.cashier_name}</span>
                </div>
                <div className="text-center pt-3 text-[10px] text-slate-600">
                  NR UNIKATOWY KASY: EAO 992817261
                </div>
              </div>
            ) : (
              /* Classic Polish Invoice Layout with KSeF 2.0 QR Codes & Kwota Słownie */
              <div className="space-y-4">
                <div className="flex justify-between items-start border-b-2 border-black pb-3 gap-4">
                  <div>
                    <div className="text-base font-bold uppercase tracking-wide">
                      {doc.doc_type === 'FP'
                        ? 'Faktura Proforma'
                        : doc.doc_type === 'FKOR'
                        ? 'Faktura Korygująca VAT'
                        : doc.doc_type === 'FZAL'
                        ? 'Faktura VAT Zaliczkowa'
                        : 'Faktura VAT'}{' '}
                      nr {doc.doc_number}
                    </div>
                    <div className="mt-1 text-slate-700 space-y-0.5">
                      <div>
                        Miejsce i data wystawienia: <strong>{company.city}, {doc.issue_date}</strong>
                      </div>
                      <div>
                        Termin płatności: <strong>{doc.due_date}</strong> • Sposób zapłaty:{' '}
                        <strong>{doc.payment_method}</strong>
                      </div>
                      {requiresSplitPayment && (
                        <div className="mt-1 inline-block border border-black px-2 py-0.5 font-bold text-[11px]">
                          MECHANIZM PODZIELONEJ PŁATNOŚCI (Split Payment)
                        </div>
                      )}
                    </div>
                  </div>

                  {/* KSeF 2.0 QR Codes Visualization (1 QR for Online KSeF, 2 QRs for Offline24: OFFLINE + CERTYFIKAT) */}
                  <div className="flex items-start gap-2 shrink-0">
                    {doc.ksef_status === 'SENT' && doc.ksef_number ? (
                      <QrSvgBox
                        payload={`https://ksef.mf.gov.pl/web/verify/${doc.ksef_number}`}
                        caption={doc.ksef_number}
                        subCaption={`UPO: ${doc.ksef_upo}`}
                      />
                    ) : doc.ksef_status === 'OFFLINE_QUEUE' ? (
                      <>
                        <QrSvgBox
                          payload={`KSEF2-OFFLINE|${company.nip}|${doc.doc_number}|${doc.total_gross}`}
                          caption="OFFLINE"
                          subCaption="Wystawiono w trybie Offline24"
                        />
                        <QrSvgBox
                          payload={`KSEF2-CERT|${company.nip}|PIECZEC-KWALIFIKOWANA-2026`}
                          caption="CERTYFIKAT"
                          subCaption="Pieczęć wystawcy KSeF"
                        />
                      </>
                    ) : (
                      <div className="border border-slate-400 px-3 py-2 text-[11px]">
                        Status KSeF: <strong>{doc.ksef_status}</strong> ({doc.status})
                      </div>
                    )}
                  </div>
                </div>

                {/* Seller & Buyer */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="border border-slate-400 p-3">
                    <div className="text-[10px] uppercase font-bold text-slate-600 border-b border-slate-300 pb-1 mb-1">
                      Sprzedawca / Podatnik
                    </div>
                    <div className="font-bold text-sm">{company.name}</div>
                    <div>{company.address}</div>
                    <div className="font-bold mt-1">NIP: {company.nip}</div>
                    <div className="text-[11px] text-slate-700 mt-1">
                      Rachunek: PL 61 1020 1026 0000 1402 0488 0010
                    </div>
                  </div>
                  <div className="border border-slate-400 p-3">
                    <div className="text-[10px] uppercase font-bold text-slate-600 border-b border-slate-300 pb-1 mb-1">
                      Nabywca
                    </div>
                    <div className="font-bold text-sm">{doc.contractor_name}</div>
                    <div className="font-bold mt-1">
                      NIP: {doc.contractor_nip ? doc.contractor_nip : 'Brak / Osoba fizyczna'}
                    </div>
                    {doc.related_doc_number && (
                      <div className="mt-1 text-[11px]">Dokument powiązany: {doc.related_doc_number}</div>
                    )}
                  </div>
                </div>

                {/* Line Items Table */}
                <table className="w-full border-collapse border border-slate-500">
                  <thead>
                    <tr className="bg-slate-200 text-black">
                      <th className="border border-slate-500 p-1.5 text-center w-8">Lp.</th>
                      <th className="border border-slate-500 p-1.5 text-left">Nazwa towaru lub usługi</th>
                      <th className="border border-slate-500 p-1.5 text-center">J.m.</th>
                      <th className="border border-slate-500 p-1.5 text-right">Ilość</th>
                      <th className="border border-slate-500 p-1.5 text-right">Cena netto</th>
                      <th className="border border-slate-500 p-1.5 text-right">Wartość netto</th>
                      <th className="border border-slate-500 p-1.5 text-center">Stawka VAT</th>
                      <th className="border border-slate-500 p-1.5 text-right">Kwota VAT</th>
                      <th className="border border-slate-500 p-1.5 text-right">Wartość brutto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.items.map((it, idx) => {
                      const factor = 1 - (doc.discount_percent || 0) / 100;
                      const rate = Number(it.vatRate ?? 23);
                      const net = Number(it.qty) * Number(it.priceNet) * factor;
                      const vat = net * (rate / 100);
                      const gross = net + vat;
                      return (
                        <tr key={idx}>
                          <td className="border border-slate-400 p-1.5 text-center">{idx + 1}</td>
                          <td className="border border-slate-400 p-1.5 font-medium">{it.name}</td>
                          <td className="border border-slate-400 p-1.5 text-center">{it.unit || 'szt.'}</td>
                          <td className="border border-slate-400 p-1.5 text-right">{it.qty}</td>
                          <td className="border border-slate-400 p-1.5 text-right">
                            {Number(it.priceNet).toFixed(2)}
                          </td>
                          <td className="border border-slate-400 p-1.5 text-right">{net.toFixed(2)}</td>
                          <td className="border border-slate-400 p-1.5 text-center">{rate}%</td>
                          <td className="border border-slate-400 p-1.5 text-right">{vat.toFixed(2)}</td>
                          <td className="border border-slate-400 p-1.5 text-right font-bold">{gross.toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* VAT Rate Breakdown & Grand Total + Amount in Words (Kwota Słownie) */}
                <div className="grid grid-cols-12 gap-4 pt-1">
                  <div className="col-span-7">
                    <div className="text-[10px] font-bold uppercase text-slate-600 mb-1">
                      Zestawienie sprzedaży wg stawek podatku VAT:
                    </div>
                    <table className="w-full border-collapse border border-slate-400 text-[11px]">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-400 p-1 text-left">Stawka VAT</th>
                          <th className="border border-slate-400 p-1 text-right">Netto</th>
                          <th className="border border-slate-400 p-1 text-right">Kwota VAT</th>
                          <th className="border border-slate-400 p-1 text-right">Brutto</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vatSummary.map(([rate, sums]) => (
                          <tr key={rate}>
                            <td className="border border-slate-400 p-1">{rate}%</td>
                            <td className="border border-slate-400 p-1 text-right">{sums.net.toFixed(2)}</td>
                            <td className="border border-slate-400 p-1 text-right">{sums.vat.toFixed(2)}</td>
                            <td className="border border-slate-400 p-1 text-right font-semibold">
                              {sums.gross.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="col-span-5 border-2 border-black p-3 bg-slate-50 flex flex-col justify-between">
                    <div>
                      <div className="flex justify-between text-xs">
                        <span>Razem netto:</span>
                        <span>{doc.total_net.toFixed(2)} PLN</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span>Razem VAT:</span>
                        <span>{doc.total_vat.toFixed(2)} PLN</span>
                      </div>
                      <div className="flex justify-between text-sm font-black border-t border-black mt-1.5 pt-1.5">
                        <span>RAZEM DO ZAPŁATY:</span>
                        <span>{doc.total_gross.toFixed(2)} PLN</span>
                      </div>
                    </div>
                    <div className="mt-2 pt-1.5 border-t border-slate-300 text-[11px]">
                      <span className="text-slate-600">Słownie: </span>
                      <strong>{kwotaSlowniePLN(doc.total_gross)}</strong>
                    </div>
                  </div>
                </div>

                {doc.notes && (
                  <div className="text-[11px] border-t border-slate-300 pt-2">
                    <strong>Uwagi do dokumentu:</strong> {doc.notes}
                  </div>
                )}

                {/* Classic Signatures Footer */}
                <div className="grid grid-cols-2 gap-12 pt-8 text-center text-[10px] text-slate-600">
                  <div className="border-t border-dotted border-slate-500 pt-1">
                    Podpis osoby upoważnionej do wystawienia faktury ({doc.cashier_name})
                  </div>
                  <div className="border-t border-dotted border-slate-500 pt-1">
                    Podpis osoby upoważnionej do odbioru faktury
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
