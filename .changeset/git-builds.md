---
'@ultimate-ai-connector/bridge-client': patch
'@ultimate-ai-connector/core': patch
'@ultimate-ai-connector/react': patch
'@ultimate-ai-connector/bridge': patch
---

Install the latest build straight from GitHub, with no npm release in between: `npm i github:ArjunwadkarAjay/ultimate-ai-connector#pkg/<package>` (built from `main`) or `#pkg-dev/<package>` (from `dev`). New `BRIDGE_COMMAND` (from `bridge-client`, re-exported by `core`) is the command shown for starting the bridge: `<AgentConnect>`, the bridge's help and the error hints now show `npx github:ArjunwadkarAjay/ultimate-ai-connector#pkg/bridge`.
