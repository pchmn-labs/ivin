// The npm dist-tag Claude Code updates to, from the text of the user's settings.json.
export const releaseChannel = (settings: string | null): "stable" | "latest" => {
  try {
    const { autoUpdatesChannel } = JSON.parse(settings ?? "{}") as { autoUpdatesChannel?: unknown }
    return autoUpdatesChannel === "stable" ? "stable" : "latest"
  } catch {
    return "latest"
  }
}
