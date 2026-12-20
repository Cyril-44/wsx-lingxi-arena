export const pref = <T extends string | number>(k: string, d: T): string | T => {
  try {
    return localStorage.getItem('lx.' + k) ?? d;
  } catch {
    return d;
  }
};
export const save = (k: string, v: string | number | boolean) => {
  try {
    localStorage.setItem('lx.' + k, String(v));
  } catch {}
};
