const RAW_API_BASE =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_API_BASE_URL) ||
  '';

const CLEAN_API_BASE = RAW_API_BASE.trim().replace(/\/+$/, '');

export function apiUrl(path: string): string {
  if (!path) return CLEAN_API_BASE || '/';
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return CLEAN_API_BASE ? `${CLEAN_API_BASE}${normalizedPath}` : normalizedPath;
}
