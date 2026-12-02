import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/** Reset the results file once per benchmark run. */
export default function setup(): void {
    const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../bench-results');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'results.jsonl'), '');
}
