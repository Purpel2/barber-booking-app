# Wizualne testy E2E (Playwright)

Testy klikają całą aplikację w prawdziwej przeglądarce: stronę publiczną, logowanie, panel klienta,
stanowisko barbera, panel administratora i scenariusze „chaos” (seria kliknięć, Esc w trakcie ładowania,
znaki specjalne).

## Pierwsze uruchomienie

```bash
npm install                 # doinstaluje @playwright/test
npm run test:e2e:install    # pobierze przeglądarkę Chromium (jednorazowo)
```

## Konta testowe

Utwórz konta na **bazie deweloperskiej** (nigdy produkcyjnej) i ustaw zmienne, np. w PowerShell:

```powershell
$env:E2E_ADMIN_EMAIL="admin@..."   ; $env:E2E_ADMIN_PASSWORD="..."
$env:E2E_BARBER_EMAIL="barber@..." ; $env:E2E_BARBER_PASSWORD="..."   # konto z profilem barbera
$env:E2E_CLIENT_EMAIL="klient@..." ; $env:E2E_CLIENT_PASSWORD="..."   # zwykły klient (rola USER)
```

Bez konta danej roli jej testy są pomijane (skip). Dla stanowiska barbera wygeneruj wizyty na dziś:
Panel → Generator Testowy → „Dzisiejszy pełny dzień”.

Scenariusze, które **zapisują** w bazie (start wizyty, rozliczenie, formuła, przerwa, odwołanie wizyty)
uruchamiają się tylko z `E2E_ALLOW_MUTATIONS=1`.

## Uruchamianie

| Polecenie | Co robi |
|---|---|
| `npm run test:e2e:ui` | Tryb UI: lista testów, podgląd DOM na żywo, „time travel” po krokach, tryb watch |
| `npm run test:e2e:headed` | Widoczna przeglądarka; `E2E_SLOWMO=300` spowalnia każdy krok |
| `npm run test:e2e` | Bez okna (CI); raport HTML w `playwright-report/` |
| `npx playwright test --project=tablet-landscape testy/e2e/04-staff-workstation.spec.ts` | Jeden plik, jeden układ |

Profile ekranów: `desktop` 1440×900, `tablet-landscape` 1180×820 (dotyk), `tablet-portrait` 820×1180 (dotyk),
`mobile` 390×844. Serwer `npm run dev` startuje sam, jeśli nie działa (`E2E_BASE_URL` zmienia adres,
`E2E_NO_SERVER=1` wyłącza autostart).

Każdy test automatycznie kończy się porażką, gdy strona rzuci wyjątek JS, wypisze błąd w konsoli,
pokaże ekran błędu Next.js albo pusty (biały) ekran.
