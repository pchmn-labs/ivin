export const fileNameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1)

export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")))

export function LineCounts({ added, removed }: { added: number; removed: number }) {
  return (
    <span className="iv-line-counts">
      <span className="iv-line-counts__added">+{added}</span>
      <span className="iv-line-counts__removed">−{removed}</span>
    </span>
  )
}
