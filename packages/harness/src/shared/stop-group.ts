import type { ChildProcess } from "node:child_process"

export const KILL_GRACE_MS = 2_000

// A negative pid signals the group the child leads, with the shells and servers it started.
export const signalGroup = (pid: number, signal: NodeJS.Signals) => {
  try {
    process.kill(-pid, signal)
  } catch {}
}

// For a child spawned `detached`, so it leads its own group. Returns at once: the caller does not wait for the grace.
export const stopGroup = (child: ChildProcess, graceMs = KILL_GRACE_MS) => {
  // Without a pid, signalling -pid would hit this whole process group.
  const pid = child.pid
  if (pid === undefined || child.exitCode !== null || child.signalCode !== null) return
  signalGroup(pid, "SIGTERM")
  // Children that outlived the leader, or ignored SIGTERM, die here.
  setTimeout(() => signalGroup(pid, "SIGKILL"), graceMs).unref()
}
