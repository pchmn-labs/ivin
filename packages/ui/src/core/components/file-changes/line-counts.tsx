// Without the leading slash, which `direction: rtl` would move to the end of the cut folder.
export const folderOf = (path: string) =>
  path.slice(0, Math.max(0, path.lastIndexOf("/"))).replace(/^\//, "")

export function LineCounts({ added, removed }: { added: number; removed: number }) {
  return (
    <span className="iv-line-counts">
      <span className="iv-line-counts__added">+{added}</span>
      <span className="iv-line-counts__removed">−{removed}</span>
    </span>
  )
}
