import { routes } from '../../shared/routes';
import { backendOrigin } from './backend-address';

export const statusPage = 'https://stats.uptimerobot.com/Fe71FWAEh6';

const key = 'lx.backend.' + new URL('.', location.href).pathname;
const normalize = (value: unknown) => backendOrigin(value, location.protocol === 'https:');
export let credentialOrigin: string | undefined;
async function recommendation() {
  if (location.protocol === 'file:') return '';
  if (import.meta.env.DEV) return location.origin;
  try {
    const response = await fetch('./config.json', {
      cache: 'no-store',
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) {
      const config = await response.json();
      if (!config.backend) return '';
      const backend = normalize(config.backend);
      // Only the trusted Pages configuration can opt into the original account namespace.
      if (config.credentialOrigin && (!custom || custom === backend)) credentialOrigin = normalize(config.credentialOrigin);
      return backend;
    }
  } catch {
    // 静态配置不可用时，仍然允许自定义连接和单机对战。
  }
  return '';
}
function override() {
  if (location.protocol === 'file:') return '';
  try {
    const saved = localStorage.getItem(key);
    return saved ? normalize(saved) : '';
  } catch {
    return '';
  }
}
export let recommended = '';
export const custom = override();
export let current = custom;
export const configReady = recommendation().then((value) => {
  recommended = value;
  current = custom || recommended;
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
    if (next) localStorage.setItem(key, next);
    else localStorage.removeItem(key);
  } catch {
    throw Error('浏览器无法保存设置，请允许本站保存数据。');
  }
  location.reload();
}
