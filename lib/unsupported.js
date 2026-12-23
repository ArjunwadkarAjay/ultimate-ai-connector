throw new Error(
    '@ultimate-ai-connector/sdk runs in browsers (with @ultimate-ai-connector/browser) and in Node.js, Bun or Deno (with @ultimate-ai-connector/node). ' +
    'This runtime matches neither (e.g. an edge worker). Import @ultimate-ai-connector/core for the platform-independent parts.'
);
