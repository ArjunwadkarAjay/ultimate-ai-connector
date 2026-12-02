// Test page that imports the BUILT browser package exactly like an app would.
import { BrowserCapabilitiesDetector, BrowserEngine } from '@ultimate-ai-connector/browser';

declare global {
    interface Window {
        ultimateAiConnectorProbe: () => Promise<unknown>;
        ultimateAiConnectorInfer: (modelUrl: string, prompt: string) => Promise<{ content: string; engine: string; tier: number }>;
        ultimateAiConnectorEnvironment: () => Promise<unknown>;
    }
}

window.ultimateAiConnectorProbe = async () => {
    const engine = new BrowserEngine({ logger: false });
    await engine.initialize({ dryRun: true });
    return engine.getResolvedConfig();
};

window.ultimateAiConnectorEnvironment = async () => ({
    crossOriginIsolated: self.crossOriginIsolated,
    profile: await new BrowserCapabilitiesDetector().getProfile(),
});

window.ultimateAiConnectorInfer = async (modelUrl, prompt) => {
    const engine = new BrowserEngine({ logger: false });
    await engine.initialize({ forceEngine: 'wasm', modelUrl, contextWindow: 1024 });
    const result = await engine.generate(prompt, { maxTokens: 16, temperature: 0 });
    const config = engine.getResolvedConfig()!;
    await engine.dispose();
    return { content: result.content, engine: result.engine, tier: config.tier };
};

document.getElementById('status')!.textContent = 'ready';
