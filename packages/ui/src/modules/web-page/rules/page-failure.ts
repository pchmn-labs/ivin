const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).host : url)

// `failure` is Chromium's error name, such as `ERR_NAME_NOT_RESOLVED`.
export const pageFailureMessage = (failure: string, url: string): string => {
  const host = hostOf(url)
  if (failure.includes("INTERNET_DISCONNECTED"))
    return `Could not load ${host}: this computer is offline. Check your connection, then retry.`
  if (failure.includes("NAME_NOT_RESOLVED"))
    return `Could not find ${host}. Check the address, or your connection.`
  if (failure.includes("CONNECTION_REFUSED"))
    return `${host} refused the connection. Check that its server is running, then retry.`
  if (failure.includes("CERT_"))
    return `${host} has a certificate ivin cannot trust, so the page was not loaded.`
  if (failure.includes("TIMED_OUT")) return `${host} took too long to answer. Retry in a moment.`
  return `Could not load ${host}. Retry, or open it in the default browser.`
}
