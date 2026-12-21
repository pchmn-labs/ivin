# Built-in plugins' server halves run in a worker of the server

The `builtin` group's server halves run in a worker thread of the server process, with the same heartbeat, worker replacement and blame as the plugin host gives its groups. The plugin host process runs only user, external and project plugins: it starts with the first of them to activate and stops once none is left. The plugin host cost about 48 MB at rest and started at every launch, only because `github` and `pins` have a server half.

A JavaScript loop in a built-in plugin is still stopped: the server ends the worker and replaces it. A synchronous native call is the one case the server cannot recover from: `worker.terminate()` does not return while the thread is inside it, and the server cannot kill its own process. The server then abandons that worker, logs the error with the blamed plugin, and starts no other `builtin` worker until ivin restarts; the UI halves keep working. Built-in plugins are our own code, so we accept that risk. A plugin in the host process gets the host process killed instead.

## Considered options

- **Every group in the server process**: rejected because a blocking native call in a user plugin could then only be stopped by killing the server.
- **Built-in server halves on the server's own thread**: rejected because a loop there freezes the server, with no heartbeat or blame.
- **Keep the plugin host for built-in plugins**: rejected for the process it costs every user.
- **Start a new `builtin` worker beside a stuck one, or ask the user to restart ivin**: rejected; a stuck built-in worker is rare enough to wait for the next launch.

## Revisit if

A built-in plugin needs synchronous native calls that can block, or a built-in plugin's worker is abandoned in practice.
