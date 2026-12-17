import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

// Testing Library unmounts between tests only when it can find a global
// `afterEach`; registering it here keeps that independent of `globals`.
afterEach(() => {
  cleanup()
})
