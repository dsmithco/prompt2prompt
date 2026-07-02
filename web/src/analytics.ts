/**
 * Cloudflare Web Analytics (free, cookie-less). Enabled only when a beacon
 * token is provided at build time via VITE_CF_BEACON_TOKEN, so forks and
 * local builds ship with analytics off by default.
 */
export function initAnalytics() {
  const token = import.meta.env.VITE_CF_BEACON_TOKEN as string | undefined;
  if (!token) return;
  const script = document.createElement("script");
  script.defer = true;
  script.src = "https://static.cloudflareinsights.com/beacon.min.js";
  script.setAttribute("data-cf-beacon", JSON.stringify({ token }));
  document.head.appendChild(script);
}
