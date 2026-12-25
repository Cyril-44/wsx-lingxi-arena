import type { FastifyInstance } from 'fastify';
import type { Database } from './database';
import { trafficReport, saveTraffic } from './traffic-store';
import { meter } from './game/meter';

export function traffic(app: FastifyInstance, db: Database) {
  const usage = meter();
  const { count, packet, frame, pong, backlog, pending } = usage;
  app.addHook('onResponse', async (req, reply) => {
    const path = req.routeOptions.url;
    const kind =
      path === '/cards'
        ? req.url.includes('manifest=1')
          ? '角色目录'
          : '角色图片'
        : path === '/profile'
          ? '账号'
          : path?.startsWith('/admin')
            ? '管理'
            : '其他';
    const length = (v: unknown) => Math.max(0, Number(v) || 0);
    count(
      'HTTP ' + kind,
      length(req.headers['content-length']),
      length(reply.raw.getHeader('content-length')),
      1,
      1,
    );
  });
  function flush() {
    if (pending.size) saveTraffic(db, pending.values());
    usage.clear();
  }
  const timer = setInterval(() => {
    try {
      flush();
    } catch {
      console.warn('Network statistics flush failed');
    }
  }, 30000);
  timer.unref();
  function snapshot() {
    return { ...usage.snapshot(), ...trafficReport(db, Date.now(), [...pending.values()]) };
  }
  return {
    snapshot,
    packet,
    flush,
    stop() {
      clearInterval(timer);
      flush();
    },
    frame,
    pong,
    backlog,
  };
}
export type Traffic = ReturnType<typeof traffic>;
