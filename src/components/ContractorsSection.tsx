import React, { useMemo, useState } from 'react';
import { Award, CreditCard, Search, UserPlus, Users } from 'lucide-react';
import { api } from '../api';
import { BootstrapData, Contractor, UserAccount } from '../types';

interface Props {
  data: BootstrapData;
  user: UserAccount;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ContractorsSection: React.FC<Props> = ({ data, user, onRefresh, notify }) => {
  const [filterType, setFilterType] = useState<'ALL' | 'B2B' | 'DETAL' | 'DOSTAWCA'>('ALL');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(data.contractors[0]?.id || null);
  const [showAdd, setShowAdd] = useState(false);

  const [newC, setNewC] = useState({
    type: 'B2B' as 'B2B' | 'DETAL' | 'DOSTAWCA',
    name: '',
    nip: '',
    address: '',
    city: 'Warszawa',
    postal_code: '00-001',
    email: '',
    phone: '',
    discount_percent: 5,
    credit_limit: 15000,
    loyalty_tier: 'Srebrny (5%)',
  });

  const filtered = useMemo(() => {
    return data.contractors.filter((c) => {
      if (filterType !== 'ALL' && c.type !== filterType) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        (c.nip || '').includes(q) ||
        (c.loyalty_card || '').toLowerCase().includes(q)
      );
    });
  }, [data.contractors, filterType, search]);

  const selected: Contractor | null = useMemo(
    () => filtered.find((c) => c.id === selectedId) || filtered[0] || null,
    [filtered, selectedId]
  );

  const contractorHistory = useMemo(() => {
    if (!selected) return [];
    return data.documents.filter(
      (d) => d.contractor_id === selected.id || d.contractor_name === selected.name
    );
  }, [data.documents, selected]);

  const handleGusFill = async () => {
    try {
      const res = await api.lookupGus(newC.nip);
      setNewC((prev) => ({
        ...prev,
        name: res.data.name,
        nip: res.data.nip,
        address: res.data.address,
        city: res.data.city,
        postal_code: res.data.postal_code,
      }));
      notify('Uzupełniono dane kontrahenta z GUS.', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="h-full flex flex-col gap-3">
      {/* Upper Contractors Table */}
      <div className="flex-[3] min-h-0 bg-slate-900 border border-slate-800 rounded-xl flex flex-col overflow-hidden">
        <div className="p-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                ['ALL', 'Wszyscy kontrahenci'],
                ['B2B', 'Odbiorcy B2B'],
                ['DETAL', 'Klienci Detaliczni'],
                ['DOSTAWCA', 'Dostawcy'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterType(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  filterType === k ? 'bg-indigo-600 text-white' : 'bg-slate-950 text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Szukaj nazwy, NIP, karty klienta..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white"
              />
            </div>
            {user.role !== 'ACCOUNTANT' && (
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" /> Dodaj kontrahenta / kartę
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 text-slate-400 sticky top-0">
              <tr>
                <th className="p-2.5">Typ</th>
                <th className="p-2.5">Nazwa kontrahenta / Klienta</th>
                <th className="p-2.5">NIP</th>
                <th className="p-2.5">Miasto</th>
                <th className="p-2.5 text-right">Rabat stały</th>
                <th className="p-2.5 text-right">Saldo / Limit kupiecki</th>
                <th className="p-2.5">Karta lojalnościowa</th>
                <th className="p-2.5 text-right">Punkty</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const active = selected?.id === c.id;
                return (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className={`border-b border-slate-800/70 cursor-pointer ${
                      active ? 'bg-indigo-600/20 text-white' : 'hover:bg-slate-800/40 text-slate-300'
                    }`}
                  >
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded bg-slate-800 font-bold text-[10px]">{c.type}</span>
                    </td>
                    <td className="p-2.5 font-semibold">{c.name}</td>
                    <td className="p-2.5 font-mono text-slate-400">{c.nip || 'Detal'}</td>
                    <td className="p-2.5">{c.city}</td>
                    <td className="p-2.5 text-right font-bold text-amber-400">{c.discount_percent}%</td>
                    <td className="p-2.5 text-right">
                      {c.credit_limit > 0 ? `${c.current_balance.toFixed(0)} / ${c.credit_limit.toFixed(0)} zł` : '–'}
                    </td>
                    <td className="p-2.5 font-mono text-emerald-400">{c.loyalty_card || '–'}</td>
                    <td className="p-2.5 text-right font-bold text-indigo-300">{c.loyalty_points} pkt</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Lower Details: Purchase History + Loyalty Card & Trade Credit Management */}
      <div className="flex-[2] min-h-0 bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-y-auto text-xs">
        {selected && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 space-y-2">
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-400" />
                Historia zakupów i dokumentów: {selected.name} ({contractorHistory.length})
              </div>
              <div className="text-slate-400">
                Adres: {selected.address}, {selected.postal_code} {selected.city} • E-mail: {selected.email || 'brak'} • Tel:{' '}
                {selected.phone || 'brak'}
              </div>
              <div className="max-h-36 overflow-y-auto border border-slate-800 rounded-lg">
                <table className="w-full">
                  <thead className="bg-slate-950 text-slate-400">
                    <tr>
                      <th className="p-2 text-left">Dokument</th>
                      <th className="p-2 text-left">Data</th>
                      <th className="p-2 text-right">Brutto</th>
                      <th className="p-2 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contractorHistory.map((h) => (
                      <tr key={h.id} className="border-t border-slate-800/60">
                        <td className="p-2 font-mono font-bold text-white">{h.doc_number}</td>
                        <td className="p-2">{h.issue_date}</td>
                        <td className="p-2 text-right font-bold">{h.total_gross.toFixed(2)} zł</td>
                        <td className="p-2">{h.payment_status === 'PAID' ? 'Opłacono' : 'Należność'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-amber-400" /> Program Lojalnościowy i Limit Kupiecki
                </span>
                {selected.loyalty_card && (
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 flex items-center gap-1">
                    <CreditCard className="w-3 h-3" /> {selected.loyalty_card}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Zebrane punkty</div>
                  <div className="text-sm font-black text-indigo-300">{selected.loyalty_points} pkt</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Stały rabat</div>
                  <div className="text-sm font-black text-amber-400">{selected.discount_percent}%</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Poziom karty</div>
                  <div className="text-[11px] font-bold text-emerald-400 truncate">{selected.loyalty_tier}</div>
                </div>
              </div>

              {['OWNER', 'MANAGER'].includes(user.role) && (
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      if (selected.loyalty_points < 200) {
                        notify('Wymagane min. 200 punktów do wymiany na wyższy próg zniżkowy.', 'error');
                        return;
                      }
                      await api.updateContractor(selected.id, {
                        ...selected,
                        loyalty_points: selected.loyalty_points - 200,
                        discount_percent: Math.min(15, selected.discount_percent + 2),
                        loyalty_tier: 'VIP Lojalność (+2%)',
                      });
                      await onRefresh();
                      notify('Wymieniono 200 pkt na podwyższenie stałego rabatu klienta o +2%!', 'success');
                    }}
                    className="flex-1 py-2 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-300 font-bold cursor-pointer"
                  >
                    Wymień 200 pkt na +2% rabatu
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MODAL: Nowy kontrahent */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api.createContractor(newC);
              await onRefresh();
              setShowAdd(false);
              notify(`Dodano kontrahenta ${newC.name} wraz z kartą lojalnościową`, 'success');
            }}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-3 text-xs"
          >
            <h3 className="text-base font-bold text-white">Nowy kontrahent / uczestnik programu lojalnościowego</h3>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Grupa</label>
                <select
                  value={newC.type}
                  onChange={(e) => setNewC({ ...newC, type: e.target.value as any })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option value="B2B">Odbiorca B2B</option>
                  <option value="DETAL">Klient detaliczny (Karta stałego klienta)</option>
                  <option value="DOSTAWCA">Dostawca</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">NIP (opcjonalny dla detalu)</label>
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={newC.nip}
                    onChange={(e) => setNewC({ ...newC, nip: e.target.value })}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  />
                  <button
                    type="button"
                    onClick={handleGusFill}
                    className="px-2.5 py-2 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
                  >
                    GUS
                  </button>
                </div>
              </div>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Imię i nazwisko / Pełna nazwa firmy</label>
              <input
                type="text"
                value={newC.name}
                onChange={(e) => setNewC({ ...newC, name: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Adres</label>
                <input
                  type="text"
                  value={newC.address}
                  onChange={(e) => setNewC({ ...newC, address: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Miasto</label>
                <input
                  type="text"
                  value={newC.city}
                  onChange={(e) => setNewC({ ...newC, city: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Indywidualny rabat %</label>
                <input
                  type="number"
                  value={newC.discount_percent}
                  onChange={(e) => setNewC({ ...newC, discount_percent: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Limit kupiecki (PLN)</label>
                <input
                  type="number"
                  value={newC.credit_limit}
                  onChange={(e) => setNewC({ ...newC, credit_limit: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer"
              >
                Zapisz kontrahenta
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
