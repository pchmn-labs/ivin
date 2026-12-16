const LOOPS = new Set([
  "iv-spin",
  "iv-pulse",
  "iv-background-pulse",
  "iv-turn-live-ripple",
  "iv-turn-dash-blink",
])

// A CSS animation starts when its element mounts; pinning its start to the timeline origin puts every copy in phase.
const pin = (event: AnimationEvent) => {
  if (!LOOPS.has(event.animationName) || !(event.target instanceof Element)) return
  for (const animation of event.target.getAnimations({ subtree: true })) {
    if (animation instanceof CSSAnimation && animation.animationName === event.animationName) {
      animation.startTime = 0
    }
  }
}

export function syncLoops() {
  document.addEventListener("animationstart", pin, true)
}
