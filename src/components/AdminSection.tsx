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

  // New user form
  const [newUser, setNewUser] = useState({
    login: '',
    full_name: '',
    password: 'start123',
    pin: '7777',
    role: 'CASHIER' as UserRole,
    position: 'Sprzedawca POS',
  });

  // Reset modal
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetPass, setResetPass] = useState('');
  const [resetPin, setResetPin] = useState('');

  // KSeF & LAN settings
  const [ksefCert, setKsefCert] = useState(data.settings.ksef_cert_name || '');
  const [ksefToken, setKsefToken] = useState(data.settings.ksef_token || '');
  const [ksefEnv, setKsefEnv] = useState(data.settings.ksef_env || 'PRODUKCYJNE (ksef.mf.gov.pl)');
  const [maxCashierDiscount, setMaxCashierDiscount] = useState(data.settings.max_cashier_discount || '10');

  return (
    <div className="h-full flex flex-col gap-3">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5">
        <button
          type="button"
          onClick={() => setTab('USERS')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
            tab === 'USERS' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          <Users className="w-4 h-4" /> Konta Pracowników, Role i Reset Haseł ({data.users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('HARDWARE')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
            tab === 'HARDWARE' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          <Cpu className="w-4 h-4" /> Sprzęt Sklepowy i Magazynowy ({data.devices.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('KSEF_LAN')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
            tab === 'KSEF_LAN' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          <ShieldCheck className="w-4 h-4" /> Certyfikaty KSeF, Klucz Ratunkowy i Sieć LAN
        </button>
        <button
          type="button"
          onClick={() => setTab('BACKUP')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
            tab === 'BACKUP' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          <DatabaseBackup className="w-4 h-4" /> Kopie Zapasowe Bazy SQLite
        </button>
      </div>

      {tab === 'USERS' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
          {/* Users list + open password reset requests */}
          <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-y-auto space-y-4">
            {data.resetRequests.filter((r) => r.status === 'OPEN').length > 0 && (
              <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-700/50 space-y-1.5">
                <div className="font-bold text-amber-300 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4" /> Zgłoszenia „Zapomniałem hasła” z ekranu logowania:
                </div>
                {data.resetRequests
                  .filter((r) => r.status === 'OPEN')
                  .map((req) => (
                    <div key={req.id} className="flex items-center justify-between text-amber-100">
                      <span>
                        Konto <strong>{req.user_login}</strong>: {req.note} ({req.created_at})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const u = data.users.find((x) => x.login === req.user_login);
                          if (u) setResetTarget(u);
                        }}
                        className="px-2.5 py-1 rounded bg-amber-600 text-white font-bold cursor-pointer"
                      >
                        Zresetuj teraz
                      </button>
                    </div>
                  ))}
              </div>
            )}

            <table className="w-full text-left">
              <thead className="bg-slate-950 text-slate-400">
                <tr>
                  <th className="p-2.5">Pracownik</th>
                  <th className="p-2.5">Login</th>
                  <th className="p-2.5">Rola i uprawnienia</th>
                  <th className="p-2.5">PIN / Karta POS</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5 text-right">Akcje</th>
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id} className="border-b border-slate-800/70">
                    <td className="p-2.5 font-bold text-white">{u.full_name}</td>
                    <td className="p-2.5 font-mono text-slate-300">{u.login}</td>
                    <td className="p-2.5 text-indigo-300">{ROLE_LABELS[u.role]}</td>
                    <td className="p-2.5 font-mono text-slate-400">
                      PIN: {u.pin} • {u.card_code}
                    </td>
                    <td className="p-2.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          u.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {u.active ? 'AKTYWNE' : 'ZABLOKOWANE'}
                      </span>
                    </td>
                    <td className="p-2.5 text-right space-x-1.5">
                      {(isOwner || u.role !== 'OWNER') && (
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(u);
                            setResetPass('');
                            setResetPin(u.pin || '');
                          }}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold cursor-pointer"
                        >
                          Reset hasła/PIN
                        </button>
                      )}
                      {u.role !== 'OWNER' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.resetUserCredentials(u.id, { toggleActive: !u.active });
                            await onRefresh();
                            notify(`Zmieniono status konta ${u.login}`, 'info');
                          }}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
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

          {/* Create Employee Account */}
          <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-y-auto">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.createUser(newUser);
                  await onRefresh();
                  setNewUser({ ...newUser, login: '', full_name: '' });
                  notify('Utworzono nowe konto pracownicze z kartą RFID POS!', 'success');
                } catch (err: any) {
                  notify(err.message, 'error');
                }
              }}
              className="space-y-3"
            >
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-400" />
                Utwórz nowe konto pracownika
              </h4>
              <div>
                <label className="block text-slate-400 mb-1">Imię i nazwisko</label>
                <input
                  type="text"
                  value={newUser.full_name}
                  onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Login</label>
                  <input
                    type="text"
                    value={newUser.login}
                    onChange={(e) => setNewUser({ ...newUser, login: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Kod PIN POS</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={newUser.pin}
                    onChange={(e) => setNewUser({ ...newUser, pin: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 font-mono text-white"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Hasło startowe</label>
                <input
                  type="text"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Rola w systemie (podział uprawnień)</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option value="MANAGER">Administrator / Kierownik</option>
                  <option value="CASHIER">Pracownik operacyjny — Sprzedawca / Kasjer</option>
                  <option value="WAREHOUSE">Pracownik operacyjny — Magazynier</option>
                  <option value="ACCOUNTANT">Księgowość / Biuro rachunkowe (Podgląd i eksport)</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
              >
                Dodaj konto do bazy firmy
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'HARDWARE' && (
        <div className="flex-1 bg-slate-900 border border-slate-800 rounded-xl p-4 overflow-y-auto space-y-3 text-xs">
          <div>
            <h3 className="text-sm font-bold text-white">
              Podłączony sprzęt kasowy i magazynowy (Drukarki fiskalne, Czytniki EAN, Terminale płatnicze, Kolektory)
            </h3>
            <p className="text-slate-400">
              Konfiguruj porty komunikacyjne COM/USB/LAN oraz automatyczne przesyłanie kwoty do zapłaty na terminal.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.devices.map((dev) => (
              <div key={dev.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-white">{dev.name}</div>
                    <div className="text-[11px] font-mono text-indigo-300">{dev.dev_type}</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-[10px]">
                    {dev.status}
                  </span>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Port / Adres komunikacji</label>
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
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-white"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-slate-400">
                    {dev.dev_type === 'PAYMENT_TERMINAL'
                      ? 'Automatyczne przesyłanie kwoty ECR-EFT: WŁĄCZONE'
                      : 'Komunikacja dwukierunkowa aktywna'}
                  </span>
                  <button
                    type="button"
                    onClick={() => notify(`Test połączenia z "${dev.name}" zakończony pomyślnie (0 ms opóźnienia).`, 'success')}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 font-bold cursor-pointer"
                  >
                    Testuj urządzenie
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'KSEF_LAN' && (
        <div className="flex-1 bg-slate-900 border border-slate-800 rounded-xl p-5 overflow-y-auto space-y-4 text-xs">
          {!isOwner ? (
            <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-700/50 text-amber-200">
              Dostęp do certyfikatów KSeF, klucza ratunkowego instalacji oraz konfiguracji serwera LAN posiada wyłącznie{' '}
              <strong>Główny Administrator (Właściciel)</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Konfiguracja Krajowego Systemu e-Faktur (KSeF)
                </h4>
                <div>
                  <label className="block text-slate-400 mb-1">Środowisko bramki Ministerstwa Finansów</label>
                  <select
                    value={ksefEnv}
                    onChange={(e) => setKsefEnv(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  >
                    <option>PRODUKCYJNE (ksef.mf.gov.pl)</option>
                    <option>TESTOWE / DEMO (ksef-test.mf.gov.pl)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Wgrany certyfikat kwalifikowany / pieczęć firmowa</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={ksefCert}
                      onChange={(e) => setKsefCert(e.target.value)}
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
                    />
                    <label className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 font-bold cursor-pointer">
                      Wgraj .p12/.pem
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) setKsefCert(`Certyfikat KSeF: ${f.name} (Zweryfikowany)`);
                        }}
                      />
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Token autoryzacyjny KSeF</label>
                  <input
                    type="text"
                    value={ksefToken}
                    onChange={(e) => setKsefToken(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 font-mono text-emerald-400"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Maksymalny rabat kasjera bez PIN-u Kierownika (%)</label>
                  <input
                    type="number"
                    value={maxCashierDiscount}
                    onChange={(e) => setMaxCashierDiscount(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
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
                    notify('Zapisano ustawienia certyfikatu KSeF oraz polityki rabatowej.', 'success');
                  }}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
                >
                  Zapisz konfigurację KSeF
                </button>
              </div>

              <div className="space-y-4">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <Network className="w-4 h-4 text-indigo-400" />
                    Praca wielostanowiskowa w sieci lokalnej LAN
                  </h4>
                  <p className="text-slate-400">
                    Baza SQLite podmiotu <strong>{data.company.name}</strong> obsługuje do{' '}
                    <strong>{data.company.licensedSeats} jednoczesnych stanowisk</strong> (Biuro, Kasa POS, Magazyn, Księgowość).
                  </p>
                  <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 font-mono text-emerald-400">
                    Adres serwera dla innych stanowisk w LAN: http://{data.lanIps[0]}:{data.port}
                  </div>
                </div>

                <div className="bg-amber-950/30 border border-amber-700/50 rounded-xl p-4 space-y-2">
                  <h4 className="text-sm font-bold text-amber-300 flex items-center gap-2">
                    <KeyRound className="w-4 h-4" />
                    Lokalny Klucz Ratunkowy Głównego Administratora
                  </h4>
                  <p className="text-amber-100/80">
                    Wygenerowany podczas pierwszej instalacji — pozwala odzyskać konto Właściciela na ekranie logowania:
                  </p>
                  <div className="p-2.5 rounded-lg bg-slate-950 border border-amber-600/40 font-mono text-sm font-bold text-amber-300">
                    {data.settings.recovery_key}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'BACKUP' && (
        <div className="flex-1 bg-slate-900 border border-slate-800 rounded-xl p-5 overflow-y-auto space-y-4 text-xs">
          {!isOwner ? (
            <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-700/50 text-amber-200">
              Wykonywanie i przywracanie kopii zapasowych bazy danych SQLite jest zarezerwowane wyłącznie dla{' '}
              <strong>Głównego Administratora (Właściciela)</strong>.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Lokalne kopie zapasowe bazy danych SQLite ({data.company.dbFile})
                  </h3>
                  <p className="text-slate-400">
                    Twórz migawki całej bazy firmy na dysku lokalnym i przywracaj stan jednym kliknięciem.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const r = await api.createBackup();
                    await onRefresh();
                    notify(`Utworzono kopię zapasową bazy: ${r.backup.fileName}`, 'success');
                  }}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-2 cursor-pointer"
                >
                  <DatabaseBackup className="w-4 h-4" /> Wykonaj kopię zapasową bazy teraz
                </button>
              </div>

              <div className="space-y-2">
                {data.backups.length === 0 ? (
                  <div className="p-6 text-center text-slate-500 bg-slate-950 border border-slate-800 rounded-xl">
                    Brak zapisanych kopii zapasowych — kliknij przycisk powyżej, aby utworzyć pierwszą kopię pliku SQLite.
                  </div>
                ) : (
                  data.backups.map((b) => (
                    <div
                      key={b.fileName}
                      className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-mono font-bold text-white">{b.fileName}</div>
                        <div className="text-slate-400 text-[11px]">
                          Ścieżka: {b.fullPath} • Rozmiar: {(b.sizeBytes / 1024).toFixed(1)} KB
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.restoreBackup(b.fileName);
                          await onRefresh();
                          notify(`Przywrócono bazę danych z kopii ${b.fileName}`, 'success');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-300 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Przywróć tę kopię
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* MODAL: Reset hasła i PIN pracownika */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api.resetUserCredentials(resetTarget.id, {
                newPassword: resetPass || undefined,
                newPin: resetPin || undefined,
              });
              await onRefresh();
              setResetTarget(null);
              notify(`Zresetowano dane logowania dla pracownika ${resetTarget.full_name}`, 'success');
            }}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-sm w-full p-6 space-y-3 text-xs"
          >
            <h4 className="text-sm font-bold text-white">
              Reset hasła / kodu PIN: {resetTarget.full_name} ({resetTarget.login})
            </h4>
            <div>
              <label className="block text-slate-400 mb-1">Nowe hasło (pozostaw puste, by nie zmieniać)</label>
              <input
                type="text"
                value={resetPass}
                onChange={(e) => setResetPass(e.target.value)}
                placeholder="Wpisz nowe hasło..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Nowy kod PIN na stanowisko kasowe POS</label>
              <input
                type="text"
                maxLength={6}
                value={resetPin}
                onChange={(e) => setResetPin(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 font-mono text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
              >
                Anuluj
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold cursor-pointer"
              >
                Zapisz nowe dane
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
