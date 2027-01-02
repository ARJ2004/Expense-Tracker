# Altus — an expense tracker that fills itself in

Altus is an Android-first personal finance app for India. Instead of asking you to type in every
UPI payment, it reads the bank SMS already on your phone and the statements your bank emails you,
turns them into one clean ledger, and tells you where the month went.

> **Status:** Sprints 1–8 of the original 13-sprint plan are done, and budgets, goals, rewards,
> notifications and groups (with shareable join links) have been built on top. Statements, SMS
> capture, the ledger and the dashboard all work end to end on Android. See the
> [sprint plan](https://claude.ai/artifact/GjFaMTV2YU3QTDN75ao8Nn).

## What it does

- **Bank SMS capture.** Reads debit and credit alerts from HDFC, ICICI, SBI and Axis. SMS are
  parsed on the phone and only the parsed fields (amount, date, payee, last 4 digits) reach the
  server, never the message text. OTPs, offers and reminders are ignored.
- **Statement import.** CSV, XLSX and PDF statements, including password-protected PDFs. Each bank
  has its own adapter, and a generic adapter handles everything else by reading the column headers.
- **One ledger, no duplicates.** The same payment from an SMS, a statement and a manual entry
  becomes one transaction. Every source goes through the same `ingest()` pipeline and its dedup rules.
- **Categories that learn.** Payees are categorized automatically, and your corrections are remembered.
- **Home dashboard.** What you spent this month, your income, what's left, and where it went.
- **Manual entry.** A quick Add sheet with a number pad for cash and anything the bank doesn't tell you about.
- **Budgets and a daily allowance.** Monthly budgets per category with pace and a projected month
  end, plus what you can spend today once fixed costs and goals are held back.
- **Savings goals.** Set a target and a date, put money aside, and see how far along you are.
- **Streaks and badges.** A streak for days spent within the allowance, and badges for milestones
  like a first goal, a no-spend day or a month on budget.
- **Notifications.** Push and an in-app inbox, with each type switchable in Settings.
- **Groups and shared expenses.** Split costs with friends or flatmates (equal or exact amounts),
  record who paid whom back, and see who owes whom. Share a join link so others can claim their
  name and see the same balances.
- **Your data stays yours.** Search, filters, CSV export, and full account deletion from Settings.

## Supported banks

| Bank  | SMS alerts | Statements      |
|-------|:----------:|-----------------|
| HDFC  | ✓          | CSV, XLSX, PDF  |
| ICICI | ✓          | CSV, XLSX, PDF  |
| SBI   | ✓          | CSV, XLSX, PDF  |
| Axis  | ✓          | CSV, XLSX, PDF  |
| Others| —          | Generic adapter |

Adding a bank means adding one file: a `SmsTemplate` in `packages/parsers/src/sms/templates/` or a
`StatementAdapter` in `packages/parsers/src/statement/adapters/`, registered in that folder's list.

## How it works

```
 Phone                                         API (NestJS)                     PostgreSQL
 ─────                                         ────────────                     ──────────
 Bank SMS ──► parse on device ──┐
                                ├──► /v1/ingest/batch ──┐
 Manual entry ──────────────────┘                       ├──► ingest() ──► dedup ──► transactions
 Statement upload ──────────────────► /v1/imports ──────┘     (one pipeline,        (integer paise,
                                      (pg-boss job:            every source)          per user)
                                       CSV / XLSX / PDF)
```

Money is integer paise everywhere, from the parser to the database to the screen. Dates are IST.
Every query is scoped to the signed-in user, and someone else's record returns 404.

## Tech stack

| Layer    | Stack |
|----------|-------|
| Mobile   | React Native 0.88 (bare, Android), TypeScript, TanStack Query, Zustand, MMKV, Kotlin native module for SMS |
| API      | Node.js 22, NestJS 11, Prisma 6, PostgreSQL 16, pg-boss for background jobs, OpenAPI at `/v1/docs` |
| Parsing  | pdf.js for PDFs, ExcelJS for XLSX, Papa Parse for CSV |
| Ops      | Firebase Cloud Messaging for push, Sentry crash reporting, encrypted nightly `pg_dump` backups to S3 (`infra/backup`) |

## Repository layout

```
apps/api/              NestJS + Prisma API (port 4000), one module per feature
apps/mobile/           React Native app, one folder per feature under src/features/
apps/web/              Marketing website (Astro, static), served from S3 through CloudFront
packages/brand/        colour, radius and spacing tokens shared by the app and the website
packages/domain/       money (paise), IST dates, enums, NormalizedTxn — no framework code
packages/parsers/      SMS templates, bank email reader and statement adapters, shared by the app and the API
packages/api-client/   typed client generated from the API's OpenAPI spec
packages/config/       shared TypeScript and ESLint config
infra/backup/          database backup script and S3 lifecycle rule
infra/web/             CloudFormation for S3 + CloudFront, and the APK publish script
infra/nginx/           the Nginx origin block CloudFront talks to on EC2
```

## Design

The product is specified in three living documents:

- [Design doc](https://claude.ai/artifact/UfhGYx6qecHe5yknGpmQJn): architecture, data model, API and the ingest pipeline
- [Sprint plan](https://claude.ai/artifact/GjFaMTV2YU3QTDN75ao8Nn): S1–S13 backlogs and definition of done
- [Screens and theme](https://claude.ai/artifact/KM1W7448yJpGQNzt3RXZ1F): the locked Altus Light and Altus Dark screens

## Getting started

You need Node.js 22.13+, PostgreSQL 16, and Android Studio with an emulator or a phone.

```bash
corepack enable                          # provides pnpm 9
pnpm install
pnpm --filter "./packages/*" run build
cp apps/api/.env.example apps/api/.env   # then set DATABASE_URL and JWT_ACCESS_SECRET
pnpm --filter @et/api run prisma:deploy
pnpm --filter @et/api run seed:demo      # optional: a month of demo transactions
```

In development the API accepts `dev:<email>` as a sign-in token (`DEV_AUTH_ENABLED=true`), so the
app's **Continue as dev** button works before the Google OAuth clients exist.

End-to-end tests use their own database from `apps/api/.env.test`, never the dev database:

```bash
createdb expense_tracker_test
printf 'NODE_ENV=test\nDATABASE_URL=postgresql://localhost:5432/expense_tracker_test\n' > apps/api/.env.test
```

## Everyday commands

```bash
pnpm --filter @et/api run dev            # API on http://localhost:4000/v1 (docs at /v1/docs)
pnpm --filter @et/mobile run start       # Metro bundler
pnpm --filter @et/mobile run android     # build and install on the emulator or phone
pnpm run lint && pnpm run typecheck && pnpm run test
pnpm --filter @et/api run test:e2e
pnpm run api-client:generate             # after changing any API route or DTO
```

The Android emulator reaches the API on your computer at `http://10.0.2.2:4000`. A phone on USB
can use `adb reverse tcp:4000 tcp:4000`.

Signing a release build and keeping Google sign-in working on Play:
[docs/release-signing.md](docs/release-signing.md).

## Testing the SMS parser on real messages

Real SMS never go into git. To turn your own inbox into anonymized test cases:

```bash
adb shell content query --uri content://sms/inbox --projection address:body:date \
  > packages/parsers/fixtures/sms/raw/inbox.txt
pnpm --filter @et/parsers sms:anonymize packages/parsers/fixtures/sms/raw/inbox.txt
```

`raw/` is gitignored. The script replaces account digits, reference numbers, names, UPI IDs, phone
numbers and balances, then appends drafts to `fixtures/sms/real.json`. Read each draft and set
`reviewed: true` before it counts as a test. A privacy test fails the build if a committed SMS
still contains a personal phone number, an email or a full account number.

## Bank emails (in progress)

Banks may stop sending SMS for payments of ₹500 or less from January 2027, and email an alert
for every payment instead. `packages/parsers/src/email` reads those alerts on the phone, and the API
accepts them as the `email` source, so a payment seen by SMS, email and statement is still one
transaction.

**On the phone** (`apps/mobile/src/features/email`, debug builds and builds made with `-PaltusSms`): Data sources →
Connect Gmail asks Google for read only access to one mailbox, which can be a different account than
the Altus sign-in. The phone asks the Gmail API for mail from banks' domains only, the last 90 days
the first time, reads it on the phone and sends the parsed fields. It looks again when:

- Gmail shows a notification from a bank (`MailNotificationListener`, the doorbell that
  `SmsReceivedReceiver` is for SMS). Needs notification access, which the person allows in Android
  settings. Only the sender line is looked at; the payment is always read from the mail itself.
- any notification arrives and the last wake-up was over 3 hours ago, because Gmail shows none for
  mail it files under Updates
- the app is opened, or **Check email now** is pressed

**Google Cloud setup, once,** in the project that holds the Altus sign-in clients:

1. Turn on the **Gmail API**.
2. Google Auth Platform → **Data access**: add the scope `https://www.googleapis.com/auth/gmail.readonly`.
3. Google Auth Platform → **Audience**: look at the publishing status, and leave it as it is.
   - **Testing**: add each Gmail address as a test user. Google ends the access after 7 days, and
     Altus asks to connect again.
   - **In production**: nothing to add. Google shows an "unverified app" warning when someone connects
     Gmail.

It has to be the sign-in project: Google allows a package name and SHA-1 in one project only. Until
Google has reviewed the app, 100 people in total can give Gmail access, and that count can't be reset.
Signing in to Altus asks for no mail access, so neither the count nor the warning applies to it. Play
builds leave email capture out until that review.

Deploy the API from this version (with its migration) before trying the app: an older one doesn't
know the `email` source, and the app then says the server needs an update. A debug build adds how many
payments it found, so Gmail and the reader can be tried before the deploy.

**How a mail is read:**

- **Who is believed** (`sender.ts`): only a bank's own domain, old or `.bank.in`, and only when Gmail
  confirmed that the domain sent the mail (DMARC, or the bank's own DKIM signature where a domain
  publishes no DMARC policy).
- **What is read** (`read.ts`): one reader by wording for all banks, because a bank keeps several
  wordings in use at once, and each comes as a sentence or as a small form.
- **What is refused**: one-time passwords, declined and upcoming payments, a card bill being paid (the
  bank account's own debit is the spend), "your transfer reached the beneficiary" (the debit has its
  own mail), loan ledgers, limit changes, and card spends in a foreign currency, whose rupee cost the
  mail doesn't give. When in doubt it reads nothing: the statement fills a gap, but a wrong row looks
  like a real expense.

`fixtures/email/wordings.json` holds the alert wordings by bank; `messages.json` holds whole mails,
including forged ones. To add a wording, add it there with invented names and numbers. To add a bank,
add its domain to `BANK_EMAIL_DOMAINS`. The wordings come from open-source readers of Indian bank
mail, not from a bank (Federal Bank, SVC Bank and SBI's UPI debit had none, so theirs follow the
bank's SMS), and have not been tried on a mailbox of ours yet.

## Ground rules

- Every transaction write goes through `IngestService.ingest()`. Nothing else writes to `transactions`.
- Bank differences live in adapters and templates, never in `if (bank === …)` branches.
- Amounts are integer paise. No floats, anywhere.
- Secrets, raw SMS and real statements are never committed.

## Website

The marketing site lives in `apps/web`: static Astro pages built from the approved design, with
the app's own fonts and colour tokens. `pnpm --filter @et/web run dev` serves it locally. It is
published to S3 behind CloudFront, which also gives the API and invite links an HTTPS address
before there is a domain. Setup, deploys, rollbacks and the APK release steps are in
[docs/deploy-web.md](docs/deploy-web.md).
