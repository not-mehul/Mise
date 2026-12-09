// Renders Mise's launcher icon from assets/icon-source.svg (`npm run icons`),
// then rebuild the app. The SVG is drawn on Android's 108dp adaptive canvas,
// with a #background and a #foreground group:
//
//   mipmap-anydpi/ic_launcher.xml        the adaptive icon (Mise needs Android 10, so no legacy PNGs)
//   mipmap-*/ic_launcher_background.png  the Dusk ground and its glow
//   mipmap-*/ic_launcher_foreground.png  plate, leaf and glyph (also the Android 12+ splash icon)
//   mipmap-*/ic_launcher_monochrome.png  the foreground in one colour, for themed icons (Android 13+)
//   assets/icon.png                      512px, masked to a rounded square, for the README and releases

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const res = new URL('android/app/src/main/res/', root);
const source = await readFile(new URL('assets/icon-source.svg', root), 'utf8');

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const CANVAS = 108;

/** The inside of `<g id="…">`, with any groups nested in it. */
function group(id) {
  const open = source.indexOf(`<g id="${id}">`);
  if (open < 0) throw new Error(`assets/icon-source.svg needs a <g id="${id}"> group`);
  const start = source.indexOf('>', open) + 1;
  let depth = 1;
  const tag = /<(\/?)g\b[^>]*?(\/?)>/g;
  tag.lastIndex = start;
  for (let m; (m = tag.exec(source)); ) {
    if (m[2]) continue;
    depth += m[1] ? -1 : 1;
    if (depth === 0) return source.slice(start, m.index);
  }
  throw new Error(`<g id="${id}"> is not closed`);
}

const defs = source.match(/<defs>[\s\S]*?<\/defs>/)?.[0] ?? '';
const background = group('background');
const foreground = group('foreground');
// Themed icons take only the shape: everything white, keeping its opacity; the
// leaf's vein would be a dark line on the launcher's tint, so it goes.
const monochrome = foreground
  .replace(/<path class="vein"[^>]*\/>/g, '')
  .replace(/(fill|stroke)="#[0-9a-fA-F]{3,8}"/g, '$1="#ffffff"');

const svg = (body, px, viewBox = `0 0 ${CANVAS} ${CANVAS}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${viewBox}">${defs}${body}</svg>`;
const png = (markup) => sharp(Buffer.from(markup)).png({ compressionLevel: 9 });

for (const [name, density] of Object.entries(DENSITIES)) {
  const dir = new URL(`mipmap-${name}/`, res);
  await mkdir(dir, { recursive: true });
  const px = Math.round(CANVAS * density);
  await png(svg(background, px)).toFile(fileURLToPath(new URL('ic_launcher_background.png', dir)));
  await png(svg(foreground, px)).toFile(fileURLToPath(new URL('ic_launcher_foreground.png', dir)));
  await png(svg(monochrome, px)).toFile(fileURLToPath(new URL('ic_launcher_monochrome.png', dir)));
  // The legacy square icon, from before adaptive icons; nothing Mise runs on uses it.
  await rm(new URL('ic_launcher.png', dir), { force: true });
  console.log(`mipmap-${name}: ${px}px layers`);
}

await rm(new URL('mipmap-anydpi-v26/', res), { recursive: true, force: true });
await mkdir(new URL('mipmap-anydpi/', res), { recursive: true });
await writeFile(
  new URL('mipmap-anydpi/ic_launcher.xml', res),
  `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by scripts/build-icons.mjs from assets/icon-source.svg. -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
`,
);

// The icon as a launcher shows it: the middle 72dp, in a rounded square.
const shown = `<clipPath id="mask"><rect x="18" y="18" width="72" height="72" rx="16"/></clipPath>`;
await png(svg(`<defs>${shown}</defs><g clip-path="url(#mask)">${background}${foreground}</g>`, 512, '18 18 72 72')).toFile(
  fileURLToPath(new URL('assets/icon.png', root)),
);
console.log('assets/icon.png: 512px');
