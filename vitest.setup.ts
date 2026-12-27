import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

// Testing Library unmounts between tests only when it can find a global
// `afterEach`; registering it here keeps that independent of `globals`.
afterEach(() => {
  cleanup()
})

// jsdom brings its own `Uint8Array`, and Node's `Buffer` extends Node's. The
// Stellar SDK checks one against the other, which in a browser are the same.
if (!(Buffer.alloc(0) instanceof Uint8Array)) {
  globalThis.Uint8Array = Object.getPrototypeOf(Buffer.prototype).constructor
}
