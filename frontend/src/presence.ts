import { endpoints } from './config';
export function joinPresence(report: (count: number | false | null) => void) {
  let ws: WebSocket | undefined, retry: number;
  report(null);
  function start() {
    if (!endpoints.rooms) return report(false);
    const socket = (ws = new WebSocket(endpoints.rooms));
    socket.onopen = () => socket.send(JSON.stringify({ type: 'presence' }));
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.type === 'count' && Number.isInteger(m.count)) report(m.count);
    };
    socket.onclose = () => {
      if (ws !== socket) return;
      report(false);
      retry = window.setTimeout(start, 5000);
    };
  }
  start();
  return () => {
    clearTimeout(retry);
    const old = ws;
    ws = undefined;
    old?.close();
  };
}
