# Gottesman Software

Open-source research software website for Gottesman Software.

This repository hosts the organization website published through GitHub Pages at:

```text
https://gottesman-software.github.io/
```

## Development

```bash
cd site
npm install
npm run dev
```

## Build

```bash
cd site
npm run build
```

The Vite source lives in `site/`. GitHub Pages is deployed by the `Deploy GitHub Pages` workflow, which builds `site/` and publishes `site/dist`. The repository root holds no built site; in the repository's Pages settings the source must be **GitHub Actions**, not a branch.
