# FaktuFlow — Desktopowy System ERP / POS z KSeF i Wbudowanym Asystentem AI

Aplikacja desktopowa dla systemu **Windows** (Electron + React + TypeScript + lokalna baza **SQLite** + obsługa pracy wielostanowiskowej **LAN**), przygotowana zgodnie ze specyfikacją projektową (**Grupa 2: Piotr Ziemianin, Bartłomiej Fiedor**).

---

## Szybkie uruchomienie na Windows

1. **Dwuklik na plik [`Uruchom-FaktuFlow.bat`](./Uruchom-FaktuFlow.bat)** — otwiera natywne okno desktopowe aplikacji **FaktuFlow** wraz z lokalną bazą danych SQLite.
2. Alternatywnie z terminala w katalogu `C:\APK`:
   - `npm start` — buduje i uruchamia aplikację okienkową Electron,
   - `npm run dev` — tryb deweloperski z Hot-Reload (Vite + Electron),
   - `npm run server` (lub `Uruchom-Serwer-LAN.bat`) — uruchamia serwer wielostanowiskowy w sieci lokalnej LAN na porcie `4570`.

---

## Konta demonstracyjne, kody PIN POS, Karty RFID oraz Klucz Ratunkowy

W bazie przygotowano dwa podmioty (osobne pliki SQLite w katalogu `data/`):
- **FaktuFlow Handlowy Sp. z o.o.** (`data/faktuflow_demo.sqlite`)
- **Alfa-Market Ziemianin & Fiedor s.c.** (`data/alfa_market.sqlite`)

| Rola w systemie | Pracownik | Login | Hasło | PIN POS | Karta RFID | Uprawnienia |
|---|---|---|---|---|---|---|
| **Główny Administrator (Właściciel)** | Piotr Ziemianin | `admin` | `admin123` | `1111` | `CARD-001` | Pełny dostęp do wszystkich 8 sekcji, certyfikaty KSeF, kopie zapasowe SQLite, klucz ratunkowy |
| **Administrator / Kierownik** | Bartłomiej Fiedor | `kierownik` | `kier123` | `2222` | `CARD-002` | Zatwierdzanie korekt, zmiana cen, inwentaryzacja, autoryzacja rabatów >10%, reset haseł/PIN |
| **Sprzedawca / Kasjer (Operacyjny)** | Anna Nowak | `kasjer` | `kasa123` | `3333` | `CARD-003` | Sprzedaż, POS, Faktury, Kontrahenci, Stany (**ukryte ceny zakupu, marże, zyski, finanse i ustawienia**) |
| **Magazynier (Operacyjny)** | Tomasz Kowalski | `magazyn` | `mag123` | `4444` | `CARD-004` | Kartoteka SKU (bez cen zakupu i marż), PZ/WZ/RW/PW/MM, import XML/CSV, kontrahenci |
| **Księgowość / Biuro rachunkowe** | Biuro Profit | `ksiegowosc` | `ksieg123` | `5555` | `CARD-005` | Wyłącznie podgląd dokumentów finansowych oraz eksport plików JPK_V7M, JPK_FA, CSV i paczek księgowych |

### Lokalny Klucz Ratunkowy Głównego Administratora („Zapomniałem hasła”)
- Klucz zapisany automatycznie w pliku `data/KLUCZ_RATUNKOWY_OWNER.txt`:
  ```
  FF-RATUNEK-2026-9X4K-77M2
  ```

---

## Zrealizowane moduły (zgodnie z dokumentacją)

1. **Logowanie, role i dostęp**: wybór podmiotu (bazy SQLite), logowanie standardowe, szybkie logowanie POS (klawiatura PIN + karty RFID + przełączanie zmian w górnym pasku), odzyskiwanie hasła pracownika (zgłoszenie do administratora) i Właściciela (lokalny klucz ratunkowy).
2. **Układ głównego okna**: lewe menu sekcji (filtrowane wg ról), górny pasek skrótów (z przełącznikiem Online / Offline KSeF i zmianą kasjera PIN), centralny obszar roboczy (górna tabela + dolny panel szczegółów) oraz prawy wysuwany panel Asystenta AI.
3. **Sekcja 1 — Sprzedaż i stanowisko kasowe POS**: paragony fiskalne, faktury VAT, zaliczkowe, korekty (z akceptacją kierownika), zamówienia klientów, dotykowy POS ze skanerem EAN, zwrotami, kontrolą rabatów PIN-em kierownika, podglądem stanów w innych oddziałach, automatycznym przesyłaniem kwoty na terminal płatniczy ECR-EFT i pracą offline.
4. **Sekcja 2 — Magazyn i Asortyment**: kartoteka SKU (EAN, VAT, partie, numery seryjne, daty ważności, alerty stanów minimalnych), dokumenty PZ, WZ, RW, PW, MM, automatyczny import dostaw z plików XML/EDI/CSV oraz szybka inwentaryzacja z czytnikiem kodów bez zamykania sklepu.
5. **Sekcja 3 — Fakturowanie i KSeF**: faktury VAT, proformy, korekty, faktury cykliczne, pobieranie danych z GUS po NIP, wysyłka PDF na e-mail, generowanie FA(2) XML do KSeF z numerem KSeF i UPO, kolejkowanie offline oraz odbieranie faktur zakupowych z KSeF bezpośrednio pod dokumenty PZ.
6. **Sekcja 4 — Kontrahenci i program lojalnościowy**: klienci detaliczni, B2B i dostawcy, historia zakupów, indywidualne rabaty, kontrola limitów kupieckich oraz karty stałego klienta i wymiana punktów.
7. **Sekcja 5 — Finanse i Rozrachunki**: dokumenty KP i KW, operacje bankowe, podział należności na opłacone, w terminie i przeterminowane oraz **automatyczne parowanie przelewów bankowych z fakturami**.
8. **Sekcja 6 — Raporty i Zestawienia**: analizy sprzedaży, marży i rentowności, wykrywanie towarów zalegających, raporty pracy kasjerów oraz eksport plików **JPK_V7M**, **JPK_FA**, **CSV** i paczek dla biura rachunkowego.
9. **Sekcja 7 — Wbudowany Asystent AI**: wysuwany panel tekstowy i głosowy (Web Speech PL), nawigacja językiem naturalnym, tworzenie szkiców faktur i zamówień (`SZKIC_AI` zawsze zatwierdzanych przez człowieka), prognozy zatowarowania, rekomendacje cenowe, alerty o anomaliach oraz generator opisów e-commerce.
10. **Sekcja 8 — Administracja i Ustawienia**: zarządzanie kontami i rolami, resetowanie haseł i PIN-ów, konfiguracja sprzętu POS/magazynowego, certyfikaty KSeF, konfiguracja sieci LAN oraz tworzenie i przywracanie kopii zapasowych bazy SQLite.
