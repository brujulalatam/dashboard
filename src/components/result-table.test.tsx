/** With the real Markdown renderer: `debate-result.test.tsx` replaces it. */

import { render, screen } from "@testing-library/react"
import { DebateResultView } from "@/components/debate-result"

it("shows an agent's table as a table", () => {
  render(<DebateResultView output={"| Company | Fee |\n| --- | --- |\n| Acme | 1% |"} />)
  expect(screen.getByRole("columnheader", { name: "Fee" })).toBeInTheDocument()
  expect(screen.getByRole("cell", { name: "Acme" })).toBeInTheDocument()
})
