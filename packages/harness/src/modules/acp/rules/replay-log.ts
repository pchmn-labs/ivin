// The updates session/load replays, kept only for a load that reads them back.
export const replayLog = () => {
  let updates: unknown[] | null = null
  return {
    open: (keep: boolean) => void (updates = keep ? [] : null),
    record: (update: unknown) => void updates?.push(update),
    // Hands over what was kept and holds nothing more.
    take: (): unknown[] => {
      const taken = updates ?? []
      updates = null
      return taken
    },
    held: () => updates?.length ?? 0,
  }
}
