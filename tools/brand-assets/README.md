# Brand assets (sources)

Temporary until SPBK sends their logo file. Everything here uses confirmed facts only.

| Source | Output |
|---|---|
| `icon.svg` (wave + ladder mark on navy) | `backend/static/icons/icon.svg` (copy), `icon-512.png`, `apple-touch-icon.png` (180 px, solid navy), `backend/public/favicon.ico` (16/32/48) |
| `og-default.html` | `backend/static/og/default.png`, the 1200×630 share image (`og:image`) |

## Regenerate

1. Serve this folder: `python -m http.server 8766` (from here).
2. In a browser at exactly **1200×630**, open `http://127.0.0.1:8766/og-default.html`, wait for fonts, and screenshot the viewport to `backend/static/og/default.png`.
3. Render `icon.svg` at 512×512 with a transparent background, then with Pillow: flatten onto `#0B1D2C` and resize to 180 for `apple-touch-icon.png`; save the transparent one as `favicon.ico` with sizes 16, 32, 48.

When the real logo arrives: replace the mark in both sources, regenerate, and keep the share image free of numbers SPBK hasn't confirmed.
