import { build } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright-core';
import { history } from '../../shared/test/history.ts';
import { modes } from '../../shared/test/scenario.ts';

declare global {
  interface Window {
    engine: { history: typeof history };
  }
}
const code = (
  await build({
    entryPoints: ['shared/test/history.ts'],
    bundle: true,
    format: 'iife',
    globalName: 'engine',
    write: false,
    target: 'es2022',
  })
).outputFiles[0].text;
const steps = Number(process.argv[2] ?? 100000);
const runs = modes.map((mode) => ({
  mode,
  steps: mode === 'tower' || mode === 'duel' ? steps : Math.min(steps, 3600),
}));
function difference(a: unknown, b: unknown, path = 'state'): string | undefined {
  if (Object.is(a, b)) return;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const delta = difference(Reflect.get(a, key), Reflect.get(b, key), path + '.' + key);
      if (delta) return delta;
    }
    return;
  }
  return path + ' ' + String(a) + ' vs ' + String(b);
}
const results = await Promise.allSettled(
  [chromium, firefox, webkit].map(async (engine) => {
    const browser = await engine.launch({
      executablePath:
        engine === chromium ? process.env.CHROME_PATH : engine === webkit ? process.env.WK_PATH : undefined,
      env:
        engine === webkit && process.env.WK
          ? {
              ...process.env,
              WEBKIT_EXEC_PATH: process.env.WK + '/bin',
              WEBKIT_INJECTED_BUNDLE_PATH: process.env.WK + '/lib',
              WEBKIT_INSPECTOR_RESOURCES_PATH: process.env.WK + '/share',
              LD_LIBRARY_PATH:
                process.env.WK + '/lib:' + process.env.WK + '/sys/lib:' + process.env.LD_LIBRARY_PATH,
            }
          : undefined,
      args: engine === chromium ? ['--no-sandbox'] : [],
    });
    try {
      const page = await browser.newPage();
      await page.addScriptTag({ content: code });
      for (const run of runs) {
        const { mode, steps } = run;
        const runRemote = (inspect = 0) =>
          page.evaluate(({ mode, steps, inspect }) => window.engine.history(mode, steps, 180, inspect), {
            mode,
            steps,
            inspect,
          });
        const remote = runRemote();
        const local = history(mode, steps).trace;
        const { trace } = await remote;
        const bad = local.findIndex((x, i) => x !== trace[i]);
        if (bad >= 0) {
          const end = Math.min(steps, (bad + 1) * 180);
          const details = await page.evaluate(({ mode, end }) => window.engine.history(mode, end, 1).trace, {
            mode,
            end,
          });
          const first = history(mode, end, 1).trace.findIndex((x, i) => x !== details[i]) + 1;
          throw Error(
            engine.name() +
              ' ' +
              mode +
              ' step ' +
              first +
              ' ' +
              difference(
                JSON.parse(history(mode, steps, 180, first).state),
                JSON.parse((await runRemote(first)).state),
              ),
          );
        }
        console.log(engine.name(), browser.version(), mode, steps, trace.at(-1));
      }
    } finally {
      await browser.close();
    }
  }),
);
for (const o of results)
  if (o.status === 'rejected') {
    console.error(o.reason);
    process.exitCode = 1;
  }
