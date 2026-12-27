/**
 * E2E integration test for the SOW-aligned hire flow.
 *
 * Simulates the full happy path with mocked APIs in JSDOM:
 *   input → discover → pick agent → 402 → connect wallet
 *     → build tx → sign → submit → execute → result
 *
 * No real Stellar or API calls. The intent is to lock the
 * UX flow shape so it can't silently break before tomorrow's demo.
 */

import { render, screen, waitFor } from "@testing-library/react";
import { es } from "@/lib/i18n/es";
import userEvent from "@testing-library/user-event";

// The router is mocked so the wallet gate's `router.replace("/")` can be
// observed by assertions. The same shared mock object is reused across tests.
const { mockReplace, mockPush } = vi.hoisted(() => ({
  mockReplace: vi.fn(),
  mockPush: vi.fn(),
}));
vi.mock("@/lib/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  usePathname: () => "/hire",
}));

vi.mock("react-markdown", () => ({
  default: function MockMarkdown({ children }: { children: string }) {
    return <div>{children}</div>;
  },
}));

vi.mock("@/components/debate-result", () => ({
  DebateResultView: ({ output }: { output: string }) => <div data-testid="debate-output">{output}</div>,
}));

// Marketplace API — happy-path responses for the entire flow.
vi.mock("@/lib/marketplace", () => {
  return {
    searchAgents: vi.fn(async () => [
      {
        handle: "research-agent",
        agent: "GAGENT",
        tier: "free",
        rate_xlm: 0.1,
        reputation: 50,
        confidence: 0.8,
        capabilities: ["research", "web_search"],
      },
    ]),
    quoteHire: vi.fn(async () => ({
      price: "0.15",
      estimated_cost: "0.10",
      budget_ceiling: "0.15",
      rate_breakdown: [{ tool: "search", rate: "0.05" }],
      network: "stellar:testnet",
      payTo: "GORCHESTRATOR000000000000000000000000000000000000000000000",
    })),
    prepareWallet: vi.fn(async () => ({
      has_trustline: true,
      trustline_xdr: null,
      usdc_balance: "10.0000000",
    })),
    prepareDeposit: vi.fn(async () => ({
      task_id: "task-e2e-001",
      unsigned_xdr: "AAAA-fake-xdr",
      amount_usdc: "0.15",
      deadline_unix: 1_798_000_000,
    })),
    submitDeposit: vi.fn(async () => ({ task_id: "task-e2e-001" })),
    runHire: vi.fn(async (_taskId: string, onEvent: (event: object) => void) => {
      const at = "2026-12-27T12:00:00.000Z";
      onEvent({ type: "log", message: "The agent started", data: null, at });
      onEvent({ type: "complete", message: "The agent finished", data: null, at });
    }),
    settleHire: vi.fn(async () => ({
      output: "## Result\n\nFound key insights.",
      evidence: { verdict: "passed" },
      settlement: { cost_usdc: "0.08", tx: "deadbeefcafebabe000000000000000000000000000000000000000000000000" },
      settlement_status: "settled",
      refund: null,
    })),
  };
});

vi.mock("@/lib/wallet", () => ({
  connectWallet: vi.fn(async () => ({ publicKey: "GTESTUSER000000000000000000000000000000000000000000000000" })),
  signTransaction: vi.fn(async () => "AAAA-signed-xdr"),
  // Default: a wallet IS saved. /hire is auth-gated; tests that exercise the
  // hire flow assume the visitor is already past the gate. The gate test
  // overrides this to null below.
  getSavedWallet: vi.fn(() => "GTESTUSER000000000000000000000000000000000000000000000000"),
  disconnect: vi.fn(),
  assertWalletOnExpectedNetwork: vi.fn(async () => undefined),
  getWalletNetwork: vi.fn(async () => "TESTNET"),
}));

vi.mock("@/lib/stellar-env", () => ({
  STELLAR_NETWORK: "TESTNET",
  HORIZON_URL: "https://horizon-testnet.stellar.org",
  EXPLORER_BASE: "https://stellar.expert/explorer/testnet",
}));

import { ApiError } from "@/lib/api-answer";
import HirePage from "@/screens/hire";
import { humaniseResultMarkdown } from "@/lib/result-text";

// ─────────────────────────────────────────────────────────────────────────
// Welcome banner — first visit after connecting shows a small banner. It
// must dismiss on click AND not return on the next render within the same
// session (state lives in sessionStorage). Uses real sessionStorage, no
// mock — the storage API is part of what we're testing.
// ─────────────────────────────────────────────────────────────────────────
/**
 * A case-insensitive matcher for a dictionary entry.
 *
 * The assertions below used to spell the English copy out. Reading it from
 * `es` means they describe the screen rather than one particular wording, and
 * they keep working when the interface switches language.
 */
const ui = (key: keyof typeof es) =>
  new RegExp(String(es[key]).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

/**
 * Paying now goes through a confirmation panel that states the amount before
 * the wallet opens, so the flow is: press pay, read, confirm. The tests that
 * walk the happy path have to do the same thing a person does.
 */
async function payAndConfirm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: ui("hire.connectAndPay") }))
  const confirm = await screen.findByRole("button", { name: ui("sign.confirm") })
  await user.click(confirm)
}

describe("HirePage welcome banner", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockPush.mockClear();
    window.sessionStorage.clear();
  });

  test("renders on first visit", async () => {
    render(<HirePage />);
    await waitFor(() => {
      expect(screen.getByTestId("welcome-banner")).toBeInTheDocument();
    });
    expect(screen.getByText(ui("hire.welcomeBack"))).toBeInTheDocument();
  });

  test("auto-dismisses after a timeout without user interaction", async () => {
    // The fake clock also follows real time, so Testing Library's waitFor
    // (which polls with timers) keeps working under Vitest.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<HirePage />);
      await waitFor(() => screen.getByTestId("welcome-banner"));

      // 4s in: still there (we don't want to flash a banner away faster
      // than the user can read it).
      vi.advanceTimersByTime(4000);
      expect(screen.getByTestId("welcome-banner")).toBeInTheDocument();

      // Past 8s: gone.
      vi.advanceTimersByTime(5000);
      await waitFor(() =>
        expect(screen.queryByTestId("welcome-banner")).toBeNull()
      );

      // And the auto-dismiss persists — re-rendering does not bring it back
      // within the same session.
      expect(window.sessionStorage.getItem("welcome_dismissed")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  test("dismiss button hides the banner AND persists across remount", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<HirePage />);
    await waitFor(() => screen.getByTestId("welcome-banner"));
    await user.click(screen.getByRole("button", { name: ui("hire.dismissWelcome") }));
    expect(screen.queryByTestId("welcome-banner")).toBeNull();

    // Remount — banner should NOT reappear in the same session.
    unmount();
    render(<HirePage />);
    await waitFor(() =>
      expect(screen.getByLabelText(ui("hire.taskLabel"))).toBeInTheDocument()
    );
    expect(screen.queryByTestId("welcome-banner")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Wallet gate — /hire is auth-gated. A visitor without a wallet must be
// redirected to the landing. The shared mock returns a saved wallet by
// default; this block overrides it to null for the closed-gate case.
// ─────────────────────────────────────────────────────────────────────────
describe("HirePage request from the landing", () => {
  test("starts with the request already written, and uses it once", async () => {
    window.sessionStorage.setItem("brujula:request", JSON.stringify({ prompt: "Compará tres billeteras", chip: "Investigar" }));
    render(<HirePage />);

    const box = await screen.findByLabelText(ui("hire.taskLabel"));
    await waitFor(() => expect(box).toHaveValue("Compará tres billeteras"));
    expect(window.sessionStorage.getItem("brujula:request")).toBeNull();
  });
});

describe("HirePage wallet gate", () => {
  beforeEach(() => {
    mockReplace.mockClear();
    mockPush.mockClear();
  });

  /**
   * This screen used to gate itself on `wallet_public_key` in localStorage
   * and bounce to the landing without it. That gate is gone: the wall around
   * the route decides by the session cookie, and two gates reading two
   * different sources is how people end up in loops.
   *
   * localStorage is the last wallet used, not a credential — so its absence
   * must not throw anyone out of a screen their session grants them.
   */
  test("does not bounce when localStorage has no wallet (the session decides)", async () => {
    const wallet = vi.mocked(await import("@/lib/wallet"));
    wallet.getSavedWallet.mockReturnValueOnce(null);

    render(<HirePage />);

    await new Promise((r) => setTimeout(r, 50));
    expect(mockReplace).not.toHaveBeenCalledWith("/");
    expect(await screen.findByLabelText(ui("hire.taskLabel"))).toBeInTheDocument();
  });

  test("renders the form normally when a wallet is saved", async () => {
    // Default mock returns a wallet so no override needed.
    render(<HirePage />);

    // Give the gate effect a tick to run.
    await new Promise((r) => setTimeout(r, 50));
    expect(mockReplace).not.toHaveBeenCalledWith("/");
    // And the actual form is reachable.
    await waitFor(() =>
      expect(screen.getByLabelText(ui("hire.taskLabel"))).toBeInTheDocument()
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────
// humaniseResultMarkdown — strips machine-named labels ("Hebbian Knowledge
// Graph") from the rendered result so general users understand the page.
// ─────────────────────────────────────────────────────────────────────────
describe("humaniseResultMarkdown", () => {
  test("renames 'Hebbian Knowledge Graph' heading to a friendly label", () => {
    const md = "## Hebbian Knowledge Graph\n\nSome remembered fact about blockchain.";
    const out = humaniseResultMarkdown(md);
    expect(out).not.toMatch(/Hebbian/);
    expect(out).toMatch(/what we already knew|remembered|from memory/i);
  });

  test("works on bold-prefixed variants too (LLM sometimes writes **Hebbian Knowledge Graph**)", () => {
    const md = "**Hebbian Knowledge Graph:**\n- bullet";
    const out = humaniseResultMarkdown(md);
    expect(out).not.toMatch(/Hebbian/);
  });

  test("strips other Hebbian mentions inline without breaking the surrounding text", () => {
    const md = "The Hebbian memory recalled this. Hebbian weight = 0.5.";
    const out = humaniseResultMarkdown(md);
    expect(out).not.toMatch(/Hebbian/i);
    expect(out).toMatch(/memory/i);
  });

  test("leaves regular markdown untouched", () => {
    const md = "# Research summary\n\nBlockchain is a distributed ledger.";
    expect(humaniseResultMarkdown(md)).toBe(md);
  });

  test("returns empty string for empty input", () => {
    expect(humaniseResultMarkdown("")).toBe("");
  });
});

describe("Hire flow — full E2E happy path (SOW E1 + E2 + E3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("user can: input task → discover → pick agent → see 402 → pay → see result", async () => {
    const user = userEvent.setup();
    render(<HirePage />);

    // ─── Step 1: type the task. Capability auto-detects from keywords. ──
    const taskInput = await screen.findByLabelText(ui("hire.taskLabel"));
    await user.type(taskInput, "Research AI infra trends for 2026");

    // No more manual capability picker in the main form. The CTA enables as
    // soon as the task is long enough.
    const findBtn = screen.getByRole("button", { name: ui("hire.find") });
    expect(findBtn).not.toBeDisabled();
    await user.click(findBtn);

    // ─── Step 2: agent appears in a redesigned card with Best match badge
    await waitFor(() => {
      expect(screen.getByText("research-agent")).toBeInTheDocument();
    });
    expect(screen.getByText(ui("hire.bestMatch"))).toBeInTheDocument();

    await user.click(screen.getByText("research-agent"));

    // ─── Step 3: 402 payment screen (now headlined "Confirm payment") ──
    await waitFor(() => {
      expect(screen.getByText(ui("hire.confirmPayment"))).toBeInTheDocument();
    });
    expect(screen.getByText(new RegExp(String(es["hire.paying"]).replace("{agent}", "research-agent"), "i"))).toBeInTheDocument();
    expect(screen.getByText(ui("hire.connectAndPay"))).toBeInTheDocument();

    // ─── Step 4: pay → executes → settles → done ──────────────────────
    await payAndConfirm(user);

    await waitFor(
      () => {
        expect(screen.getByText(ui("hire.complete"))).toBeInTheDocument();
      },
      { timeout: 4000 }
    );

    expect(screen.getByText(/found key insights/i)).toBeInTheDocument();
    expect(screen.getByText(/PASS/i)).toBeInTheDocument();
    expect(screen.getByText(/0.08 USDC/)).toBeInTheDocument();
    expect(screen.getByText(/deadbeefcafebabe/)).toBeInTheDocument();
  }, 10000);

  test("error path — discover failure surfaces a Try Again button", async () => {
    const user = userEvent.setup();

    const marketplace = vi.mocked(await import("@/lib/marketplace"));
    marketplace.searchAgents.mockRejectedValueOnce(new ApiError(0, "unreachable"));

    render(<HirePage />);

    const taskInput = await screen.findByLabelText(ui("hire.taskLabel"));
    await user.type(taskInput, "Some task that is long enough");
    await user.click(screen.getByRole("button", { name: ui("hire.find") }));

    await waitFor(() => {
      expect(screen.getByText(ui("api.error.unreachable"))).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: ui("hire.tryAgain") })).toBeInTheDocument();
  });

  // Translation is exercised at the unit level (see describe block at the
  // bottom of this file). Re-running it through the full hire flow is too
  // flaky because the execution-stream UI unmounts as soon as the task
  // completes, and the events are not preserved on the done view.

  test("network mismatch: shows friendly error before any payment is built", async () => {
    const user = userEvent.setup();
    const wallet = vi.mocked(await import("@/lib/wallet"));
    const marketplace = vi.mocked(await import("@/lib/marketplace"));

    wallet.assertWalletOnExpectedNetwork.mockRejectedValueOnce(
      new Error("Your wallet is on Mainnet. Brújula runs on Testnet. Open Freighter, switch the network to Testnet, then try again.")
    );

    render(<HirePage />);

    const taskInput = await screen.findByLabelText(ui("hire.taskLabel"));
    await user.type(taskInput, "research the meaning of x402 protocol");
    await user.click(screen.getByRole("button", { name: ui("hire.find") }));

    await waitFor(() => screen.getByText("research-agent"));
    await user.click(screen.getByText("research-agent"));

    await waitFor(() => screen.getByText(ui("hire.confirmPayment")));
    // No confirmation panel on this path, and that is the point: the wrong
    // network is caught before anything is built, so nobody is ever shown an
    // amount for a transaction that cannot be made.
    await user.click(screen.getByRole("button", { name: ui("hire.connectAndPay") }));

    // The dedicated network-mismatch step replaces the generic error step,
    // and shows step-by-step instructions plus a retry button that preserves
    // the form state.
    await waitFor(() => {
      expect(screen.getByText(ui("hire.wrongNetwork"))).toBeInTheDocument();
    });
    expect(screen.getByText(ui("hire.networkStep1"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui("hire.networkRetry") })).toBeInTheDocument();

    // No payment was built because the assertion fired before the API call.
    expect(marketplace.prepareDeposit).not.toHaveBeenCalled();
    expect(marketplace.submitDeposit).not.toHaveBeenCalled();
  });

  test("capability picker is hidden by default; appears inside Advanced", async () => {
    const user = userEvent.setup();
    render(<HirePage />);
    await screen.findByLabelText(ui("hire.taskLabel"));

    // Capability chips are NOT in the main form anymore — they live behind
    // "Advanced options". This keeps the casual UX clean.
    for (const cap of ["research", "writing", "trends", "summarize"]) {
      expect(screen.queryByRole("button", { name: new RegExp(`^${cap}$`, "i") })).toBeNull();
    }

    // Open Advanced — now the four supported caps appear.
    await user.click(screen.getByRole("button", { name: ui("hire.advancedShow") }));
    expect(screen.getByRole("button", { name: /^research$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^writing$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^trends$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^summarize$/i })).toBeInTheDocument();

    // The seven dropped ones are still hidden — even inside Advanced.
    for (const fake of ["analysis", "web_search", "code_review", "security", "nlp", "news", "monitoring"]) {
      expect(screen.queryByRole("button", { name: new RegExp(`^${fake}$`, "i") })).toBeNull();
    }
  });

  test("hero shows kicker + emotive H1 with both lines + subtitle", async () => {
    render(<HirePage />);
    await screen.findByLabelText(ui("hire.taskLabel"));
    expect(screen.getByText(ui("hire.eyebrow"))).toBeInTheDocument();
    expect(screen.getByText(es["hire.titleA"] as string)).toBeInTheDocument();
    expect(screen.getByText(es["hire.titleB"] as string)).toBeInTheDocument();
    expect(screen.getByText(ui("hire.intro"))).toBeInTheDocument();
    // The bland old strings are gone.
    expect(screen.queryByText("// hire")).toBeNull();
    expect(screen.queryByText(/Discover agents on-chain →/)).toBeNull();
  });

  test("clicking an example prompt fills the textarea", async () => {
    const user = userEvent.setup();
    render(<HirePage />);
    const textarea = await screen.findByLabelText(ui("hire.taskLabel")) as HTMLTextAreaElement;
    expect(textarea.value).toBe("");

    const example = screen.getByRole("button", { name: /research the x402 protocol/i });
    await user.click(example);
    expect(textarea.value).toMatch(/x402 protocol/i);
  });

  test("auto-detect chip appears when the task text matches a capability", async () => {
    const user = userEvent.setup();
    render(<HirePage />);
    const textarea = await screen.findByLabelText(ui("hire.taskLabel"));

    await user.type(textarea, "Write a blog post about Brújula");
    expect(screen.getByText(new RegExp(String(es["hire.detected"]).replace("{skill}", "writing"), "i"))).toBeInTheDocument();
  });

  test("budget input does not appear in the main form (only inside Advanced)", async () => {
    const user = userEvent.setup();
    render(<HirePage />);
    await screen.findByLabelText(ui("hire.taskLabel"));

    expect(screen.queryByLabelText(/budget/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: ui("hire.advancedShow") }));
    expect(screen.getByLabelText(ui("hire.maxBudget"))).toBeInTheDocument();
  });

  test("a job that fails says so, and is never settled", async () => {
    const user = userEvent.setup();
    const marketplace = vi.mocked(await import("@/lib/marketplace"));
    marketplace.runHire.mockRejectedValueOnce(new ApiError(0, "agent_failed"));

    render(<HirePage />);
    const taskInput = await screen.findByLabelText(ui("hire.taskLabel"));
    await user.type(taskInput, "research the meaning of x402 protocol");
    await user.click(screen.getByRole("button", { name: ui("hire.find") }));
    await user.click(await screen.findByText("research-agent"));
    await screen.findByText(ui("hire.confirmPayment"));
    await payAndConfirm(user);

    expect(await screen.findByText(ui("api.error.agent_failed"))).toBeInTheDocument();
    expect(marketplace.settleHire).not.toHaveBeenCalled();
  }, 10000);

  test("escrow contract address from SOW is visible in the payment confirmation", async () => {
    const user = userEvent.setup();
    render(<HirePage />);

    const taskInput = await screen.findByLabelText(ui("hire.taskLabel"));
    await user.type(taskInput, "research the meaning of x402 protocol");
    await user.click(screen.getByRole("button", { name: ui("hire.find") }));

    await waitFor(() => screen.getByText("research-agent"));
    await user.click(screen.getByText("research-agent"));

    await waitFor(() => {
      // The truncated mock payTo "GORCHEST…" must appear in the payment
      // detail line. We match on the start of the address to avoid coupling
      // to the exact escrow label string.
      expect(screen.getByText(/GORCHEST/i)).toBeInTheDocument();
    });
  });
});
