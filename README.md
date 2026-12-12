# FlowGate — Smart Parking & Vehicle Flow Management System

**FlowGate** is a full-stack smart parking allocation, road navigation, and gate-access management platform built for high-density pilgrim mobility during **Godavari Pushkaralu** across Rajahmundry and Kovvur bathing ghats.

It coordinates three role-separated web portals (**Driver**, **Gate Staff**, and **Admin**) backed by an atomic **Node.js / Express / Prisma (PostgreSQL + PostGIS)** core API, a **Python FastAPI** traffic-aware weighted scoring microservice, **OSRM** road routing, **Leaflet** map visualization, and **Socket.IO** real-time updates.

> **3D Visualization Preview:** Explore the interactive Pushkaralu 3D traffic and parking visualization at https://3-d-video-pushkaralu-hack.vercel.app/.

---

## System Architecture

```mermaid
flowchart LR
    Client["React + Vite + Leaflet Client (:5173)"] -->|REST + JWT + Socket.IO| API["Node.js / Express / TypeScript API (:4000)"]
    API -->|Prisma + PostGIS Transactions| DB[("PostgreSQL 16 + PostGIS (:5432)")]
    API -->|POST /allocate/score| Alloc["Python FastAPI Allocation Service (:8001)"]
    API -->|GET /route/v1/driving| OSRM["OSRM Routing Engine (Configurable URL)"]
    API -.->|Optional Cache| Redis[("Redis (:6379)")]
```

### Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend (`client/`)** | React 18, TypeScript, Vite 6, Tailwind CSS, React Router, Leaflet, `qrcode`, `jsQR`, `socket.io-client` |
| **Core Backend (`backend/`)** | Node.js, Express, TypeScript, Prisma ORM, Zod validation, JWT (`jsonwebtoken`), `bcrypt`, `qrcode`, Socket.IO |
| **Database** | PostgreSQL 16 with PostGIS 3.4 spatial extension |
| **Allocation Engine (`backend/allocation-service/`)** | Python 3, FastAPI, Pydantic Settings, Uvicorn, Pytest |
| **Routing & Maps** | OpenStreetMap road network, OSRM (`osrm-routed`), Leaflet client rendering |
| **Caching & Containers** | Optional Redis (`ioredis`), Docker & Docker Compose |

---

## Repository Structure

```text
Pushkaralu_hack_2027/
├── client/                         # React + Vite + TypeScript frontend (Driver, Staff, Admin portals)
│   ├── src/
│   │   ├── components/             # Shared UI & protected AdminLayout
│   │   ├── pages/
│   │   │   ├── driver/             # Registration, allocation, Leaflet OSRM navigation, QR pass, dashboard
│   │   │   ├── staff/              # Gate Operator login & camera/manual QR scanner
│   │   │   └── admin/              # Admin login, live dashboard, staff, parking, and bookings
│   │   ├── services/               # Typed REST API client & token management
│   │   └── store/                  # React context, session recovery, Socket.IO sync
│   ├── .env.example
│   └── package.json
├── backend/                        # Node.js + Express + Prisma backend & Python FastAPI service
│   ├── src/
│   │   ├── config/                 # Zod env validation, Prisma & optional Redis clients
│   │   ├── controllers/            # Route handlers (Driver, Booking, QR, Staff, Admin, Health)
│   │   ├── middleware/             # JWT authentication, RBAC role guards, Zod validation, errors
│   │   ├── realtime/               # Authenticated Socket.IO rooms & event emitters
│   │   ├── routes/                 # /api/v1 REST router
│   │   ├── services/               # Allocation client, OSRM routing, atomic booking, QR, auth, admin
│   │   ├── utils/                  # Origin mapping, vehicle normalization, AppError
│   │   ├── validators/             # Request body/query schemas
│   │   ├── app.ts                  # Express application factory
│   │   └── server.ts               # HTTP + Socket.IO entrypoint
│   ├── prisma/
│   │   ├── migrations/             # SQL migrations (schema, PostGIS, idempotency, staff, email)
│   │   ├── schema.prisma           # PostgreSQL relational & spatial schema
│   │   └── seed.ts                 # Idempotent seed (5 ghats, 12 lots, 340 slots, staff, admin)
│   ├── allocation-service/         # Python FastAPI weighted scoring service
│   │   ├── app/                    # Scoring formulas, Pydantic schemas, FastAPI entrypoint
│   │   ├── tests/                  # Pytest unit suite
│   │   ├── requirements.txt
│   │   └── Dockerfile
│   ├── tests/                      # Vitest integration & concurrency suites
│   ├── .env.example
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml              # Postgres/PostGIS, Redis (profile), allocation-service, backend
└── .gitignore
```

---

## Core Modules

### 1. Driver Portal (`/driver/*`)
- **Demo Authentication**: Mobile sign-in via `DEMO_AUTH_ENABLED=true` (`POST /api/v1/drivers/auth/demo-login`, strictly for demonstration; disabled by default).
- **Registration & Booking Recovery**: Persists driver profiles and vehicles in PostgreSQL, supports paginated booking history, and restores active bookings and QR passes on refresh.
- **Traffic-Aware Parking Allocation**: Coordinates with FastAPI `/allocate/score` using configurable weights (`capacity`, `congestion`, `ghat_distance`, `occupancy`, `accessibility`) and excludes `FULL`, `CLOSED`, or `MAINTENANCE` lots.
- **Atomic Slot Reservation**: Uses PostgreSQL transactions with `FOR UPDATE` / `FOR UPDATE SKIP LOCKED` row-level locking and idempotency keys to guarantee zero double-bookings under concurrency.
- **OSRM Road Routing**: Queries the configured OSRM engine for driving distance, duration, turn-by-turn steps, and GeoJSON geometry; handles OSRM downtime gracefully without fabricating straight-line routes.
- **PII-Free Digital QR Pass**: Issues HMAC-SHA256 JWT tokens (`QR_SIGNING_SECRET`, kept separate from `AUTH_JWT_SECRET`) containing only token ID, booking reference, lot code, and slot code.

### 2. Gate Staff Portal (`/staff/login`, `/staff/dashboard`)
- **Bcrypt Authentication & Role Enforcement**: Gate operators log in with username, staff code, or mobile number + password to receive a `GATE_OPERATOR` JWT bound to their assigned parking lot and gate.
- **Live Assignment Verification**: `POST /api/v1/qr/verify` checks live PostgreSQL operator status and gate/lot assignment on every scan, immediately blocking deactivated or reassigned operators.
- **Camera & Manual QR Scanning**: Supports live browser webcam decoding (`getUserMedia` + `jsQR`) as well as manual token fallback with in-flight request locking.
- **Atomic Entry & Exit**:
  - `ENTRY`: Transitions QR pass to `USED`, booking to `OCCUPIED`, slot to `OCCUPIED`, updates lot counters, and rejects duplicate scans (`409 DUPLICATE_QR_SCAN`).
  - `EXIT`: Completes booking (`COMPLETED`), releases slot back to `AVAILABLE`, updates lot availability, and rejects duplicate exits (`409 INVALID_EXIT_STATE`).

### 3. Admin Portal (`/admin/login`, `/admin/overview`, `/admin/staff`, `/admin/parking-areas`, `/admin/bookings`)
- **Administrator Authentication**: Bcrypt-verified login via username, email, or staff code issuing an `ADMIN` JWT. All `/api/v1/admin/*` routes enforce `authenticateJwt` and `requireRoles('ADMIN')`.
- **Live Operations Dashboard**: Queries real PostgreSQL metrics (total lots, available/occupied slots, active bookings, operational vs. closed/maintenance lots) with Socket.IO `lot:updated` refresh.
- **Staff Management**: Create `GATE_OPERATOR` accounts, assign/reassign gates and parking lots, reset passwords, and activate/deactivate accounts.
- **Parking Lot Management**: Inspect zones and lots with real slot counts and update lot status (`OPERATIONAL`, `CLOSED`, `MAINTENANCE`) while preserving occupancy counters and enforcing allocation exclusions.
- **Booking Monitoring**: Read-only search by booking reference or vehicle registration number and filter by booking status.

### 4. 3D Visualization Companion
- **Live 3D Simulation**: [Godavari Pushkaralu 3D Visualization](https://3-d-video-pushkaralu-hack.vercel.app/) — interactive 3D walkthrough illustrating parking flow and corridor congestion dynamics.

---

## Prerequisites

- **Node.js** v20+ and **npm**
- **Python** 3.10+ (with `venv` / `pip`)
- **Docker** & **Docker Compose** (for PostgreSQL 16 + PostGIS 3.4, and optionally Redis / OSRM)

---

## Environment Configuration

Never commit `.env` files containing real credentials or signing secrets (`.gitignore` excludes `**/.env` and `**/.env.*` while preserving `*.env.example`).

Create local environment files from the templates:

```bash
cp backend/.env.example backend/.env
cp client/.env.example client/.env
```

### Key Backend Variables (`backend/.env.example`)

| Variable | Purpose |
| :--- | :--- |
| `PORT`, `CORS_ORIGIN` | Express HTTP port (default `4000`) and allowed frontend origin(s) |
| `DATABASE_URL` | PostgreSQL + PostGIS connection string |
| `ALLOCATION_SERVICE_URL`, `ALLOCATION_TIMEOUT_MS` | Python FastAPI scoring service URL and timeout |
| `ALLOCATION_WEIGHT_*`, `ALLOCATION_DEMO_TRAFFIC_MODE` | Configurable weighted scoring factors and demo traffic flag |
| `OSRM_BASE_URL`, `OSRM_TIMEOUT_MS` | Self-hosted OSRM routing server base URL and timeout |
| `AUTH_JWT_SECRET`, `QR_SIGNING_SECRET` | Distinct secrets for user auth JWTs vs. QR pass signing |
| `DRIVER_JWT_TTL_HOURS`, `STAFF_JWT_TTL_HOURS`, `ADMIN_JWT_TTL_HOURS`, `QR_PASS_TTL_HOURS` | Token expiration lifetimes |
| `DEMO_AUTH_ENABLED` | Enables demo driver login when `true` (**keep `false` in production**) |
| `SEED_STAFF_DEFAULT_PASSWORD`, `SEED_ADMIN_PASSWORD` | Optional seed overrides for local/staging setup |
| `REDIS_URL`, `REDIS_CACHE_TTL_SEC` | Optional Redis connection for lot caching |

### Key Frontend Variables (`client/.env.example`)

| Variable | Purpose |
| :--- | :--- |
| `VITE_API_BASE_URL` | Backend API base URL (leave empty in Vite dev to use the `/api` proxy, or set to backend origin in production builds) |
| `VITE_SOCKET_URL` | Socket.IO server origin |

---

## Running Locally (Step-by-Step)

> **Note:** `package.json` manifests live inside `backend/` and `client/` (not at the repository root). Run Node commands from within those subdirectories.

### 1. Start PostgreSQL + PostGIS

From the repository root (`Pushkaralu_hack_2027/`):

```bash
docker compose up -d postgres
```

### 2. Start Python FastAPI Allocation Service

```bash
cd backend/allocation-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8001
```

### 3. Setup & Start Node.js Backend

In a new terminal from `Pushkaralu_hack_2027/`:

```bash
cd backend
cp .env.example .env   # Configure secrets & DATABASE_URL before running
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run dev
```

Verify health at `http://localhost:4000/api/v1/health`.

### 4. Start React Frontend

In a new terminal from `Pushkaralu_hack_2027/`:

```bash
cd client
cp .env.example .env
npm install
npm run dev
```

Access the application at `http://localhost:5173`.

### 5. Optional: Full Docker Compose Stack

From `Pushkaralu_hack_2027/`:

```bash
docker compose up --build
```

To enable optional Redis caching:

```bash
REDIS_URL=redis://redis:6379 docker compose --profile with-redis up --build
```

### 6. Optional: Self-Hosted OSRM Routing

If you have an OpenStreetMap `.osm.pbf` extract placed in `backend/osrm-data/` (excluded from Git):

1. Preprocess the map with `osrm-extract -p /opt/car.lua`, `osrm-partition`, and `osrm-customize` using `ghcr.io/project-osrm/osrm-backend`.
2. Run `osrm-routed --algorithm mld` on the `.osrm` dataset.
3. Point `OSRM_BASE_URL` in `backend/.env` to your running OSRM host/port. When OSRM is offline, booking allocation still succeeds with `routeAvailable: false`.

---

## Seeded Development Accounts & Sample Data

Running `npm run prisma:seed` populates:
- **5 Ghat Zones** (`Pushkar Ghat`, `Kotilingala Ghat`, `Saraswati Ghat`, `Gowthami Ghat`, `Markandeya Ghat`)
- **12 Parking Lots** (`P1`–`P12`) and **340+ Parking Slots**
- **12 Gate Operators** (`gate_p1`–`gate_p12`, Staff IDs `GSP-STF-P1`–`GSP-STF-P12`, assigned respectively to `P1`–`P12`)
- **1 Admin Account** (`admin_flowgate` / `admin@flowgate.gov.in`, Staff ID `GSP-ADM-01`)

> For development convenience, seeded staff/admin accounts use `SEED_STAFF_DEFAULT_PASSWORD` / `SEED_ADMIN_PASSWORD` when set (check `backend/prisma/seed.ts` for the local fallback password). Always set strong environment overrides outside local development.

---

## REST API Reference (`/api/v1`)

### Health & Public Data

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Backend, PostgreSQL/PostGIS, FastAPI, Redis & OSRM URL status |
| `GET` | `/api/v1/parking/ghats` | Public | List Pushkaralu ghat zones with live availability |
| `GET` | `/api/v1/parking/lots` | Public | List parking lots with live slot counts & traffic metadata |

### Driver Portal

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/drivers/auth/demo-login` | Public (`DEMO_AUTH_ENABLED=true`) | Issue demo `DRIVER` JWT for mobile number |
| `POST` | `/api/v1/drivers/register` | `DRIVER` | Register/update driver & vehicle |
| `GET` | `/api/v1/drivers/me` | `DRIVER` | Fetch authenticated driver's profile & vehicles |
| `GET` | `/api/v1/drivers/bookings` | `DRIVER` | Paginated booking history for authenticated driver |
| `GET` | `/api/v1/drivers/:id` | `DRIVER` (owner) | Driver profile lookup |
| `POST` | `/api/v1/bookings/allocate` | `DRIVER` | Score lots via FastAPI, lock slot atomically, query OSRM, issue QR |
| `GET` | `/api/v1/bookings/:id` | `DRIVER` (owner) | Booking details by UUID or `bookingRef` |
| `GET` | `/api/v1/bookings/:id/route` | `DRIVER` (owner) | Get or refresh OSRM driving route |
| `GET` | `/api/v1/bookings/:id/qr` | `DRIVER` (owner) | Retrieve QR pass metadata, signed token & rendered QR assets |
| `POST` | `/api/v1/bookings/:id/cancel` | `DRIVER` (owner) | Atomically cancel `RESERVED` booking, free slot & revoke QR |

### Gate Staff & QR Verification

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/staff/auth/login` | Public (`GATE_OPERATOR` check) | Authenticate gate operator via username/staff code/mobile + password |
| `GET` | `/api/v1/staff/me` | `GATE_OPERATOR` | Fetch authenticated operator profile & lot/gate assignment |
| `POST` | `/api/v1/qr/verify` | `GATE_OPERATOR` | Atomically verify QR for `ENTRY` or `EXIT` with gate/lot checks |

### Admin Operations

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/admin/auth/login` | Public (`ADMIN` check) | Authenticate administrator via username/email/code + password |
| `GET` | `/api/v1/admin/me` | `ADMIN` | Fetch verified admin profile |
| `GET` | `/api/v1/admin/dashboard` | `ADMIN` | Live PostgreSQL lot, slot & active booking KPIs |
| `GET` | `/api/v1/admin/staff` | `ADMIN` | List gate operator accounts |
| `POST` | `/api/v1/admin/staff` | `ADMIN` | Create bcrypt-hashed gate operator assigned to a lot/gate |
| `PATCH` | `/api/v1/admin/staff/:id` | `ADMIN` | Update operator assignment or active status |
| `POST` | `/api/v1/admin/staff/:id/reset-password` | `ADMIN` | Reset a gate operator's password |
| `GET` | `/api/v1/admin/parking` | `ADMIN` | List parking zones & lots with live slot breakdown |
| `PATCH` | `/api/v1/admin/parking/lots/:id/status` | `ADMIN` | Update lot status (`OPERATIONAL`, `CLOSED`, `MAINTENANCE`) |
| `GET` | `/api/v1/admin/bookings` | `ADMIN` | Search & paginate bookings by reference, plate, or status |

### Python Allocation Service (`:8001`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Service status, traffic mode, and active scoring weights |
| `POST` | `/allocate/score` | Validate capacities, exclude ineligible lots, and return ranked candidates |

---

## Testing & Verification

### 1. Python Allocation Service Tests (Pytest)

```bash
cd backend/allocation-service
.venv/bin/pytest -v
```

### 2. Backend Integration & Security Suite (Vitest)

> **Important:** Backend tests reset and reseed the target database configured in `DATABASE_URL`. Point `DATABASE_URL` to a dedicated test database (e.g. `flowgate_test`) before running `npm test`.

```bash
cd backend
DATABASE_URL="postgresql://<user>:<password>@localhost:5432/flowgate_test?schema=public" npx prisma migrate deploy
DATABASE_URL="postgresql://<user>:<password>@localhost:5432/flowgate_test?schema=public" npm test
```

Test suites under `backend/tests/`:
- `driverPortal.test.ts` — Registration, FastAPI allocation, OSRM routing/fallback, concurrency, ghats, history & QR recovery
- `driverAuthSecurity.test.ts` — Demo auth toggle, JWT validation, ownership isolation, Socket.IO room authorization
- `allocationIntegration.test.ts` — Capacity reconciliation, timeout/error handling, HTTP 422/503/504/409 behavior
- `qrGateEntry.test.ts` — Cryptographic verification, expiry/revocation, gate assignment, concurrency & idempotency
- `staffModule.test.ts` — Operator login, role isolation, cross-gate denial, entry/exit lifecycle & duplicate rejection
- `adminModule.test.ts` — Admin login, RBAC enforcement, staff lifecycle, lot close/reopen & exclusion, booking search

### 3. TypeScript & Production Builds

```bash
# Backend
cd backend && npm run build

# Frontend
cd client && npm run build
```

---

## Security & Deployment Checklist

- Replace `AUTH_JWT_SECRET` and `QR_SIGNING_SECRET` with distinct, high-entropy 32+ character secrets.
- Keep `DEMO_AUTH_ENABLED=false` outside hackathon/local demonstrations.
- Override `SEED_STAFF_DEFAULT_PASSWORD` and `SEED_ADMIN_PASSWORD` or provision accounts directly in PostgreSQL.
- Deploy a self-hosted OSRM instance and point `OSRM_BASE_URL` to it rather than relying on public demo servers.
- Restrict `CORS_ORIGIN` to trusted frontend origins in production.
