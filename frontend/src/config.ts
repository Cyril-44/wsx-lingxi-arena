import { routes } from '../../shared/routes';
import { backendOrigin, loopback } from './backend-address';

export const statusPage = 'https://stats.uptimerobot.com/Fe71FWAEh6';

// The Pages build owns the default. The old account origin is only a password
// derivation namespace, never a fallback when Worker requests fail.
const worker: string = import.meta.env.ARENA_BACKEND;
const migratedOrigin: string = import.meta.env.ARENA_CREDENTIAL_ORIGIN;
const path = new URL('.', location.href).pathname;
const key = 'lx.control.' + path;
const legacyKey = 'lx.backend.' + path;
const normalize = (value: unknown) => backendOrigin(value, location.protocol === 'https:');

async function defaultServer() {
  if (location.protocol === 'file:') return '';
  if (import.meta.env.DEV) return location.origin;
  if (location.protocol !== 'http:' || !loopback(location.hostname)) return worker;

  // The local Wrangler test site chooses a fresh loopback port on each run.
  try {
    const response = await fetch('./config.json', {
      cache: 'no-store',
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) {
      const origin = normalize((await response.json()).backend);
      if (loopback(new URL(origin).hostname)) return origin;
    }
  } catch {
    // A local test must never fall through to the public service.
  }
  return '';
}

function readSelection(fallback: string) {
  if (location.protocol === 'file:') return '';
  try {
    const selected = localStorage.getItem(key);
    const legacy = selected === null ? localStorage.getItem(legacyKey) : null;
    const value = selected ?? legacy;
    if (!value) return '';
    const origin = normalize(value);
    // Old versions could persist the former default as an override. Keep other
    // custom servers and distinguish a deliberate new choice from that residue.
    const custom = origin === fallback || (legacy && origin === migratedOrigin) ? '' : origin;
    if (legacy) {
      if (custom) localStorage.setItem(key, custom);
      localStorage.removeItem(legacyKey);
    }
    return custom;
  } catch {
    return '';
  }
}

export let recommended = '';
export let custom = '';
export let current = '';
export let credentialOrigin: string | undefined;
export const configReady = defaultServer().then((origin) => {
  recommended = origin;
  custom = readSelection(origin);
  current = custom || recommended;
  if (current === worker && migratedOrigin) credentialOrigin = migratedOrigin;
});
export const endpoints = {
  get profile() {
    return current ? current + routes.profile : '';
  },
  get rooms() {
    return current ? current.replace(/^http/, 'ws') + routes.rooms : '';
  },
};

export function selectBackend(value: string | null) {
  const next = value === null ? '' : normalize(value);
  try {
    localStorage.removeItem(legacyKey);
    if (next && next !== recommended) localStorage.setItem(key, next);
    else localStorage.removeItem(key);
  } catch {
    throw Error('浏览器无法保存设置，请允许本站保存数据。');
  }
  location.reload();
}
