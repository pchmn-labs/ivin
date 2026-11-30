# usage

Shows how full the agent's context is in the `composer.status` slot (contribution `usage/status`): a 12px ring, the context's tokens with their share of the model's context size, and the session's cost, with a tooltip of the session's tokens and the model. The data comes from the server (`useUsage`, over `transcript.watchUsage`), not from the transcript pages the window has loaded, and the slot renders nothing until the session has a model request. Without a context size the ring and the percentage are left out. The formats are in `src/rules/total-usage.ts`.
