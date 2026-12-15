import { useEffect, type RefObject } from "react"

const PULSES = new Set(["iv-turn-live-ripple", "iv-turn-dash-blink"])

// A CSS animation starts when its element mounts; pinning the start to the timeline origin puts every pulse in phase.
const pin = (animations: Animation[]) => {
  for (const animation of animations) {
    if (animation instanceof CSSAnimation && PULSES.has(animation.animationName)) {
      animation.startTime = 0
    }
  }
}

export function useSyncedPulse(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = ref.current
    if (!element) return
    pin(element.getAnimations({ subtree: true }))
    // A pulse can mount after the element, such as a running tool call's dash.
    const onStart = (event: AnimationEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      pin(
        target
          .getAnimations({ subtree: true })
          .filter((a) => a instanceof CSSAnimation && a.animationName === event.animationName),
      )
    }
    element.addEventListener("animationstart", onStart, true)
    return () => element.removeEventListener("animationstart", onStart, true)
  }, [ref])
}
