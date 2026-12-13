# Amin-Lab -Pro🔬 🧪

A complete management system for a school science laboratory: inventory,
multi-item borrowing, timetable, quality checks (QC), and daily/weekly reports
with print-ready documents.

**العربية:** [README.ar.md](README.ar.md)

> **Status:** v1.5.5 — runs locally on Node.js 22+ (tested on Node 26) with an
> embedded SQLite database (`node:sqlite`) and no native dependencies.

---

## ✨ Features

| Area | What it does |
|------|--------------|
| **Inventory** | Equipment / glassware / chemicals, available quantity, minimum level, expiry date, search and filters, and a **recycle bin** to restore or permanently delete any removed item |
| **Borrowing** | One transaction that combines equipment and chemicals (quantity, condition: usable/consumed, notes), teacher name, class and section, automatic stock deduction, full/partial return, damaged and lost tracking, and a **printable borrowing receipt** |
| **Timetable** | Interactive weekly grid (08:00–18:00) with automatic **room-clash detection** |
| **Quality checks** | Record check results (good/low/damaged/expired) and sync quantities back to the inventory |
| **Reports and statistics** | Daily, weekly, per-teacher, equipment, chemicals and overdue reports with automatic indicators, date-range selection, **Excel/CSV** export and **PDF** printing |
| **Accounts** | Lab manager (full access) and teacher (own data only) |
| **PWA** | Installable on desktop or phone with a service worker |

---

## 🧭 Sections and toolbar

The sidebar contains: **Home · Experiments · Teacher timetable · Borrowing ·
Chemicals · Glassware · Equipment · Reports and statistics · Settings**.

Every section shares one toolbar:

| Button | Action |
|---|---|
| ⬆️ Import | Import rows from a CSV file with a per-row result report |
| 🖨️ Print | Print the current page or save it as PDF |
| ➕ Add | Add a new record (item, borrowing, lesson, check, user…) |
| ✏️ Edit | Edit the selected table row (or click a lesson in the timetable) |

CSV columns: inventory `code,name,category,quantity,unit,min_quantity,location,expiry_date` ·
checks `code,status,quantity_found,check_date,notes` · timetable `day,start,end,class,subject,room` ·
borrowing `date,start,end,class,subject,code,quantity,condition,notes` · users `username,full_name,password,role`.

## 🚀 Quick start

```bash
# 1) Requirements: Node.js 22.18+ (includes node:sqlite)
node -v

# 2) Install dependencies (the only one is express)
npm install

# 3) Build (required: npm start runs server/dist)
npm run build

# 4) Run
npm start
# → http://localhost:3000

# Development (no build needed):
# npm run dev
```

**First accounts** (created on the first run against an empty database):

| User | Role | Password |
|------|------|----------|
| `admin` | Lab manager | from `ADMIN_PASSWORD`, or a strong generated one |
| `teacher` | Teacher | from `TEACHER_PASSWORD`, or a strong generated one |

If neither password is set, the server generates two strong passwords and writes
them to `data/first-run-credentials.txt` with `600` permissions (they are never
printed to the log). To change a password later without typing it in a terminal:
`npm run set-password -- admin` (the result goes to `data/credentials.txt`).

> ⚠️ There are no well-known default passwords. Read `docs/SECURITY.md` and
> `docs/DEPLOYMENT.md` before exposing the server to the internet.

**Secret protection before commit (`pre-commit`) — automatic after `npm install`:**

`npm install` runs `prepare` → `scripts/setup-hooks.mjs`, which sets
`core.hooksPath` for you. To enable or check it manually:

```bash
# Enable: makes Git use the repository hooks instead of .git/hooks
git config core.hooksPath .githooks

# Verify (must print: .githooks)
git config --get core.hooksPath
```

The hook rejects a commit that contains `keys/`, `.env` or any
`.env.local|production|staging|…`, `.npmrc`, `.git-credentials`,
`keystore.properties`, `credentials.txt`, `*.pfx`/`*.p12`/`*.jks`/`*.p8`/`*.key`/
`*.pem`/`*.kdbx`/`*.ovpn`, or `id_rsa`. **Public** keys (`*-public.key`) and
template files (`.env.example`) are allowed.

> `core.hooksPath` is local configuration and is not pushed with the branch, which
> is why `npm install` enables it in every clone (and never fails when Git is
> absent). Quick check: `git add installer/.env.production`, then `git commit` —
> it must exit with code 1 and the “commit rejected” message; then run
> `git restore --staged installer/.env.production`.

---

## 📁 Project layout

```
amin-lab-genie/
├─ server/src/
│  ├─ index.ts              entry point (seed + listen + daily backup)
│  ├─ app.ts                Express app and route wiring
│  ├─ db.ts                 SQLite connection, schema and query helpers
│  ├─ config.ts             settings (PORT, DB_PATH, APP_SECRET…)
│  ├─ seed.ts               initial data
│  ├─ models/               User, Inventory, BorrowingSession, BorrowingItem,
│  │                        Schedule, LabRoom, QCCheck, associations
│  ├─ controllers/          auth, inventory, borrowing, schedule, qc, report
│  ├─ routes/               auth, inventory, borrowing, schedule, qc, reports
│  ├─ middleware/           auth.ts (JWT/HMAC), validation.ts
│  └─ utils/                security.ts, logger.ts, backup.ts
├─ client/src/              PWA front end (HTML/CSS/JS, no framework)
│  ├─ index.html            sign-in
│  ├─ dashboard.html        dashboard
│  ├─ inventory/ borrowing/ schedule/ qc/ reports/
│  ├─ assets/icons/         192/512 icons + favicon
│  ├─ manifest.json  sw.js  PWA
│  └─ style.css  app.js     shared styling and logic
├─ installer/               Inno Setup + Windows scripts
├─ packaging/winget/        winget manifests and submission notes
├─ docs/                    API, deployment, security, changelog
├─ tests/                   unit/ + integration/ (node:test)
├─ scripts/                 make-icons.mjs, create-package.mjs, stage-runtime.mjs
└─ release/                 ready-to-download ZIP packages
```

---

## 🧰 Commands

| Command | Purpose |
|---------|---------|
| `npm start` | Run the server directly from TypeScript (Node 22.18+ type stripping) |
| `npm run dev` | Run with automatic reload |
| `npm run build` | Compile TypeScript to `server/dist` |
| `npm run serve:dist` | Run the compiled JavaScript build |
| `npm run typecheck` | Type-check without emitting files |
| `npm test` | Unit + integration tests — also run before every installer build |
| `npm run icons` | Regenerate the PWA icons |
| `npm run package` | Build a distribution ZIP in `release/` |
| `npm run backup` | Back up the database |

---

## 🔳 QR codes and labels

- **A QR code per item**: the «🔳 QR» button on each inventory row shows the
  card, with PNG download or label printing.
- **A4 label sheets**: [labels.html](client/src/labels.html) prints **10, 21 or 40
  labels per page** on A4 (QR + code + name + institution), with category filters
  and search.
- **QR scanning**: the «🔳 مسح QR» button in the top bar accepts a camera, a USB
  scanner, an image or a typed inventory code, then opens the item card for
  editing or for recording a movement. When codes are similar, the scanner lists
  every match so you can pick one.
- **Licence**: the red “trial version” note on labels disappears once the licence
  is activated in **Settings → Licence**.

The system runs a **30-day free trial** from the first launch. Afterwards the
working screens (inventory, borrowing, timetable, checks, experiments, reports)
are replaced by a lock screen, while Settings stays available so the manager can
enter a valid key; data is never touched.

```bash
npm run license   # prints a permanent key derived from APP_SECRET
```

> **Required:** set `APP_SECRET` before distributing (the permanent key is derived
> from it and sessions are signed with it). Without it, derived keys are rejected
> entirely, and only keys generated from **Settings → Licence** stay valid.
> See [.env.example](.env.example).

## 🏫 Branding and signatures

From **Settings → General**:

- **Institution name** in Arabic and French.
- **Institution logo**: any image (PNG/JPG/SVG), downscaled to at most 512 px before saving.
- **Show the logo in printouts**: clear the checkbox to hide it from printed documents only.
- **The three signatures**: lab supervisor, education counsellor, head of institution
  (Arabic and French name for each) plus a circular institution stamp.

The logo appears on the sign-in page, the sidebar, the home page and in the
**header of every printed document**, with the three signatures at the bottom
(borrowing receipt, reports, inventory, borrowing, timetable, experiments).

## 🖼️ Logo

Drop the school/lab logo at:

```
client/src/assets/icons/logo.png
```

- A square image (1024×1024 or 512×512) with a transparent or dark background works best.
- When the file is missing, the fallback “AL” wordmark is used without any error.
- To refresh the PWA icons with the same logo, replace `icon-192.png` and
  `icon-512.png` with two resized copies and run `npm run package`.

## ⚙️ Environment variables

| Variable | Default | Description |
|---------|---------|-------------|
| `PORT` | `3000` | Server port |
| `HOST` | `0.0.0.0` | Listen address |
| `DATABASE_URL` | (empty) | Set to `postgresql://user:pass@host:5432/db` to run on PostgreSQL instead of SQLite. The schema is applied at startup. Local backups are disabled in this mode. |
| `DB_PATH` | `data/amin-lab-genie.sqlite` | SQLite database file (used when `DATABASE_URL` is empty) |
| `DATA_DIR` | `data` | Data and backup directory |
| `CLIENT_DIR` | `client/src` | Front-end directory |
| `APP_SECRET` | (development value) | Session signing and licence derivation key — **required in production** |
| `SESSION_TTL` | `28800` | Session lifetime in seconds (8 hours) |
| `BACKUP_RETENTION` | `14` | Number of backups kept |
| `TRIAL_DAYS` | `30` | Trial length in days |
| `ADMIN_PASSWORD` | (generated) | Manager password on the first run only |
| `TEACHER_PASSWORD` | (generated) | Teacher password on the first run only |

Copy [.env.example](.env.example) to `.env` and set the values before distribution.

### PostgreSQL

With `DATABASE_URL` set, the server applies `schema.postgres.sql` once and records it in `schema_migrations`, then applies every file in `server/src/migrations/` once. Backups use `pg_dump`; restore with:

```bash
npm run db:restore:pg -- path/to/amin-lab-genie-*.sql --yes
```

Check the runtime against a temporary PGlite database with `npm run check:pg-runtime`, or against your own server by exporting `DATABASE_URL` first.

---

## 📦 Windows distribution and installation

1. **ZIP package:** `npm run package` → `release/Amin-Lab-Genie-v1.5.5.zip` (+ `.sha256` file).
2. **Unzip**, then `npm install && npm start` (or `installer\check-environment.cmd` to verify the machine).
3. **Build the Windows installer:** `installer\build-setup.cmd` (needs
   [Inno Setup 6](https://jrsoftware.org/isdl.php) and Node.js 22+) →
   `installer\output\Amin-Lab-Genie-Setup-1.5.5.exe`.
4. Windows alternative: `.\create-complete-package.ps1 -IncludeTests`.

**Version and signing:** `build-setup.cmd` reads the version from `package.json`
and passes it to ISCC as `/DMyAppVersion=…` (it is not duplicated in the `.iss`,
and compiling either script without `/D` fails with an explicit message). To sign
the installers, put the certificate at `keys\code-signing.pfx` and set
`AMIN_SIGN_PASSWORD` (or `AMIN_SIGN_PASSWORD_FILE` pointing at a file whose first
line is the password); the path can be changed with `AMIN_SIGN_PFX` and the tool
with `AMIN_SIGNTOOL`. The script signs only the current version's two installers,
then verifies them with `signtool verify /pa`. Without a certificate the signing
step is skipped with a message, while `AMIN_REQUIRE_SIGN=1` fails the build
instead of skipping (and a wrong `AMIN_SIGN_PFX` path always fails).

**CI:** `.github/workflows/windows-build.yml` type-checks, tests, builds both
installers, runs `verify-install.cmd` and uploads them on every push to `main`
and every pull request; on a `v*` tag it creates the release as a draft, attaches
both `.exe` files, then publishes it. If the secrets `WINDOWS_CERT_PFX_BASE64`
and `AMIN_SIGN_PASSWORD` exist, the build decodes the certificate and requires
signing. `.github/workflows/nightly.yml` re-stages the bundled Node.js runtime
every night to catch a broken download early.

**winget:** manifests live in [packaging/winget](packaging/winget). Install from a
checkout with
`winget install --manifest packaging\winget\AminLab.AminLabGenie.singleton.yaml`
(validated locally with `winget validate`), or wait for the versioned manifests
under `packaging/winget/manifests/a/...` to be accepted into
`microsoft/winget-pkgs`. The submission steps are in
[packaging/winget/README.md](packaging/winget/README.md).

**Update notification:** after sign-in the UI compares its version with the
latest published GitHub release **once per browser session** (stored in
`sessionStorage`) and shows a dismissible banner when a newer version exists. It
is silent when offline or when GitHub is unreachable, and sends no telemetry.

> `.cmd`, `.iss` and `.ps1` scripts are Windows-only. On Linux/macOS build the
> ZIP package with `npm run package` instead.

---

## 🧪 Verification

```bash
npm run typecheck   # 0 errors
npm test            # unit + integration
npm run build       # server/dist
```

The tests cover password and token hashing, request validation, authentication,
inventory, full and partial borrowing (including rejection of over-quantity
returns), stock synchronisation, QC, timetable clashes, and reports/CSV.

---

## 📚 Documentation

- [docs/API.md](docs/API.md) — full REST API
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — deployment, installation, updates
- [docs/SETUP-GUIDE.md](docs/SETUP-GUIDE.md) — end-user guide: Windows install, Android APK, web login and a new request
- [docs/SECURITY.md](docs/SECURITY.md) — security, permissions, backups
- [docs/CHANGELOG.md](docs/CHANGELOG.md) — release history
- [LICENSE.txt](LICENSE.txt) — licence agreement

---

## ⚠️ Known limits

- The system targets a single PC or a local network; there is no multi-school
  tenancy and no cloud sync.
- HTTPS is not included: put the server behind a reverse proxy (Nginx/IIS) when
  serving it over a network.
- The icons are generated programmatically (a simple lab flask); you can replace
  them under `client/src/assets/icons/`.
