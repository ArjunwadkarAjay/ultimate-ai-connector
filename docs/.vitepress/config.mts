import { defineConfig } from 'vitepress';
import { withMermaid } from 'vitepress-plugin-mermaid';

// GitHub Pages serves this repo at /<repo>/; override with DOCS_BASE for another host.
const base = process.env.DOCS_BASE || '/ultimate-ai-connector/';
const repo = 'https://github.com/ArjunwadkarAjay/ultimate-ai-connector';

// Applied before first paint, so a reader's chosen accent never flashes the default.
const applyAccent = `try{var a=localStorage.getItem('uac-docs-accent');if(a)document.documentElement.dataset.accent=a}catch(e){}`;

export default withMermaid(defineConfig({
    base,
    lang: 'en-US',
    title: 'ultimate-ai-connector',
    description: 'Universal AI Connector: one API for on-device models, the user\'s own API key or AI account, and the AI agent on their computer.',
    // The archived benchmark reports are data, not pages.
    srcExclude: ['benchmark-results/**', 'node_modules/**'],
    // Folder pages are README.md (so they also read well on GitHub); serve them as index pages.
    rewrites: { 'README.md': 'index.md', ':dir/README.md': ':dir/index.md' },
    lastUpdated: true,
    head: [
        ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}logo.svg` }],
        ['meta', { name: 'theme-color', content: '#0d9488' }],
        ['script', {}, applyAccent],
    ],
    markdown: {
        theme: { light: 'github-light', dark: 'github-dark' },
    },
    themeConfig: {
        logo: '/logo.svg',
        siteTitle: 'ultimate-ai-connector',
        nav: [
            { text: 'Guide', link: '/getting-started', activeMatch: '^/(getting-started|configuration|tiers|models|tasks|react|cloud-options|accounts|agents|storage)' },
            { text: 'Sign in with your account', link: '/accounts' },
            { text: 'API', link: '/api-reference' },
            { text: 'Architecture', link: '/adr/', activeMatch: '^/(adr|c4|user-flows|ears|terms)' },
            {
                text: 'Try it',
                items: [
                    // VitePress adds `base` to links that start with '/'; adding it here as well
                    // produced /<repo>/<repo>/examples/ (404). The apps are separate static pages,
                    // so they open in a new tab rather than through the docs router.
                    { text: 'Playground', link: '/examples/playground/', target: '_blank' },
                    { text: 'All examples', link: '/examples/', target: '_blank' },
                ],
            },
        ],
        sidebar: [
            {
                text: 'Guide',
                items: [
                    { text: 'Introduction', link: '/' },
                    { text: 'Getting started', link: '/getting-started' },
                    { text: 'Configuration', link: '/configuration' },
                    { text: 'Device tiers', link: '/tiers' },
                    { text: 'Models & catalog', link: '/models' },
                    { text: 'Speech, vision, search & images', link: '/tasks' },
                    { text: 'React hooks & components', link: '/react' },
                    { text: 'Cloud options, usage & context', link: '/cloud-options' },
                ],
            },
            {
                text: 'Ways to connect',
                items: [
                    { text: 'Sign in with your account', link: '/accounts' },
                    { text: 'Local agents & your own key', link: '/agents' },
                    { text: 'Model storage & privacy', link: '/storage' },
                ],
            },
            {
                text: 'More',
                collapsed: true,
                items: [
                    { text: 'Repository layout', link: '/repositories' },
                    { text: 'Example apps', link: '/examples' },
                    { text: 'Hosting', link: '/hosting' },
                    { text: 'Testing', link: '/testing' },
                    { text: 'Benchmarks', link: '/benchmarks' },
                    { text: 'Core standalone', link: '/core-standalone' },
                ],
            },
            {
                text: 'Architecture',
                collapsed: true,
                items: [
                    { text: 'Terms', link: '/terms' },
                    { text: 'Decision records (ADR)', link: '/adr/' },
                    { text: 'C4 level 1: system context', link: '/c4/level-1-system-context' },
                    { text: 'C4 level 2: containers', link: '/c4/level-2-containers' },
                    { text: 'User flows', link: '/user-flows/' },
                    { text: 'Requirements (EARS)', link: '/ears/' },
                    { text: 'Router model families', link: '/router_llm_models' },
                    { text: 'Router logic & SLM resources', link: '/smart_router_slm_logic' },
                ],
            },
            {
                text: 'Reference',
                items: [{ text: 'API reference', link: '/api-reference' }],
            },
        ],
        search: { provider: 'local' },
        outline: { level: [2, 3], label: 'On this page' },
        editLink: { pattern: `${repo}/edit/main/docs/:path`, text: 'Edit this page on GitHub' },
        socialLinks: [{ icon: 'github', link: repo }],
        footer: { message: 'Released under the Apache-2.0 License.', copyright: 'ultimate-ai-connector' },
    },
    mermaid: {
        securityLevel: 'strict',
        // Measure labels with the page font, at a readable size; wide diagrams scroll instead of shrinking.
        fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
        themeVariables: { fontSize: '15px', fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif' },
        flowchart: { useMaxWidth: false, htmlLabels: true, padding: 12 },
    },
}));
