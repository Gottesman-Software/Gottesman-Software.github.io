import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { routeMeta, siteOrigin } from "../src/route-meta.js";

const liveRouteEnabled =
  process.env.VITE_ENABLE_LIDMAS_LIVE_ROUTE === "1" ||
  process.env.VITE_ENABLE_LIDMAS_LIVE_ROUTE === "true";
const routes = [
  "/",
  "/software",
  "/studio",
  "/studio/schrosim",
  "/studio/lidmas",
  "/studio/game",
  ...(liveRouteEnabled ? ["/studio/lidmas-live"] : []),
  "/lab",
  "/research",
  "/team",
  "/privacy",
  "/support",
];
const source = join("dist", "index.html");
const baseHtml = readFileSync(source, "utf8");

function replaceMeta(html, attribute, key, content) {
  const pattern = new RegExp(`<meta\\s+${attribute}=["']${key}["'][^>]*>`, "i");
  const tag = `<meta ${attribute}="${key}" content="${content}">`;
  return pattern.test(html) ? html.replace(pattern, tag) : html.replace("</head>", `  ${tag}\n  </head>`);
}

function renderRoute(route) {
  // "/support" is kept as an address for old links; it shows the Research page.
  const canonicalRoute = route === "/support" ? "/research" : route;
  const meta = routeMeta[canonicalRoute] || routeMeta["/"];
  const url = `${siteOrigin}${canonicalRoute === "/" ? "/" : canonicalRoute}`;
  let html = baseHtml
    .replace(/<title>.*?<\/title>/i, `<title>${meta.title}</title>`)
    .replace(/<link\s+rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${url}">`);

  // The hero image is only used on the home page; do not preload it elsewhere.
  if (route !== "/") {
    html = html.replace(/\s*<link\s+rel=["']preload["'][^>]*hero-photonic-lab[^>]*>/i, "");
  }

  html = replaceMeta(html, "name", "description", meta.description);
  html = replaceMeta(html, "property", "og:title", meta.title);
  html = replaceMeta(html, "property", "og:description", meta.description);
  html = replaceMeta(html, "property", "og:url", url);
  html = replaceMeta(html, "name", "twitter:title", meta.title);
  html = replaceMeta(html, "name", "twitter:description", meta.description);
  return html;
}

for (const route of routes) {
  if (route === "/") continue;
  const target = join("dist", route.slice(1), "index.html");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, renderRoute(route));
}

writeFileSync(
  join("dist", "404.html"),
  replaceMeta(renderRoute("/"), "name", "robots", "noindex"),
);
