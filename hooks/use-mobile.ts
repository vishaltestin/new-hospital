import * as React from "react"

const MOBILE_BREAKPOINT = 768

const QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(QUERY)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

function getSnapshot() {
  return window.matchMedia(QUERY).matches
}

/** Server/first paint assumes desktop so the sidebar renders expanded. */
function getServerSnapshot() {
  return false
}

/**
 * Media-query hook backed by `useSyncExternalStore` — subscribes to the
 * breakpoint instead of setting state from an effect (avoids cascading renders
 * and keeps React Compiler happy).
 */
export function useIsMobile() {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
