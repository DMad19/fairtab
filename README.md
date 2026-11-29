# FairTab — Fair Party Bill Splitter 🍻🍕

**Track 01: Test Something Real** | *Toggle Wars: The Flagsmith Experimentation Hackathon*

> **Demo Video:** [Watch FairTab Demo Video](https://drive.google.com/file/d/1jN6EFTqHwEiywFsArYJPtzDyMPvpd2Bk/view?usp=drive_link)

---

## The Problem
Splitting a group dinner or party bill when only half the table ordered alcohol creates social friction. Users often hesitate to ask for a separate drink split or abandon the tool altogether.

## The Hypothesis
Defaulting a bill splitter to **Fair Split** (separating food and alcohol automatically) will increase the **"Copy Split for WhatsApp"** conversion rate compared to defaulting to **Equal Split**, by removing the social awkwardness of manually opting in.

## Experiment Setup (Flagsmith via Docker)
* **Feature Flag:** `default_split_mode` (Multivariate, 50/50 split)
  * **Control (`equal_first`):** Defaults to splitting the total bill equally, with a secondary toggle (*"Wait — split alcohol separately?"*) to separate alcohol.
  * **Treatment (`fair_first`):** Defaults to splitting food across everyone and alcohol only across drinkers, with a secondary toggle (*"Just split equally"*) to split equally.
* **Primary Metric:** `split_copied` — fires when a user clicks **"Copy Split for WhatsApp"**.
* **Secondary Metric:** `mode_toggled` — fires if a user manually overrides the default split mode.
* **Exposure Tracking:** `$flag_exposure` — automatically recorded via `flagsmith.getExperimentFlag('default_split_mode')`.
* **Traffic:** Tested with **250** simulated unique user identities (`sim_user_001` ... `sim_user_250`) via our Node.js traffic simulator ([`simulator/simulate.mjs`](simulator/simulate.mjs)).

## Results
* **`equal_first` (Control):** `35.2%` conversion rate (`44 / 125` exposures converted on `split_copied`; `40` manually toggled mode)
* **`fair_first` (Treatment):** `64.0%` conversion rate (`80 / 125` exposures converted on `split_copied`; `12` manually toggled mode)
* **Outcome:** `fair_first` won with **`99.94%` Bayesian win probability** (`+81.8%` relative lift; credible interval `+32.2%` to `+131.4%`; `0` excluded identities) in Flagsmith's Experimentation engine and can be rolled out to 100% of users via Flagsmith without a code redeploy.

*(Optional: Drop a screenshot of your Flagsmith Experimentation dashboard here)*

---

## Where & How Flagsmith Is Integrated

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
  - Simulates 250 unique user identities (`sim_user_001` ... `sim_user_250`) against `http://localhost:8000/api/v1/`, recording real `$flag_exposure`, `split_copied`, and `mode_toggled` events into Flagsmith.

---

## How to Run Locally

### 1. Start Flagsmith (Docker)
```bash
docker compose up -d
```
Wait ~20 seconds, then open **http://localhost:8000** and create your admin account, organization, and a project named **`FairTab`**.

### 2. Configure Flag & Experiment in Flagsmith UI
1. Copy your **Client-side Environment Key** from **Environment Settings → Keys**.
2. Go to **Environment Settings → Warehouse** and select **Flagsmith database** (for local Postgres event storage).
3. Create a **Multivariate Feature Flag**:
   - Name: `default_split_mode`
   - Control Value: `equal_first` (`50%`)
   - Variation: `fair_first` (`50%`)
4. Create and start an **Experiment** linked to `default_split_mode` tracking the `split_copied` metric (higher is better).

### 3. Configure `.env` & Run FairTab
```bash
cp .env.example .env
# Paste your Client-side Environment Key into VITE_FLAGSMITH_ENV_ID

npm install
npm run dev
```
Open **http://localhost:5173**.

### 4. Run the 250-User Traffic Simulator
```bash
npm run simulate
```
Then open your Experiment in **http://localhost:8000** and click **Refresh Results** to inspect Bayesian win probability, lift, and credible intervals.

---

## Automated Verification
```bash
npm test -- --run
npm run build
```
