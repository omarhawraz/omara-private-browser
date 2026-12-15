# Omara Private Browser

A calm, zero-login Chromium privacy browser with built-in ad & tracker blocking, VPN/proxy controls, an encrypted local password vault, and offline Excel & Word workspaces.

- **Website & Download Guide:** https://omarhawraz.github.io/omara-private-browser/
- **Download Installers (Windows, macOS, Linux):** https://github.com/omarhawraz/omara-private-browser/releases/latest

## Key Features

- **Full Chromium Browser Engine:** YouTube, Gmail, WhatsApp Web, Google Docs, streaming, shopping, and online banking all work natively.
- **Automatic Network-Level Privacy Shield:** Blocks ad networks, analytics trackers, third-party social pixels, and tracking URL parameters (`utm_*`, `fbclid`, `gclid`) with HTTPS-only upgrades and Family Safe mode.
- **Built-in Excel & Word Studios:** Open, edit, and save `.xlsx`, `.csv`, and `.docx` files locally—even offline.
- **Zero-Login Privacy:** Encrypted local password vault (AES-256-GCM) and one-click **Burn** button to clear all tabs, cookies, cache, and browsing history instantly.
- **Simple 1-Click Installers:** Packaged with `electron-builder` for Windows (`.exe`), macOS (`.dmg`), and Linux (`.AppImage` / `.deb`).

## Easy Installation (For Everyday Users)

Visit the [Omara Private Browser website](https://omarhawraz.github.io/omara-private-browser/) or download the latest release directly from [GitHub Releases](https://github.com/omarhawraz/omara-private-browser/releases/latest):

- **Windows:** Double-click `Omara-Private-Browser-Setup-*.exe` (installs automatically and opens Omara).
- **macOS:** Open `Omara-Private-Browser-*.dmg` and drag **Omara** into **Applications**.
- **Linux:** Run the `.AppImage` or install the `.deb` package.

## Developer Commands

```bash
# Install dependencies
npm install

# Run the desktop browser in development mode
npm run desktop:dev

# Type-check & build both web UI and Electron main/preload bundles
npm run lint
npm run build

# Build platform installers locally
npm run dist:win    # Windows 1-click NSIS .exe
npm run dist:mac    # macOS .dmg (arm64 & x64)
npm run dist:linux  # Linux .AppImage & .deb
```

## Automated Releases & Website Deployment

- **Installers:** Push a version tag (e.g., `git tag v1.0.0 && git push origin v1.0.0`) or run the **Build & Release Installers** workflow in GitHub Actions to build and publish Windows, macOS, and Linux installers automatically.
- **Website:** Changes inside `website/` deploy automatically to GitHub Pages via `.github/workflows/deploy-website.yml`.
