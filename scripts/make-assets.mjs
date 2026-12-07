// One-off helper: makes right-sized logos and icons from the brand originals.
// Usage: node scripts/make-assets.mjs <folder with logo-white.png, logo-color.png, submark-color.png>
// Needs `sharp` (npm i -D sharp). Outputs are committed, so you only re-run this if the brand files change.
import sharp from "sharp";
const src = process.argv[2];
if (!src) { console.error("usage: node scripts/make-assets.mjs <originals folder>"); process.exit(1); }
const out = (process.env.OUT || new URL("../public/assets/", import.meta.url).pathname).replace(/\/?$/, "/");
// Header logo is shown 44px high, so 2x density is 88px high.
await sharp(`${src}/logo-white.png`).resize({ height: 88 }).png({ compressionLevel: 9, palette: true }).toFile(`${out}logo-white.png`);
await sharp(`${src}/logo-color.png`).resize({ height: 88 }).png({ compressionLevel: 9, palette: true }).toFile(`${out}logo-color.png`);
const sub = sharp(`${src}/submark-color.png`);
await sub.clone().resize(32, 32, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(`${out}favicon-32.png`);
await sub.clone().resize(192, 192, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toFile(`${out}icon-192.png`);
await sub.clone().resize(512, 512, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toFile(`${out}icon-512.png`);
await sub.clone().resize(180, 180, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toFile(`${out}apple-touch-icon.png`);
await sharp(`${src}/submark-color.png`).resize({ height: 64 }).png({ compressionLevel: 9 }).toFile(`${out}submark-color.png`);
console.log("assets written");
