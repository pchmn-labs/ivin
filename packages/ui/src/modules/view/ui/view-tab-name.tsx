export function ViewTabName({ title, detail }: { title: string; detail: string | null }) {
  return (
    <>
      <span className="iv-sub-view-card__name">{title}</span>
      {detail !== null && (
        <>
          {/* No width in the flex row, but the tab's accessible name needs it: "README.md diff". */}{" "}
          <span className="iv-sub-view-card__detail">{detail}</span>
        </>
      )}
    </>
  )
}
