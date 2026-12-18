import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bot,
  Boxes,
  Cloud,
  CreditCard,
  FileCheck2,
  HelpCircle,
  Keyboard,
  LogOut,
  RefreshCw,
  Settings,
  ShoppingCart,
  Store,
  Users,
  Wallet,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api, isWebStandaloneMode, setSessionContext } from './api';
import {
  getCloudConfig,
  pullAllFromCloud,
  saveCloudConfig,
  subscribeLiveDatabaseUpdates,
  SUPABASE_SETUP_SQL,
  testAndInitCloudConnection,
} from './cloudSync';
import { AdminSection } from './components/AdminSection';
import { AiAssistantPanel } from './components/AiAssistantPanel';
import { ContractorsSection } from './components/ContractorsSection';
import { DocumentPrintModal } from './components/DocumentPrintModal';
import { FinanceSection } from './components/FinanceSection';
import { InvoicingKsefSection } from './components/InvoicingKsefSection';
import { LoginScreen } from './components/LoginScreen';
import { PosSection } from './components/PosSection';
import { ReportsSection } from './components/ReportsSection';
import { WarehouseSection } from './components/WarehouseSection';
import {
  BootstrapData,
  CompanyInfo,
  ROLE_ALLOWED_SECTIONS,
  ROLE_LABELS,
  SalesDocument,
  SectionId,
  UserAccount,
} from './types';

interface NavItem {
  id: SectionId;
  label: string;
  hotkey?: string;
  badge?: (d: BootstrapData) => number;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'sales', label: '1. Sprzedaż (Rejestr)', hotkey: 'F2', icon: <Store className="w-4 h-4" /> },
  { id: 'pos', label: '   Stanowisko Kasowe POS', hotkey: 'F1', icon: <ShoppingCart className="w-4 h-4" /> },
  {
    id: 'warehouse',
    label: '2. Magazyn i Asortyment',
    hotkey: 'F3',
    icon: <Boxes className="w-4 h-4" />,
    badge: (d) => d.products.filter((p) => p.min_stock > 0 && p.stock_main <= p.min_stock).length,
  },
  {
    id: 'invoicing',
    label: '3. Fakturowanie i KSeF',
    hotkey: 'F4',
    icon: <FileCheck2 className="w-4 h-4" />,
    badge: (d) => d.documents.filter((x) => x.ksef_status === 'OFFLINE_QUEUE' || x.status !== 'APPROVED').length,
  },
  { id: 'contractors', label: '4. Kontrahenci i Lojalność', hotkey: 'F6', icon: <Users className="w-4 h-4" /> },
  {
    id: 'finance',
    label: '5. Finanse i Rozrachunki',
    hotkey: 'F7',
    icon: <Wallet className="w-4 h-4" />,
    badge: (d) => d.financeOps.filter((f) => f.status === 'UNMATCHED').length,
  },
  { id: 'reports', label: '6. Raporty i Eksport JPK', hotkey: 'F8', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'ai', label: '7. Wbudowany Asystent AI', hotkey: 'F9', icon: <Bot className="w-4 h-4" /> },
  {
    id: 'admin',
    label: '8. Administracja i Sprzęt',
    hotkey: 'F10',
    icon: <Settings className="w-4 h-4" />,
    badge: (d) => d.resetRequests.filter((r) => r.status === 'OPEN').length,
  },
];

export const App: React.FC = () => {
  const [company, setCompany] = useState<CompanyInfo | null>(null);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [activeSection, setActiveSection] = useState<SectionId>('sales');
  const [aiDrawerOpen, setAiDrawerOpen] = useState<boolean>(false);
  const [printDoc, setPrintDoc] = useState<SalesDocument | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null);

  const [showShiftModal, setShowShiftModal] = useState(false);
  const [shiftPin, setShiftPin] = useState('');
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);
  const [showCloudModal, setShowCloudModal] = useState(false);
  const [cloudUrl, setCloudUrl] = useState(() => getCloudConfig().supabaseUrl);
  const [cloudKey, setCloudKey] = useState(() => getCloudConfig().supabaseAnonKey);
  const [cloudActive, setCloudActive] = useState(() => getCloudConfig().enabled);
  const [insertSignal, setInsertSignal] = useState(0);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }));

  useEffect(() => {
    const t = setInterval(() => {
      setClock(new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => clearInterval(t);
  }, []);

  const notify = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((cur) => (cur?.msg === msg ? null : cur));
    }, 4200);
  }, []);

  const refreshData = useCallback(async () => {
    if (!company || !user) return;
    const res = await api.getBootstrap();
    setData(res);
  }, [company, user]);

  useEffect(() => {
    if (company && user) {
      void pullAllFromCloud().then(() => refreshData()).catch((e) => notify(e.message, 'error'));
    }
  }, [company, user, refreshData, notify]);

  useEffect(() => {
    void pullAllFromCloud();
    const unsub = subscribeLiveDatabaseUpdates(() => {
      if (company && user) {
        refreshData().catch(() => {});
      }
    });
    const pollTimer = setInterval(async () => {
      if (isWebStandaloneMode()) {
        await pullAllFromCloud();
      } else if (company && user) {
        refreshData().catch(() => {});
      }
    }, 4000);
    return () => {
      unsub();
      clearInterval(pollTimer);
    };
  }, [company, user, refreshData]);
  useEffect(() => {
    if (!user || !company) return;
    const allowed = ROLE_ALLOWED_SECTIONS[user.role];

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName || '';
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        setPrintDoc(null);
        setShowShiftModal(false);
        setShowShortcutsHelp(false);
        return;
      }

      if (e.key === 'F5') {
        e.preventDefault();
        refreshData().then(() => notify('Odświeżono dane z bazy [F5].', 'info'));
        return;
      }

      if (e.key === 'F9') {
        e.preventDefault();
        setAiDrawerOpen((v) => !v);
        return;
      }

      if (isTyping) return;

      const keyMap: Record<string, SectionId> = {
        F1: 'pos',
        F2: 'sales',
        F3: 'warehouse',
        F4: 'invoicing',
        F6: 'contractors',
        F7: 'finance',
        F8: 'reports',
        F10: 'admin',
      };

      if (keyMap[e.key]) {
        e.preventDefault();
        const target = keyMap[e.key];
        if (allowed.includes(target)) {
          setActiveSection(target);
        } else {
          notify('Brak uprawnień roli do wybranego modułu.', 'error');
        }
        return;
      }

      if (e.key === 'Insert' || (e.ctrlKey && e.key.toLowerCase() === 'n')) {
        e.preventDefault();
        setInsertSignal((n) => n + 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, company, refreshData, notify]);

  const handleAuthenticated = (comp: CompanyInfo, usr: UserAccount, openPosDirectly?: boolean) => {
    setSessionContext(comp.id, usr);
    setCompany(comp);
    setUser(usr);
    const allowed = ROLE_ALLOWED_SECTIONS[usr.role];
    if (openPosDirectly && allowed.includes('pos')) {
      setActiveSection('pos');
    } else {
      setActiveSection(allowed[0]);
    }
  };

  const handleLogout = () => {
    setSessionContext('faktuflow_demo', null);
    setUser(null);
    setCompany(null);
    setData(null);
  };

  const toggleOfflineMode = async () => {
    if (!data) return;
    const next = data.settings.offline_mode === 'true' ? 'false' : 'true';
    await api.updateSettings({ offline_mode: next });
    await refreshData();
    notify(
      next === 'true'
        ? 'Włączono Tryb Offline24 - faktury otrzymują podwójny kod QR (OFFLINE + CERTYFIKAT) i trafiają do kolejki KSeF.'
        : 'Przywrócono połączenie z KSeF 2.0 Online.',
      'info'
    );
  };

  const handleShiftSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    try {
      const res = await api.loginPinOrCard(company.id, { pin: shiftPin });
      handleAuthenticated(res.company, res.user, res.user.role === 'CASHIER');
      setShiftPin('');
      setShowShiftModal(false);
      notify(`Zmiana operatora: ${res.user.full_name}`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  if (!user || !company) {
    return <LoginScreen onAuthenticated={handleAuthenticated} />;
  }

  const allowedSections = ROLE_ALLOWED_SECTIONS[user.role];
  const isOffline = data?.settings.offline_mode === 'true';

  return (
    <div className="h-screen w-screen bg-[#dfe3e8] text-[#1e242b] flex flex-col overflow-hidden">
      <div className="h-8 bg-[#f5f7fa] border-b border-[#c5ccd6] px-3.5 flex items-center justify-between text-xs font-semibold select-none shrink-0">
        <div className="flex items-center gap-4">
          <span className="font-bold text-[#1d467d]">FaktuFlow ERP</span>
          <button
            type="button"
            onClick={() => setShowShiftModal(true)}
            className="hover:text-[#1d467d] cursor-pointer"
          >
            Podmiot / Zmiana operatora
          </button>
          <button
            type="button"
            onClick={() => {
              setInsertSignal((n) => n + 1);
            }}
            className="hover:text-[#1d467d] cursor-pointer"
          >
            Dokumenty [Ins]
          </button>
          <button
            type="button"
            onClick={toggleOfflineMode}
            className="hover:text-[#1d467d] cursor-pointer"
          >
            Bramka KSeF 2.0 ({isOffline ? 'Tryb Offline24' : 'Online'})
          </button>
          <button
            type="button"
            onClick={() => setAiDrawerOpen((v) => !v)}
            className="hover:text-[#1d467d] cursor-pointer"
          >
            Asystent AI [F9]
          </button>
          <button
            type="button"
            onClick={() => setShowShortcutsHelp(true)}
            className="hover:text-[#1d467d] flex items-center gap-1 cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5" /> Skróty klawiszowe
          </button>
          <button
            type="button"
            onClick={() => setShowCloudModal(true)}
            className={`hover:text-[#1d467d] flex items-center gap-1 cursor-pointer ${
              cloudActive ? 'text-[#1f5932] font-bold' : ''
            }`}
          >
            <Cloud className="w-3.5 h-3.5" /> {cloudActive ? 'Chmura Online: Aktywna' : 'Baza w chmurze (Live)'}
          </button>
        </div>
        <div className="text-[11px] text-[#475569] hidden sm:block">
          Podmiot: <strong className="text-[#1e293b]">{company.name}</strong> (NIP: {company.nip})
        </div>
      </div>
      <header className="bg-gradient-to-b from-[#f4f6f9] to-[#e4e9f0] border-b border-[#b8c2cf] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {allowedSections.includes('pos') && (
            <button
              type="button"
              onClick={() => setActiveSection('pos')}
              className={activeSection === 'pos' ? 'erp-btn-primary' : 'erp-btn'}
            >
              <ShoppingCart className="w-3.5 h-3.5" /> [F1] Kasa POS
            </button>
          )}
          {allowedSections.includes('invoicing') && user.role !== 'ACCOUNTANT' && (
            <button
              type="button"
              onClick={() => {
                setActiveSection('invoicing');
                setTimeout(() => setInsertSignal((n) => n + 1), 30);
              }}
              className="erp-btn"
            >
              <FileCheck2 className="w-3.5 h-3.5 text-[#1d467d]" /> [Ins] Nowa Faktura
            </button>
          )}
          {allowedSections.includes('warehouse') && (
            <button
              type="button"
              onClick={() => setActiveSection('warehouse')}
              className="erp-btn"
            >
              <Boxes className="w-3.5 h-3.5 text-[#1d467d]" /> [F3] Magazyn / PZ
            </button>
          )}
          <button
            type="button"
            onClick={() => refreshData().then(() => notify('Odświeżono widok z bazy danych.', 'info'))}
            className="erp-btn"
          >
            <RefreshCw className="w-3.5 h-3.5" /> [F5] Odśwież
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleOfflineMode}
            className={`erp-btn ${
              isOffline ? '!bg-[#fdf3e1] !border-[#dfc088] !text-[#784b08]' : '!bg-[#e6f3ea] !border-[#9fc9ac] !text-[#1f5932]'
            }`}
          >
            {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {isOffline ? 'KSeF: Tryb Offline24' : 'KSeF 2.0: Połączony'}
          </button>

          <button type="button" onClick={() => setShowShiftModal(true)} className="erp-btn">
            <CreditCard className="w-3.5 h-3.5 text-[#1d467d]" /> Zmień kasjera (PIN)
          </button>

          <button
            type="button"
            onClick={() => setAiDrawerOpen((v) => !v)}
            className={aiDrawerOpen ? 'erp-btn-primary' : 'erp-btn'}
          >
            <Bot className="w-3.5 h-3.5" /> [F9] Asystent AI
          </button>

          <button
            type="button"
            onClick={() => setShowShortcutsHelp(true)}
            title="Wykaz skrótów klawiszowych"
            className="erp-btn !px-2"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#1d467d]" />
          </button>

          <button type="button" onClick={handleLogout} title="Wyloguj operatora" className="erp-btn-danger">
            <LogOut className="w-3.5 h-3.5" /> Wyloguj
          </button>
        </div>
      </header>

      {/* 3. MAIN WORKSPACE: LEFT MODULE LIST + CENTER TABLES/PANELS + RIGHT SLIDE-OUT AI */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <nav className="w-64 bg-[#eef1f5] border-r border-[#b8c2cf] p-2.5 flex flex-col justify-between shrink-0 overflow-y-auto">
          <div>
            <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-[#475569] border-b border-[#cfd6e0] mb-1.5">
              Moduły programu
            </div>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((item) => allowedSections.includes(item.id)).map((item) => {
                const active = activeSection === item.id;
                const badgeCount = data && item.badge ? item.badge(data) : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={`w-full px-2.5 py-2 rounded-[2px] text-xs font-semibold flex items-center justify-between cursor-pointer border ${
                      active
                        ? 'bg-[#1d467d] border-[#153561] text-white'
                        : 'bg-transparent border-transparent text-[#1e293b] hover:bg-[#dfe6f0] hover:border-[#c2cddb]'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      {badgeCount > 0 && (
                        <span
                          className={`px-1.5 py-0.2 rounded-[2px] text-[10px] font-bold ${
                            active ? 'bg-white text-[#1d467d]' : 'bg-[#fdf3e1] border border-[#dfc088] text-[#784b08]'
                          }`}
                        >
                          {badgeCount}
                        </span>
                      )}
                      {item.hotkey && (
                        <span className={`text-[10px] font-mono ${active ? 'text-[#c8daf2]' : 'text-[#64748b]'}`}>
                          {item.hotkey}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-2.5 bg-white border border-[#c5ccd6] rounded-[2px] text-[11px] text-[#334155] space-y-1">
            <div className="font-bold text-[#1e293b] truncate">{user.full_name}</div>
            <div className="text-[10px] text-[#475569]">{ROLE_LABELS[user.role]}</div>
            <div className="pt-1 border-t border-[#e1e6ed] font-mono text-[10px] text-[#1f5932] truncate">
              Plik: {company.dbFile}
            </div>
          </div>
        </nav>
        <main className="flex-1 min-w-0 p-2.5 overflow-hidden bg-[#dfe3e8]">
          {!data ? (
            <div className="h-full erp-panel flex items-center justify-center text-xs text-[#475569]">
              Odczytywanie kartotek z lokalnej bazy danych SQLite...
            </div>
          ) : (
            <>
              {activeSection === 'sales' && (
                <PosSection
                  key="sales-list"
                  data={data}
                  user={user}
                  initialTab="LIST"
                  onRefresh={refreshData}
                  onPrintDoc={setPrintDoc}
                  notify={notify}
                />
              )}
              {activeSection === 'pos' && (
                <PosSection
                  key="sales-pos"
                  data={data}
                  user={user}
                  initialTab="POS"
                  onRefresh={refreshData}
                  onPrintDoc={setPrintDoc}
                  notify={notify}
                />
              )}
              {activeSection === 'warehouse' && (
                <WarehouseSection
                  data={data}
                  user={user}
                  insertTrigger={insertSignal}
                  onRefresh={refreshData}
                  notify={notify}
                />
              )}
              {activeSection === 'invoicing' && (
                <InvoicingKsefSection
                  data={data}
                  user={user}
                  insertTrigger={insertSignal}
                  onRefresh={refreshData}
                  onPrintDoc={setPrintDoc}
                  notify={notify}
                />
              )}
              {activeSection === 'contractors' && (
                <ContractorsSection
                  data={data}
                  user={user}
                  insertTrigger={insertSignal}
                  onRefresh={refreshData}
                  notify={notify}
                />
              )}
              {activeSection === 'finance' && (
                <FinanceSection
                  data={data}
                  user={user}
                  insertTrigger={insertSignal}
                  onRefresh={refreshData}
                  notify={notify}
                />
              )}
              {activeSection === 'reports' && <ReportsSection data={data} notify={notify} />}
              {activeSection === 'ai' && (
                <AiAssistantPanel
                  data={data}
                  user={user}
                  mode="FULL"
                  onNavigate={(sec) => {
                    if (allowedSections.includes(sec)) setActiveSection(sec);
                  }}
                  onRefresh={refreshData}
                  notify={notify}
                />
              )}
              {activeSection === 'admin' && (
                <AdminSection data={data} user={user} onRefresh={refreshData} notify={notify} />
              )}
            </>
          )}
        </main>
        {aiDrawerOpen && data && activeSection !== 'ai' && (
          <AiAssistantPanel
            data={data}
            user={user}
            mode="DRAWER"
            onClose={() => setAiDrawerOpen(false)}
            onNavigate={(sec) => {
              if (allowedSections.includes(sec)) {
                setActiveSection(sec);
              } else {
                notify('Brak uprawnień roli do tej sekcji.', 'error');
              }
            }}
            onRefresh={refreshData}
            notify={notify}
          />
        )}
      </div>
      <footer className="h-7 bg-[#eef1f5] border-t border-[#b8c2cf] px-3.5 flex items-center justify-between text-[11px] text-[#263345] shrink-0 select-none">
        <div className="flex items-center gap-3 truncate">
          <span>
            Operator: <strong>{user.full_name}</strong> ({user.login})
          </span>
          <span className="text-[#94a3b8]">|</span>
          <span className="hidden md:inline">
            Skróty: <strong>[F1]</strong> POS | <strong>[F2]</strong> Sprzedaż | <strong>[F3]</strong> Magazyn -{' '}
            <strong>[F4]</strong> KSeF | <strong>[Ins]</strong> Dodaj nowy | <strong>[F5]</strong> Odśwież -{' '}
            <strong>[F9]</strong> Panel AI | <strong>[Esc]</strong> Zamknij
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {data && (
            <span>
              LAN: {data.lanIps[0]}:{data.port}
            </span>
          )}
          <span className="text-[#94a3b8]">|</span>
          <span className="font-mono font-semibold">{clock}</span>
        </div>
      </footer>
      {data && <DocumentPrintModal doc={printDoc} company={data.company} onClose={() => setPrintDoc(null)} />}
      {showShiftModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleShiftSwitch}
            className="bg-white border border-[#8e9bab] rounded-[3px] max-w-sm w-full shadow-lg overflow-hidden"
          >
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Szybkie przełączenie zmiany operatora (kod PIN)
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-[#334155]">
                Podaj 4-cyfrowy kod PIN operatora (<code>1111</code> Właściciel, <code>2222</code> Kierownik,{' '}
                <code>3333</code> Kasjer, <code>4444</code> Magazynier, <code>5555</code> Księgowość):
              </p>
              <input
                type="password"
                value={shiftPin}
                onChange={(e) => setShiftPin(e.target.value)}
                placeholder="Kod PIN..."
                className="erp-input w-full text-center font-mono !text-base"
                autoFocus
                required
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowShiftModal(false)} className="erp-btn">
                  Anuluj
                </button>
                <button type="submit" className="erp-btn-primary">
                  Przełącz operatora
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      {showCloudModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#8e9bab] rounded-[3px] max-w-lg w-full shadow-lg overflow-hidden text-xs">
            <div className="bg-[#1d467d] text-white px-4 py-2 font-bold flex justify-between">
              <span>Wspólna baza danych w chmurze (synchronizacja na żywo)</span>
              <button type="button" onClick={() => setShowCloudModal(false)} className="cursor-pointer">
                X
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="p-2.5 bg-[#f4f6f9] border border-[#cbd3de] text-[#334155]">
                Po podpięciu darmowego projektu <strong>Supabase</strong> wszystkie dodane faktury, kontrahenci i stany magazynowe zapisują się we wspólnej bazie online i aktualizują co 4 sekundy na każdym komputerze.
              </div>
              <div>
                <label className="block font-semibold mb-1">1. Wklej raz w Supabase (SQL Editor -&gt; Run):</label>
                <pre className="p-2 bg-[#f8fafc] border border-[#cbd3de] font-mono text-[11px] overflow-x-auto select-all">
                  {SUPABASE_SETUP_SQL}
                </pre>
              </div>
              <div>
                <label className="block font-semibold mb-1">2. Project URL (z Supabase Settings -&gt; API):</label>
                <input
                  type="text"
                  value={cloudUrl}
                  onChange={(e) => setCloudUrl(e.target.value)}
                  placeholder="https://twoj-projekt.supabase.co"
                  className="erp-input w-full font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">3. Klucz publiczny anon public:</label>
                <input
                  type="text"
                  value={cloudKey}
                  onChange={(e) => setCloudKey(e.target.value)}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                  className="erp-input w-full font-mono"
                />
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-[#e1e6ed]">
                {cloudActive ? (
                  <button
                    type="button"
                    onClick={() => {
                      saveCloudConfig('', '');
                      setCloudUrl('');
                      setCloudKey('');
                      setCloudActive(false);
                      notify('Odłączono bazę chmurową - powrót do zapisu lokalnego.', 'info');
                    }}
                    className="erp-btn-danger"
                  >
                    Odłącz chmurę
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowCloudModal(false)} className="erp-btn">
                    Zamknij
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const msg = await testAndInitCloudConnection(cloudUrl, cloudKey);
                        setCloudActive(true);
                        await refreshData();
                        setShowCloudModal(false);
                        notify(msg, 'success');
                      } catch (err: any) {
                        notify(err.message, 'error');
                      }
                    }}
                    className="erp-btn-primary"
                  >
                    Połącz i synchronizuj na żywo
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {showShortcutsHelp && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#8e9bab] rounded-[3px] max-w-md w-full shadow-lg overflow-hidden">
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold flex justify-between">
              <span>Standardowe skróty klawiszowe systemu ERP</span>
              <button type="button" onClick={() => setShowShortcutsHelp(false)} className="cursor-pointer">
                X
              </button>
            </div>
            <div className="p-4 text-xs space-y-2">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Klawisz</th>
                    <th>Działanie w systemie FaktuFlow</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="font-mono font-bold">F1</td>
                    <td>Otwórz Stanowisko Kasowe POS</td>
                  </tr>
                  <tr>
                    <td className="font-mono font-bold">F2 / F3 / F4</td>
                    <td>Sprzedaż / Magazyn / Fakturowanie i KSeF</td>
                  </tr>
                  <tr>
                    <td className="font-mono font-bold">F6 / F7 / F8</td>
                    <td>Kontrahenci / Finanse / Raporty JPK</td>
                  </tr>
                  <tr>
                    <td className="font-mono font-bold">Insert (lub Ctrl+N)</td>
                    <td>Dodaj nowy dokument / towar / kontrahenta w aktywnym module</td>
                  </tr>
                  <tr>
                    <td className="font-mono font-bold">F5</td>
                    <td>Odśwież aktywną listę z bazy danych SQLite</td>
                  </tr>
                  <tr>
                    <td className="font-mono font-bold">F9</td>
                    <td>Wysuń / schowaj boczny panel Asystenta AI</td>
                  </tr>
                  <tr>
                    <td className="font-mono font-bold">Esc</td>
                    <td>Zamknij aktywne okno dialogowe / podgląd wydruku</td>
                  </tr>
                </tbody>
              </table>
              <div className="flex justify-end pt-2">
                <button type="button" onClick={() => setShowShortcutsHelp(false)} className="erp-btn-primary">
                  Zamknij [Esc]
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div
          className={`fixed bottom-8 right-4 z-50 px-4 py-2.5 rounded-[3px] border shadow-md text-xs font-semibold ${
            toast.type === 'success'
              ? 'bg-[#e6f3ea] border-[#7ab38b] text-[#174a27]'
              : toast.type === 'error'
              ? 'bg-[#fbeaea] border-[#d48787] text-[#7d1818]'
              : 'bg-[#e8eff8] border-[#8eaad1] text-[#143766]'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
};
