// Runs INSIDE a resource-limited container. Profiles the container, routes to a model (dry run,
// nothing is downloaded) and prints the decision as one JSON line for the host-side test to check.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { NodeEngine, NodeCapabilitiesDetector } = await import(path.join(root, 'packages/node/dist/index.js'));

const detector = new NodeCapabilitiesDetector();
const engine = new NodeEngine({ logger: false });
await engine.initialize({ dryRun: true });
const config = engine.getResolvedConfig();

console.log(JSON.stringify({
    node: process.version,
    detectedMemoryGB: detector.getMemoryGB(),
    detectedCores: detector.getLogicalCores(),
    tier: config.tier,
    modelId: config.model.id,
    engine: config.engine,
    compatibilityPassed: config.performance.compatibilityPassed,
    effectiveMemoryRequiredGB: config.performance.effectiveMemoryRequiredGB,
    warnings: config.warnings,
}));
