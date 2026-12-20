import { routes } from '../../shared/routes';
import { backendOrigin } from './backend-address';

const key = 'lx.backend.' + new URL('.', location.href).pathname;
const normalize = (value: unknown) => backendOrigin(value, location.protocol === 'https:');
async function recommendation() {
  if (location.protocol === 'file:') return '';
  if (import.meta.env.DEV) return location.origin;
  try {
    const response = await fetch('./config.json', {
      cache: 'no-store', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(3000),
    });
    if (response.ok) return normalize((await response.json()).backend);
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
export const recommended = await recommendation();
export const custom = override();
export const current = custom || recommended;
export const endpoints = {
  profile: current ? current + routes.profile : '',
  rooms: current ? current.replace(/^http/, 'ws') + routes.rooms : '',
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
