import { AtomRegistry } from "effect/reactivity"
import { expect, test } from "vitest"
import { makeKeyedValues } from "./keyed-values.ts"

test("a key holds its value until it is dropped, then reads the initial value again", () => {
  const registry = AtomRegistry.make()
  const values = makeKeyedValues("")
  registry.set(values.of("a"), "kept")
  registry.set(values.of("b"), "dropped")

  registry.set(values.drop, (key) => key === "b")
  expect(registry.get(values.of("a"))).toBe("kept")
  expect(registry.get(values.of("b"))).toBe("")
})

test("a value no one reads survives, so a key keeps it between two readers", () => {
  const registry = AtomRegistry.make()
  const values = makeKeyedValues(0)
  const unmount = registry.mount(values.of("a"))
  registry.set(values.of("a"), 3)
  unmount()
  expect(registry.get(values.of("a"))).toBe(3)
})
