// Same binary64 operations on each engine. Reduce to a single octant before
// evaluating series, avoiding platform libm differences at collision edges.
const quarter = Math.PI / 2;
function wave(angle: number, shift: number) {
  const n = Math.round(angle / quarter);
  const x = angle - n * quarter,
    z = x * x,
    k = (n + shift) & 3;
  let term = k & 1 ? 1 : x,
    sum = term;
  for (let i = k & 1 ? 2 : 3; i <= 17; i += 2) {
    term *= -z / (i * (i - 1));
    sum += term;
  }
  return k >= 2 ? -sum : sum;
}
export const sin = (x: number) => wave(x, 0);
export const cos = (x: number) => wave(x, 1);
export const hypot = (x: number, y: number) => Math.sqrt(x * x + y * y);
export function atan2(y: number, x: number) {
  if (y === 0) return x < 0 || Object.is(x, -0) ? (Object.is(y, -0) ? -Math.PI : Math.PI) : y;
  const a = Math.abs(x),
    b = Math.abs(y);
  let t = a < b ? a / b : b / a;
  const rotate = t > 0.41421356237309503;
  if (rotate) t = (t - 1) / (1 + t);
  let sum = 0;
  for (let j = 41; j >= 1; j -= 2) sum = 1 / j - t * t * sum;
  let angle = t * sum + (rotate ? Math.PI / 4 : 0);
  if (a < b) angle = quarter - angle;
  if (x < 0) angle = Math.PI - angle;
  return y < 0 ? -angle : angle;
}
