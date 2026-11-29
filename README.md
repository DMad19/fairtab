# FairTab — Fair Party Bill Splitter

**Hackathon:** Toggle Wars: The Flagsmith Experimentation Hackathon (WeMakeDevs)  
**Track:** Track 01 — **Test Something Real**  
**Infrastructure:** Self-Hosted Flagsmith via Docker (`http://localhost:8000`)

---

## 1. The Hypothesis

Group dinner and party bills get awkward when only some people ordered alcohol. Users either settle for an unfair equal split or abandon splitting altogether.

> **Hypothesis:** Defaulting FairTab's UI to **Fair Split** (`fair_first`, automatically separating Food & Tax from Alcohol) will yield a higher **"Copy Split for WhatsApp"** (`split_copied`) conversion rate than defaulting to **Equal Split** (`equal_first`).

### Metrics Tracked in Flagsmith Experimentation
| Metric | Event Name | Trigger |
| :--- | :--- | :--- |
| **Exposure** | `$flag_exposure` | Automatically recorded via `getExperimentFlag('default_split_mode')` |
| **Primary Conversion** | `split_copied` | User clicks **"Copy Split for WhatsApp"** |
| **Secondary Metric** | `mode_toggled` | User manually overrides the default split mode |

---

## 2. Where & How Flagsmith Is Integrated

If you remove Flagsmith from FairTab, there is no experiment variant assignment, no deterministic identity bucketing, and no conversion event pipeline.

- **[`src/lib/flagsmithClient.ts`](src/lib/flagsmithClient.ts)**:
  - Initializes `@flagsmith/flagsmith` pointing to the self-hosted Docker instance (`VITE_FLAGSMITH_API_URL=http://localhost:8000/api/v1/` and `enableEvents: true`).
  - Persists a deterministic user UUID in `localStorage` (`fairtab_user_id`) and passes it as `identity` to `flagsmith.init(...)`.
  - Evaluates the multivariate experiment flag `default_split_mode` via `flagsmith.getExperimentFlag('default_split_mode')`, firing `$flag_exposure`.
  - Records `split_copied` and `mode_toggled` events via `flagsmith.trackEvent(...)` and flushes via `flagsmith.flushEvents()`.
  - Supports a live **"New Random User"** action (`flagsmith.identify(...)`) in the footer bar so judges/viewers can watch both variants bucket live.
- **[`src/App.tsx`](src/App.tsx)**:
  - Initializes the bill-split mode (`equal` vs. `fair`) directly from the Flagsmith experiment variant (`equal_first` vs. `fair_first`) and renders tailored copy & secondary toggle controls.
- **[`simulator/simulate.mjs`](simulator/simulate.mjs)**:
  - Simulates 250 unique user identities (`sim_user_001` ... `sim_user_250`) against `http://localhost:8000/api/v1/`, applying realistic conversion probabilities (`38%` for `equal_first` vs. `58%` for `fair_first`) to populate Flagsmith's Bayesian Experimentation dashboard.

---

## 3. Quickstart (Self-Hosted Docker + App)

### Step 1: Start Self-Hosted Flagsmith
```bash
docker compose up -d
```
Wait ~20 seconds, then open **http://localhost:8000** and create your admin account, organization, and a project named **`FairTab`**.

### Step 2: Configure Flag & Experiment in Flagsmith UI
1. Copy your **Client-side Environment Key** from **Environment Settings → Keys**.
2. Go to **Environment Settings → Analytics / Warehouse** and select **Flagsmith database** (for local Postgres event storage).
3. Create a **Multivariate Feature Flag**:
   - Name: `default_split_mode`
   - Default Value: `equal_first`
   - Variations:
     - `equal_first` — **50%**
     - `fair_first` — **50%**
4. Create an **Experiment** linked to `default_split_mode` tracking the `split_copied` metric (and optionally `mode_toggled`).

### Step 3: Configure `.env` & Run FairTab
```bash
cp .env.example .env
# Paste your Client-side Environment Key into VITE_FLAGSMITH_ENV_ID

npm install
npm run dev
```
Open **http://localhost:5173**.

### Step 4: Run the 250-User Traffic Simulator
```bash
npm run simulate
```
Then refresh your Flagsmith Experimentation dashboard at **http://localhost:8000** to inspect win probability, lift, and credible intervals.

---

## 4. Automated Verification

```bash
npm test -- --run
npm run build
```

---

## 5. 2-Minute Demo Video Checklist
1. **The Problem (0:00–0:25):** Show FairTab with a ₹4,500 food + ₹3,200 alcohol bill across 6 people (4 drinkers, 2 non-drinkers) — explain the social friction of manual equal vs. fair splitting.
2. **Flagsmith Architecture (0:25–0:55):** Show `docker-compose.yml`, the `default_split_mode` 50/50 multivariate flag in `http://localhost:8000`, and click **"New Random User"** in FairTab's footer to demonstrate deterministic `equal_first` vs. `fair_first` bucketing and live `split_copied` / `mode_toggled` event logging.
3. **Experiment Results (0:55–1:40):** Run `npm run simulate`, open Flagsmith's Experimentation dashboard, and walk through the Bayesian win probability (>95% for `fair_first`) and expected lift.
4. **Ship the Winner (1:40–2:00):** Promote `fair_first` to 100% in Flagsmith and refresh FairTab to show every user immediately receiving Fair Split by default with zero code redeploy.
