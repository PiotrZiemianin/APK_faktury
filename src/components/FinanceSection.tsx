import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Landmark, Link2, Plus, Wallet } from 'lucide-react';
import { api } from '../api';
import { BootstrapData, UserAccount } from '../types';

interface Props {
  data: BootstrapData;
  user: UserAccount;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const FinanceSection: React.FC<Props> = ({ data, user, onRefresh, notify }) => {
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
        notify(
          `Automatycznie sparowano ${res.pairedCount} przelewów bankowych z fakturami i oznaczono jako opłacone!`,
          'success'
        );
      } else {
        notify('Brak nowych niesparowanych przelewów pasujących do otwartych faktur.', 'info');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="h-full flex flex-col gap-3">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Dokumenty opłacone</div>
          <div className="text-lg font-black text-emerald-400">{stats.paidSum.toFixed(2)} PLN</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Należności w terminie</div>
          <div className="text-lg font-black text-indigo-300">{stats.dueSum.toFixed(2)} PLN</div>
        </div>
        <div className="bg-slate-900 border border-rose-900/50 rounded-xl p-3.5">
          <div className="text-[11px] text-rose-300">Należności przeterminowane</div>
          <div className="text-lg font-black text-rose-400">{stats.overdueSum.toFixed(2)} PLN</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400">Przelewy do sparowania</div>
            <div className="text-lg font-black text-amber-400">{stats.unmatchedTransfers}</div>
          </div>
          {!isReadOnly && (
            <button
              type="button"
              onClick={handleAutoPair}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Link2 className="w-4 h-4" /> Paruj przelewy
            </button>
          )}
        </div>
      </div>

      {/* Upper Area: Settlements (Receivables & Payables) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl flex flex-col overflow-hidden">
          <div className="p-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-indigo-400" /> Zestawienie Należności i Rozrachunków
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
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    settlementFilter === k ? 'bg-indigo-600 text-white' : 'bg-slate-950 text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950 text-slate-400 sticky top-0">
                <tr>
                  <th className="p-2.5">Dokument</th>
                  <th className="p-2.5">Kontrahent</th>
                  <th className="p-2.5">Termin</th>
                  <th className="p-2.5 text-right">Kwota brutto</th>
                  <th className="p-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredReceivables.map((r) => (
                  <tr key={r.id} className="border-b border-slate-800/70">
                    <td className="p-2.5 font-mono font-bold text-white">{r.doc_number}</td>
                    <td className="p-2.5">{r.contractor_name}</td>
                    <td className="p-2.5">{r.due_date}</td>
                    <td className="p-2.5 text-right font-bold">{r.total_gross.toFixed(2)} zł</td>
                    <td className="p-2.5">
                      {r.isPaid ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                          OPŁACONA
                        </span>
                      ) : r.isOverdue ? (
                        <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold">
                          PRZETERMINOWANA
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                          OCZEKUJE
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right 5 cols: Cash Register (KP / KW) & Bank Operations */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl flex flex-col overflow-hidden">
          <div className="p-3 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Landmark className="w-4 h-4 text-emerald-400" /> Kasa (KP / KW) i Operacje Bankowe
            </span>
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => setShowOpModal(true)}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Dodaj KP / KW / Przelew
              </button>
            )}
          </div>

          <div className="flex-1 overflow-auto divide-y divide-slate-800/70">
            {data.financeOps.map((op) => {
              const isIn = op.op_type === 'KP' || op.op_type === 'BANK_IN';
              return (
                <div key={op.id} className="p-3 text-xs flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      {isIn ? (
                        <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <ArrowUpRight className="w-3.5 h-3.5 text-rose-400" />
                      )}
                      <span className="font-mono font-bold text-white">{op.op_number}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-bold">{op.op_type}</span>
                    </div>
                    <div className="font-semibold text-slate-200">{op.contractor_name}</div>
                    <div className="text-slate-400 text-[11px]">{op.title}</div>
                    {op.matched_doc_number ? (
                      <div className="text-[11px] text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Sparowano z: {op.matched_doc_number}
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-400">Niesparowany przelew bankowy</div>
                    )}
                  </div>
                  <div className={`font-black text-sm shrink-0 ${isIn ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {isIn ? '+' : '-'}
                    {op.amount.toFixed(2)} zł
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* MODAL: Dodawanie KP / KW / Przelewu */}
      {showOpModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await api.createFinanceOp(opForm);
              await onRefresh();
              setShowOpModal(false);
              notify(`Zarejestrowano dokument finansowy ${r.opNumber}`, 'success');
            }}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-3 text-xs"
          >
            <h3 className="text-base font-bold text-white">Nowy dokument kasowy KP/KW lub przelew bankowy</h3>
            <div>
              <label className="block text-slate-400 mb-1">Rodzaj operacji</label>
              <select
                value={opForm.op_type}
                onChange={(e) => setOpForm({ ...opForm, op_type: e.target.value as any })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
              >
                <option value="KP">KP — Kasa Przyjmie (wpłata gotówki)</option>
                <option value="KW">KW — Kasa Wyda (wypłata gotówki)</option>
                <option value="BANK_IN">Przelew przychodzący na rachunek bankowy (do sparowania)</option>
                <option value="BANK_OUT">Przelew wychodzący z rachunku bankowego</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Kontrahent</label>
              <input
                type="text"
                value={opForm.contractor_name}
                onChange={(e) => setOpForm({ ...opForm, contractor_name: e.target.value })}
                placeholder="Nazwa firmy lub imię i nazwisko"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                required
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Tytuł operacji (np. numer faktury do sparowania)</label>
              <input
                type="text"
                value={opForm.title}
                onChange={(e) => setOpForm({ ...opForm, title: e.target.value })}
                placeholder="np. Zapłata za FV/2026/12/001"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                required
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Kwota (PLN)</label>
              <input
                type="number"
                step="0.01"
                value={opForm.amount}
                onChange={(e) => setOpForm({ ...opForm, amount: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                required
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowOpModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer"
              >
                Zapisz operację
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
