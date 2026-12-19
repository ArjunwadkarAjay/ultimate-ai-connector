---
'@ultimate-ai-connector/react': patch
---

A model that fails to load now says why on the sign-in page: `<AIChat>` swapped the panel for the loader and back, which lost the error, so a failed download on a phone looked like nothing happened. Network failures read "Couldn't download the model. Check your connection and try again.", and a full browser storage (private tabs get much less) reads "Not enough storage for the model…" (`describeLoadError`, translated). Components use the system font by default; set `--uac-font: inherit` for your page's font.
