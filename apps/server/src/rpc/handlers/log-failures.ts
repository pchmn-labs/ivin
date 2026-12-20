import { Effect, Stream } from "effect"
import { logFailure } from "../../modules/log/usecases/log-error.ts"

type Handlers = Record<string, (...args: never[]) => unknown>

export const logFailures = <H extends Handlers>(handlers: H): H =>
  Object.fromEntries(
    Object.entries(handlers).map(([action, handler]) => [
      action,
      (...args: never[]) => {
        const result = handler(...args)
        if (Stream.isStream(result))
          return result.pipe(Stream.tapCause((cause) => logFailure(action, cause)))
        if (Effect.isEffect(result))
          return result.pipe(Effect.tapCause((cause) => logFailure(action, cause)))
        return result
      },
    ]),
  ) as H
