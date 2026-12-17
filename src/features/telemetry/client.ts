'use client';

import { useEffect, useState } from 'react';
import { API_ORIGIN, apiUrl, IS_STATIC_EXPORT } from '@/lib/paths';
import type {
  SiteTelemetryStats,
  TelemetryApiResponse,
  TelemetryEventType,
} from './types';

const VISITOR_STORAGE_KEY = 'cper-anon-visitor-v1';
const VISIT_SESSION_KEY = 'cper-visit-pinged-v1';
const UPDATE_EVENT_NAME = 'cper:telemetry-stats';

let latestStatsCache: SiteTelemetryStats | null = null;
let bootPromise: Promise<SiteTelemetryStats | null> | null = null;

function generateVisitorToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const rand = Math.random().toString(36).slice(2, 14);
  return `v-${Date.now().toString(36)}-${rand}-anon`;
}

export function getOrCreateVisitorToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const existing = localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{16,80}$/.test(existing)) {
      return existing;
    }
    const created = generateVisitorToken();
    localStorage.setItem(VISITOR_STORAGE_KEY, created);
    return created;
  } catch {
    return generateVisitorToken();
  }
}

function publishStats(stats: SiteTelemetryStats | null): void {
  if (!stats) return;
  latestStatsCache = stats;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<SiteTelemetryStats>(UPDATE_EVENT_NAME, { detail: stats }));
  }
}

/**
 * Non-blocking, fault-tolerant telemetry reporter.
 * Never throws and never blocks UI interactions, WASM compilation, or UVa submission.
 */
export function reportTelemetryEvent(
  eventType: TelemetryEventType,
  problemId?: string | null
): void {
  if (typeof window === 'undefined') return;
  if (IS_STATIC_EXPORT && !API_ORIGIN) return;

  const visitorId = getOrCreateVisitorToken();
  if (!visitorId) return;

  void fetch(apiUrl('/api/telemetry'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visitorId,
      eventType,
      problemId: problemId ?? null,
    }),
    keepalive: true,
  })
    .then(async (res) => {
      if (!res.ok) return;
      const data = (await res.json()) as TelemetryApiResponse;
      if (data.enabled && data.stats) {
        publishStats(data.stats);
      }
    })
    .catch(() => undefined);
}

async function ensureInitialTelemetryBoot(): Promise<SiteTelemetryStats | null> {
  if (typeof window === 'undefined') return null;
  if (IS_STATIC_EXPORT && !API_ORIGIN) return null;
  if (bootPromise) return bootPromise;

  bootPromise = (async () => {
    try {
      let alreadyPinged = false;
      try {
        alreadyPinged = sessionStorage.getItem(VISIT_SESSION_KEY) === '1';
      } catch {
        // Ignore sessionStorage restrictions
      }

      if (!alreadyPinged) {
        const visitorId = getOrCreateVisitorToken();
        if (visitorId) {
          const res = await fetch(apiUrl('/api/telemetry'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ visitorId, eventType: 'visit', problemId: null }),
            cache: 'no-store',
          });
          if (res.ok) {
            const data = (await res.json()) as TelemetryApiResponse;
            try {
              sessionStorage.setItem(VISIT_SESSION_KEY, '1');
            } catch {
              // Ignore
            }
            if (data.enabled && data.stats) {
              publishStats(data.stats);
              return data.stats;
            }
          }
        }
      }

      const res = await fetch(apiUrl('/api/telemetry'), { cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json()) as TelemetryApiResponse;
      if (data.enabled && data.stats) {
        publishStats(data.stats);
        return data.stats;
      }
      return null;
    } catch {
      return null;
    }
  })();

  return bootPromise;
}

export function useSiteTelemetry(): SiteTelemetryStats | null {
  const [stats, setStats] = useState<SiteTelemetryStats | null>(latestStatsCache);

  useEffect(() => {
    let mounted = true;

    const onUpdate = (ev: Event) => {
      const custom = ev as CustomEvent<SiteTelemetryStats>;
      if (mounted && custom.detail) {
        setStats(custom.detail);
      }
    };

    window.addEventListener(UPDATE_EVENT_NAME, onUpdate);
    void ensureInitialTelemetryBoot().then((s) => {
      if (mounted && s) setStats(s);
    });

    return () => {
      mounted = false;
      window.removeEventListener(UPDATE_EVENT_NAME, onUpdate);
    };
  }, []);

  return stats;
}
