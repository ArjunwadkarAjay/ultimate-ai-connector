---
'@ultimate-ai-connector/react': patch
---

`<AIChat>` keeps the chat once it has been shown: picking another model sent people back to the sign-in page (the engine is idle until the next message), and a reload unmounted the conversation. The download question now shows over the chat. Chat lists follow new messages by scrolling the list itself (no page jump on phones), stop following while you scroll up to read, and reach the end after the reply's buttons appear or the list gets shorter (a ResizeObserver). On phones, `<AIChat>` fills its container and keeps text off the screen edge.
