<div align="center">

<img src="docs/screenshots/home-desktop.webp" alt="Fresh Cut: strona główna" width="100%" />

# Fresh Cut

**System rezerwacji i zarządzania barbershopem.** Strona dla klientów z rezerwacją online i płatnościami, panel administratora oraz stanowisko barbera przy fotelu.

[![Demo](https://img.shields.io/badge/demo-vercel-000?logo=vercel)](https://barber-booking-app-wine.vercel.app)
![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-149eca?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=fff)
![Prisma](https://img.shields.io/badge/Prisma-6-2d3748?logo=prisma)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3ecf8e?logo=supabase&logoColor=fff)
![Stripe](https://img.shields.io/badge/Stripe-płatności-635bff?logo=stripe&logoColor=fff)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-38bdf8?logo=tailwindcss&logoColor=fff)

<a href="https://barber-booking-app-wine.vercel.app"><img src="docs/demo-button.svg" alt="Otwórz demo" height="60" /></a>

</div>

---

## Spis treści

- [O projekcie](#o-projekcie)
- [Zrzuty ekranu](#zrzuty-ekranu)
- [Funkcje](#funkcje)
- [Technologie](#technologie)
- [Architektura](#architektura)
- [Uruchomienie lokalne](#uruchomienie-lokalne)
- [Testy](#testy)
- [Struktura projektu](#struktura-projektu)

## O projekcie

Fresh Cut obsługuje cały dzień pracy salonu w jednej aplikacji:

- **Klient** rezerwuje wizytę w kilka kliknięć, płaci online (BLIK, Przelewy24, karta) albo w salonie, przekłada lub odwołuje termin i dostaje przypomnienia e-mail.
- **Barber** ma przy fotelu swoją kolejkę na dziś, kartę strzyżenia klienta i rozlicza wizytę na tablecie.
- **Właściciel** zarządza kalendarzem, grafikami, usługami, promocjami, Klubem VIP, kasą, raportami i prowizjami.

Dostępność terminów liczy jedna reguła (godziny otwarcia salonu, grafik barbera, wyjątki, blokady i istniejące wizyty), a podwójną rezerwację tego samego terminu blokuje baza danych.

> Na stronie logowania demo są przyciski kont testowych: klient, barber i administrator.
>
> W demo e-maile nie są wysyłane: Resend wymaga zweryfikowanej domeny nadawcy. Powiadomienia w aplikacji działają normalnie.

## Zrzuty ekranu

### Strona klienta

| Rezerwacja | Usługi |
|---|---|
| ![Rezerwacja](docs/screenshots/reservations-desktop.webp) | ![Usługi](docs/screenshots/services-desktop.webp) |
| **Barberzy** | **Klub VIP** |
| ![Barberzy](docs/screenshots/barbers-desktop.webp) | ![Klub VIP](docs/screenshots/membership-desktop.webp) |

### Na telefonie

| Strona główna | Rezerwacja | Portfolio | Profil |
|---|---|---|---|
| ![Strona główna](docs/screenshots/home-mobile.webp) | ![Rezerwacja](docs/screenshots/reservations-mobile.webp) | ![Portfolio](docs/screenshots/portfolio-mobile.webp) | ![Profil](docs/screenshots/profile-mobile.webp) |

### Panel administratora

| Pulpit | Kalendarz |
|---|---|
| ![Pulpit](docs/screenshots/admin-dashboard.webp) | ![Kalendarz](docs/screenshots/admin-calendar.webp) |
| **Raporty** | **Zespół i grafiki** |
| ![Raporty](docs/screenshots/admin-reports.webp) | ![Zespół](docs/screenshots/admin-staff.webp) |

### Stanowisko barbera

![Mój fotel](docs/screenshots/staff-chair.webp)

## Funkcje

<details open>
<summary><b>Strona klienta</b></summary>

- Rezerwacja na jednej stronie: barber (lub „dowolny barber”), usługi z pakietami i dodatkami, kalendarz z obłożeniem dni, godzina.
- Płatność online przez Stripe (BLIK, Przelewy24, karta) lub w salonie; potwierdzenie z plikiem `.ics` i linkiem do Google Calendar.
- Przekładanie i odwoływanie wizyt z automatycznym zwrotem płatności online.
- Lista oczekujących na zwolniony termin.
- Klub VIP: subskrypcje z limitami korzyści, promocja na pierwszy miesiąc, zmiana pakietu od kolejnego okresu, portal klienta Stripe.
- Saldo pakietu VIP w cenniku i kreatorze rezerwacji: oznaczenia usług w pakiecie i informacja, z której puli zostanie rozliczona wizyta.
- Profil: historia wizyt, opinie, preferowany barber, wiadomości i zgłoszenia do salonu, zgody marketingowe.
- Regulamin i polityka prywatności w PDF, podmieniane przez salon w panelu.
</details>

<details>
<summary><b>Panel administratora</b></summary>

- Kalendarz dnia, tygodnia i miesiąca z kolumną dla każdego barbera, przenoszenie wizyt, wizyty telefoniczne i walk-in.
- Pulpit dnia: wolne okna barberów dla walk-inów, wizyty do rozliczenia i klienci z ryzykiem nieobecności.
- Grafiki tygodniowe, wyjątki dla pojedynczych dni (także dodatkowy dzień pracy), urlopy z akceptacją, blokady terminów i dni wolne salonu.
- Usługi z indywidualnymi cenami i czasami dla barberów, pakiety, dodatki, promocje i kody rabatowe.
- Kasa: płatność gotówką, kartą, BLIK-iem lub dzielona, rabat ręczny, napiwki, zwroty, zamknięcie zmiany kasowej.
- Raporty obrotu, prowizje barberów ze stawką z dnia transakcji, zestawienia wypłat (PDF/CSV).
- Baza klientów z kartą klienta, polityka nieobecności (no-show), rejestr nadużyć.
- Kampanie e-mail z grupami odbiorców, przypomnienia o wizytach, moderacja opinii z edytowalnymi formułkami odpowiedzi, FAQ i portfolio.
- Powiadomienia w aplikacji dla klientów i personelu (rezerwacje, zmiany grafiku, opinie, pakiet VIP, kasa).
- Role i uprawnienia sprawdzane po stronie serwera (także widoczność finansów), dziennik zdarzeń, eksport i anonimizacja danych (RODO).
- Na wypadek awarii: plan dnia do druku lub PDF, wyłącznik rezerwacji online i telefon salonu na stronach błędu.
</details>

<details>
<summary><b>Stanowisko barbera</b></summary>

- „Mój fotel”: kolejka wizyt na dziś, rozpoczęcie i zakończenie wizyty, tryb pełnoekranowy na tablet.
- Karta strzyżenia klienta (długości, broda, kosmetyk do stylizacji, notatki).
- Rozliczenie przy fotelu z napiwkiem, zmiana usług w trakcie wizyty, zakończenie opłaconej wizyty jednym dotknięciem.
- Napiwek dopisany po rozliczeniu i zgłoszenie korekty rachunku do administratora.
- Własny grafik, wnioski urlopowe, zarobki dnia, portfolio prac.
</details>

## Technologie

| Obszar | Technologie |
|---|---|
| Frontend | Next.js 16 (App Router, Server Actions), React 19, Tailwind CSS 4, Motion, Lucide |
| Backend | Server Actions, Route Handlers, Prisma 6, Zod |
| Baza i pliki | PostgreSQL (Supabase), Supabase Storage, Supabase Auth |
| Płatności | Stripe Checkout, webhooki, subskrypcje, zwroty |
| E-mail | Resend (transakcyjne i kampanie, webhook statusów doręczeń); wymaga własnej domeny |
| Testy | Vitest, Playwright |
| Hosting | Vercel |

## Architektura

```mermaid
flowchart LR
    K[Klient] --> S[Strona klienta]
    B[Barber] --> F[Stanowisko barbera]
    A[Administrator] --> P[Panel admina]
    S & F & P --> SA[Server Actions<br/>+ kontrola uprawnień]
    SA --> DB[(PostgreSQL<br/>Supabase)]
    SA --> ST[Supabase Storage]
    SA --> STR[Stripe]
    STR -- webhook --> WH[/api/webhooks/stripe/]
    WH --> DB
    SA --> RS[Resend]
    RS -- webhook --> WR[/api/webhooks/resend/]
    CR[Zadania cykliczne] --> SA
```

- Każda akcja serwerowa sprawdza uprawnienia roli przed dostępem do danych.
- Księga transakcji jest jedynym źródłem danych o wpływach; zwroty to osobne wpisy, więc raporty za zamknięte dni się nie zmieniają.
- Zdarzenia Stripe są przetwarzane jednokrotnie, a zadania cykliczne zabezpiecza sekret.

## Uruchomienie lokalne

Wymagania: Node.js 22.12+, projekt Supabase z publicznymi bucketami Storage `avatars`, `services`, `portfolio` i `documents`, konto Stripe (tryb testowy).

```bash
git clone https://github.com/Purpel2/barber-booking-app.git
cd barber-booking-app
npm install
cp .env.example .env    # uzupełnij wartości
npm run db:update      # migracje bazy i klient Prisma
npm run dev
```

Aplikacja działa pod `http://localhost:3000`.

<details>
<summary><b>Zmienne środowiskowe</b></summary>

| Zmienna | Opis |
|---|---|
| `DATABASE_URL` | Połączenie z PostgreSQL (Supabase) |
| `NEXT_PUBLIC_SUPABASE_URL` | Adres projektu Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY` | Klucz publiczny Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Klucz serwisowy Supabase (tylko serwer) |
| `STRIPE_SECRET_KEY` | Klucz Stripe |
| `STRIPE_WEBHOOK_SECRET` | Sekret webhooka Stripe |
| `CRON_SECRET` | Sekret zadań cyklicznych |
| `NEXT_PUBLIC_APP_URL` | Publiczny adres aplikacji |
| `NEXT_PUBLIC_SALON_PHONE` | Telefon salonu pokazywany przy awarii (opcjonalnie) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Wysyłka e-maili (opcjonalnie; `EMAIL_FROM` z domeny zweryfikowanej w Resend) |
| `RESEND_WEBHOOK_SECRET` | Webhook statusów e-mail (opcjonalnie) |
| `ABUSE_LEDGER_SECRET` | Sekret rejestru nadużyć, min. 16 znaków (opcjonalnie) |
| `RATE_LIMIT_SALT` | Sól limitów prób logowania (opcjonalnie) |
| `DEMO_ACCOUNTS_PASSWORD` | Hasło kont demo na stronie logowania (opcjonalnie) |

Lokalnie webhooki Stripe przekazuje Stripe CLI:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```
</details>

## Testy

```bash
npm test             # testy jednostkowe (Vitest)
npm run test:e2e     # testy end-to-end (Playwright)
npm run check:ui     # spójność interfejsu (kolory, fonty, kontrolki)
```

Ponad 180 plików testów jednostkowych i 26 zestawów testów end-to-end: rezerwacje i dostępność, płatności i zwroty, prowizje, uprawnienia, RODO, dostępność interfejsu.

## Struktura projektu

```
app/
  (site)/      strona klienta: rezerwacja, profil, Klub VIP, opinie
  admin/       panel administratora
  staff/       stanowisko barbera
  api/         webhooki Stripe i Resend, zadania cykliczne
lib/           logika domenowa: dostępność, finanse, płatności, powiadomienia
prisma/        schemat bazy i migracje
testy/         testy jednostkowe i end-to-end
```
