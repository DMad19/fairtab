import fs from 'node:fs';
import path from 'node:path';
import { createFlagsmithInstance } from '@flagsmith/flagsmith/isomorphic';

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function normalizeEventsBaseUrl(rawUrl) {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  return `${trimmed.replace(/\/v1\/events$/i, '')}/`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseCountArg() {
  const arg = process.argv.find((a) => a.startsWith('--count='));
  if (!arg) return 250;
  const parsed = Number(arg.split('=')[1]);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 250;
}

async function main() {
  loadDotEnv();

  const environmentID = (process.env.VITE_FLAGSMITH_ENV_ID ?? '').trim();
  const apiUrl = (process.env.VITE_FLAGSMITH_API_URL ?? 'http://localhost:8000/api/v1/').trim();
  const eventsApiUrl = normalizeEventsBaseUrl(
    process.env.VITE_FLAGSMITH_EVENTS_URL ?? 'http://localhost:8000/api/',
  );
  const count = parseCountArg();

  if (!environmentID || environmentID === 'your_local_client_side_environment_key') {
    console.error(
      'Missing VITE_FLAGSMITH_ENV_ID in .env.\n' +
        '1. Open http://localhost:8000 and create the FairTab project + default_split_mode flag.\n' +
        '2. Copy .env.example to .env and paste your Client-side Environment Key.\n' +
        '3. Re-run: npm run simulate',
    );
    process.exit(1);
  }

  const flagsmith = createFlagsmithInstance();
  await flagsmith.init({
    environmentID,
    api: apiUrl.endsWith('/') ? apiUrl : `${apiUrl}/`,
    enableEvents: true,
    eventProcessorConfig: {
      eventsApiUrl,
      flushInterval: 2000,
      maxBuffer: 100,
    },
  });

  const stats = {
    equal_first: { users: 0, enrolled: 0, copied: 0, toggled: 0 },
    fair_first: { users: 0, enrolled: 0, copied: 0, toggled: 0 },
  };

  console.log(`Simulating ${count} FairTab users against ${apiUrl} ...`);

  for (let i = 1; i <= count; i++) {
    const identity = `sim_user_${String(i).padStart(3, '0')}`;
    await flagsmith.identify(identity);

    const feature = flagsmith.getExperimentFlag('default_split_mode');
    if (i === 1 && !feature) {
      console.error(
        '\nFlag "default_split_mode" was not returned by Flagsmith.\n' +
          'Create the Multivariate feature flag "default_split_mode" (equal_first 50% / fair_first 50%) ' +
          'in your Development environment at http://localhost:8000, then re-run.',
      );
      await flagsmith.close(2000);
      process.exit(1);
    }
    if (i === 1 && !feature?.experiment?.inExperiment) {
      console.warn(
        '\nWarning: "default_split_mode" is not currently enrolled in a running Flagsmith Experiment.\n' +
          'Create and START an Experiment on "default_split_mode" in http://localhost:8000 so $flag_exposure events are recorded.\n',
      );
    }

    const variant = feature?.value === 'fair_first' ? 'fair_first' : 'equal_first';
    stats[variant].users += 1;
    if (feature?.experiment?.inExperiment) {
      stats[variant].enrolled += 1;
    }

    // Realistic conversion & toggle probabilities per Section 4 of design doc:
    // - equal_first: 38% split_copied, 28% mode_toggled (users manually switching to fair split)
    // - fair_first:  58% split_copied,  7% mode_toggled
    const copyProb = variant === 'fair_first' ? 0.58 : 0.38;
    const toggleProb = variant === 'fair_first' ? 0.07 : 0.28;

    if (Math.random() < toggleProb) {
      stats[variant].toggled += 1;
      flagsmith.trackEvent('mode_toggled', {
        identifier: identity,
        metadata: { assigned_variant: variant },
      });
    }

    if (Math.random() < copyProb) {
      stats[variant].copied += 1;
      flagsmith.trackEvent('split_copied', {
        identifier: identity,
        metadata: { assigned_variant: variant },
      });
    }

    if (i % 25 === 0) {
      await flagsmith.flushEvents();
      process.stdout.write(`  processed ${i}/${count} users\r`);
    }

    // Throttle 35ms per Section 4 so local Docker processes cleanly
    await sleep(35);
  }

  await flagsmith.flushEvents();
  await flagsmith.close(5000);

  console.log('\n\nSimulation complete. Summary:');
  const rows = Object.entries(stats).map(([variant, s]) => ({
    Variant: variant,
    Users: s.users,
    EnrolledExposures: s.enrolled,
    SplitCopied: s.copied,
    ConversionRate: s.users > 0 ? `${((s.copied / s.users) * 100).toFixed(1)}%` : '0.0%',
    ModeToggled: s.toggled,
  }));
  console.table(rows);
  console.log('Open http://localhost:8000 to view the Flagsmith Experimentation results.');
}

main().catch((err) => {
  console.error('Simulation failed:', err);
  process.exit(1);
});
