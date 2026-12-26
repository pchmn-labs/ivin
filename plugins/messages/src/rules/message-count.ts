export const messageCount = (count: number, isNew: boolean) =>
  `${count}${isNew ? " new" : ""} ${count === 1 ? "message" : "messages"}`
