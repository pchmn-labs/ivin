# The @ menu lists the folders above the project folder, names only, when the user types @../

The `@` menu lists the files of the session's working folder. To point the agent at a file in a sibling project or a parent folder, the user typed the path from memory.

Now `@../` lists the folder above the session's project folder (the first one, on a project with several), `@../../` the one above, and `@../sibling/` a sibling, one level at a time. The server lists them through `file.listOutsideFolder`, which takes a path relative to the project folder and answers with the absolute path of the folder and its entries. It accepts any folder on the disk, with no upper limit; it lists names only, runs only when the user types, never watches the folder, and applies no git or `.gitignore` filter, hiding only `.git`. `file.listFolder` keeps refusing paths outside the working folder. The agent's own permissions, not ivin's, decide what it may read.

Picking a file puts its absolute path in the draft, in quotes when it holds a space (`@"/Users/me/My Stuff/file" `), which is the form Claude Code reads without a tool call. A folder whose path holds a space goes in the draft open-quoted (`@"../my app/`), and the menu reads a quoted word up to its closing quote. A path inside the working folder is quoted the same way.

## Considered options

- **Sending `@../…` and resolving it in the agent's working folder**: rejected because in a worktree it resolves to `.worktrees/`, not to the project's parent.
- **Keeping `@../…` in the draft and rewriting it when the message is sent**: rejected because the agent and the transcript would not get what the user saw.
- **Listing every file of the parent folder up front**: rejected because a parent folder can hold the whole disk.
- **Hiding what `.gitignore` ignores**: rejected because it needs git, and a parent folder is usually outside every trusted project ([ADR-0010](0010-ivin-asks-the-user-to-trust-a-project-folder-before-running-git-or-an-agent-in-it.md)), and the user moves between project folders, not inside one.

## Consequences

- The menu shows the names of any folder on the disk the user can read, and the agent may read any file the user picks there; it could already read them, since it runs as the user ([ADR-0015](0015-the-file-view-reads-a-file-outside-the-working-folder-read-only-when-the-user-opens-it.md)).
- A query that starts with an absolute path (`@/etc/`) or with `@~/` opens nothing for now.
