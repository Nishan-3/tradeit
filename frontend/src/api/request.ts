export function apiRequest(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  const method = (options.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    headers.set("X-TradeIt-Request", "1");
  }
  return fetch(path, { ...options, headers });
}
