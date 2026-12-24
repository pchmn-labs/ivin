# An agent writes a drawing in HTML, and ivin shows it in an isolated frame

An agent shows a drawing with the agent tool `show_visual`: a title, and the HTML, SVG and CSS it wrote. ivin sets no shape, layout or number of elements. It limits the size of the HTML, and refuses a drawing that shows nothing.

A drawing never runs a script, loads a file, sends a form or goes to another page. Three layers hold this, in the transcript, in the hidden window that takes the picture, and in the exported file:

- The server parses the HTML with `parse5` and stores it without scripts, event attributes, links' addresses, forms, `meta`, `link`, `base`, embedded pages and SVG animations. It repeats this until the result stops changing, because written HTML can parse into other elements. A policy cannot stop a link or a `meta` refresh in an exported file, so they must not be in it.
- The page ivin builds around the drawing starts with a Content Security Policy that allows inline styles and `data:` images, and nothing else.
- In the transcript, the frame is sandboxed without `allow-scripts`. It has `allow-same-origin`, so the window can measure the content; the two together would let a script remove the sandbox. The hidden window has JavaScript off and refuses every navigation.

The user can select a drawing's text, hover it and unfold a block. The events of a frame do not reach the window, so ivin plays its keys, wheel and pointer presses again in the window, which keeps the shortcuts and the following of a running turn. A file dragged over the frame goes to the window behind it.

The theme's main colours reach the drawing as CSS variables (`--bg`, `--text`, `--accent`…), so a drawing that uses them follows the theme. When the user asks for other colours, such as those of their app, the agent finds them in the project and writes them. There is no setting.

The frame runs in the window's own process, so a drawing that is slow to draw would freeze the window. The server refuses too many elements, too deep a nesting and `<use>` that copies too much. The hidden window, which is another process, then tries the drawing first: when it does not finish in time, the drawing is refused and not stored.

The tool answers with a picture of the drawing, taken with reduced motion, so an animation that brings the content in has ended. An export is one HTML file with the theme's values at that moment. The agent gets it in a new folder of the temporary folder, never at a path it names, because ivin's tools run without the harness asking the user.

## Considered options

- **Cards and links described as data, which ivin places and draws**: rejected because every diagram looked the same and nothing else could be drawn.
- **Mermaid or another text format**: rejected because its layout and its look are the library's.
- **Scripts in a drawing**: rejected because a frame that runs scripts needs another origin, a way to report its height, and limits on what it uses.
- **A sandboxed frame inside the exported file, in place of the parser**: rejected because a link would still replace the drawing with an error page, and the file could not grow with its content.
