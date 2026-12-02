# Hosting the docs and examples

The documentation and the example apps are plain static sites. `pnpm site` builds both into `site/`:

```
site/                        the documentation (this site)
site/examples/               landing page for the examples
site/examples/image-upscaler/   photo upscaler
site/examples/voice-to-text/    speech-to-text with subtitles
site/examples/playground/       every library feature
```

Models are not part of the site. Each visitor's browser downloads them from Hugging Face on first use and caches them for your origin only.

## GitHub Pages (automatic)

`.github/workflows/pages.yml` builds, tests and deploys the site on every push to `main`. To turn it on:

1. **Enable Pages.** Go to the repository's **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
2. **Push to `main`,** or run the workflow from the **Actions** tab. The docs appear at `https://arjunwadkarajay.github.io/ultimate-ai-connector/` and the apps at `https://arjunwadkarajay.github.io/ultimate-ai-connector/examples/`.

> **Private repositories.** GitHub Pages for a private repository needs a paid plan (GitHub Pro, Team or Enterprise). On the Free plan, make the repository public first. The published site is always public, even when the repository is not.

### Why the apps work on Pages without special headers

Multi-threaded WASM inference needs `SharedArrayBuffer`, which browsers only enable on *cross-origin isolated* pages: pages served with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. GitHub Pages cannot send custom headers.

The build therefore adds [coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker) (MIT) to each production page. On the first visit it registers a service worker that adds these headers and reloads the page once. The dev server sends the real headers, so it doesn't need the service worker. `pnpm test:e2e:apps` checks that the deployed setup becomes isolated.

If isolation fails, for example when a browser blocks service workers in private mode, the apps still work, just single-threaded and slower.

### Custom domain

When the site is served from the root of a domain, build with `BASE_PATH=/ pnpm site`. Then add the domain in **Settings → Pages → Custom domain**.

## Manual deploy (no Actions)

```bash
pnpm install
pnpm site                                # build into site/
npx gh-pages -d site -b gh-pages --dotfiles   # push site/ to a gh-pages branch
```

Then set **Settings → Pages → Source** to **Deploy from a branch** and choose `gh-pages` / root.

## Other static hosts

Any static host works. Hosts that let you set headers can skip the service worker reload; they serve the headers themselves:

| Host | How to add COOP/COEP |
|---|---|
| Netlify | `_headers` file: `/*` then `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` |
| Cloudflare Pages | The same `_headers` file |
| Vercel | `headers` in `vercel.json` |
| nginx | `add_header Cross-Origin-Opener-Policy same-origin; add_header Cross-Origin-Embedder-Policy require-corp;` |

Build with the base path the host uses. For most hosts that is `BASE_PATH=/ pnpm site`.

## Check the built site locally

```bash
pnpm site
node tests/apps/serve.mjs             # as GitHub Pages serves it: no headers, service worker path
node tests/apps/serve.mjs --headers   # as a host with COOP/COEP headers serves it
# open http://localhost:5180/ultimate-ai-connector/ and http://localhost:5180/ultimate-ai-connector/examples/
```
