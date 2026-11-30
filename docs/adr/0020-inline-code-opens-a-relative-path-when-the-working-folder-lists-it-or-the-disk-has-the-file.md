# Inline code opens a relative path when the working folder lists it or the disk has the file

Supersedes [ADR-0016](0016-inline-code-opens-a-relative-path-only-when-the-working-folder-lists-it.md).

`file.listFiles` leaves out what git ignores, so a file that exists stayed plain code when the agent named it: a screenshot under an ignored `shots/` folder, a build output, a log, `.env`. These are often the files an agent points to at the end of a task.

Now inline code naming a relative path opens its file when `file.listFiles` lists it, as before, or when `file.exists` finds a file at that path in the working folder on disk, ignored by git or not. The text still has to look like a file, with a `/` or an extension that has a letter. The UI asks `file.exists` once for all the such paths the list does not hold, across the session's answers, and asks again after each batch of `file.watch`. Until the answer comes, the code stays code. An absolute path or a `file://` URL still opens on its shape, and so does a relative path when the list is truncated or cannot be read.

Inline code that looks like a domain and names no file on disk opens in the browser as `https://…`. The top-level domains are wider than before (`app`, `ai`, `xyz`, country codes…), but still leave out those that are as often a file extension or a property name (`md`, `sh`, `py`, `store`, `page`). A first label that names a value of the code (`console`, `window`, `this`…) and text with parentheses stay code.

## Considered options

- **Linking everything that has a `/` or an extension, then excluding what is not a file** (`console.log`, branch names): rejected because the exclusions never end, and each miss opens "no longer exists". The disk answers for every name at once: `origin/main` and `console.log` are not files there.
- **Adding git's ignored folders to the list** (`git ls-files -o -i --directory`): rejected because a missing file under `node_modules/` would link too.
- **Asking the disk for each path on its own**: rejected for the same reason as in ADR-0016, an answer holds many code spans. One call answers for all of them.

## Consequences

- A file git ignores opens from relative inline code, as it already did written as an absolute path.
- A path the agent names before creating the file becomes a link once the file is on disk and `file.watch` reports a change. It reports none for a file under a folder git ignores, so such a link appears when the answer is shown again, after a change elsewhere in the working folder or when the transcript is opened.
- A file named like a domain (`notes.io`) opens as a file when it exists and as a web page when it does not.
- A relative path that is not a file and has the shape of a domain with one of the listed top-level domains opens as a web page, even if the agent meant a file it never created.
