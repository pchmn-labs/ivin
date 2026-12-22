# The file view reads a file outside the working folder, read-only, when the user opens it

An agent's answer often names a file outside the session's working folder: the user's shell config, a file in their Downloads, a sibling repository. Such a path opens in the file view like any other file, read-only, through a read of its own that the UI calls only when the user opens the file. That file is never listed, followed on disk or written; `file.readFile`, `file.listFiles`, `file.watch` and `file.writeFile` keep their working folder check.

## Considered options

- **Dropping the working folder check of the ordinary read**: rejected because the check also guards the reads ivin makes on its own, such as reading an open file again after a change on disk.
- **Opening the file in the system's default application**: rejected because that runs a `.app`, a `.command` or a script, and the path comes from the agent.
- **Making the file editable**: rejected because ivin would write a file outside any folder the user chose as a project.

## Consequences

- The user can read any file the agent names; the agent could already read it, since it runs as the user.
- An image file reaches the window at a URL the desktop app serves only when the server signed its path, so the window cannot name a path of its own.
