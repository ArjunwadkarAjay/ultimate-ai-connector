import { defaultTheme } from '@vuepress/theme-default'
import { defineUserConfig } from 'vuepress/cli'
import { viteBundler } from '@vuepress/bundler-vite'

export default defineUserConfig({
    bundler: viteBundler(),
    // The archived benchmark reports are data, not pages.
    pagePatterns: ['**/*.md', '!benchmark-results/**', '!.vuepress', '!node_modules'],
    title: 'ultimate-ai-connector',
    description: 'Universal AI Connector: one API for on-device models, your own API key and the AI agent on your computer.',
    // GitHub Pages serves this repo at /<repo>/; override with DOCS_BASE for another host.
    base: process.env.DOCS_BASE || '/ultimate-ai-connector/',
    theme: defaultTheme({
        repo: 'ArjunwadkarAjay/ultimate-ai-connector',
        docsDir: 'docs',
        docsBranch: 'main',
        navbar: [
            { text: 'Home', link: '/' },
            { text: 'Getting Started', link: '/getting-started' },
            { text: 'Config', link: '/configuration' },
            { text: 'Core Standalone', link: '/core-standalone' },
            { text: 'API Reference', link: '/api-reference' }
        ],
        sidebar: [
            {
                text: 'Guide',
                children: [
                    '/',
                    '/getting-started',
                    '/configuration',
                    '/tiers',
                    '/models',
                    '/tasks',
                    '/accounts',
                    '/agents',
                    '/storage',
                    '/repositories',
                    '/examples',
                    '/testing',
                    '/benchmarks',
                    '/core-standalone'
                ]
            },
            {
                text: 'Architecture',
                children: [
                    '/terms',
                    '/adr/',
                    '/c4/level-1-system-context',
                    '/c4/level-2-containers',
                    '/user-flows/',
                    '/ears/',
                    '/router_llm_models',
                    '/smart_router_slm_logic'
                ]
            },
            {
                text: 'API Reference',
                children: [
                    '/api-reference'
                ]
            }
        ]
    })
})
