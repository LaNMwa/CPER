/**
 * Deployment-agnostic URL & asset path helpers.
 * Supports:
 *  - Full-stack root deployment (Vercel / Node / localhost: basePath = "")
 *  - GitHub Pages subpath static export (e.g. basePath = "/CPER")
 */

export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '');
export const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === '1';
export const API_ORIGIN = (process.env.NEXT_PUBLIC_API_ORIGIN ?? '').replace(/\/+$/, '');

export function withBasePath(assetPath: string): string {
  const normalized = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return `${BASE_PATH}${normalized}`;
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (API_ORIGIN) {
    return `${API_ORIGIN}${normalized}`;
  }
  return `${BASE_PATH}${normalized}`;
}

/**
 * Bijective colon-free URL slug for problem routes (`actions/upload-pages-artifact` forbids `:` in filenames).
 *  - "uva:100"           <-> "uva-100"
 *  - "cpe:2025-12-09:5"  <-> "cpe-2025-12-09-5"
 */
export function toProblemSlug(problemId: string): string {
  return problemId.replace(/:/g, '-');
}

export function fromProblemSlug(slugOrId: string): string {
  const decoded = decodeURIComponent(slugOrId);
  if (decoded.includes(':')) return decoded;
  const uvaMatch = decoded.match(/^uva-(\d+)$/);
  if (uvaMatch) return `uva:${uvaMatch[1]}`;
  const cpeMatch = decoded.match(/^cpe-(\d{4}-\d{2}-\d{2})-(\d+)$/);
  if (cpeMatch) return `cpe:${cpeMatch[1]}:${cpeMatch[2]}`;
  return decoded;
}

export function problemHref(problemId: string): string {
  return `/problems/${toProblemSlug(problemId)}`;
}

export function contestSessionHref(sessionId: string, problemId?: string): string {
  const base = `/contest/session?id=${encodeURIComponent(sessionId)}`;
  return problemId ? `${base}&problem=${encodeURIComponent(problemId)}` : base;
}
