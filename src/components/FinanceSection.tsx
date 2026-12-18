import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Landmark, Link2, Plus, Wallet } from 'lucide-react';
import { api } from '../api';
import { BootstrapData, UserAccount } from '../types';

interface Props {
  data: BootstrapData;
  user: UserAccount;
  insertTrigger?: number;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const FinanceSection: React.FC<Props> = ({ data, user, insertTrigger = 0, onRefresh, notify }) => {
  const [settlementFilter, setSettlementFilter] = useState<'ALL' | 'PAID' | 'OVERDUE' | 'DUE'>('ALL');
  const [showOpModal, setShowOpModal] = useState(false);
  const [opForm, setOpForm] = useState({
    op_type: 'KP' as 'KP' | 'KW' | 'BANK_IN' | 'BANK_OUT',
    contractor_name: '',
    contractor_nip: '',
    title: '',
    amount: 500,
  });

  const today = '2026-12-11';
  const isReadOnly = user.role === 'ACCOUNTANT';

  useEffect(() => {
    if (insertTrigger > 0 && !isReadOnly) {
      setShowOpModal(true);
    }
  }, [insertTrigger, isReadOnly]);

  const receivables = useMemo(() => {
    return data.documents
      .filter((d) => d.status === 'APPROVED' && ['FV', 'FZAL', 'FCYK', 'PA'].includes(d.doc_type))
      .map((d) => {
        const isPaid = d.payment_status === 'PAID';
        const isOverdue = !isPaid && d.due_date < today;
        return { ...d, isPaid, isOverdue };
      });
  }, [data.documents]);

  const filteredReceivables = useMemo(() => {
    return receivables.filter((r) => {
      if (settlementFilter === 'PAID') return r.isPaid;
      if (settlementFilter === 'OVERDUE') return r.isOverdue;
      if (settlementFilter === 'DUE') return !r.isPaid && !r.isOverdue;
      return true;
    });
  }, [receivables, settlementFilter]);

  const stats = useMemo(() => {
    const paidSum = receivables.filter((r) => r.isPaid).reduce((s, r) => s + r.total_gross, 0);
    const overdueSum = receivables.filter((r) => r.isOverdue).reduce((s, r) => s + r.total_gross, 0);
    const dueSum = receivables.filter((r) => !r.isPaid && !r.isOverdue).reduce((s, r) => s + r.total_gross, 0);
    const unmatchedTransfers = data.financeOps.filter((f) => f.status === 'UNMATCHED').length;
    return { paidSum, overdueSum, dueSum, unmatchedTransfers };
  }, [receivables, data.financeOps]);

  const handleAutoPair = async () => {
    try {
      const res = await api.autoPairBankTransfers();
      await onRefresh();
      if (res.pairedCount > 0) {
        notify(`Sparowano automatycznie ${res.pairedCount} przelewów bankowych z fakturami.`, 'success');
      } else {
        notify('Brak oczekujących przelewów pasujących do nierozliczonych faktur.', 'info');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Classic Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <div className="erp-panel p-3">
          <div className="text-[11px] text-[#475569]">Rozliczone / Opłacone</div>
          <div className="text-base font-black text-[#1f5932]">{stats.paidSum.toFixed(2)} PLN</div>
        </div>
        <div className="erp-panel p-3">
          <div className="text-[11px] text-[#475569]">Należności w terminie</div>
          <div className="text-base font-black text-[#1d467d]">{stats.dueSum.toFixed(2)} PLN</div>
        </div>
        <div className="erp-panel p-3 bg-[#fdf7f7]">
          <div className="text-[11px] text-[#8c2020] font-semibold">Należności przeterminowane</div>
          <div className="text-base font-black text-[#8c2020]">{stats.overdueSum.toFixed(2)} PLN</div>
        </div>
        <div className="erp-panel p-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-[#475569]">Przelewy do sparowania</div>
            <div className="text-base font-black text-[#784b08]">{stats.unmatchedTransfers}</div>
          </div>
          {!isReadOnly && (
            <button type="button" onClick={handleAutoPair} className="erp-btn-success">
              <Link2 className="w-3.5 h-3.5" /> Paruj przelewy
            </button>
          )}
        </div>
      </div>

      {/* Main Grids */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2">
        <div className="lg:col-span-7 erp-panel flex flex-col overflow-hidden">
          <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-[#1d467d]" /> Preliminarz płatności i rozrachunki
            </span>
            <div className="flex gap-1">
              {(
                [
                  ['ALL', 'Wszystkie'],
                  ['OVERDUE', 'Przeterminowane'],
                  ['DUE', 'W terminie'],
                  ['PAID', 'Opłacone'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSettlementFilter(k)}
                  className={settlementFilter === k ? 'erp-btn-primary !py-0.5 !px-2' : 'erp-btn !py-0.5 !px-2'}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Numer dokumentu</th>
                  <th>Kontrahent</th>
                  <th>Termin płatności</th>
                  <th className="text-right">Kwota brutto</th>
                  <th>Stan rozliczenia</th>
                </tr>
              </thead>
              <tbody>
                {filteredReceivables.map((r) => (
                  <tr key={r.id}>
                    <td className="font-mono font-bold">{r.doc_number}</td>
                    <td>{r.contractor_name}</td>
                    <td>{r.due_date}</td>
                    <td className="text-right font-bold">{r.total_gross.toFixed(2)} zł</td>
                    <td>
                      {r.isPaid ? (
                        <span className="erp-badge-ok">Opłacona</span>
                      ) : r.isOverdue ? (
                        <span className="erp-badge-danger">Przeterminowana</span>
                      ) : (
                        <span className="erp-badge-warn">Oczekuje</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Cash & Bank Register */}
        <div className="lg:col-span-5 erp-panel flex flex-col overflow-hidden">
          <div className="erp-panel-header flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-[#1f5932]" /> Raport Kasowy (KP/KW) i Wyciągi Bankowe
            </span>
            {!isReadOnly && (
              <button type="button" onClick={() => setShowOpModal(true)} className="erp-btn-primary !py-0.5 !px-2">
                <Plus className="w-3 h-3" /> [Ins] Dodaj KP / KW / WB
              </button>
            )}
          </div>

          <div className="flex-1 overflow-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Dokument</th>
                  <th>Kontrahent / Tytuł</th>
                  <th className="text-right">Kwota</th>
                  <th>Powiązanie</th>
                </tr>
              </thead>
              <tbody>
                {data.financeOps.map((op) => {
                  const isIn = op.op_type === 'KP' || op.op_type === 'BANK_IN';
                  return (
                    <tr key={op.id}>
                      <td>
                        <div className="font-mono font-bold">{op.op_number}</div>
                        <span className="erp-badge-neutral">{op.op_type}</span>
                      </td>
                      <td>
                        <div className="font-semibold">{op.contractor_name}</div>
                        <div className="text-[11px] text-[#475569]">{op.title}</div>
                      </td>
                      <td className={`text-right font-bold whitespace-nowrap ${isIn ? 'text-[#1f5932]' : 'text-[#8c2020]'}`}>
                        {isIn ? '+' : '-'}
                        {op.amount.toFixed(2)} zł
                      </td>
                      <td>
                        {op.matched_doc_number ? (
                          <span className="erp-badge-ok inline-flex items-center gap-0.5">
                            <CheckCircle2 className="w-3 h-3" /> {op.matched_doc_number}
                          </span>
                        ) : (
                          <span className="erp-badge-warn">Do sparowania</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* MODAL: KP / KW / Bank */}
      {showOpModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await api.createFinanceOp(opForm);
              await onRefresh();
              setShowOpModal(false);
              notify(`Zapisano operację finansową ${r.opNumber}`, 'success');
            }}
            className="bg-white border border-[#8e9bab] rounded-[3px] max-w-md w-full shadow-lg overflow-hidden"
          >
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Rejestracja dokumentu kasowego KP/KW lub wyciągu bankowego
            </div>
            <div className="p-4 space-y-2.5 text-xs">
              <div>
                <label className="block font-semibold mb-1">Typ operacji:</label>
                <select
                  value={opForm.op_type}
                  onChange={(e) => setOpForm({ ...opForm, op_type: e.target.value as any })}
                  className="erp-input w-full"
                >
                  <option value="KP">KP — Kasa Przyjmie (wpłata gotówkowa)</option>
                  <option value="KW">KW — Kasa Wyda (wypłata gotówkowa)</option>
                  <option value="BANK_IN">WB — Przelew przychodzący (do sparowania)</option>
                  <option value="BANK_OUT">WB — Przelew wychodzący</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Kontrahent:</label>
                <input
                  type="text"
                  value={opForm.contractor_name}
                  onChange={(e) => setOpForm({ ...opForm, contractor_name: e.target.value })}
                  className="erp-input w-full"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tytuł płatności (np. numer faktury):</label>
                <input
                  type="text"
                  value={opForm.title}
                  onChange={(e) => setOpForm({ ...opForm, title: e.target.value })}
                  placeholder="np. Zapłata za FV/2026/12/001"
                  className="erp-input w-full"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Kwota operacji (PLN):</label>
                <input
                  type="number"
                  step="0.01"
                  value={opForm.amount}
                  onChange={(e) => setOpForm({ ...opForm, amount: Number(e.target.value) })}
                  className="erp-input w-full"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowOpModal(false)} className="erp-btn">
                  Anuluj
                </button>
                <button type="submit" className="erp-btn-primary">
                  Zapisz dokument
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
