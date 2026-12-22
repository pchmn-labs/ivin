import { execFileSync } from "node:child_process"

export const roles = ["main process", "renderer", "GPU process", "server", "plugin host"] as const
export type Role = (typeof roles)[number]

export interface ProcessUsage {
  readonly cpuSeconds: number
  readonly memoryMb: number
}

interface Entry extends ProcessUsage {
  readonly pid: number
  readonly ppid: number
  readonly command: string
}

const seconds = (time: string): number =>
  time.split(/[:-]/).reduce((total, part) => total * 60 + Number(part), 0)

const listEntries = (): ReadonlyArray<Entry> =>
  execFileSync("ps", ["-Ao", "pid=,ppid=,time=,rss=,command="], { encoding: "utf8" })
    .split("\n")
    .flatMap((line) => {
      const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(.*)$/.exec(line)
      if (!match) return []
      const [, pid, ppid, time, rss, command] = match
      return [
        {
          pid: Number(pid),
          ppid: Number(ppid),
          cpuSeconds: seconds(time!),
          memoryMb: Number(rss) / 1024,
          command: command!,
        },
      ]
    })

const roleOf = (entry: Entry, appPid: number): Role | null => {
  if (entry.pid === appPid) return "main process"
  if (entry.command.includes("--type=renderer")) return "renderer"
  if (entry.command.includes("--type=gpu-process")) return "GPU process"
  if (entry.command.includes("/plugin-host/plugin-host")) return "plugin host"
  if (entry.command.includes("node.mojom.NodeService")) return "server"
  return null
}

export const readUsage = (appPid: number): ReadonlyMap<Role, ProcessUsage> => {
  const entries = listEntries()
  const pids = new Set([appPid])
  for (let size = 0; size !== pids.size;) {
    size = pids.size
    for (const { pid, ppid } of entries) if (pids.has(ppid)) pids.add(pid)
  }
  const usage = new Map<Role, ProcessUsage>()
  for (const entry of entries) {
    const role = pids.has(entry.pid) ? roleOf(entry, appPid) : null
    if (role === null) continue
    const sum = usage.get(role)
    usage.set(role, {
      cpuSeconds: entry.cpuSeconds + (sum?.cpuSeconds ?? 0),
      memoryMb: entry.memoryMb + (sum?.memoryMb ?? 0),
    })
  }
  return usage
}

export const cpuBetween = (
  start: ReadonlyMap<Role, ProcessUsage>,
  end: ReadonlyMap<Role, ProcessUsage>,
  role: Role,
): number => (end.get(role)?.cpuSeconds ?? 0) - (start.get(role)?.cpuSeconds ?? 0)
