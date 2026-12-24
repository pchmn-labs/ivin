# An agent describes a diagram as data, and ivin places and draws it

An agent shows a diagram with the agent tool `show_visual`. It sends a title, up to 12 cards (a title, an icon from a fixed list, and a text or a list of lines, each with an optional category), at most one main card with numbered steps, and the links between cards. It sends no HTML, no SVG, no position. `@ivin/contracts` holds the format and one check, whose errors name the wrong field so the agent can correct it.

ivin chooses the columns, places the cards and routes the links. The same code in `@ivin/diagram` draws the transcript, the picture and the exported file as SVG. It measures text with a table of character widths instead of a browser, so a diagram gets the same places in the window, in the server and in a test. An arrowhead at the end of each link shows its direction everywhere, so a diagram reads the same without its moving dots: in a picture, or with reduced motion.

The server records the diagram as a transcript event, so it shows on every harness and after a restart. It is stored as data: a change of the chat's width, or of the theme when it has no colours of its own, draws it again.

The tool answers with a picture of the diagram, which the desktop app takes in a hidden window, so the agent sees what it drew and can correct it. The picture is always taken at the transcript's full width.

An export is one HTML file with colour values, no script and nothing to fetch. The user saves it from the diagram. The agent gets it in a new folder of the temporary folder, never at a path it names, because ivin's tools run without the harness asking the user.

A diagram is drawn in the window's theme. When the user asks for a style in the message ("in the style of our site"), the agent finds that style's colours and sends three with the diagram: a background, a text and an accent. ivin computes the others, and refuses a text that cannot be read on the background. These colours are the same whether the window is light or dark.

## Considered options

- **A theme per project in the settings, or the name of a theme**: rejected because the user would have to set up a theme first, where a sentence in the message is enough.
- **HTML or SVG written by the agent**: rejected because it would run or show markup ivin does not control, would not follow the theme, and would cost the agent many tokens for a result it cannot see.
- **Mermaid or another text format in a code block**: rejected because its layout and its look are the library's, and a wrong diagram gives the agent no error.
- **Positions given by the agent**: rejected because agents place boxes badly, and one set of positions does not fit both a wide chat and a narrow one.
