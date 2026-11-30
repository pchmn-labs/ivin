import { useEffect, type RefObject } from "react"

const PULSES = new Set(["iv-turn-live-ripple", "iv-turn-dash-blink"])

// A CSS animation starts when its element mounts; pinning the start to the timeline origin puts every pulse in phase.
export function useSyncedPulse(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    for (const animation of ref.current?.getAnimations({ subtree: true }) ?? []) {
      if (animation instanceof CSSAnimation && PULSES.has(animation.animationName)) {
        animation.startTime = 0
      }
    }
  })
}
