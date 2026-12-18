# FaktuFlow - System handlowo-magazynowy z KSeF i asystentem AI

Projekt aplikacji desktopowej na system Windows (Electron + React + TypeScript + SQLite) z trybem pracy w sieci lokalnej LAN oraz wersją przeglądarkową.

Autorzy (Grupa 2):
- Piotr Ziemianin
- Bartłomiej Fiedor

## Uruchomienie programu

1. Na systemie Windows najprościej uruchomić plik `Uruchom-FaktuFlow.bat` (otwiera okno programu z lokalną bazą SQLite).
2. Z poziomu konsoli w folderze projektu:
   - `npm start` - buduje i uruchamia aplikację okienkową,
   - `npm run dev` - tryb deweloperski,
   - `npm run server` (lub `Uruchom-Serwer-LAN.bat`) - uruchamia serwer wielostanowiskowy LAN na porcie `4570`.

## Dane testowe do logowania

W katalogu `data/` tworzone są dwie przykładowe bazy firm:
- FaktuFlow Handlowy Sp. z o.o. (`faktuflow_demo.sqlite`)
- Alfa-Market Ziemianin & Fiedor s.c. (`alfa_market.sqlite`)

Konta użytkowników:

| Rola | Użytkownik | Login | Hasło | PIN POS | Karta |
|---|---|---|---|---|---|
| Główny Administrator (Właściciel) | Piotr Ziemianin | `admin` | `admin123` | `1111` | `CARD-001` |
| Administrator / Kierownik | Bartłomiej Fiedor | `kierownik` | `kier123` | `2222` | `CARD-002` |
| Sprzedawca / Kasjer | Anna Nowak | `kasjer` | `kasa123` | `3333` | `CARD-003` |
| Magazynier | Tomasz Kowalski | `magazyn` | `mag123` | `4444` | `CARD-004` |
| Księgowość / Biuro rachunkowe | Biuro Profit | `ksiegowosc` | `ksieg123` | `5555` | `CARD-005` |

Klucz ratunkowy dla konta Właściciela (opcja "Zapomniałem hasła" na ekranie startowym, zapisany też w `data/KLUCZ_RATUNKOWY_OWNER.txt`):
`FF-RATUNEK-2026-9X4K-77M2`

## Główne moduły aplikacji

1. Logowanie i uprawnienia - wybór bazy podmiotu, logowanie hasłem lub szybkie logowanie na kasie POS (kod PIN / karta pracownicza), podział na 4 grupy ról oraz odzyskiwanie dostępu.
2. Sprzedaż i stanowisko POS - paragony, faktury VAT, zaliczkowe, korekty (z akceptacją kierownika), zamówienia od klientów, obsługa skanera kodów EAN, podgląd stanów w innych oddziałach, komunikacja z terminalem płatniczym i praca offline.
3. Magazyn i asortyment - kartoteka towarów i usług (SKU, EAN, stawki VAT, partie, daty ważności, stany minimalne), dokumenty PZ, WZ, RW, PW, MM, import dostaw z plików XML/CSV oraz inwentaryzacja z czytnikiem kodów.
4. Fakturowanie i KSeF - wystawianie faktur, proform i faktur cyklicznych, pobieranie danych z GUS po NIP, sprawdzenie Białej Listy VAT, wizualizacja PDF z kodami QR KSeF 2.0, generowanie XML FA(2), kolejka offline oraz przyjmowanie faktur zakupowych z KSeF pod dokumenty PZ.
5. Kontrahenci i program lojalnościowy - rejestr klientów detalicznych, firm B2B i dostawców, historia dokumentów, limity kupieckie oraz karty stałego klienta i punkty.
6. Finanse i rozrachunki - dokumenty kasowe KP/KW, wyciągi bankowe, kontrola przeterminowanych należności i automatyczne parowanie przelewów z fakturami.
7. Raporty i zestawienia - podsumowania sprzedaży, marży, pracy kasjerów, wykrywanie towarów zalegających oraz eksport plików JPK_V7M, JPK_FA, CSV i paczki dla księgowości.
8. Wbudowany asystent AI - obsługa pytań i poleceń po polsku (tekstowo i głosowo), tworzenie szkiców dokumentów wymagających zatwierdzenia przez operatora, prognozy zatowarowania, kalkulacje marży/VAT i opisy produktów (z opcją podłączenia własnego klucza API).
9. Administracja i ustawienia - zarządzanie kontami pracowników, reset haseł i PIN-ów, konfiguracja urządzeń zewnętrznych, certyfikatów KSeF, sieci LAN oraz kopie zapasowe bazy SQLite.
