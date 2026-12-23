import { harnessName } from "@ivin/contracts/harness"
import type { Harness, HarnessRunOptions, OfferedValue } from "@ivin/contracts/session"
import { Effect } from "effect"
import type { Command } from "./command.ts"
import { Server } from "./connection.ts"

export interface ListedHarness {
  readonly id: Harness
  readonly name: string
  readonly models: HarnessRunOptions["model"]["values"]
  readonly efforts: HarnessRunOptions["effort"]["values"]
  readonly permissionModes: HarnessRunOptions["permissionMode"]["values"]
}

export const listHarnesses = Effect.gen(function* () {
  const { client } = yield* Server
  const { harnesses } = yield* client["server.listHarnesses"]()
  const listed = yield* Effect.forEach(
    harnesses,
    ({ id }) =>
      client["server.getRunOptions"]({ harness: id }).pipe(
        Effect.map((options): ListedHarness[] =>
          options === null
            ? []
            : [
                {
                  id,
                  name: harnessName(id),
                  models: options.model.values,
                  efforts: options.effort.values,
                  permissionModes: options.permissionMode.values,
                },
              ],
        ),
      ),
    { concurrency: "unbounded" },
  )
  return listed.flat()
})

const valueLine = ({ value, name, description }: OfferedValue) =>
  `    ${value}  ${name}${description === null ? "" : `: ${description}`}`

export const harnessLines = (harnesses: readonly ListedHarness[]) =>
  harnesses.length === 0
    ? "No harness is installed."
    : harnesses
        .map(({ id, name, models, efforts, permissionModes }) =>
          [
            `${id}  ${name}`,
            "  Models:",
            ...models.map((model) => {
              const taken = model.efforts.length === 0 ? "none" : model.efforts.join(", ")
              return `${valueLine(model)} (efforts: ${taken})`
            }),
            ...(efforts.length === 0 ? [] : ["  Efforts:", ...efforts.map(valueLine)]),
            "  Permission modes:",
            ...permissionModes.map(valueLine),
          ].join("\n"),
        )
        .join("\n\n")

export const sessionHarnesses: Command = {
  name: "session harnesses",
  summary: "List the installed harnesses and what each offers",
  usage: "ivin session harnesses",
  description:
    "Prints each installed harness, the coding agent a session runs on, with the models, efforts and permission modes it offers: the values ivin session create takes.",
  options: {},
  maxArguments: 0,
  run: () =>
    listHarnesses.pipe(
      Effect.map((harnesses) => ({
        ok: true,
        text: harnessLines(harnesses),
        json: { harnesses },
      })),
      Effect.catchTag("RpcClientError", Effect.die),
    ),
}
