import { expect, test } from "vitest"
import { workingFor } from "./working-for.ts"

test("the working time reads in whole minutes, past an hour in hours and minutes", () => {
  const minute = 60_000
  expect(workingFor(0, 59_999)).toBe("Working")
  expect(workingFor(0, minute)).toBe("Working for 1m")
  expect(workingFor(0, 59 * minute)).toBe("Working for 59m")
  expect(workingFor(0, 72 * minute)).toBe("Working for 1h 12m")
  expect(workingFor(10, 0)).toBe("Working")
})
