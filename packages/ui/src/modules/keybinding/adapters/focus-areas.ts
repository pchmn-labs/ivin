const AREA_ATTRIBUTE = "data-keybinding-area"

const windowAreas = new Set<string>()

// An area that applies wherever the focus is, until the function returned is called.
export const addWindowArea = (area: string): (() => void) => {
  windowAreas.add(area)
  return () => void windowAreas.delete(area)
}

// The keybinding areas holding the focus, closest first, then those of the whole window.
export const focusAreas = (): ReadonlyArray<string> => {
  const areas: Array<string> = []
  for (let node = document.activeElement; node !== null; node = node.parentElement) {
    const area = node.getAttribute(AREA_ATTRIBUTE)
    if (area !== null) areas.push(area)
  }
  return [...areas, ...windowAreas]
}

export const focusIsOnButton = (): boolean =>
  document.activeElement?.closest(
    'button, a[href], select, summary, [role="button"], [role="menuitem"], [role="option"], [role="radio"], [role="tab"], [role="checkbox"], [role="switch"]',
  ) != null
