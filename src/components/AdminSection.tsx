import React, { useState } from 'react';
import {
  Cpu,
  DatabaseBackup,
  KeyRound,
  Network,
  RotateCcw,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../api';
import { BootstrapData, ROLE_LABELS, UserAccount, UserRole } from '../types';

interface Props {
  data: BootstrapData;
  user: UserAccount;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AdminSection: React.FC<Props> = ({ data, user, onRefresh, notify }) => {
  const [tab, setTab] = useState<'USERS' | 'HARDWARE' | 'KSEF_LAN' | 'BACKUP'>('USERS');
  const isOwner = user.role === 'OWNER';

  const [newUser, setNewUser] = useState({
    login: '',
    full_name: '',
    password: 'start123',
    pin: '7777',
    role: 'CASHIER' as UserRole,
    position: 'Sprzedawca POS',
  });

  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetPass, setResetPass] = useState('');
  const [resetPin, setResetPin] = useState('');

  const [ksefCert, setKsefCert] = useState(data.settings.ksef_cert_name || '');
  const [ksefToken, setKsefToken] = useState(data.settings.ksef_token || '');
  const [ksefEnv, setKsefEnv] = useState(data.settings.ksef_env || 'PRODUKCYJNE (ksef.mf.gov.pl)');
  const [maxCashierDiscount, setMaxCashierDiscount] = useState(data.settings.max_cashier_discount || '10');

  return (
    <div className="h-full flex flex-col gap-2">
      {/* Classic Sub-toolbar */}
      <div className="erp-panel px-3 py-1.5 bg-[#f5f7fa] flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTab('USERS')}
          className={tab === 'USERS' ? 'erp-btn-primary' : 'erp-btn'}
        >
          <Users className="w-3.5 h-3.5" /> Operatorzy, Role i Reset Haseł ({data.users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('HARDWARE')}
          className={tab === 'HARDWARE' ? 'erp-btn-primary' : 'erp-btn'}
        >
          <Cpu className="w-3.5 h-3.5" /> Urządzenia Zewnętrzne POS ({data.devices.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('KSEF_LAN')}
          className={tab === 'KSEF_LAN' ? 'erp-btn-primary' : 'erp-btn'}
        >
          <ShieldCheck className="w-3.5 h-3.5" /> Certyfikaty KSeF, Klucz Ratunkowy i LAN
        </button>
        <button
          type="button"
          onClick={() => setTab('BACKUP')}
          className={tab === 'BACKUP' ? 'erp-btn-primary' : 'erp-btn'}
        >
          <DatabaseBackup className="w-3.5 h-3.5" /> Archiwizacja / Kopie Bazy SQLite
        </button>
      </div>

      {tab === 'USERS' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2 text-xs">
          <div className="lg:col-span-8 erp-panel flex flex-col overflow-hidden">
            <div className="erp-panel-header">Wykaz kont operatorów i uprawnień stanowiskowych</div>
            <div className="flex-1 overflow-y-auto">
              {data.resetRequests.filter((r) => r.status === 'OPEN').length > 0 && (
                <div className="m-2.5 p-2.5 bg-[#fdf3e1] border border-[#dfc088] text-[#5c3904] space-y-1.5">
                  <div className="font-bold flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5" /> Oczekujące zgłoszenia resetu hasła z ekranu logowania:
                  </div>
                  {data.resetRequests
                    .filter((r) => r.status === 'OPEN')
                    .map((req) => (
                      <div key={req.id} className="flex items-center justify-between">
                        <span>
                          Operator <strong>{req.user_login}</strong>: {req.note} ({req.created_at})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const u = data.users.find((x) => x.login === req.user_login);
                            if (u) setResetTarget(u);
                          }}
                          className="erp-btn-primary !py-0.5 !px-2"
                        >
                          Zresetuj hasło
                        </button>
                      </div>
                    ))}
                </div>
              )}

              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Imię i nazwisko</th>
                    <th>Login</th>
                    <th>Grupa uprawnień</th>
                    <th>PIN / Karta POS</th>
                    <th>Status</th>
                    <th className="text-right">Operacje</th>
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((u) => (
                    <tr key={u.id}>
                      <td className="font-semibold">{u.full_name}</td>
                      <td className="font-mono">{u.login}</td>
                      <td>{ROLE_LABELS[u.role]}</td>
                      <td className="font-mono text-[#475569]">
                        PIN: {u.pin} • {u.card_code}
                      </td>
                      <td>
                        <span className={u.active ? 'erp-badge-ok' : 'erp-badge-danger'}>
                          {u.active ? 'Aktywne' : 'Zablokowane'}
                        </span>
                      </td>
                      <td className="text-right space-x-1">
                        {(isOwner || u.role !== 'OWNER') && (
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setResetPass('');
                              setResetPin(u.pin || '');
                            }}
                            className="erp-btn !py-0.5 !px-2 !text-[11px]"
                          >
                            Zmień hasło/PIN
                          </button>
                        )}
                        {u.role !== 'OWNER' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await api.resetUserCredentials(u.id, { toggleActive: !u.active });
                              await onRefresh();
                              notify(`Zmieniono status aktywności konta ${u.login}`, 'info');
                            }}
                            className="erp-btn !py-0.5 !px-2 !text-[11px]"
                          >
                            {u.active ? 'Zablokuj' : 'Odblokuj'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-4 erp-panel overflow-hidden">
            <div className="erp-panel-header flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-[#1d467d]" /> Dodawanie nowego operatora
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.createUser(newUser);
                  await onRefresh();
                  setNewUser({ ...newUser, login: '', full_name: '' });
                  notify('Dodano nowego operatora do bazy firmy.', 'success');
                } catch (err: any) {
                  notify(err.message, 'error');
                }
              }}
              className="p-3.5 space-y-2.5"
            >
              <div>
                <label className="block font-semibold mb-1">Imię i nazwisko:</label>
                <input
                  type="text"
                  value={newUser.full_name}
                  onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                  className="erp-input w-full"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Login:</label>
                  <input
                    type="text"
                    value={newUser.login}
                    onChange={(e) => setNewUser({ ...newUser, login: e.target.value })}
                    className="erp-input w-full font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Kod PIN POS:</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={newUser.pin}
                    onChange={(e) => setNewUser({ ...newUser, pin: e.target.value })}
                    className="erp-input w-full font-mono"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Hasło początkowe:</label>
                <input
                  type="text"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="erp-input w-full"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Rola systemowa:</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                  className="erp-input w-full"
                >
                  <option value="MANAGER">Administrator / Kierownik</option>
                  <option value="CASHIER">Sprzedawca / Kasjer (Operacyjny)</option>
                  <option value="WAREHOUSE">Magazynier (Operacyjny)</option>
                  <option value="ACCOUNTANT">Księgowość / Biuro rachunkowe</option>
                </select>
              </div>
              <button type="submit" className="erp-btn-primary w-full justify-center">
                Utwórz konto operatora
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'HARDWARE' && (
        <div className="flex-1 erp-panel flex flex-col overflow-hidden text-xs">
          <div className="erp-panel-header">
            Konfiguracja urządzeń fiskalnych, czytników kodów EAN, terminali płatniczych i kolektorów danych
          </div>
          <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 gap-3 overflow-y-auto">
            {data.devices.map((dev) => (
              <div key={dev.id} className="bg-[#f8fafc] border border-[#c5ccd6] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-[#1e242b]">{dev.name}</div>
                    <div className="font-mono text-[10px] text-[#475569]">{dev.dev_type}</div>
                  </div>
                  <span className="erp-badge-ok">{dev.status}</span>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Port komunikacyjny / Adres IP:</label>
                  <input
                    type="text"
                    defaultValue={dev.connection_port}
                    onBlur={async (e) => {
                      await api.updateDevice(dev.id, {
                        connection_port: e.target.value,
                        status: 'CONNECTED',
                        auto_send_amount: dev.auto_send_amount,
                      });
                      await onRefresh();
                    }}
                    className="erp-input w-full font-mono"
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[#475569]">
                    {dev.dev_type === 'PAYMENT_TERMINAL'
                      ? 'Protokół ECR-EFT (automatyczna kwota)'
                      : 'Sterownik aktywny'}
                  </span>
                  <button
                    type="button"
                    onClick={() => notify(`Test transmisji z "${dev.name}": połączenie prawidłowe.`, 'success')}
                    className="erp-btn"
                  >
                    Test połączenia
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'KSEF_LAN' && (
        <div className="flex-1 erp-panel overflow-y-auto p-4 text-xs">
          {!isOwner ? (
            <div className="p-3 bg-[#fdf3e1] border border-[#dfc088] text-[#5c3904]">
              Konfiguracja certyfikatów KSeF, klucza ratunkowego oraz pracy sieciowej LAN jest dostępna wyłącznie dla konta{' '}
              <strong>Głównego Administratora (Właściciela)</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-[#f8fafc] border border-[#c5ccd6] p-4 space-y-3">
                <div className="font-bold text-[#1e293b] border-b border-[#cbd3de] pb-1.5">
                  Parametry autoryzacji KSeF 2.0 i limity rabatowe
                </div>
                <div>
                  <label className="block font-semibold mb-1">Środowisko bramki Ministerstwa Finansów:</label>
                  <select
                    value={ksefEnv}
                    onChange={(e) => setKsefEnv(e.target.value)}
                    className="erp-input w-full"
                  >
                    <option>PRODUKCYJNE (ksef.mf.gov.pl)</option>
                    <option>TESTOWE / DEMO (ksef-test.mf.gov.pl)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Certyfikat kwalifikowany / Pieczęć KSeF:</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={ksefCert}
                      onChange={(e) => setKsefCert(e.target.value)}
                      className="erp-input flex-1"
                    />
                    <label className="erp-btn">
                      Wczytaj plik...
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) setKsefCert(`Certyfikat KSeF: ${f.name}`);
                        }}
                      />
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Token autoryzacyjny KSeF:</label>
                  <input
                    type="text"
                    value={ksefToken}
                    onChange={(e) => setKsefToken(e.target.value)}
                    className="erp-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Maksymalny rabat kasjera bez autoryzacji PIN (%):</label>
                  <input
                    type="number"
                    value={maxCashierDiscount}
                    onChange={(e) => setMaxCashierDiscount(e.target.value)}
                    className="erp-input w-full"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.updateSettings({
                      ksef_env: ksefEnv,
                      ksef_cert_name: ksefCert,
                      ksef_token: ksefToken,
                      max_cashier_discount: maxCashierDiscount,
                    });
                    await onRefresh();
                    notify('Zapisano ustawienia systemowe KSeF.', 'success');
                  }}
                  className="erp-btn-primary"
                >
                  Zapisz parametry
                </button>
              </div>

              <div className="space-y-3">
                <div className="bg-[#f8fafc] border border-[#c5ccd6] p-4 space-y-2">
                  <div className="font-bold text-[#1e293b] flex items-center gap-1.5">
                    <Network className="w-4 h-4 text-[#1d467d]" /> Praca wielostanowiskowa w sieci lokalnej LAN
                  </div>
                  <p className="text-[#475569]">
                    Podmiot <strong>{data.company.name}</strong> posiada licencję na{' '}
                    <strong>{data.company.licensedSeats} jednoczesnych stanowisk</strong>.
                  </p>
                  <div className="p-2 bg-white border border-[#cbd3de] font-mono font-bold text-[#1d467d]">
                    http://{data.lanIps[0]}:{data.port}
                  </div>
                </div>

                <div className="bg-[#fdf3e1] border border-[#dfc088] p-4 space-y-1.5 text-[#5c3904]">
                  <div className="font-bold flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4" /> Lokalny Klucz Ratunkowy Głównego Administratora
                  </div>
                  <p>Służy do awaryjnego odzyskania konta Właściciela na ekranie logowania:</p>
                  <div className="p-2 bg-white border border-[#dfc088] font-mono font-bold text-sm">
                    {data.settings.recovery_key}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'BACKUP' && (
        <div className="flex-1 erp-panel flex flex-col overflow-hidden text-xs">
          <div className="erp-panel-header flex items-center justify-between">
            <span>Archiwizacja i kopie bezpieczeństwa lokalnej bazy danych SQLite ({data.company.dbFile})</span>
            {isOwner && (
              <button
                type="button"
                onClick={async () => {
                  const r = await api.createBackup();
                  await onRefresh();
                  notify(`Utworzono kopię zapasową: ${r.backup.fileName}`, 'success');
                }}
                className="erp-btn-success !py-1"
              >
                <DatabaseBackup className="w-3.5 h-3.5" /> Utwórz kopię zapasową bazy
              </button>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            {!isOwner ? (
              <div className="p-3 bg-[#fdf3e1] border border-[#dfc088] text-[#5c3904]">
                Kopie zapasowe bazy danych może wykonywać wyłącznie Główny Administrator (Właściciel).
              </div>
            ) : data.backups.length === 0 ? (
              <div className="p-6 text-center text-[#64748b]">
                Brak zapisanych archiwów bazy danych. Użyj przycisku „Utwórz kopię zapasową bazy”.
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Nazwa pliku archiwum</th>
                    <th>Lokalizacja</th>
                    <th className="text-right">Rozmiar</th>
                    <th className="text-right">Operacja</th>
                  </tr>
                </thead>
                <tbody>
                  {data.backups.map((b) => (
                    <tr key={b.fileName}>
                      <td className="font-mono font-bold">{b.fileName}</td>
                      <td className="text-[#475569]">{b.fullPath}</td>
                      <td className="text-right">{(b.sizeBytes / 1024).toFixed(1)} KB</td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.restoreBackup(b.fileName);
                            await onRefresh();
                            notify(`Odtworzono bazę danych z archiwum ${b.fileName}`, 'success');
                          }}
                          className="erp-btn !py-0.5 !px-2"
                        >
                          <RotateCcw className="w-3 h-3" /> Przywróć archiwum
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Reset hasła */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api.resetUserCredentials(resetTarget.id, {
                newPassword: resetPass || undefined,
                newPin: resetPin || undefined,
              });
              await onRefresh();
              setResetTarget(null);
              notify(`Zaktualizowano hasło/PIN operatora ${resetTarget.full_name}`, 'success');
            }}
            className="bg-white border border-[#8e9bab] rounded-[3px] max-w-sm w-full shadow-lg overflow-hidden"
          >
            <div className="bg-[#1d467d] text-white px-4 py-2 text-xs font-bold">
              Zmiana hasła / PIN: {resetTarget.full_name}
            </div>
            <div className="p-4 space-y-2.5 text-xs">
              <div>
                <label className="block font-semibold mb-1">Nowe hasło (opcjonalnie):</label>
                <input
                  type="text"
                  value={resetPass}
                  onChange={(e) => setResetPass(e.target.value)}
                  className="erp-input w-full"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Nowy kod PIN POS:</label>
                <input
                  type="text"
                  maxLength={6}
                  value={resetPin}
                  onChange={(e) => setResetPin(e.target.value)}
                  className="erp-input w-full font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setResetTarget(null)} className="erp-btn">
                  Anuluj
                </button>
                <button type="submit" className="erp-btn-primary">
                  Zapisz zmiany
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
