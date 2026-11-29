# FairTab — Technical & Functional Design Document

**Project:** FairTab (Fair Party Bill Splitter — Drinkers vs. Non-Drinkers)  
**Hackathon Track:** Track 01 — Test Something Real (Flagsmith Experimentation)  
**Infrastructure:** Self-Hosted Flagsmith via Docker  
**Goal:** Ship a lightweight, real-world utility that runs a statistically valid A/B test via self-hosted Flagsmith to measure whether defaulting to a "Fair Split" increases bill-sharing conversions.

---

## 1. Functional Design

### 1.1 Hypothesis & Experiment Design
* **Problem:** Splitting a group dinner or party bill when only some attendees ordered alcohol creates social friction. Users often abandon bill-splitting or settle for unfair equal splits.
* **Hypothesis:** Defaulting the UI to **Fair Split** (separating food and alcohol) will yield a higher **Copy/Share Split** conversion rate than defaulting to **Equal Split**, because it eliminates the awkwardness of manually opting to separate drinks.
* **Primary Metric (`split_copied`):** Triggered when a user clicks **"Copy Split for WhatsApp"**.
* **Secondary Metric (`mode_toggled`):** Triggered if a user manually overrides the default split mode.

### 1.2 User Inputs & Validation Rules
| Field | Type | Default Value | Validation Rules |
| :--- | :--- | :--- | :--- |
| **Food & Tax Total** | Number (₹) | `4500` | Must be `>= 0`. |
| **Alcohol Total** | Number (₹) | `3200` | Must be `>= 0`. |
| **Total People** | Integer | `6` | Must be `>= 1`. |
| **Number of Drinkers** | Integer | `4` | Must be `>= 0` and `<= Total People`. Auto-clamp if `Total People` decreases below `Drinkers`. |

### 1.3 Core Calculation Logic
Let $F$ = Food Total, $A$ = Alcohol Total, $N$ = Total People, $D$ = Drinkers, and $ND = N - D$ (Non-Drinkers).

* **Equal Split Mode:**
  $$\text{Per Person} = \frac{F + A}{N}$$
* **Fair Split Mode:**
  $$\text{Non-Drinker Share} = \frac{F}{N}$$
  $$\text{Drinker Share} = \frac{F}{N} + \frac{A}{D} \quad (\text{if } D > 0, \text{ else } \frac{F}{N})$$
* **Rounding:** Round final displayed currency values to the nearest integer (`Math.round`) for clean UPI/WhatsApp sharing.

### 1.4 Variant Behavior (UI States)
| Feature | Variant A: `equal_first` (Control) | Variant B: `fair_first` (Treatment) |
| :--- | :--- | :--- |
| **Initial State** | Displays **Equal Split** card (`Everyone pays: ₹X`). | Displays **Fair Split** card (`Drinkers: ₹X` / `Non-Drinkers: ₹Y`). |
| **Secondary Toggle** | *"Wait — split alcohol separately?"* | *"Just split equally"* |
| **Primary CTA** | **"Copy Split for WhatsApp"** | **"Copy Split for WhatsApp"** |
| **WhatsApp Output** | Formatted equal breakdown with total. | Formatted breakdown separating Drinkers vs. Non-Drinkers. |

### 1.5 Demo & Debug Controls (For Judges)
Include a subtle footer bar displaying:
* Active `identity_id` (e.g., `user_a8f9c2`)
* Assigned Flagsmith variant (`equal_first` or `fair_first`)
* A **"New Random User"** button that clears the local UUID and re-initializes Flagsmith so you can demonstrate both variants live during the demo video.

---

## 2. Technical Architecture (Docker Self-Hosted)

### 2.1 Tech Stack
* **Feature Flags & Experimentation:** Self-hosted Flagsmith running via Docker Compose (`http://localhost:8000`).
* **Frontend:** Single-page web app (React + Vite + Tailwind CSS, or plain HTML/JS + Tailwind CDN).
* **Flagsmith SDK:** `flagsmith` JavaScript SDK configured with a custom `api` URL pointing to the local Docker container.
* **Traffic Simulator:** Node.js script hitting `http://localhost:8000/api/v1/` to generate simulated user evaluations and conversion events.

### 2.2 Local Docker Architecture
```text
[FairTab Web App (localhost:5173)]     [Node.js Traffic Simulator]
                │                                   │
                └──────────────┬────────────────────┘
                               ▼
            [Flagsmith Docker Container (localhost:8000)]
               ├── API Endpoint: http://localhost:8000/api/v1/
               ├── Admin UI:     http://localhost:8000
               └── Database:     PostgreSQL (Docker service)
```

### 2.3 SDK Configuration for Docker
Because Flagsmith is self-hosted in Docker, **both** the frontend app and the traffic simulator must explicitly override the default Flagsmith Cloud API URL:

```javascript
flagsmith.init({
  environmentID: "YOUR_LOCAL_ENVIRONMENT_KEY",
  api: "http://localhost:8000/api/v1/",
  identity: userId,
});
```

### 2.4 Identity Management
* **Persistence:** Store a generated UUID (`crypto.randomUUID()`) in `localStorage` under `fairtab_user_id`.
* **Consistency:** Passing `identity` to `flagsmith.init()` ensures a returning user consistently receives the same variant from the local Flagsmith instance.

---

## 3. Flagsmith Docker Setup & Configuration

### 3.1 Running Flagsmith Locally
1. Pull and start Flagsmith using the official Docker Compose file:
   ```bash
   curl -o docker-compose.yml https://raw.githubusercontent.com/Flagsmith/flagsmith/main/docker-compose.yml
   docker compose up -d
   ```
2. Open the local Flagsmith Admin UI at `http://localhost:8000`.
3. Create an admin account, organization, and project named **`FairTab`**.
4. Copy the **Client-side Environment Key** from `Development` or `Production` settings.

### 3.2 Flag & Experiment Spec
* **Feature Flag Name:** `default_split_mode`
* **Type:** Multivariate
* **Default Value:** `equal_first`
* **Variations:**
  * `equal_first` — **50%** weight
  * `fair_first` — **50%** weight
* **Experiment Metric:** `split_copied` (tracks conversion clicks on "Copy Split for WhatsApp").

---

## 4. Traffic Simulation Plan

Run a Node.js script against `http://localhost:8000/api/v1/` to populate statistically significant experiment data:

* **Sample Size:** `200` to `300` unique simulated identities (`sim_user_001` ... `sim_user_250`).
* **Logic per Simulated User:**
  1. Request flags for the identity from `http://localhost:8000/api/v1/`.
  2. Read the assigned `default_split_mode` value (`equal_first` or `fair_first`).
  3. Apply realistic conversion probabilities:
     * `equal_first`: **38%** chance to fire `split_copied`.
     * `fair_first`: **58%** chance to fire `split_copied`.
  4. Throttle requests slightly (`30–50ms`) so the local Docker container processes them cleanly.
* **Expected Outcome:** Clear **>95% win probability** for `fair_first`, allowing you to roll out the winner to 100% of users live in your local Flagsmith dashboard.

---

## 5. Pre-Submission Verification Checklist
- [ ] Flagsmith Docker containers are running and accessible at `http://localhost:8000`.
- [ ] Frontend SDK connects to `http://localhost:8000/api/v1/` without CORS or network errors.
- [ ] Both `equal_first` and `fair_first` render accurately when clicking **"New Random User"**.
- [ ] Math edge cases work (`0` drinkers, `all` drinkers, `0` alcohol total).
- [ ] Clicking **"Copy Split for WhatsApp"** copies formatted text and logs `split_copied`.
- [ ] Experiment results are visible in the Flagsmith dashboard and ready for the 2-minute demo video.