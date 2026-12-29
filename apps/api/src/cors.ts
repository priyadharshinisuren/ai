/**
 * Allowed browser origins for REST + Socket.IO.
 *
 * Set WEB_ORIGIN to a comma-separated list in production, e.g.
 *   WEB_ORIGIN=https://shopon.vercel.app,https://www.example.com
 * Unset (local dev) allows any origin so a phone/browser on the LAN
 * can connect. Native mobile apps are not subject to CORS either way.
 */
export function corsOrigins(): string[] | '*' {
  const raw = process.env.WEB_ORIGIN?.trim();
  if (!raw) return '*';
  const origins = raw
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return origins.length > 0 ? origins : '*';
}
