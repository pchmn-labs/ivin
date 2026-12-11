# Releases are unsigned and published by a workflow started by hand

ivin has no Apple Developer ID, so the app is signed ad hoc and cannot be notarised. A workflow the user starts by hand on `main` publishes each release: it takes the version from the conventional commits since the last tag, writes the changelog, builds the app, and publishes a GitHub Release with a manifest the app's updater reads. Nothing is pushed until the build has succeeded. The workflow also publishes betas, which the app gets only when the user turns them on, or by default when the installed version is a beta.

The app updates itself from that manifest, not through `electron-updater`: Squirrel.Mac refuses an update with no Developer ID signature.

## Considered options

- **A release made locally, and a tag that starts the workflow**: rejected because the release would depend on one machine's state and credentials.
- **`electron-updater`**: rejected as above.
- **Writing `updates.beta: true` into the user's settings when a beta starts**: rejected because ivin would change the user's file without being asked.

## Consequences

- A user opens the app past Gatekeeper's warning, through Open Anyway in System Settings. The zip is made with `ditto`, which keeps the symlinks and permissions Electron's frameworks need.
- The workflow pushes to `main` with a GitHub App's token, because the ruleset on `main` requires checks the release commit never gets and exempts only that app; the organisation forbids deploy keys.
- A failure after the push leaves a tag with no release, which is then created by hand from the tag.

## Revisit if

ivin gets an Apple Developer ID: signing, notarising and `electron-updater` become possible.
