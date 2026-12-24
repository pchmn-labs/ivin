# Screen designs: settings and onboarding

Part of [DESIGN.md](../../DESIGN.md). Covers the Settings page and first-launch onboarding.

## Settings page

The settings take the whole window and the sidebar becomes the list of sections: the App group, then the Plugins group (a plugin with settings adds a section with the icon its manifest names). A control applies its value at once and is disabled until `settings.json` has been read; a failed write shows an `ErrorMessage` with Retry and the control keeps the user's choice. A file ivin cannot read puts a danger block above the title and disables the controls until the file is valid. A theme that is missing or invalid puts the same block above the title of Appearance, with a line per problem, and disables nothing. Appearance ends with the diagram theme of one project, picked beside it, since ivin keeps it with the project and not in the settings file. Nothing is deleted from Storage without the user asking.

A plugin's list setting shows one line per item, its fields joined by arrows. A click on a field turns its line into fields in place, without moving any text; Enter or Done saves the item and Escape drops the change. Items reorder by drag and by ⌥↑ ⌥↓, and an invalid regex shows its error under its line. A regex field with a `tryLabel` adds a field above the list that marks the first item matching the text typed in it.

An agent's environment variables are folded under its row: the title line, which alone is clickable, shows how many there are. Unfolded, it shows the warning about secrets and a table of names and values, edited in place as a list setting is. Folding keeps what is being typed. The button that adds a line is below the box of lines, and the line being added takes its place.

The Installed page folds the plugins the same way, by origin: the user's own, unfolded, then those of the projects, then the built-in ones. A plugin installed from git waits under "Needs you" until the user trusts it, as a project's plugin does.

## Onboarding

On a first launch the onboarding takes the place of the screen with no project, with a miniature of the window that follows the user's choices. Each step is a `SetupCheck` or settings written as the settings page writes them; the agent step lists every agent and offers the default one when two are installed, and Continue becomes "Continue without it" when a step's program is missing, or when no agent is installed.
