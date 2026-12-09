import "./window-miniature.css"

const ROWS = [0, 1, 2, 3]
const PROJECTS = [0, 1, 2]

export function WindowMiniature({
  windowLayout,
  sidebarLayout,
  agentReady,
  worktree,
}: {
  windowLayout: "plane" | "panels"
  sidebarLayout: "strip" | "rail"
  agentReady: boolean
  worktree: boolean
}) {
  return (
    <div
      className="iv-window-miniature"
      data-window-layout={windowLayout}
      data-sidebar-layout={sidebarLayout}
      aria-hidden="true"
    >
      <div className="iv-window-miniature__side">
        <div className="iv-window-miniature__top">
          <span className="iv-window-miniature__lights" />
        </div>
        <div className="iv-window-miniature__body">
          <div className="iv-window-miniature__rail">
            {PROJECTS.map((project) => (
              <span key={project} className="iv-window-miniature__project" data-hue={project} />
            ))}
          </div>
          <div className="iv-window-miniature__list">
            {ROWS.map((row) => (
              <div
                key={row}
                className="iv-window-miniature__row"
                data-current={row === 0 || undefined}
              >
                <span
                  className="iv-window-miniature__dot"
                  data-ready={(row === 0 && agentReady) || undefined}
                />
                <span className="iv-window-miniature__bar" />
              </div>
            ))}
          </div>
        </div>
        <div className="iv-window-miniature__strip">
          {PROJECTS.map((project) => (
            <span key={project} className="iv-window-miniature__project" data-hue={project} />
          ))}
        </div>
      </div>
      <div className="iv-window-miniature__main">
        <div className="iv-window-miniature__tabs">
          <span className="iv-window-miniature__tab" />
          {worktree && <span className="iv-window-miniature__branch" />}
        </div>
        <div className="iv-window-miniature__chat">
          <span className="iv-window-miniature__bubble" />
          <span className="iv-window-miniature__line" />
          <span className="iv-window-miniature__line" data-short />
          <span className="iv-window-miniature__composer" />
        </div>
      </div>
    </div>
  )
}
