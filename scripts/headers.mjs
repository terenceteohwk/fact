// Security and caching headers, shared by server.mjs and the files written by scripts/build-site.mjs.
// Edit FRAME_ANCESTORS if the page is embedded in an iframe on another domain.
export const FRAME_ANCESTORS = "'self' https://www.beyondinsights.net https://beyondinsights.net";

export const SECURITY = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'", // the app sets a few inline style attributes for chart colours
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${FRAME_ANCESTORS}`,
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

// Cache rules by path. First match wins.
export const CACHE = [
  [/^\/(app|styles)\.[0-9a-f]{8}\.(js|css)$/, "public, max-age=31536000, immutable"],
  [/^\/fonts\//, "public, max-age=31536000, immutable"],
  [/^\/assets\//, "public, max-age=604800"],
  [/^\/(data\/|config\.js|index\.html|$)/, "no-cache"],
  [/.*/, "public, max-age=3600"],
];
