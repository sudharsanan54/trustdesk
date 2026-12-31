export interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  API_ORIGIN: string;
  AUTH_URL: string;
  AUTH_KEY: string;
  API_LIMIT: Limiter;
  AUTH_LIMIT: Limiter;
}

export type AuthEnv = Pick<Env, 'AUTH_URL' | 'AUTH_KEY'>;
