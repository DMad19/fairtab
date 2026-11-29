import flagsmith from '@flagsmith/flagsmith';
import type { IFlagsmithFeature } from '@flagsmith/flagsmith';
import type { SplitMode } from './splitMath';

export type SplitVariant = 'equal_first' | 'fair_first';

export interface TelemetryLogEntry {
  id: string;
  timestamp: string;
  event: string;
  identity: string;
  detail: string;
}

export interface FlagsmithSessionState {
  identity: string;
  variant: SplitVariant;
  inExperiment: boolean;
  connected: boolean;
  apiUrl: string;
  errorMessage: string | null;
}

const STORAGE_KEY = 'fairtab_user_id';
const FLAG_KEY = 'default_split_mode';

let initPromise: Promise<FlagsmithSessionState> | null = null;
const eventLog: TelemetryLogEntry[] = [];
const logListeners = new Set<() => void>();

export function normalizeEventsBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  return `${trimmed.replace(/\/v1\/events$/i, '')}/`;
}

export function getOrCreateUserId(): string {
  if (typeof window === 'undefined') {
    return `user_${Math.random().toString(36).slice(2, 10)}`;
  }
  const existing = window.localStorage.getItem(STORAGE_KEY);
  if (existing && existing.trim().length > 0) {
    return existing;
  }
  const created = createRandomUserId();
  window.localStorage.setItem(STORAGE_KEY, created);
  return created;
}

export function createRandomUserId(): string {
  const shortUuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `user_${shortUuid}`;
}

export function variantToSplitMode(variant: SplitVariant): SplitMode {
  return variant === 'fair_first' ? 'fair' : 'equal';
}

function parseVariant(feature: IFlagsmithFeature | null | undefined): SplitVariant {
  return feature?.value === 'fair_first' ? 'fair_first' : 'equal_first';
}

function pushLog(event: string, identity: string, detail: string): void {
  const entry: TelemetryLogEntry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toLocaleTimeString(),
    event,
    identity,
    detail,
  };
  eventLog.unshift(entry);
  if (eventLog.length > 20) {
    eventLog.pop();
  }
  logListeners.forEach((listener) => listener());
}

export function getTelemetryLog(): TelemetryLogEntry[] {
  return [...eventLog];
}

export function subscribeTelemetryLog(listener: () => void): () => void {
  logListeners.add(listener);
  return () => {
    logListeners.delete(listener);
  };
}

function getEnvConfig() {
  const environmentID = (import.meta.env.VITE_FLAGSMITH_ENV_ID ?? '').trim();
  const apiUrl = (
    import.meta.env.VITE_FLAGSMITH_API_URL ?? 'http://localhost:8000/api/v1/'
  ).trim();
  const eventsBaseUrl = normalizeEventsBaseUrl(
    import.meta.env.VITE_FLAGSMITH_EVENTS_URL ?? 'http://localhost:8000/api/',
  );

  return {
    environmentID,
    apiUrl: apiUrl.endsWith('/') ? apiUrl : `${apiUrl}/`,
    eventsBaseUrl,
  };
}

function evaluateExperimentVariant(identity: string): {
  variant: SplitVariant;
  inExperiment: boolean;
} {
  const feature = flagsmith.getExperimentFlag(FLAG_KEY);
  const variant = parseVariant(feature);
  const inExperiment = Boolean(feature?.experiment?.inExperiment);

  pushLog(
    '$flag_exposure',
    identity,
    `${FLAG_KEY}=${variant}${inExperiment ? ' (enrolled)' : ''}`,
  );

  return { variant, inExperiment };
}

export function initFlagsmith(): Promise<FlagsmithSessionState> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const identity = getOrCreateUserId();
    const { environmentID, apiUrl, eventsBaseUrl } = getEnvConfig();

    if (!environmentID || environmentID === 'your_local_client_side_environment_key') {
      pushLog('offline_fallback', identity, 'Missing VITE_FLAGSMITH_ENV_ID — defaulting to equal_first');
      return {
        identity,
        variant: 'equal_first',
        inExperiment: false,
        connected: false,
        apiUrl,
        errorMessage:
          'Set VITE_FLAGSMITH_ENV_ID in .env to connect to local Flagsmith at http://localhost:8000.',
      };
    }

    try {
      await flagsmith.init({
        environmentID,
        api: apiUrl,
        identity,
        enableEvents: true,
        eventProcessorConfig: {
          eventsApiUrl: eventsBaseUrl,
          flushInterval: 1000,
        },
        defaultFlags: {
          [FLAG_KEY]: { enabled: true, value: 'equal_first' },
        },
      });

      const { variant, inExperiment } = evaluateExperimentVariant(identity);
      await flagsmith.flushEvents();

      return {
        identity,
        variant,
        inExperiment,
        connected: true,
        apiUrl,
        errorMessage: null,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach local Flagsmith API';
      pushLog('init_error', identity, message);
      return {
        identity,
        variant: 'equal_first',
        inExperiment: false,
        connected: false,
        apiUrl,
        errorMessage: message,
      };
    }
  })();

  return initPromise;
}

export async function switchToNewRandomUser(): Promise<FlagsmithSessionState> {
  const { environmentID, apiUrl } = getEnvConfig();
  const nextIdentity = createRandomUserId();
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, nextIdentity);
  }

  if (!environmentID || environmentID === 'your_local_client_side_environment_key') {
    const fallbackVariant: SplitVariant =
      Math.random() < 0.5 ? 'equal_first' : 'fair_first';
    pushLog(
      'offline_switch',
      nextIdentity,
      `Simulated ${FLAG_KEY}=${fallbackVariant} (no env key)`,
    );
    return {
      identity: nextIdentity,
      variant: fallbackVariant,
      inExperiment: false,
      connected: false,
      apiUrl,
      errorMessage:
        'Set VITE_FLAGSMITH_ENV_ID in .env to connect to local Flagsmith at http://localhost:8000.',
    };
  }

  try {
    if (!flagsmith.initialised) {
      initPromise = null;
      return await initFlagsmith();
    }

    await flagsmith.identify(nextIdentity);
    const { variant, inExperiment } = evaluateExperimentVariant(nextIdentity);
    await flagsmith.flushEvents();

    return {
      identity: nextIdentity,
      variant,
      inExperiment,
      connected: true,
      apiUrl,
      errorMessage: null,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to identify new random user';
    pushLog('identify_error', nextIdentity, message);
    return {
      identity: nextIdentity,
      variant: 'equal_first',
      inExperiment: false,
      connected: false,
      apiUrl,
      errorMessage: message,
    };
  }
}

export async function trackSplitCopied(
  identity: string,
  activeMode: SplitMode,
  variant: SplitVariant,
): Promise<void> {
  pushLog('split_copied', identity, `mode=${activeMode} variant=${variant}`);
  if (!flagsmith.eventsEnabled) return;
  flagsmith.trackEvent('split_copied', {
    identifier: identity,
    metadata: {
      active_mode: activeMode,
      assigned_variant: variant,
    },
  });
  await flagsmith.flushEvents();
}

export async function trackModeToggled(
  identity: string,
  fromMode: SplitMode,
  toMode: SplitMode,
  variant: SplitVariant,
): Promise<void> {
  pushLog('mode_toggled', identity, `${fromMode} -> ${toMode} (variant=${variant})`);
  if (!flagsmith.eventsEnabled) return;
  flagsmith.trackEvent('mode_toggled', {
    identifier: identity,
    metadata: {
      from_mode: fromMode,
      to_mode: toMode,
      assigned_variant: variant,
    },
  });
  await flagsmith.flushEvents();
}
