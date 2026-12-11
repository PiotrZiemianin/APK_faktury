import React, { useEffect, useState } from 'react';
import {
  Building2,
  KeyRound,
  ShieldCheck,
  CreditCard,
  Lock,
  Network,
  Plus,
  Sparkles,
  UserCheck,
  AlertCircle,
  CheckCircle2,
  Delete,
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

  // LAN remote workstation modal
  const [showLanModal, setShowLanModal] = useState(false);
  const [customServerUrl, setCustomServerUrl] = useState(getServerUrl());

  // New company modal
  const [showNewCompany, setShowNewCompany] = useState(false);
  const [newComp, setNewComp] = useState({ name: '', nip: '', city: 'Warszawa', address: '' });

  // Forgot password / Recovery Key modal
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryTab, setRecoveryTab] = useState<'EMPLOYEE' | 'OWNER'>('EMPLOYEE');
  const [forgotLogin, setForgotLogin] = useState('kasjer');
  const [forgotNote, setForgotNote] = useState('Zapomniałem hasła / kodu PIN do stanowiska');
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
      setError(`Brak połączenia z lokalną bazą danych SQLite (${getServerUrl()}): ${e.message}`);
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
      setInfoMsg(`Utworzono nową lokalną bazę SQLite dla podmiotu: ${res.company.name}`);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 relative overflow-y-auto">
      {/* Subtle ambient background */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-indigo-950/50 via-slate-950 to-slate-950 pointer-events-none" />

      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 bg-slate-900/90 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden backdrop-blur">
        {/* Left Branding & Role Quick-Switch Demo Panel */}
        <div className="lg:col-span-5 bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 p-7 border-b lg:border-b-0 lg:border-r border-slate-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/30 font-black text-xl tracking-tight">
                FF
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                  FaktuFlow <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-medium">Desktop Windows</span>
                </h1>
                <p className="text-xs text-slate-400">Sprzedaż POS • Magazyn • KSeF • Asystent AI</p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed mb-5 bg-slate-900/70 border border-slate-800 rounded-xl p-3.5">
              Zintegrowany system handlowo-magazynowy z lokalną bazą danych <strong>SQLite</strong> oraz obsługą pracy wielostanowiskowej w sieci lokalnej <strong>LAN</strong> (Biuro • Kasa POS • Magazyn • Księgowość).
            </p>

            {/* Quick demo account selector for testing all 4 role groups */}
            <div className="mb-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center justify-between">
                <span>Konta w wybranym podmiocie (kliknij, aby wybrać)</span>
                <span className="text-indigo-400">4 grupy ról</span>
              </div>
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {users.map((u) => {
                  const demo = DEMO_CREDENTIALS[u.login];
                  const isSelected = login === u.login && mode === 'STANDARD';
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setLogin(u.login);
                        if (demo) setPassword(demo.pass);
                        setError('');
                      }}
                      className={`w-full text-left px-3 py-2 rounded-lg border transition flex items-center justify-between ${
                        isSelected
                          ? 'bg-indigo-600/20 border-indigo-500 text-white'
                          : 'bg-slate-900/60 border-slate-800/80 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold flex items-center gap-1.5">
                          <span>{u.full_name}</span>
                          <span className="text-[10px] text-slate-400 font-mono">({u.login})</span>
                        </div>
                        <div className="text-[11px] text-indigo-300/90">{ROLE_LABELS[u.role]}</div>
                      </div>
                      {demo && (
                        <div className="text-right text-[10px] font-mono text-slate-400">
                          <div>PIN: {demo.pin}</div>
                          <div>{u.card_code}</div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Local DB & LAN Workstation bar */}
          <div className="pt-4 border-t border-slate-800/80 text-[11px] text-slate-400 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Baza SQLite aktywna (LAN: {lanInfo.ips[0]}:{lanInfo.port})
              </span>
              <button
                type="button"
                onClick={() => setShowLanModal(true)}
                className="text-indigo-400 hover:text-indigo-300 underline flex items-center gap-1 cursor-pointer"
              >
                <Network className="w-3.5 h-3.5" /> Sieć LAN
              </button>
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              Autorzy specyfikacji: Piotr Ziemianin, Bartłomiej Fiedor (Grupa 2)
            </div>
          </div>
        </div>

        {/* Right Authentication Form */}
        <div className="lg:col-span-7 p-7 flex flex-col justify-between">
          <div>
            {/* Company (Podmiot) Selector */}
            <div className="mb-5">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-indigo-400" />
                  1. Wybierz podmiot (lokalną bazę danych firmy)
                </label>
                <button
                  type="button"
                  onClick={() => setShowNewCompany(true)}
                  className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Nowy podmiot
                </button>
              </div>
              <select
                value={selectedCompanyId}
                onChange={(e) => setSelectedCompanyId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — NIP: {c.nip} ({c.dbFile})
                  </option>
                ))}
              </select>
            </div>

            {/* Login Mode Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 border border-slate-800 rounded-xl mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode('STANDARD');
                  setError('');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                  mode === 'STANDARD'
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                Logowanie standardowe
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('POS_PIN');
                  setPin('');
                  setError('');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                  mode === 'POS_PIN'
                    ? 'bg-emerald-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                Szybkie logowanie POS (PIN / Karta)
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-rose-950/70 border border-rose-700/70 text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {infoMsg && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-950/70 border border-emerald-700/70 text-emerald-200 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            {mode === 'STANDARD' ? (
              <form onSubmit={handleStandardLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Konto pracownicze lub login
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={users.some((u) => u.login === login) ? login : ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLogin(val);
                        if (DEMO_CREDENTIALS[val]) setPassword(DEMO_CREDENTIALS[val].pass);
                      }}
                      className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="" disabled>
                        Wybierz z listy...
                      </option>
                      {users.map((u) => (
                        <option key={u.id} value={u.login}>
                          {u.full_name} ({u.login})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={login}
                      onChange={(e) => setLogin(e.target.value)}
                      placeholder="lub wpisz login ręcznie..."
                      className="bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Hasło dostępu</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Wprowadź hasło..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold text-sm shadow-lg shadow-indigo-600/25 transition cursor-pointer"
                >
                  {loading ? 'Weryfikacja uprawnień...' : 'Zaloguj do systemu FaktuFlow'}
                </button>
              </form>
            ) : (
              /* Quick POS Login: Numeric PIN Keypad & Employee RFID Card Badge tap */
              <div className="space-y-4">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-center">
                  <div className="text-[11px] text-slate-400 mb-1">
                    Wprowadź 4-cyfrowy kod PIN kasjera lub zbliż kartę pracowniczą
                  </div>
                  <div className="flex justify-center gap-3 my-2">
                    {[0, 1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center text-lg font-bold ${
                          pin.length > i
                            ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                            : 'border-slate-700 bg-slate-900 text-slate-600'
                        }`}
                      >
                        {pin.length > i ? '●' : '–'}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 max-w-xs mx-auto">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => appendPinDigit(digit)}
                      className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 active:bg-emerald-600 text-white font-bold text-lg transition cursor-pointer"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPin('')}
                    className="py-3 rounded-xl bg-slate-900 hover:bg-rose-950 text-rose-300 text-xs font-semibold cursor-pointer"
                  >
                    Wyczyść
                  </button>
                  <button
                    type="button"
                    onClick={() => appendPinDigit('0')}
                    className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-lg cursor-pointer"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={() => setPin((p) => p.slice(0, -1))}
                    className="py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
                  >
                    <Delete className="w-5 h-5" />
                  </button>
                </div>

                {/* Employee Card Reader Simulation */}
                <div className="pt-2 border-t border-slate-800">
                  <div className="text-[11px] text-slate-400 mb-2 flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
                    Czytnik kart/identyfikatorów RFID (kliknij, aby zasymulować zbliżenie karty):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {users.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => handlePinSubmit(undefined, u.card_code)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-emerald-950/60 border border-slate-700 hover:border-emerald-500 text-[11px] text-slate-200 transition cursor-pointer"
                      >
                        <span className="font-mono text-emerald-400">{u.card_code}</span> • {u.full_name.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer: Forgot Password & Security Info */}
          <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setShowRecovery(true);
                setError('');
              }}
              className="text-amber-400 hover:text-amber-300 font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              Zapomniałem hasła / Odzyskiwanie dostępu
            </button>
            <span className="text-slate-500 flex items-center gap-1">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              Szyfrowana kontrola ról
            </span>
          </div>
        </div>
      </div>

      {/* MODAL: Zapomniałem hasła (Employee Request + Owner Local Recovery Key) */}
      {showRecovery && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-1">
              <KeyRound className="w-5 h-5 text-amber-400" />
              Odzyskiwanie dostępu („Zapomniałem hasła”)
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Wybierz tryb odzyskiwania zgodny ze swoją rolą w systemie FaktuFlow.
            </p>

            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-xl border border-slate-800 mb-4">
              <button
                type="button"
                onClick={() => setRecoveryTab('EMPLOYEE')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  recoveryTab === 'EMPLOYEE' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                }`}
              >
                Pracownik / Kierownik
              </button>
              <button
                type="button"
                onClick={() => setRecoveryTab('OWNER')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  recoveryTab === 'OWNER' ? 'bg-amber-600 text-white' : 'text-slate-400'
                }`}
              >
                Główny Administrator (Klucz)
              </button>
            </div>

            {recoveryTab === 'EMPLOYEE' ? (
              <form onSubmit={handleEmployeeResetRequest} className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
                  Zwykłym pracownikom hasło lub kod PIN resetuje Administrator lub Kierownik w sekcji{' '}
                  <strong>Administracja i Ustawienia</strong>. Wyślij powiadomienie na pulpit administratora:
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Twój login pracowniczy</label>
                  <input
                    type="text"
                    value={forgotLogin}
                    onChange={(e) => setForgotLogin(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Notatka dla administratora</label>
                  <input
                    type="text"
                    value={forgotNote}
                    onChange={(e) => setForgotNote(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowRecovery(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Anuluj
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Wyślij prośbę o reset do Administratora
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleOwnerKeyRecovery} className="space-y-3">
                <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-700/50 text-xs text-amber-200 space-y-1">
                  <div>
                    Główny Administrator (Właściciel) odzyskuje dostęp za pomocą <strong>lokalnego klucza ratunkowego</strong> wygenerowanego podczas pierwszej instalacji systemu (zapisanego w pliku <code>data/KLUCZ_RATUNKOWY_OWNER.txt</code>).
                  </div>
                  <div className="text-[11px] text-amber-300/90 font-mono">
                    Klucz demonstracyjny tej instalacji: FF-RATUNEK-2026-9X4K-77M2
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Lokalny Klucz Ratunkowy</label>
                  <input
                    type="text"
                    value={recoveryKey}
                    onChange={(e) => setRecoveryKey(e.target.value)}
                    placeholder="np. FF-RATUNEK-2026-9X4K-77M2"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-amber-300"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Nowe hasło Właściciela</label>
                    <input
                      type="password"
                      value={newOwnerPass}
                      onChange={(e) => setNewOwnerPass(e.target.value)}
                      placeholder="Min. 4 znaki"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Nowy PIN POS</label>
                    <input
                      type="text"
                      maxLength={6}
                      value={newOwnerPin}
                      onChange={(e) => setNewOwnerPin(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white"
                      required
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowRecovery(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Anuluj
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Zweryfikuj klucz i zresetuj hasło Właściciela
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Konfiguracja połączenia wielostanowiskowego LAN */}
      {showLanModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Network className="w-5 h-5 text-indigo-400" />
              Praca na pojedynczym PC lub w sieci LAN
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Ten komputer udostępnia bazę SQLite dla innych stanowisk (kasa sklepowa, magazyn, biuro) w sieci lokalnej pod adresem:
              <span className="block mt-1 font-mono text-emerald-400">
                http://{lanInfo.ips[0]}:{lanInfo.port}
              </span>
            </p>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Adres serwera bazy danych (lokalny lub inne stanowisko w LAN)
              </label>
              <input
                type="text"
                value={customServerUrl}
                onChange={(e) => setCustomServerUrl(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLanModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Zamknij
              </button>
              <button
                type="button"
                onClick={() => {
                  setServerUrl(customServerUrl);
                  setShowLanModal(false);
                  loadCompanies();
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                Zapisz i połącz
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Dodawanie nowego podmiotu (nowej bazy SQLite) */}
      {showNewCompany && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCompany}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-3"
          >
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-400" />
              Utwórz nowy podmiot (bazę firmy SQLite)
            </h3>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Nazwa firmy</label>
              <input
                type="text"
                value={newComp.name}
                onChange={(e) => setNewComp({ ...newComp, name: e.target.value })}
                placeholder="np. Hurtownia Elektryczna Volt Sp. z o.o."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">NIP</label>
                <input
                  type="text"
                  value={newComp.nip}
                  onChange={(e) => setNewComp({ ...newComp, nip: e.target.value })}
                  placeholder="10 cyfr"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Miasto</label>
                <input
                  type="text"
                  value={newComp.city}
                  onChange={(e) => setNewComp({ ...newComp, city: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Adres siedziby</label>
              <input
                type="text"
                value={newComp.address}
                onChange={(e) => setNewComp({ ...newComp, address: e.target.value })}
                placeholder="ul. Przykładowa 10, 00-001 Warszawa"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewCompany(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                Utwórz bazę SQLite
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
