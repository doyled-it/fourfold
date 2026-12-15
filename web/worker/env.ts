/** The subset of a Workers rate limiting binding that the handlers use. Tests inject a fake. */
export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  ASSETS: Fetcher;
  /** Kill switches: the feature runs only when the value is exactly "true". */
  RELAY_ENABLED?: string;
  PROXY_ENABLED?: string;
  FETCH_LIMITER?: RateLimiter;
  RELAY_LIMITER?: RateLimiter;
}
