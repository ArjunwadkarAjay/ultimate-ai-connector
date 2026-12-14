import path from "path"
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { crossOriginIsolation } from '../shared/vite-coi'

// BASE_PATH lets the site build publish the app under /<repo>/playground/ on GitHub Pages.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), crossOriginIsolation()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    // One React for the app and @ultimate-ai-connector/react.
    dedupe: ["react", "react-dom"],
  },
  optimizeDeps: {
    exclude: ["@ultimate-ai-connector/browser", "@wllama/wllama", "@huggingface/transformers"]
  },
  worker: {
    format: 'es'
  },
})
