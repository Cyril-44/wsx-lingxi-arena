import { path } from '../../shared/protocol';
export const endpoints = { profile: '', rooms: '' };
export async function configure() {
  if (location.protocol === 'file:') return;
  const response = await fetch('./config.json', { cache: 'no-store' });
  if (!response.ok) throw Error('无法读取 config.json');
  const { backend, accountOrigins } = await response.json();
  if (typeof backend !== 'string') throw Error('backend 地址配置无效');
  const base = new URL(backend || location.origin);
  if (
    !['http:', 'https:'].includes(base.protocol) ||
    base.username ||
    base.password ||
    (location.protocol === 'https:' && base.protocol !== 'https:')
  )
    throw Error('请检查后端地址和 HTTPS 配置');
  const accountBase = new URL(accountOrigins?.[location.origin] || base.origin);
  if (accountBase.origin !== base.origin && (accountBase.protocol !== 'https:' || accountBase.username || accountBase.password))
    throw Error('账号地址配置无效');
  endpoints.profile = accountBase.origin + '/profile';
  endpoints.rooms = base.origin.replace(/^http/, 'ws') + path;
}

try {
  await configure();
} catch (error) {
  console.warn('联机配置不可用，仍可离线练习', error);
}
