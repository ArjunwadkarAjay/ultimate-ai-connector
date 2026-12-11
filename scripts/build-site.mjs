#!/usr/bin/env node
/**
 * Build the documentation and every example app into one static site for GitHub Pages (or any static host):
 *
 *   site/                      the documentation site (VitePress)
 *   site/examples/index.html   landing page linking the apps
 *   site/examples/<app>/       each app, built with the right base path
 *
 * BASE_PATH defaults to /<repo name>/ (GitHub Pages project sites). Set BASE_PATH=/ for a custom domain.
 * Run `pnpm build:libs` first (`pnpm site` does both). Pass --no-docs to build only the examples.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'site');
const repo = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'ultimate-ai-connector';
const base = (process.env.BASE_PATH ?? `/${repo}/`).replace(/\/?$/, '/');

export const APPS = [
    { dir: 'image-upscaler', title: 'Image upscaler', icon: '🖼️', text: 'Make photos sharper and 2–4× larger with a super-resolution model (Swin2SR) on your GPU or CPU.' },
    { dir: 'voice-to-text', title: 'Voice to text', icon: '🎙️', text: 'Record or upload audio and get a transcript and subtitles with Whisper, privately in your browser.' },
    { dir: 'playground', title: 'Feature playground', icon: '🧪', text: 'Every feature: chat, device routing, speech, vision, embeddings, image generation, storage and benchmarks.' },
];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

if (!process.argv.includes('--no-docs')) {
    console.log(`\n▶ building the documentation with base ${base}`);
    execFileSync('pnpm', ['--filter', 'docs', 'run', 'build'], { cwd: root, stdio: 'inherit', env: { ...process.env, DOCS_BASE: base } });
    cpSync(path.join(root, 'docs', '.vitepress', 'dist'), out, { recursive: true });
}

const examples = path.join(out, 'examples');
mkdirSync(examples, { recursive: true });
for (const app of APPS) {
    const appDir = path.join(root, 'apps', app.dir);
    console.log(`\n▶ building ${app.dir} with base ${base}examples/${app.dir}/`);
    execFileSync('pnpm', ['run', 'build'], { cwd: appDir, stdio: 'inherit', env: { ...process.env, BASE_PATH: `${base}examples/${app.dir}/` } });
    cpSync(path.join(appDir, 'dist'), path.join(examples, app.dir), { recursive: true });
}

const cards = APPS.map(app => `
      <a class="card" href="./${app.dir}/">
        <span class="icon">${app.icon}</span>
        <h2>${app.title}</h2>
        <p>${app.text}</p>
      </a>`).join('');

writeFileSync(path.join(examples, 'index.html'), `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Examples</title>
  <meta name="description" content="On-device AI examples: image upscaling, speech-to-text and a full feature playground. Models run in your browser." />
  <style>
    :root { --bg: #f7f7f8; --fg: #16161a; --muted: #5c5c66; --card: #fff; --line: #e3e3e8; --accent: #4f46e5; }
    @media (prefers-color-scheme: dark) { :root { --bg: #111114; --fg: #ececf1; --muted: #a0a0ab; --card: #1b1b20; --line: #2c2c33; --accent: #8b85ff; } }
    * { box-sizing: border-box; }
    body { margin: 0; font: 16px/1.5 system-ui, sans-serif; background: var(--bg); color: var(--fg); }
    main { max-width: 960px; margin: 0 auto; padding: 48px 16px; }
    h1 { margin: 0 0 8px; font-size: 2rem; }
    .lead { color: var(--muted); margin: 0 0 32px; max-width: 60ch; }
    .grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
    .card { display: block; padding: 20px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); color: inherit; text-decoration: none; }
    .card:hover { border-color: var(--accent); }
    .card h2 { margin: 8px 0 4px; font-size: 1.15rem; }
    .card p { margin: 0; color: var(--muted); font-size: .95rem; }
    .icon { font-size: 1.6rem; }
    footer { margin-top: 40px; color: var(--muted); font-size: .9rem; }
    a { color: var(--accent); }
  </style>
</head>
<body>
  <main>
    <h1>Examples</h1>
    <p class="lead">Each app runs its AI model on your own device. Nothing you open here is uploaded. The first run downloads the model once; after that it works offline.</p>
    <div class="grid">${cards}
    </div>
    <footer>
      Built with <a href="../">the Universal AI Connector</a> ·
      <a href="https://github.com/ArjunwadkarAjay/ultimate-ai-connector/tree/main/apps">Source</a> ·
      Best in Chrome or Edge with WebGPU; other browsers use the CPU.
    </footer>
  </main>
</body>
</html>
`);
writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`\n✓ site written to ${path.relative(root, out)}/ (base ${base}, examples at ${base}examples/)`);
