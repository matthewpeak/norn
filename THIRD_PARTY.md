# What comes from others

Everything below may be used, changed and shared, for money or not. The code of Norn itself is under the MIT License (`LICENSE`).

## Inside the site you publish

| What | License | What it asks for |
| --- | --- | --- |
| Three.js r170, cut down to what is used (`app/vendor/three.bundle.js`) | MIT | Keep `app/vendor/LICENSE-Three.txt` with it. |
| Instrument Serif (`app/fonts/`) | SIL Open Font License 1.1 | Keep `app/fonts/LICENSE-Instrument-Serif.txt` with it. The font may not be sold by itself. |
| Map shapes: world-atlas 2.0.2 and us-atlas 3.0.1, by Michael Bostock | ISC | Keep `app/vendor/LICENSE-Maps.txt` with them. |
| The data inside those shapes: Natural Earth and the U.S. Census Bureau | Public domain | Nothing. The map credits them in small type all the same. |

The build copies these notices into the site, so nothing more is needed.

## Used to build or host it, and not part of the pages

| What | License | What it asks for |
| --- | --- | --- |
| esbuild | MIT | Nothing, unless you pass esbuild itself on. |
| sharp (optional, for small pictures and icons) | Apache-2.0, with libvips under LGPL-3.0-or-later | Nothing, unless you pass sharp itself on. |
| @vercel/functions (only in the folder made by `npm run vercel`) | Apache-2.0 | Nothing. Vercel installs it. |

## In the pictures of the demo family

The sample documents were drawn for this project, with Homemade Apple and Special Elite (Apache-2.0), and IM Fell English and Pinyon Script (SIL Open Font License 1.1). Pictures made with a font carry no conditions, and the fonts themselves are not in this repository.
