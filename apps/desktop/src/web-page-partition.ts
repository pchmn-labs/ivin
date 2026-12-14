import { createHash } from "node:crypto"

const SHARED_PARTITION = "persist:browser"

// The project's path is hashed because the partition name becomes a folder name.
export const webPagePartition = (project: unknown): string =>
  typeof project === "string" && project !== ""
    ? `${SHARED_PARTITION}:${createHash("sha256").update(project).digest("hex").slice(0, 32)}`
    : SHARED_PARTITION
