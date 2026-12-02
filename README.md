# Braille Icon Generator

Standalone web app to generate Unicode Braille art from open-source icon catalogs or user-uploaded images. The application runs entirely in the browser and uses the native `<canvas>` API to rasterize SVGs or images before converting them to Braille characters.

## Technologies

- SvelteKit 2
- Svelte 5
- TypeScript
- Vite
- Tailwind CSS 4 with `@tailwindcss/vite`
- Browser Canvas API
- Vitest
- Playwright
- ESLint
- Prettier
- `svelte-check`

## Included Catalogs

- `simple-icons`: Open-source brands and logos.
- `lucide-static`: Lucide icons generated from the installed SVGs.
- `@mdi/js`: Material Design Icons from Pictogrammers.
- Local upload: SVG, PNG, JPEG, and WebP processed entirely on the client side.

Lucide catalog is generated with:

```sh
npm run generate:lucide
```

This creates `src/lib/icons/generated/lucide-catalog.ts` from `node_modules/lucide-static/icons`.

## Features

- Local search by name or icon ID.
- Tabs for `simple-icons`, Lucide, MDI, and Upload.
- Visual preview of the selected icon.
- Monospaced Unicode Braille preview.
- Controls for:
  - Columns
  - Rows
  - Conversion mode for uploads (brightness for raster images, transparency for SVGs by default)
  - Threshold
  - Invert colors
  - Fit (`contain` or `cover`)
  - Padding
  - Trim whitespace
- Image uploads processed completely in the browser.
- Export options:
  - Plain Braille text
  - `.txt` file
  - TypeScript template string
  - JSON containing metadata, source, and options

## Installation

Requirements:

- Node.js 22 or higher
- npm 10 or higher

Install dependencies:

```sh
npm install
```

Start the development server:

```sh
npm run dev
```

Open the URL printed by Vite, usually:

```txt
http://localhost:5173/
```

## Usage

1. Select a catalog: `simple-icons`, Lucide, MDI, or Upload.
2. Search by name or ID.
3. Select an icon from the list.
4. Adjust columns, rows, threshold, invert, fit, padding, or trim whitespace.
5. Copy or download the result from the Export section once the preview is ready.

Brightness mode turns dark pixels into dots and treats transparent areas as white. Use Transparency mode to preserve the silhouette of an icon.

Each catalog loads when its tab first opens and stays available for the session. Search runs across the entire active catalog. The visual list displays results in chunks to prevent rendering thousands of SVGs at once.

## Scripts

```sh
npm run dev              # development server
npm run build            # production build
npm run preview          # preview production build
npm run check            # svelte-check + SvelteKit sync
npm run lint             # Prettier check + ESLint
npm run format           # format the codebase
npm run test             # unit tests with Vitest
npm run test:e2e         # E2E tests with Playwright
npm run generate:lucide  # regenerate the entire Lucide catalog
```

## Verification

Before publishing changes:

```sh
npm run check
npm run lint
npm run test
npm run build
```

For E2E:

```sh
npx playwright install chromium
npm run test:e2e
```

## Architecture

- `src/lib/braille/generator.ts`: standalone Braille generator.
- `src/lib/icons/`: catalog adapters.
- `src/lib/icons/generated/lucide-catalog.ts`: generated Lucide catalog.
- `src/routes/+page.svelte`: main workbench.
- `tests/e2e/`: user tests with Playwright.

The generator does not depend on external local scripts or other repositories. The project can be moved to another folder or repository while preserving its functionality.
