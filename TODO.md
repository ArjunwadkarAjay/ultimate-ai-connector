List of things to do:

1. ~~Add a new playground for testing the new UI~~: playground → Components tab
2. Ensure the UI works (the Components tab and consent flows are covered by unit and e2e tests; keep adding e2e coverage)
3. ~~Use consent before model downloads, then load in the background~~: `downloadPolicy: 'ask'`, `<DownloadConsent>`; chat always asks
4. Here, see if I can add any model available from URL too
5. Make & decide logic for smart router & also see for the family of models too for router logic
6. See if images generation is possible in SLMs
7. ~~See if a core react based hook can be created for library to use the model simply on frontend~~: `@ultimate-ai-connector/react`
8. Promote a stable release: point npm `latest` at a real version (it is a `0.0.0-stage` placeholder today, so `npm install` without `@beta` gets it)
9. Several accounts for ChatGPT through the bridge (today: one account on the user's computer)
... Plan other pending features & tasks
