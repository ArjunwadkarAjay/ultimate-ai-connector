---
'@ultimate-ai-connector/core': patch
---

A message sent right after `use()` (for example just after picking another model) waits for the switch instead of failing with "No text model is loaded.": releasing the old model can take seconds, and in that window the engine looked loaded with no backend.
