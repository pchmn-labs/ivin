// The tab's title before the page names itself: the site's host, or the address as written.
export const hostTitle = (url: unknown): string => {
  if (typeof url !== "string") return "Web page"
  if (url === "") return "New page"
  return URL.canParse(url) ? new URL(url).host || url : url
}
