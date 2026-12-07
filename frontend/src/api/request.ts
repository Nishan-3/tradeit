export function apiRequest(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  const method = (options.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    headers.set("X-TradeIt-Request", "1");
  }
  const origin = import.meta.env.VITE_API_ORIGIN || "";
  return fetch(origin + path, { ...options, headers });
}
