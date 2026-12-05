/**
 * Vercel catch-all: /api/v1/* → the shared catalogue router.
 *
 * /api/v1/catalog?type=mod → /api/catalog?type=mod (Vercel's catch-all shape).
 *
 * The router itself lives in ../catalog.mjs and is mounted unchanged by
 * vite.config.ts (dev + preview) and server.mjs (self-hosting), so there is a
 * single implementation of every upstream call and offline fallback.
 */
import { catalogApi } from "../catalog.mjs";

const handler = catalogApi();

export default function catalogue(req, res) {
  // Vercel passes the remaining path in req.query.route; restore the URL shape
  // the router expects.
  const raw = req.query?.route;
  const rest = Array.isArray(raw) ? raw.join("/") : raw || "";
  const queryIndex = (req.url || "").indexOf("?");
  const search = queryIndex >= 0 ? req.url.slice(queryIndex) : "";
  req.url = `/api/${rest}${search}`;
  return handler(req, res, () => {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "not found" }));
  });
}
