import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bot,
  Boxes,
  CreditCard,
  FileCheck2,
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
import { api, setSessionContext } from './api';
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
  badge?: (d: BootstrapData) => number;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'sales', label: '1. Sprzedaż', icon: <Store className="w-4 h-4" /> },
  { id: 'pos', label: '   Stanowisko POS', icon: <ShoppingCart className="w-4 h-4" /> },
  {
    id: 'warehouse',
    label: '2. Magazyn i Asortyment',
    icon: <Boxes className="w-4 h-4" />,
    badge: (d) => d.products.filter((p) => p.min_stock > 0 && p.stock_main <= p.min_stock).length,
  },
  {
    id: 'invoicing',
    label: '3. Fakturowanie i KSeF',
    icon: <FileCheck2 className="w-4 h-4" />,
    badge: (d) => d.documents.filter((x) => x.ksef_status === 'OFFLINE_QUEUE' || x.status !== 'APPROVED').length,
  },
  { id: 'contractors', label: '4. Kontrahenci i Lojalność', icon: <Users className="w-4 h-4" /> },
  {
    id: 'finance',
    label: '5. Finanse i Rozrachunki',
    icon: <Wallet className="w-4 h-4" />,
    badge: (d) => d.financeOps.filter((f) => f.status === 'UNMATCHED').length,
  },
  { id: 'reports', label: '6. Raporty i Eksport JPK', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'ai', label: '7. Wbudowany Asystent AI', icon: <Bot className="w-4 h-4" /> },
  {
    id: 'admin',
    label: '8. Administracja i Sprzęt',
    icon: <Settings className="w-4 h-4" />,
    badge: (d) => d.resetRequests.filter((r) => r.status === 'OPEN').length,
  },
];

export const App: React.FC = () => {
  const [company, setCompany] = useState<CompanyInfo | null>(null);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [activeSection, setActiveSection] = useState<SectionId>('sales');
  const [aiDrawerOpen, setAiDrawerOpen] = useState<boolean>(true);
  const [printDoc, setPrintDoc] = useState<SalesDocument | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null);

  // Quick shift-switch PIN modal (without leaving workstation)
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [shiftPin, setShiftPin] = useState('');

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
      refreshData().catch((e) => notify(e.message, 'error'));
    }
  }, [company, user, refreshData, notify]);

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
        ? 'Włączono Tryb Awaryjny (Offline) — sprzedaż POS działa bez przerw, a faktury są kolejkowane do KSeF.'
        : 'Przywrócono Tryb Online — można wysłać oczekującą kolejkę faktur do KSeF.',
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
      notify(`Przełączono zmianę stanowiska na: ${res.user.full_name} (${ROLE_LABELS[res.user.role]})`, 'success');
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
    <div className="h-screen w-screen bg-slate-950 text-slate-100 flex flex-col overflow-hidden">
      {/* TOP SHORTCUT BAR (Górny pasek skrótów) */}
      <header className="h-14 bg-slate-900 border-b border-slate-800 px-4 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center font-black text-sm">
              FF
            </div>
            <div>
              <div className="text-sm font-bold text-white leading-tight">FaktuFlow</div>
              <div className="text-[10px] text-indigo-300 leading-tight truncate max-w-52">{company.name}</div>
            </div>
          </div>

          <div className="h-6 w-px bg-slate-800 mx-1" />

          {/* Quick Shortcuts */}
          <div className="hidden md:flex items-center gap-1.5">
            {allowedSections.includes('pos') && (
              <button
                type="button"
                onClick={() => setActiveSection('pos')}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ShoppingCart className="w-3.5 h-3.5" /> Kasa POS
              </button>
            )}
            {allowedSections.includes('invoicing') && user.role !== 'ACCOUNTANT' && (
              <button
                type="button"
                onClick={() => setActiveSection('invoicing')}
                className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileCheck2 className="w-3.5 h-3.5" /> Faktury / KSeF
              </button>
            )}
            {allowedSections.includes('warehouse') && (
              <button
                type="button"
                onClick={() => setActiveSection('warehouse')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Boxes className="w-3.5 h-3.5" /> Stany i PZ
              </button>
            )}
          </div>
        </div>

        {/* Right Controls: Online/Offline Switch, Shift PIN Switch, Logged User Role, AI Drawer Toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleOfflineMode}
            title="Przełącz tryb pracy z internetem / tryb awaryjny offline"
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border cursor-pointer ${
              isOffline
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
            }`}
          >
            {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {isOffline ? 'Tryb Offline (Kolejka KSeF)' : 'Online • KSeF Aktywny'}
          </button>

          <button
            type="button"
            onClick={() => setShowShiftModal(true)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Zmień kasjera (PIN)</span>
          </button>

          <div className="hidden lg:block text-right px-2">
            <div className="text-xs font-bold text-white leading-tight">{user.full_name}</div>
            <div className="text-[10px] text-indigo-300 leading-tight">{ROLE_LABELS[user.role]}</div>
          </div>

          <button
            type="button"
            onClick={() => setAiDrawerOpen((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
              aiDrawerOpen
                ? 'bg-indigo-600 border-indigo-500 text-white shadow'
                : 'bg-slate-800 border-slate-700 text-indigo-300 hover:text-white'
            }`}
          >
            <Bot className="w-4 h-4" /> Asystent AI
          </button>

          <button
            type="button"
            onClick={handleLogout}
            title="Wyloguj do ekranu wyboru podmiotu"
            className="p-2 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-300 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* BODY: LEFT SECTION MENU + CENTRAL WORKSPACE + RIGHT SLIDE-OUT AI ASSISTANT */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Sidebar Menu (filtered by role permissions) */}
        <nav className="w-56 bg-slate-900 border-r border-slate-800 p-2.5 flex flex-col justify-between shrink-0 overflow-y-auto">
          <div className="space-y-1">
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Sekcje systemu
            </div>
            {NAV_ITEMS.filter((item) => allowedSections.includes(item.id)).map((item) => {
              const active = activeSection === item.id;
              const badgeCount = data && item.badge ? item.badge(data) : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badgeCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                        active ? 'bg-white text-indigo-700' : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400 space-y-1">
            <div className="flex items-center justify-between">
              <span>Baza SQLite</span>
              <button
                type="button"
                onClick={() => refreshData()}
                className="text-indigo-400 hover:text-indigo-300 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> Odśwież
              </button>
            </div>
            <div className="font-mono text-[10px] text-emerald-400 truncate">{company.dbFile}</div>
            {data && (
              <div className="text-[10px] text-slate-500">
                LAN: {data.lanIps[0]}:{data.port}
              </div>
            )}
          </div>
        </nav>

        {/* Central Workspace */}
        <main className="flex-1 min-w-0 p-3.5 overflow-hidden bg-slate-950">
          {!data ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-400">
              Wczytywanie lokalnej bazy danych SQLite...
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
                <WarehouseSection data={data} user={user} onRefresh={refreshData} notify={notify} />
              )}
              {activeSection === 'invoicing' && (
                <InvoicingKsefSection
                  data={data}
                  user={user}
                  onRefresh={refreshData}
                  onPrintDoc={setPrintDoc}
                  notify={notify}
                />
              )}
              {activeSection === 'contractors' && (
                <ContractorsSection data={data} user={user} onRefresh={refreshData} notify={notify} />
              )}
              {activeSection === 'finance' && (
                <FinanceSection data={data} user={user} onRefresh={refreshData} notify={notify} />
              )}
              {activeSection === 'reports' && <ReportsSection data={data} notify={notify} />}
              {activeSection === 'ai' && (
                <AiAssistantPanel
                  data={data}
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

        {/* Right Slide-out AI Assistant Panel */}
        {aiDrawerOpen && data && activeSection !== 'ai' && (
          <AiAssistantPanel
            data={data}
            mode="DRAWER"
            onClose={() => setAiDrawerOpen(false)}
            onNavigate={(sec) => {
              if (allowedSections.includes(sec)) {
                setActiveSection(sec);
              } else {
                notify('Twoja rola nie posiada dostępu do tej sekcji.', 'error');
              }
            }}
            onRefresh={refreshData}
            notify={notify}
          />
        )}
      </div>

      {/* Print / e-Invoice PDF Modal */}
      {data && (
        <DocumentPrintModal
          doc={printDoc}
          company={data.company}
          onClose={() => setPrintDoc(null)}
        />
      )}

      {/* Quick Cashier Shift Switch Modal (PIN) */}
      {showShiftModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form
            onSubmit={handleShiftSwitch}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-sm w-full p-6 space-y-4"
          >
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-emerald-400" />
              Szybkie przełączenie zmiany (PIN / Karta)
            </h3>
            <p className="text-xs text-slate-400">
              Podaj swój 4-cyfrowy kod PIN (np. <code>1111</code> Właściciel, <code>2222</code> Kierownik,{' '}
              <code>3333</code> Kasjer, <code>4444</code> Magazynier, <code>5555</code> Księgowość):
            </p>
            <input
              type="password"
              value={shiftPin}
              onChange={(e) => setShiftPin(e.target.value)}
              placeholder="Kod PIN..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-center font-mono text-lg text-white"
              autoFocus
              required
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowShiftModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                Przełącz użytkownika
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl border shadow-2xl text-xs font-semibold ${
            toast.type === 'success'
              ? 'bg-emerald-950 border-emerald-500 text-emerald-200'
              : toast.type === 'error'
              ? 'bg-rose-950 border-rose-500 text-rose-200'
              : 'bg-indigo-950 border-indigo-500 text-indigo-200'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
};
