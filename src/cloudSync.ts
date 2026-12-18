export interface CloudSyncConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  enabled: boolean;
}

const CLOUD_CFG_KEY = 'faktuflow_cloud_sync_cfg_v1';

const DEFAULT_SUPABASE_URL =
  (import.meta as any).env?.VITE_SUPABASE_URL || 'https://xezlfmcxtrkcxtblsgmu.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || 'sb_publishable_lfcosXFEWyrG1aV0QVG6PA_hHxSqCrq';

export const SUPABASE_SETUP_SQL = `create table if not exists public.faktuflow_state (
  key text primary key,
  payload jsonb not null,
  updated_at timestamptz default now()
);
alter table public.faktuflow_state enable row level security;
create policy "Public read write demo" on public.faktuflow_state
  for all using (true) with check (true);
grant select, insert, update, delete on table public.faktuflow_state to anon, authenticated;`;

const channel =
  typeof window !== 'undefined' && 'BroadcastChannel' in window
    ? new BroadcastChannel('faktuflow_live_sync_v1')
    : null;

const listeners = new Set<() => void>();
let lastKnownRemoteStamp = '';
let initialHydrationPromise: Promise<void> | null = null;
let cloudconfirmedEmpty = false;

function buildHeaders(anonKey: string, json = false): Record<string, string> {
  const h: Record<string, string> = {
    apikey: anonKey,
  };
  if (anonKey.startsWith('eyJ')) {
    h.Authorization = `Bearer ${anonKey}`;
  }
  if (json) {
    h['Content-Type'] = 'application/json';
  }
  return h;
}

export function getCloudConfig(): CloudSyncConfig {
  try {
    const raw = localStorage.getItem(CLOUD_CFG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.disabledExplicitly) {
        return { supabaseUrl: '', supabaseAnonKey: '', enabled: false };
      }
      if (parsed.supabaseUrl && parsed.supabaseAnonKey) {
        return {
          supabaseUrl: String(parsed.supabaseUrl).replace(/\/+$/, ''),
          supabaseAnonKey: String(parsed.supabaseAnonKey).trim(),
          enabled: true,
        };
      }
    }
  } catch {}

  if (DEFAULT_SUPABASE_URL && DEFAULT_SUPABASE_ANON_KEY) {
    return {
      supabaseUrl: DEFAULT_SUPABASE_URL.replace(/\/+$/, ''),
      supabaseAnonKey: DEFAULT_SUPABASE_ANON_KEY.trim(),
      enabled: true,
    };
  }
  return { supabaseUrl: '', supabaseAnonKey: '', enabled: false };
}

export function saveCloudConfig(url: string, anonKey: string) {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  if (!cleanUrl || !cleanKey) {
    localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify({ disabledExplicitly: true }));
    return;
  }
  localStorage.setItem(
    CLOUD_CFG_KEY,
    JSON.stringify({
      supabaseUrl: cleanUrl,
      supabaseAnonKey: cleanKey,
      enabled: true,
    })
  );
  initialHydrationPromise = null;
}

export function subscribeLiveDatabaseUpdates(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function emitLocalUpdate() {
  listeners.forEach((cb) => cb());
}

if (typeof window !== 'undefined') {
  channel?.addEventListener('message', (ev) => {
    if (ev.data?.type === 'DB_UPDATED') {
      emitLocalUpdate();
    }
  });

  window.addEventListener('storage', (ev) => {
    if (ev.key && ev.key.startsWith('faktuflow_web_')) {
      emitLocalUpdate();
    }
  });
}

export function notifyLocalWrite(storageKey: string, jsonValue: string) {
  channel?.postMessage({ type: 'DB_UPDATED', key: storageKey, ts: Date.now() });
  void pushKeyToCloud(storageKey, jsonValue);
}

export async function pushKeyToCloud(key: string, jsonValue: string): Promise<void> {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return;
  try {
    const nowIso = new Date().toISOString();
    lastKnownRemoteStamp = nowIso;
    await fetch(`${cfg.supabaseUrl}/rest/v1/faktuflow_state?on_conflict=key`, {
      method: 'POST',
      headers: {
        ...buildHeaders(cfg.supabaseAnonKey, true),
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key,
        payload: JSON.parse(jsonValue),
        updated_at: nowIso,
      }),
    });
  } catch {}
}

export async function ensureCloudHydrated(): Promise<void> {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return;
  if (!initialHydrationPromise) {
    initialHydrationPromise = (async () => {
      try {
        const res = await fetch(
          `${cfg.supabaseUrl}/rest/v1/faktuflow_state?select=key,payload,updated_at`,
          { headers: buildHeaders(cfg.supabaseAnonKey) }
        );
        if (!res.ok) return;
        const rows: { key: string; payload: any; updated_at: string }[] = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          cloudconfirmedEmpty = false;
          for (const row of rows) {
            if (row.key && row.payload) {
              localStorage.setItem(row.key, JSON.stringify(row.payload));
            }
          }
        } else if (Array.isArray(rows) && rows.length === 0) {
          cloudconfirmedEmpty = true;
        }
      } catch {}
    })();
  }
  await initialHydrationPromise;
}

export function shouldSeedCloudOnFirstBoot(): boolean {
  return cloudconfirmedEmpty;
}

export function markCloudSeeded() {
  cloudconfirmedEmpty = false;
}

export async function pullAllFromCloud(): Promise<boolean> {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return false;
  try {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/faktuflow_state?select=key,payload,updated_at`, {
      headers: buildHeaders(cfg.supabaseAnonKey),
    });
    if (!res.ok) return false;
    const rows: { key: string; payload: any; updated_at: string }[] = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return false;

    const newestStamp = rows.map((r) => r.updated_at || '').sort().pop() || '';
    let changed = false;

    for (const row of rows) {
      if (!row.key || !row.payload) continue;
      const serialized = JSON.stringify(row.payload);
      const current = localStorage.getItem(row.key);
      if (current !== serialized) {
        localStorage.setItem(row.key, serialized);
        changed = true;
      }
    }

    if (changed && newestStamp !== lastKnownRemoteStamp) {
      lastKnownRemoteStamp = newestStamp;
      emitLocalUpdate();
    }
    return changed;
  } catch {
    return false;
  }
}

export async function testAndInitCloudConnection(url: string, anonKey: string): Promise<string> {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  const res = await fetch(`${cleanUrl}/rest/v1/faktuflow_state?select=key&limit=5`, {
    headers: buildHeaders(cleanKey),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(
      `Brak dostępu do tabeli faktuflow_state (HTTP ${res.status}). Wklej zapytanie SQL (wraz z linijką GRANT) w Supabase SQL Editor. Szczegóły: ${txt.slice(0, 120)}`
    );
  }

  saveCloudConfig(cleanUrl, cleanKey);

  const existing = await res.json();
  if (Array.isArray(existing) && existing.length === 0) {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('faktuflow_web_')) {
        const val = localStorage.getItem(k);
        if (val) await pushKeyToCloud(k, val);
      }
    }
    return 'Połączono z chmurą Supabase i wysłano aktualny stan bazy danych firmy!';
  } else {
    await pullAllFromCloud();
    return 'Połączono z chmurą Supabase i pobrano najnowszy stan wspólnej bazy danych!';
  }
}
