# FlowGate Backend — Godavari Pushkaralu Smart Parking

Complete backend for the FlowGate Driver Portal featuring Node.js + Express + TypeScript + Prisma (PostgreSQL + PostGIS), a Python FastAPI traffic-aware weighted scoring service, OSRM driving route calculation, atomic PostgreSQL slot reservation, signed QR pass lifecycle & verification, Socket.IO real-time updates, and optional Redis caching.

## Folder Structure

```text
backend/
  src/
    config/         # Environment validation, Prisma client, optional Redis client
    controllers/    # Express request handlers
    middleware/     # Zod validation and structured error handler
    realtime/       # Socket.IO server and event emitter
    routes/         # /api/v1 REST endpoints
    services/       # Driver, Booking (atomic reservation), QR, OSRM Routing, FastAPI client
    types/          # Shared TypeScript domain types
    utils/          # Error classes, vehicle & origin mappers
    validators/     # Zod request schemas
    app.ts          # Express application factory
    server.ts       # HTTP + Socket.IO server entrypoint
  prisma/
    migrations/     # SQL migrations including PostGIS + partial unique active-slot index
    schema.prisma   # Relational schema
    seed.ts         # 5 ghats, 12 lots, 340+ seeded slots with Rajahmundry/Kovvur coords
  allocation-service/
    app/            # Python FastAPI weighted scoring microservice
    tests/          # Pytest unit tests
    requirements.txt
    Dockerfile
  tests/            # Vitest integration tests against real PostgreSQL + PostGIS + FastAPI
  .env.example
  Dockerfile
  package.json
  tsconfig.json
```

## REST API Endpoints (`/api/v1`)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/health` | Service & dependency health (PostgreSQL, PostGIS, FastAPI, Redis, OSRM URL) |
| `POST` | `/api/v1/drivers/register` | Validate & persist Driver + Vehicle in PostgreSQL |
| `GET` | `/api/v1/drivers/:id` | Fetch driver profile, vehicles, and recent bookings |
| `POST` | `/api/v1/bookings/allocate` | Rank lots via FastAPI, lock slot atomically, query OSRM, issue signed QR pass |
| `GET` | `/api/v1/bookings/:id` | Get booking details by UUID or `bookingRef` (e.g. `GSP-2026-123456`) |
| `GET` | `/api/v1/bookings/:id/route` | Get or refresh OSRM driving distance, duration, steps, and GeoJSON geometry |
| `GET` | `/api/v1/bookings/:id/qr` | Get QR pass metadata, signed token, PNG data URL, and SVG |
| `POST` | `/api/v1/bookings/:id/cancel` | Atomically cancel a `RESERVED` booking, free slot, and revoke QR pass |
| `POST` | `/api/v1/qr/verify` | Verify signed QR token at gate (`ENTRY` / `EXIT`) with duplicate-scan rejection |
| `GET` | `/api/v1/parking/lots` | List parking lots with live available slot counts |
| `GET` | `/api/v1/parking/ghats` | List Pushkaralu ghat zones and aggregated availability |

## Local Setup (Independent Services)

1. **PostgreSQL + PostGIS** (via Docker):
   ```bash
   docker compose up -d postgres
   ```
2. **Python Allocation Service**:
   ```bash
   cd backend/allocation-service
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn app.main:app --host 0.0.0.0 --port 8001
   ```
3. **Node.js Backend**:
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npx prisma generate
   npx prisma migrate deploy
   npm run prisma:seed
   npm run dev
   ```
4. **Frontend (`client/`)**:
   ```bash
   cd client
   cp .env.example .env
   npm install
   npm run dev
   ```

## Full Docker Compose Stack

From `Pushkaralu_hack_2027/`:
```bash
docker compose up --build
```
Include Redis caching if desired:
```bash
REDIS_URL=redis://redis:6379 docker compose --profile with-redis up --build
```

## Running Tests

- **Python FastAPI allocation tests**:
  ```bash
  cd backend/allocation-service
  .venv/bin/pytest -v
  ```
- **Backend integration & concurrency tests** (requires PostgreSQL + PostGIS running):
  ```bash
  cd backend
  npm test
  ```
