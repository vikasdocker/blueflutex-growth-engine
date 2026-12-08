const API_BASE = import.meta.env.VITE_API_BASE || "/api";
export async function apiRequest(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json", ...(init?.headers as Record<string, string> | undefined) };
  const raw = String(input);
  let url = raw;
  if (raw.startsWith("/auth") || raw.startsWith("/health")) {
    url = raw;
  } else if (raw.startsWith("http")) {
    url = raw;
  } else if (raw.startsWith("/api/")) {
    // pages already pass /api/...; avoid double-prefix
    url = raw;
  } else if (raw.startsWith("/")) {
    url = `${API_BASE}${raw}`;
  } else {
    url = `${API_BASE}/${raw}`;
  }
  return fetch(url, { ...init, headers, credentials: "include" });
}
export async function apiJson<T = unknown>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const res = await apiRequest(input, init);
  if (!res.ok) {
    let detail = res.statusText;
    try { const j = await res.json(); detail = (j && (j.message || j.error)) || JSON.stringify(j); } catch {}
    throw new Error(`API ${res.status}: ${detail}`);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return text ? JSON.parse(text) as T : (undefined as T);
}
export const get = <T = unknown>(path: string, params?: URLSearchParams) => apiJson<T>(params ? `${path}?${params.toString()}` : path, { method: "GET" });
export const post = <T = unknown>(path: string, body: unknown) => apiJson<T>(path, { method: "POST", body: JSON.stringify(body) });
export const put = <T = unknown>(path: string, body: unknown) => apiJson<T>(path, { method: "PUT", body: JSON.stringify(body) });
export const patch = <T = unknown>(path: string, body: unknown) => apiJson<T>(path, { method: "PATCH", body: JSON.stringify(body) });
export const del = <T = unknown>(path: string) => apiJson<T>(path, { method: "DELETE" });
