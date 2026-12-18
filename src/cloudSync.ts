export interface CloudSyncConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  enabled: boolean;
}

const CLOUD_CFG_KEY = 'faktuflow_cloud_sync_cfg_v1';

// Publiczne parametry projektu Supabase (po uzupelnieniu dzialaja automatycznie u kazdego odwiedzajacego GitHub Pages)
const DEFAULT_SUPABASE_URL = (import.meta as any).env?.VITE_SUPABASE_URL || '';
const DEFAULT_SUPABASE_ANON_KEY = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';

export const SUPABASE_SETUP_SQL = `create table if not exists public.faktuflow_state (
  key text primary key,
  payload jsonb not null,
  updated_at timestamptz default now()
);
alter table public.faktuflow_state enable row level security;
create policy "Public read write demo" on public.faktuflow_state
  for all using (true) with check (true);`;

const channel =
  typeof window !== 'undefined' && 'BroadcastChannel' in window
    ? new BroadcastChannel('faktuflow_live_sync_v1')
    : null;

const listeners = new Set<() => void>();
let lastKnownRemoteStamp = '';

export function getCloudConfig(): CloudSyncConfig {
  if (DEFAULT_SUPABASE_URL && DEFAULT_SUPABASE_ANON_KEY) {
    return {
      supabaseUrl: DEFAULT_SUPABASE_URL.replace(/\/+$/, ''),
      supabaseAnonKey: DEFAULT_SUPABASE_ANON_KEY.trim(),
      enabled: true,
    };
  }
  try {
    const raw = localStorage.getItem(CLOUD_CFG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        supabaseUrl: String(parsed.supabaseUrl || '').replace(/\/+$/, ''),
        supabaseAnonKey: String(parsed.supabaseAnonKey || '').trim(),
        enabled: Boolean(parsed.supabaseUrl && parsed.supabaseAnonKey),
      };
    }
  } catch {}
  return { supabaseUrl: '', supabaseAnonKey: '', enabled: false };
}

export function saveCloudConfig(url: string, anonKey: string) {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  localStorage.setItem(
    CLOUD_CFG_KEY,
    JSON.stringify({
      supabaseUrl: cleanUrl,
      supabaseAnonKey: cleanKey,
      enabled: Boolean(cleanUrl && cleanKey),
    })
  );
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

async function pushKeyToCloud(key: string, jsonValue: string): Promise<void> {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return;
  try {
    const nowIso = new Date().toISOString();
    lastKnownRemoteStamp = nowIso;
    await fetch(`${cfg.supabaseUrl}/rest/v1/faktuflow_state?on_conflict=key`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.supabaseAnonKey,
        Authorization: `Bearer ${cfg.supabaseAnonKey}`,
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

export async function pullAllFromCloud(): Promise<boolean> {
  const cfg = getCloudConfig();
  if (!cfg.enabled) return false;
  try {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/faktuflow_state?select=key,payload,updated_at`, {
      headers: {
        apikey: cfg.supabaseAnonKey,
        Authorization: `Bearer ${cfg.supabaseAnonKey}`,
      },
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
    headers: {
      apikey: cleanKey,
      Authorization: `Bearer ${cleanKey}`,
    },
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(
      `Nie udało się połączyć z tabelą faktuflow_state (HTTP ${res.status}). Upewnij się, że wkleiłeś zapytanie SQL tworzące tabelę w Supabase SQL Editor. Szczegóły: ${txt.slice(0, 120)}`
    );
  }

  saveCloudConfig(cleanUrl, cleanKey);

  // Jesli chmura jest jeszcze pusta, wyslij biezacy stan lokalny jako punkt startowy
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
