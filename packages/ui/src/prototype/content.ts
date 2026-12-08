export interface Message {
  readonly id: string
  readonly role: "user" | "assistant"
  // A paragraph's `code` spans are between backticks.
  readonly paras: ReadonlyArray<string>
  readonly time: string
}

export interface Turn {
  readonly index: number
  readonly user: Message
  readonly answer: Message
  readonly work: string
}

const RAW: ReadonlyArray<{ user: string; answer: ReadonlyArray<string>; work: string }> = [
  {
    user: "The nightly invoice export to S3 failed again last night. Can you find out why?",
    answer: [
      "The job died after 14 minutes with `ECONNRESET` while uploading `invoices-2026-12-07.csv`. The file is 1.8 GB and the upload runs as a single `PutObject` call, which S3 caps at 5 GB but our proxy cuts at 15 minutes.",
      "So the size is fine; the proxy timeout is what kills it. Last week's files were under 1 GB and finished in 9 minutes.",
    ],
    work: "Worked for 1m 12s · 11 tool calls",
  },
  {
    user: "Can we raise the proxy timeout, or is there a better way?",
    answer: [
      "Raising the timeout only moves the wall: the file grows about 4% a week. A multipart upload is the durable fix: `@aws-sdk/lib-storage` splits the file into 16 MB parts, sends four at a time and retries a failed part alone.",
      "Decision: switch `exportInvoices` to `Upload` from `@aws-sdk/lib-storage`, with `partSize` at 16 MB and `queueSize` at 4. Leave the proxy timeout as it is.",
    ],
    work: "Worked for 38s · 4 tool calls",
  },
  {
    user: "Go with multipart. Keep the old code path behind a flag for a week.",
    answer: [
      "Done. `exportInvoices` now uses `Upload` unless `EXPORT_SINGLE_PUT=1` is set, which restores the old `PutObject` call.",
      "To try it against staging: `pnpm export:invoices --env staging --date 2026-12-07`. It uploaded the 1.8 GB file in 3 min 40 s.",
    ],
    work: "Worked for 2m 05s · 17 tool calls",
  },
  {
    user: "What happens if a part fails halfway through?",
    answer: [
      "`Upload` retries that part three times with backoff. If it still fails, it calls `AbortMultipartUpload`, so S3 drops the parts already sent and we are not billed for them.",
      "One gap: if the process is killed outright, the abort never runs. A lifecycle rule on the bucket that removes incomplete uploads after 1 day covers that case.",
    ],
    work: "Worked for 22s · 3 tool calls",
  },
  {
    user: "Add the lifecycle rule too, in the Terraform.",
    answer: [
      "Added `abort_incomplete_multipart_upload { days_after_initiation = 1 }` to the `invoices` bucket in `infra/s3.tf`. `terraform plan` shows one change, on that bucket only.",
    ],
    work: "Worked for 41s · 6 tool calls",
  },
  {
    user: "Write the tests, then summarize what's left for me to do.",
    answer: [
      "Added `export.test.ts` with three cases: a small file in one part, a 40 MB file in three parts, and a part that fails twice then succeeds. All 58 tests pass.",
      "Left for you: run `terraform apply` on the `invoices` bucket, and remove `EXPORT_SINGLE_PUT` after next Monday's export if it succeeds.",
    ],
    work: "Worked for 1m 47s · 14 tool calls",
  },
]

const TIMES = ["09:12", "09:15", "09:21", "09:30", "09:34", "09:41"]

export const TURNS: ReadonlyArray<Turn> = RAW.map((raw, index) => ({
  index,
  work: raw.work,
  user: { id: `t${index}-u`, role: "user", paras: [raw.user], time: TIMES[index]! },
  answer: { id: `t${index}-a`, role: "assistant", paras: raw.answer, time: TIMES[index]! },
}))

export const MESSAGES: ReadonlyArray<Message> = TURNS.flatMap((turn) => [turn.user, turn.answer])

export const plain = (para: string) => para.replaceAll("`", "")

export const messageText = (message: Message) => message.paras.map(plain).join("")

export const turnOf = (messageId: string) =>
  TURNS.find((turn) => turn.user.id === messageId || turn.answer.id === messageId)!

export const messageOf = (messageId: string) => MESSAGES.find((m) => m.id === messageId)!
