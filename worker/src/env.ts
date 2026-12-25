import type { D1Database, DurableObjectNamespace } from '@cloudflare/workers-types';

export interface Env {
  DB: D1Database;
  AUTH: DurableObjectNamespace;
  LOBBY: DurableObjectNamespace;
  ADMIN_ID?: string;
  ADMIN_NAME?: string;
  ADMIN_TOKEN?: string;
  GAME_SECRET?: string;
  GAME_URL?: string;
  FRONTEND_ORIGINS?: string;
}
