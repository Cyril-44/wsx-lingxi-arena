export const loopback = (hostname: string) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname);

// 控制服务只接受来源，不接受路径、凭据或携带参数的地址。
export function backendOrigin(value: unknown, securePage: boolean): string {
  const invalid = '请填写完整的 HTTPS 地址，只包含域名和可选端口。';
  if (typeof value !== 'string' || !/^https?:\/\/[^/?#@\\\s]+\/?$/i.test(value.trim())) throw Error(invalid);
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw Error(invalid);
  }
  const local = loopback(url.hostname);
  if (url.protocol !== 'https:' && (securePage || !local)) throw Error(invalid);
  return url.origin;
}
