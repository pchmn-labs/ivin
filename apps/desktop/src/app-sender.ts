import { linkTarget } from "./link-target.ts"

interface SenderFrame {
  readonly url: string
}

interface IpcSender {
  readonly sender: { readonly mainFrame: SenderFrame }
  readonly senderFrame?: SenderFrame | null
}

// Web pages and mini-app windows are other renderers: only the app's own page in the app window passes.
export const isAppSender = (
  event: IpcSender,
  appContents: IpcSender["sender"] | null,
  appPage: string,
): boolean =>
  appContents !== null &&
  event.sender === appContents &&
  event.senderFrame != null &&
  event.senderFrame === appContents.mainFrame &&
  linkTarget(event.senderFrame.url, appPage) === "app"
