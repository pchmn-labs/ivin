# The server's modules import each other in one order

The server's modules imported each other both ways, so a change to one module of a pair could break the other, and no module could be read or tested without the modules above it. Now they have one order, written in [the server's conventions](../conventions/server.md#module-order), and a module imports only the modules below it.

A module that needs something from a module above it declares a port, and the module above provides its Layer. Code that serves a lower module but needs a higher one lives in the higher one.

## Considered options

- **Checking the order in CI**: left for later; a review checks it until then.
- **Ports for every import across modules**: rejected because most imports already go one way, and a port earns its place only where it breaks a cycle.
