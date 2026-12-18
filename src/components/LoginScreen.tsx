import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CreditCard,
  Delete,
  KeyRound,
  Lock,
  Network,
  Plus,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { api, getServerUrl, setServerUrl } from '../api';
import { CompanyInfo, ROLE_LABELS, UserAccount } from '../types';

interface LoginScreenProps {
  onAuthenticated: (company: CompanyInfo, user: UserAccount, openPosDirectly?: boolean) => void;
}

const DEMO_CREDENTIALS: Record<string, { pass: string; pin: string }> = {
  admin: { pass: 'admin123', pin: '1111' },
  kierownik: { pass: 'kier123', pin: '2222' },
  kasjer: { pass: 'kasa123', pin: '3333' },
  kasjer2: { pass: 'kasa123', pin: '3434' },
  magazyn: { pass: 'mag123', pin: '4444' },
  ksiegowosc: { pass: 'ksieg123', pin: '5555' },
};

export const LoginScreen: React.FC<LoginScreenProps> = ({ onAuthenticated }) => {
  const [companies, setCompanies] = useState<CompanyInfo[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('faktuflow_demo');
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [lanInfo, setLanInfo] = useState<{ ips: string[]; port: number; dataDir: string }>({
    ips: ['127.0.0.1'],
    port: 4570,
    dataDir: '',
  });

  const [mode, setMode] = useState<'STANDARD' | 'POS_PIN'>('STANDARD');
  const [login, setLogin] = useState<string>('admin');
  const [password, setPassword] = useState<string>('admin123');
  const [pin, setPin] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [infoMsg, setInfoMsg] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  const [showLanModal, setShowLanModal] = useState(false);
  const [customServerUrl, setCustomServerUrl] = useState(getServerUrl());

  const [showNewCompany, setShowNewCompany] = useState(false);
  const [newComp, setNewComp] = useState({ name: '', nip: '', city: 'Warszawa', address: '' });

  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryTab, setRecoveryTab] = useState<'EMPLOYEE' | 'OWNER'>('EMPLOYEE');
  const [forgotLogin, setForgotLogin] = useState('kasjer');
  const [forgotNote, setForgotNote] = useState('Prośba o reset hasła / kodu PIN');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newOwnerPass, setNewOwnerPass] = useState('');
  const [newOwnerPin, setNewOwnerPin] = useState('1111');

  const loadCompanies = async () => {
    try {
      const data = await api.getCompanies();
      setCompanies(data.companies);
      setLanInfo({ ips: data.lanIps, port: data.port, dataDir: data.dataDir });
      if (data.companies.length && !data.companies.find((c) => c.id === selectedCompanyId)) {
        setSelectedCompanyId(data.companies[0].id);
      }
    } catch (e: any) {
      setError(`Błąd połączenia z bazą danych (${getServerUrl()}): ${e.message}`);
    }
  };

  const loadUsersForCompany = async (cid: string) => {
    try {
      const data = await api.getLoginUsers(cid);
      setUsers(data.users);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => {
    loadCompanies();
  }, []);

  useEffect(() => {
    if (selectedCompanyId) {
      loadUsersForCompany(selectedCompanyId);
    }
  }, [selectedCompanyId]);

  const handleStandardLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await api.loginStandard(selectedCompanyId, login, password);
      onAuthenticated(res.company, res.user, false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handlePinSubmit = async (pinOverride?: string, cardCode?: string) => {
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await api.loginPinOrCard(selectedCompanyId, {
        pin: pinOverride ?? pin,
        cardCode,
      });
      onAuthenticated(res.company, res.user, res.user.role === 'CASHIER');
    } catch (err: any) {
      setError(err.message);
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  const appendPinDigit = (d: string) => {
    if (pin.length >= 6) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      handlePinSubmit(next);
    }
  };

  const handleEmployeeResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    try {
      const res = await api.forgotPasswordRequest(selectedCompanyId, forgotLogin, forgotNote);
      setInfoMsg(res.message);
      setShowRecovery(false);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleOwnerKeyRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    try {
      const res = await api.recoverOwnerWithKey(selectedCompanyId, recoveryKey, newOwnerPass, newOwnerPin);
      setInfoMsg(res.message);
      setLogin('admin');
      setPassword(newOwnerPass);
      setShowRecovery(false);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComp.name.trim()) return;
    try {
      const res = await api.createCompany(newComp);
      setCompanies(res.companies);
      setSelectedCompanyId(res.company.id);
      setShowNewCompany(false);
      setInfoMsg(`Utworzono bazę danych nowego podmiotu: ${res.company.name}`);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-[#d6dce4] text-[#1e242b] flex flex-col justify-between">
      {/* Classic top system strip */}
      <div className="bg-[#1d467d] text-white px-4 py-1.5 text-xs flex items-center justify-between border-b border-[#122e54]">
        <div className="font-semibold">
          FaktuFlow ERP 2026 — Zintegrowany System Handlowo-Magazynowy i Księgowy (Windows)
        </div>
        <div className="text-[#d2e0f5]">Grupa 2: Piotr Ziemianin, Bartłomiej Fiedor</div>
      </div>

      {/* Centered Classic Windows Dialog Box */}
      <div className="flex-1 flex items-center justify-center p-4 overflow-y-auto">
        <div className="w-full max-w-4xl bg-white border border-[#8e9bab] rounded-[3px] shadow-md overflow-hidden">
          {/* Classic Windows Dialog Titlebar */}
          <div className="bg-gradient-to-r from-[#1d467d] to-[#2b5c9e] text-white px-4 py-2.5 flex items-center justify-between border-b border-[#163763]">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 bg-white text-[#1d467d] rounded-[2px] font-bold text-xs flex items-center justify-center border border-[#cdd7e6]">
                FF
              </div>
              <span className="font-bold text-sm tracking-tight">
                Autoryzacja operatora i wybór podmiotu (bazy firmy)
              </span>
            </div>
            <span className="text-[11px] bg-[#153561] px-2 py-0.5 rounded-[2px] border border-[#3a6bb0]">
              Wersja 1.1 Classic ERP • KSeF 2.0
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Column: Accounts Directory Table */}
            <div className="lg:col-span-5 bg-[#f3f5f8] p-4 border-b lg:border-b-0 lg:border-r border-[#c5ccd6] flex flex-col justify-between">
              <div>
                <div className="text-xs font-bold text-[#1e293b] mb-1">
                  Lista operatorów w wybranym podmiocie
                </div>
                <p className="text-[11px] text-[#475569] mb-3">
                  Kliknij wiersz operatora, aby szybko uzupełnić login (dane testowe dla 4 grup uprawnień):
                </p>

                <div className="border border-[#b8c2cf] bg-white rounded-[2px] overflow-hidden max-h-72 overflow-y-auto">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Operator</th>
                        <th>Rola</th>
                        <th>PIN / Karta</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => {
                        const demo = DEMO_CREDENTIALS[u.login];
                        const isSelected = login === u.login && mode === 'STANDARD';
                        return (
                          <tr
                            key={u.id}
                            onClick={() => {
                              setLogin(u.login);
                              if (demo) setPassword(demo.pass);
                              setError('');
                            }}
                            className={`cursor-pointer ${isSelected ? 'erp-row-selected' : ''}`}
                          >
                            <td>
                              <div className="font-semibold">{u.full_name}</div>
                              <div className="text-[10px] text-[#64748b] font-mono">login: {u.login}</div>
                            </td>
                            <td className="text-[11px]">{ROLE_LABELS[u.role].split('(')[0]}</td>
                            <td className="font-mono text-[11px]">
                              {demo ? demo.pin : '----'}
                              <div className="text-[10px] text-[#64748b]">{u.card_code}</div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#cbd3de] text-[11px] text-[#475569] flex items-center justify-between">
                <span>
                  Baza: <strong className="text-[#1f5932]">SQLite ({lanInfo.ips[0]}:{lanInfo.port})</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setShowLanModal(true)}
                  className="erp-btn !py-0.5 !px-2 !text-[11px]"
                >
                  <Network className="w-3.5 h-3.5 text-[#1d467d]" /> Konfiguracja LAN
                </button>
              </div>
            </div>

            {/* Right Column: Login Form */}
            <div className="lg:col-span-7 p-5 bg-white flex flex-col justify-between">
              <div>
                {/* Step 1: Company selector */}
                <div className="mb-4 pb-3 border-b border-[#e1e6ed]">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-[#1e293b] flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-[#1d467d]" />
                      1. Podmiot gospodarczy (baza danych firmy):
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewCompany(true)}
                      className="erp-btn !py-0.5 !px-2 !text-[11px]"
                    >
                      <Plus className="w-3 h-3" /> Nowy podmiot
                    </button>
                  </div>
                  <select
                    value={selectedCompanyId}
                    onChange={(e) => setSelectedCompanyId(e.target.value)}
                    className="erp-input w-full font-semibold"
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (NIP: {c.nip}) — plik: {c.dbFile}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Classic Folder-Style Mode Tabs */}
                <div className="flex border-b border-[#b8c2cf] mb-4 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('STANDARD');
                      setError('');
                    }}
                    className={`px-3.5 py-1.5 text-xs font-bold border border-b-0 rounded-t-[2px] flex items-center gap-1.5 cursor-pointer ${
                      mode === 'STANDARD'
                        ? 'bg-white border-[#b8c2cf] text-[#1d467d] -mb-px pb-[7px]'
                        : 'bg-[#e9edf2] border-[#cbd3de] text-[#475569] hover:bg-[#f1f4f8]'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" /> Logowanie standardowe (Biuro / Magazyn)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('POS_PIN');
                      setPin('');
                      setError('');
                    }}
                    className={`px-3.5 py-1.5 text-xs font-bold border border-b-0 rounded-t-[2px] flex items-center gap-1.5 cursor-pointer ${
                      mode === 'POS_PIN'
                        ? 'bg-white border-[#b8c2cf] text-[#1f5932] -mb-px pb-[7px]'
                        : 'bg-[#e9edf2] border-[#cbd3de] text-[#475569] hover:bg-[#f1f4f8]'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" /> Stanowisko kasowe POS (Kod PIN / Karta)
                  </button>
                </div>

                {error && (
                  <div className="mb-3 p-2.5 rounded-[2px] bg-[#fbeaea] border border-[#dc9e9e] text-[#8c2020] text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {infoMsg && (
                  <div className="mb-3 p-2.5 rounded-[2px] bg-[#e6f3ea] border border-[#9fc9ac] text-[#1f5932] text-xs flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {mode === 'STANDARD' ? (
                  <form onSubmit={handleStandardLogin} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-[#334155] mb-1">
                          Wybór operatora z listy:
                        </label>
                        <select
                          value={users.some((u) => u.login === login) ? login : ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLogin(val);
                            if (DEMO_CREDENTIALS[val]) setPassword(DEMO_CREDENTIALS[val].pass);
                          }}
                          className="erp-input w-full"
                        >
                          <option value="" disabled>
                            -- wybierz konto --
                          </option>
                          {users.map((u) => (
                            <option key={u.id} value={u.login}>
                              {u.full_name} ({u.login})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#334155] mb-1">
                          Login operatora:
                        </label>
                        <input
                          type="text"
                          value={login}
                          onChange={(e) => setLogin(e.target.value)}
                          className="erp-input w-full font-mono"
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Hasło dostępu:</label>
                      <div className="relative">
                        <Lock className="w-3.5 h-3.5 text-[#64748b] absolute left-2.5 top-2" />
                        <input
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="erp-input w-full !pl-8"
                          required
                        />
                      </div>
                    </div>

                    <div className="pt-2 flex items-center justify-end gap-2">
                      <button
                        type="submit"
                        disabled={loading}
                        className="erp-btn-primary !px-6 !py-2"
                      >
                        {loading ? 'Logowanie...' : 'OK — Zaloguj do programu'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-3">
                    <div className="bg-[#f4f6f9] border border-[#c5ccd6] rounded-[2px] p-2.5 text-center">
                      <div className="text-[11px] text-[#475569] mb-1.5">
                        Wpisz 4-cyfrowy kod PIN sprzedawcy lub użyj identyfikatora zbliżeniowego
                      </div>
                      <div className="flex justify-center gap-2">
                        {[0, 1, 2, 3].map((i) => (
                          <div
                            key={i}
                            className={`w-9 h-9 rounded-[2px] border flex items-center justify-center text-base font-bold ${
                              pin.length > i
                                ? 'border-[#1d467d] bg-[#dce7f7] text-[#1d467d]'
                                : 'border-[#b8c2cf] bg-white text-[#94a3b8]'
                            }`}
                          >
                            {pin.length > i ? '●' : ''}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 max-w-[230px] mx-auto">
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                        <button
                          key={digit}
                          type="button"
                          onClick={() => appendPinDigit(digit)}
                          className="erp-btn justify-center !py-2.5 !text-sm !font-bold"
                        >
                          {digit}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPin('')}
                        className="erp-btn-danger justify-center !py-2 !text-[11px]"
                      >
                        Czyść
                      </button>
                      <button
                        type="button"
                        onClick={() => appendPinDigit('0')}
                        className="erp-btn justify-center !py-2.5 !text-sm !font-bold"
                      >
                        0
                      </button>
                      <button
                        type="button"
                        onClick={() => setPin((p) => p.slice(0, -1))}
                        className="erp-btn justify-center !py-2"
                      >
                        <Delete className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="pt-2 border-t border-[#e1e6ed]">
                      <div className="text-[11px] font-semibold text-[#475569] mb-1.5">
                        Symulacja czytnika kart pracowniczych (kliknij kartę):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {users.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => handlePinSubmit(undefined, u.card_code)}
                            className="erp-btn !py-1 !px-2 !text-[11px]"
                          >
                            <span className="font-mono text-[#1d467d] font-bold">{u.card_code}</span> ({u.full_name.split(' ')[0]})
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-5 pt-3 border-t border-[#e1e6ed] flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setShowRecovery(true);
                    setError('');
                  }}
                  className="text-[#1d467d] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" /> Zapomniałem hasła / Klucz ratunkowy
                </button>
                <span className="text-[#64748b] text-[11px] flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1f5932]" /> Kontrola dostępu wg ról
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom status bar */}
      <div className="bg-[#e7ecf2] border-t border-[#b8c2cf] px-4 py-1 text-[11px] text-[#475569] flex items-center justify-between">
        <span>Stan połączenia: Gotowy ({getServerUrl()})</span>
        <span>Baza lokalna SQLite / Obsługa wielostanowiskowa LAN</span>
      </div>

      {/* MODAL: Zapomniałem hasła */}
      {showRecovery && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#8e9bab] rounded-[3px] max-w-lg w-full shadow-lg overflow-hidden">
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold flex items-center justify-between">
              <span>Odzyskiwanie dostępu do konta („Zapomniałem hasła”)</span>
              <button type="button" onClick={() => setShowRecovery(false)} className="cursor-pointer">
                ✕
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="flex gap-1 border-b border-[#cbd3de]">
                <button
                  type="button"
                  onClick={() => setRecoveryTab('EMPLOYEE')}
                  className={`px-3 py-1.5 font-bold border border-b-0 rounded-t-[2px] cursor-pointer ${
                    recoveryTab === 'EMPLOYEE' ? 'bg-white border-[#cbd3de] text-[#1d467d]' : 'bg-[#eef1f5] text-[#475569]'
                  }`}
                >
                  Zwykły pracownik / Kierownik
                </button>
                <button
                  type="button"
                  onClick={() => setRecoveryTab('OWNER')}
                  className={`px-3 py-1.5 font-bold border border-b-0 rounded-t-[2px] cursor-pointer ${
                    recoveryTab === 'OWNER' ? 'bg-white border-[#cbd3de] text-[#784b08]' : 'bg-[#eef1f5] text-[#475569]'
                  }`}
                >
                  Główny Administrator (Klucz ratunkowy)
                </button>
              </div>

              {recoveryTab === 'EMPLOYEE' ? (
                <form onSubmit={handleEmployeeResetRequest} className="space-y-3">
                  <div className="p-2.5 bg-[#f4f6f9] border border-[#cbd3de] text-[#334155]">
                    Hasło lub kod PIN pracownika resetuje Administrator / Kierownik w module{' '}
                    <strong>Administracja i Ustawienia</strong>. Wyślij zgłoszenie:
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Login pracownika:</label>
                    <input
                      type="text"
                      value={forgotLogin}
                      onChange={(e) => setForgotLogin(e.target.value)}
                      className="erp-input w-full"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Uwagi dla administratora:</label>
                    <input
                      type="text"
                      value={forgotNote}
                      onChange={(e) => setForgotNote(e.target.value)}
                      className="erp-input w-full"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setShowRecovery(false)} className="erp-btn">
                      Anuluj
                    </button>
                    <button type="submit" className="erp-btn-primary">
                      Wyślij zgłoszenie resetu
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleOwnerKeyRecovery} className="space-y-3">
                  <div className="p-2.5 bg-[#fdf3e1] border border-[#dfc088] text-[#5c3904] space-y-1">
                    <div>
                      Główny Administrator odzyskuje dostęp za pomocą lokalnego klucza wygenerowanego przy instalacji (plik{' '}
                      <code>data/KLUCZ_RATUNKOWY_OWNER.txt</code>).
                    </div>
                    <div className="font-mono font-bold">Klucz tej instalacji: FF-RATUNEK-2026-9X4K-77M2</div>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Klucz ratunkowy:</label>
                    <input
                      type="text"
                      value={recoveryKey}
                      onChange={(e) => setRecoveryKey(e.target.value)}
                      placeholder="FF-RATUNEK-2026-9X4K-77M2"
                      className="erp-input w-full font-mono"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Nowe hasło Właściciela:</label>
                      <input
                        type="password"
                        value={newOwnerPass}
                        onChange={(e) => setNewOwnerPass(e.target.value)}
                        className="erp-input w-full"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Nowy kod PIN:</label>
                      <input
                        type="text"
                        maxLength={6}
                        value={newOwnerPin}
                        onChange={(e) => setNewOwnerPin(e.target.value)}
                        className="erp-input w-full font-mono"
                        required
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setShowRecovery(false)} className="erp-btn">
                      Anuluj
                    </button>
                    <button type="submit" className="erp-btn-primary">
                      Zresetuj hasło Właściciela
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: LAN */}
      {showLanModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#8e9bab] rounded-[3px] max-w-md w-full shadow-lg overflow-hidden">
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Ustawienia pracy wielostanowiskowej w sieci LAN
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-[#334155]">
                Adres bieżącego serwera bazy SQLite w sieci lokalnej:
                <span className="block mt-1 font-mono font-bold text-[#1d467d]">
                  http://{lanInfo.ips[0]}:{lanInfo.port}
                </span>
              </p>
              <div>
                <label className="block font-semibold mb-1">Adres docelowego serwera LAN:</label>
                <input
                  type="text"
                  value={customServerUrl}
                  onChange={(e) => setCustomServerUrl(e.target.value)}
                  className="erp-input w-full font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowLanModal(false)} className="erp-btn">
                  Zamknij
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setServerUrl(customServerUrl);
                    setShowLanModal(false);
                    loadCompanies();
                  }}
                  className="erp-btn-primary"
                >
                  Zapisz adres
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Nowy podmiot */}
      {showNewCompany && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCompany}
            className="bg-white border border-[#8e9bab] rounded-[3px] max-w-md w-full shadow-lg overflow-hidden"
          >
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Rejestracja nowego podmiotu (nowa baza SQLite)
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Pełna nazwa firmy:</label>
                <input
                  type="text"
                  value={newComp.name}
                  onChange={(e) => setNewComp({ ...newComp, name: e.target.value })}
                  className="erp-input w-full"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">NIP:</label>
                  <input
                    type="text"
                    value={newComp.nip}
                    onChange={(e) => setNewComp({ ...newComp, nip: e.target.value })}
                    className="erp-input w-full font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Miejscowość:</label>
                  <input
                    type="text"
                    value={newComp.city}
                    onChange={(e) => setNewComp({ ...newComp, city: e.target.value })}
                    className="erp-input w-full"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Ulica i numer:</label>
                <input
                  type="text"
                  value={newComp.address}
                  onChange={(e) => setNewComp({ ...newComp, address: e.target.value })}
                  className="erp-input w-full"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewCompany(false)} className="erp-btn">
                  Anuluj
                </button>
                <button type="submit" className="erp-btn-primary">
                  Utwórz bazę podmiotu
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
