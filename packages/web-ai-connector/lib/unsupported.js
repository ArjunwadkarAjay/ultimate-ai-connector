throw new Error(
    'web-ai-connector runs in browsers (with @web-ai-connector/browser) and in Node.js, Bun or Deno (with @web-ai-connector/node). ' +
    'This runtime matches neither (e.g. an edge worker). Import @web-ai-connector/core for the platform-independent parts.'
);
