# Security Policy

## Supported versions

Security fixes go into the latest published release (currently the `0.1.x` beta line).

## Reporting a vulnerability

**Please do not open a public issue.** Report privately through [GitHub Security Advisories](https://github.com/ArjunwadkarAjay/ultimate-ai-connector/security/advisories/new). Include steps to reproduce, the affected package and version, and the impact.

You can expect an acknowledgement within 3 working days and a fix or mitigation plan within 14 days for confirmed issues. We will credit you in the advisory unless you prefer otherwise.

## Scope and design notes

- **Model supply chain.** Default models come from a catalog pinned to Hugging Face commit SHAs. The Node downloader verifies sha256 and size and never caches partial files. Downloads over plain `http://` are refused unless explicitly allowed. Opt-in live Hugging Face search (`modelSource: 'hugging-face-search'`) loads third-party files and should not be used in production.
- **Remote catalogs** (`catalogUrl`) must be https and are schema-validated before use. Only point it at a location you control.
- **Cloud API keys** passed to `HttpApiEngine` in a browser are visible to your users. Proxy cloud calls through your own server in production.
- **Prompt injection.** Model output is untrusted text. Never execute it or render it as HTML without sanitising it.
