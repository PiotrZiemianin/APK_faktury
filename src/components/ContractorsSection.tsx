import React, { useEffect, useMemo, useState } from 'react';
import { Award, CreditCard, Search, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { api } from '../api';
import { verifyWhiteListVat, WhiteListVatCheck } from '../polishErpHelpers';
import { BootstrapData, Contractor, UserAccount } from '../types';

interface Props {
  data: BootstrapData;
  user: UserAccount;
  insertTrigger?: number;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ContractorsSection: React.FC<Props> = ({
  data,
  user,
  insertTrigger = 0,
  onRefresh,
  notify,
}) => {
  const [filterType, setFilterType] = useState<'ALL' | 'B2B' | 'DETAL' | 'DOSTAWCA'>('ALL');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(data.contractors[0]?.id || null);
  const [showAdd, setShowAdd] = useState(false);
  const [wlCheck, setWlCheck] = useState<WhiteListVatCheck | null>(null);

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

  useEffect(() => {
    if (insertTrigger > 0 && user.role !== 'ACCOUNTANT') {
      setShowAdd(true);
    }
  }, [insertTrigger, user.role]);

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
      notify('Pobrano dane z rejestru GUS REGON.', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Upper Contractors Data Grid */}
      <div className="flex-[3] min-h-0 erp-panel flex flex-col overflow-hidden">
        <div className="p-2 bg-[#f5f7fa] border-b border-[#b8c2cf] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {(
              [
                ['ALL', 'Wszyscy kontrahenci'],
                ['B2B', 'Odbiorcy B2B'],
                ['DETAL', 'Detal / Lojalność'],
                ['DOSTAWCA', 'Dostawcy'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterType(k)}
                className={filterType === k ? 'erp-btn-primary !py-1' : 'erp-btn !py-1'}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-2.5 top-2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Szukaj nazwy, NIP, karty klienta..."
                className="erp-input w-full !pl-8"
              />
            </div>
            {user.role !== 'ACCOUNTANT' && (
              <button type="button" onClick={() => setShowAdd(true)} className="erp-btn-primary">
                <UserPlus className="w-3.5 h-3.5" /> [Ins] Dodaj kontrahenta
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Grupa</th>
                <th>Pełna nazwa kontrahenta</th>
                <th>NIP</th>
                <th>Miejscowość</th>
                <th className="text-right">Rabat stały</th>
                <th className="text-right">Saldo / Limit kupiecki</th>
                <th>Karta lojalnościowa</th>
                <th className="text-right">Punkty</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const active = selected?.id === c.id;
                return (
                  <tr
                    key={c.id}
                    onClick={() => {
                      setSelectedId(c.id);
                      setWlCheck(null);
                    }}
                    className={`cursor-pointer ${active ? 'erp-row-selected' : ''}`}
                  >
                    <td>
                      <span className="erp-badge-neutral">{c.type}</span>
                    </td>
                    <td className="font-semibold">{c.name}</td>
                    <td className="font-mono text-[#475569]">{c.nip || 'Detal'}</td>
                    <td>{c.city}</td>
                    <td className="text-right font-bold">{c.discount_percent}%</td>
                    <td className="text-right">
                      {c.credit_limit > 0 ? `${c.current_balance.toFixed(0)} / ${c.credit_limit.toFixed(0)} zł` : '—'}
                    </td>
                    <td className="font-mono text-[#1f5932]">{c.loyalty_card || '—'}</td>
                    <td className="text-right font-bold text-[#1d467d]">{c.loyalty_points} pkt</td>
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
          <span className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#1d467d]" />
            Kartoteka kontrahenta: {selected ? `${selected.name} (Dokumenty: ${contractorHistory.length})` : '—'}
          </span>
          {selected?.nip && (
            <button
              type="button"
              onClick={() => {
                try {
                  const res = verifyWhiteListVat(selected.nip);
                  setWlCheck(res);
                  notify(`Zweryfikowano NIP ${selected.nip} na Białej Liście VAT MF.`, 'success');
                } catch (e: any) {
                  notify(e.message, 'error');
                }
              }}
              className="erp-btn !py-0.5 !px-2 !text-[11px]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#1f5932]" /> Sprawdź Białą Listę VAT MF
            </button>
          )}
        </div>

        <div className="p-3 flex-1 overflow-y-auto text-xs">
          {selected && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 space-y-2">
                <div className="text-[#475569]">
                  Adres: <strong>{selected.address}, {selected.postal_code} {selected.city}</strong> • E-mail:{' '}
                  {selected.email || 'brak'} • Tel: {selected.phone || 'brak'}
                </div>

                {wlCheck && (
                  <div className="p-2 bg-[#e6f3ea] border border-[#9fc9ac] text-[#1f5932] text-[11px]">
                    <strong>Biała Lista Podatników VAT:</strong> Status <strong>{wlCheck.statusVat}</strong> • Rachunek:{' '}
                    <span className="font-mono">{wlCheck.iban}</span> (ID: {wlCheck.requestId})
                  </div>
                )}

                <div className="border border-[#b8c2cf] max-h-32 overflow-y-auto">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Numer dokumentu</th>
                        <th>Data</th>
                        <th className="text-right">Kwota brutto</th>
                        <th>Status płatności</th>
                      </tr>
                    </thead>
                    <tbody>
                      {contractorHistory.map((h) => (
                        <tr key={h.id}>
                          <td className="font-mono font-bold">{h.doc_number}</td>
                          <td>{h.issue_date}</td>
                          <td className="text-right font-bold">{h.total_gross.toFixed(2)} zł</td>
                          <td>
                            <span className={h.payment_status === 'PAID' ? 'erp-badge-ok' : 'erp-badge-warn'}>
                              {h.payment_status === 'PAID' ? 'Opłacono' : 'Należność'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#f4f6f9] border border-[#c5ccd6] p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#1e293b] flex items-center gap-1">
                    <Award className="w-4 h-4 text-[#784b08]" /> Program Lojalnościowy i Kredyt Kupiecki
                  </span>
                  {selected.loyalty_card && (
                    <span className="erp-badge-ok flex items-center gap-1 font-mono">
                      <CreditCard className="w-3 h-3" /> {selected.loyalty_card}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2 bg-white border border-[#c5ccd6]">
                    <div className="text-[#64748b] text-[10px]">Punkty klienta</div>
                    <div className="text-sm font-black text-[#1d467d]">{selected.loyalty_points} pkt</div>
                  </div>
                  <div className="p-2 bg-white border border-[#c5ccd6]">
                    <div className="text-[#64748b] text-[10px]">Rabat indywidualny</div>
                    <div className="text-sm font-black text-[#784b08]">{selected.discount_percent}%</div>
                  </div>
                  <div className="p-2 bg-white border border-[#c5ccd6]">
                    <div className="text-[#64748b] text-[10px]">Próg lojalności</div>
                    <div className="text-[11px] font-bold text-[#1f5932] truncate">{selected.loyalty_tier}</div>
                  </div>
                </div>

                {['OWNER', 'MANAGER'].includes(user.role) && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (selected.loyalty_points < 200) {
                        notify('Wymagane co najmniej 200 pkt do wymiany na wyższy rabat.', 'error');
                        return;
                      }
                      await api.updateContractor(selected.id, {
                        ...selected,
                        loyalty_points: selected.loyalty_points - 200,
                        discount_percent: Math.min(15, selected.discount_percent + 2),
                        loyalty_tier: 'VIP Lojalność (+2%)',
                      });
                      await onRefresh();
                      notify('Wymieniono 200 pkt na stały rabat +2%.', 'success');
                    }}
                    className="erp-btn-primary w-full justify-center"
                  >
                    Wymień 200 pkt na +2% stałego rabatu
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODAL: Nowy kontrahent */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api.createContractor(newC);
              await onRefresh();
              setShowAdd(false);
              notify(`Zapisano kartotekę kontrahenta ${newC.name}`, 'success');
            }}
            className="bg-white border border-[#8e9bab] rounded-[3px] max-w-lg w-full shadow-lg overflow-hidden"
          >
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Rejestracja nowego kontrahenta / karty stałego klienta
            </div>
            <div className="p-4 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Rodzaj kontrahenta:</label>
                  <select
                    value={newC.type}
                    onChange={(e) => setNewC({ ...newC, type: e.target.value as any })}
                    className="erp-input w-full"
                  >
                    <option value="B2B">Odbiorca B2B</option>
                    <option value="DETAL">Klient detaliczny (Karta lojalnościowa)</option>
                    <option value="DOSTAWCA">Dostawca</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">NIP:</label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={newC.nip}
                      onChange={(e) => setNewC({ ...newC, nip: e.target.value })}
                      className="erp-input flex-1 font-mono"
                    />
                    <button type="button" onClick={handleGusFill} className="erp-btn">
                      GUS
                    </button>
                  </div>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Pełna nazwa / Imię i nazwisko:</label>
                <input
                  type="text"
                  value={newC.name}
                  onChange={(e) => setNewC({ ...newC, name: e.target.value })}
                  className="erp-input w-full"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Ulica i numer:</label>
                  <input
                    type="text"
                    value={newC.address}
                    onChange={(e) => setNewC({ ...newC, address: e.target.value })}
                    className="erp-input w-full"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Miejscowość:</label>
                  <input
                    type="text"
                    value={newC.city}
                    onChange={(e) => setNewC({ ...newC, city: e.target.value })}
                    className="erp-input w-full"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Indywidualny rabat %:</label>
                  <input
                    type="number"
                    value={newC.discount_percent}
                    onChange={(e) => setNewC({ ...newC, discount_percent: Number(e.target.value) })}
                    className="erp-input w-full"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Limit kupiecki (PLN):</label>
                  <input
                    type="number"
                    value={newC.credit_limit}
                    onChange={(e) => setNewC({ ...newC, credit_limit: Number(e.target.value) })}
                    className="erp-input w-full"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="erp-btn">
                  Anuluj
                </button>
                <button type="submit" className="erp-btn-primary">
                  Zapisz kontrahenta
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
