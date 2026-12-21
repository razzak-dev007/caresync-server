# CareSync Server — Telehealth & Specialist Care Booking API

Backend REST API for **CareSync**, built with **Express.js**, **Node.js**, **MongoDB (Mongoose)**, **JWT RBAC**, **SSLCommerz Sandbox**, and **Google Gemini AI SDK**.

## Live Links & Repositories

- **Client Live Site:** https://caresync-health.vercel.app
- **Client Repository:** https://github.com/razzak-dev007/caresync-client
- **Server Repository:** https://github.com/razzak-dev007/caresync-server

## Test Credentials (After Seeding)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@caresync.com` | `Admin@1234` |
| **Doctor / Operator** | `farhana.rahman@caresync.com` | `Doctor@1234` |
| **Patient / User** | `patient@caresync.com` | `Patient@1234` |

## Key Features & Mandatory Technical Challenges

1. **Challenge 1 — MongoDB Aggregation Pipeline (`GET /api/analytics/operator`)**
   - Uses `$match`, `$group`, and `$project` to calculate total revenue, monthly appointment volume, mode split, and average patient ratings per doctor.
2. **Challenge 2 — Slot Collision & Double-Booking Prevention**
   - Rejects overlapping slot creation (`POST /api/slots`) with `409 Conflict`.
   - Verifies requested `(doctorId, date, startTime)` has no existing `Confirmed` / `In-Progress` / `Completed` appointment before booking and enforces a MongoDB partial unique index (`unique_confirmed_doctor_slot`).
3. **Challenge 3 — Role-Based Token Middleware (JWT)**
   - Protects `/api/appointments`, `/api/slots`, `/api/analytics/*`, `/api/profile/*`, and `/api/admin/*` with `401 Unauthorized` (missing/invalid token) and `403 Forbidden` (insufficient role).
4. **Challenge 4 — Compound Query, Pagination & Filtering (`GET /api/doctors`)**
   - Supports multi-field filtering (`search`, `department`, `location`, `minFee`, `maxFee`, `mode`, `verified`, `featured`), sorting (`rating_desc`, `fee_asc`, `fee_desc`, `experience_desc`, `newest`), and server-side `.skip()` / `.limit()` pagination.
5. **Payment Gateway (SSLCommerz Sandbox)**
   - Full `/init`, `/success`, `/fail`, `/cancel`, and `/ipn` workflow saving transaction records in MongoDB. Includes a seamless CareSync Sandbox Payment Simulator when live sandbox keys aren't set.
6. **AI Health Assistant (`POST /api/ai/triage`)**
   - Uses Google Gemini (`@google/genai`) with real CareSync MongoDB departments and verified doctors injected into the context, plus a deterministic clinical triage fallback and medical safety disclaimer.

## Local Setup

```bash
npm install
cp .env.example .env
# Add MONGODB_URI, JWT_SECRET, and optional SSLCommerz / Gemini / Google OAuth keys
npm run seed
npm run dev
```

## Run Verification Smoke Tests

```bash
npm test
```
