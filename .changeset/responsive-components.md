---
"@ultimate-ai-connector/react": patch
---

Phones and narrow layouts: the components shrink to the space they are given. `<ChatWindow>` adapts to its own width (icon-only header buttons, compact chips, no hint line below 480px) and no longer collapses inside a flex row; the Options panel opens as a bottom sheet on phones; the sign-in card, settings, forms, tabs and the bridge command never widen the page (one-line texts and sideways-scrolling rows no longer set a minimum width); hidden tooltips take no room, and on phones they show along the bottom of the screen; touch targets are at least 40px tall.
