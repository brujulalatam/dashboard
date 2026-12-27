/**
 * Tests for DebatePage — x402 payment gated architecture debate.
 */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { es } from "@/lib/i18n/es";

vi.mock("@/lib/marketplace", () => ({
  quoteHire: vi.fn(),
  prepareDeposit: vi.fn(),
  submitDeposit: vi.fn(),
  prepareWallet: vi.fn(),
  runHire: vi.fn(),
  settleHire: vi.fn(),
}));

vi.mock("@/lib/wallet", () => ({
  connectWallet: vi.fn(),
  signTransaction: vi.fn(),
}));

vi.mock("@/lib/stellar-env", () => ({
  HORIZON_URL: "https://horizon-testnet.stellar.org",
  STELLAR_NETWORK: "TESTNET",
}));

vi.mock("react-markdown", () => ({
  default: function MockMarkdown({ children }: { children: string }) {
    return <div data-testid="markdown">{children}</div>;
  },
}));

import { ApiError } from "@/lib/api-answer";
import * as marketplace from "@/lib/marketplace";
import * as wallet from "@/lib/wallet";
import DebatePage from "@/screens/debate";

beforeEach(() => {
  vi.clearAllMocks();
  global.fetch = vi.fn();
});

describe("DebatePage", () => {
  test("renders heading and input", () => {
    render(<DebatePage />);
    expect(screen.getByText(es["debate.title"] as string)).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(es["debate.placeholder"] as string),
    ).toBeInTheDocument();
  });

  test("renders example buttons", () => {
    render(<DebatePage />);
    const buttons = screen.getAllByRole("button");
    // At least 3 example buttons + submit button
    expect(buttons.length).toBeGreaterThanOrEqual(3);
  });

  test("asks the price, pays, and shows the debate with what it cost", async () => {
    const quote = { price: "0.3", estimated_cost: "0.2", budget_ceiling: "0.3", network: "stellar:testnet", payTo: "G".repeat(56) };
    vi.mocked(marketplace.quoteHire).mockResolvedValue(quote);
    vi.mocked(marketplace.prepareWallet).mockResolvedValue({ has_trustline: true, usdc_balance: "5", trustline_xdr: null });
    vi.mocked(marketplace.prepareDeposit).mockResolvedValue({ unsigned_xdr: "XDR", task_id: "t1", amount_usdc: "0.3", deadline_unix: 1 });
    vi.mocked(marketplace.submitDeposit).mockResolvedValue({ task_id: "t1" } as marketplace.Hire);
    vi.mocked(marketplace.settleHire).mockResolvedValue({
      output: JSON.stringify({ adr: "# Decision", decision: "Use PostgreSQL", transcript: [] }),
      settlement_status: "settled",
      escrow_tx: null,
      evidence: { verdict: "passed" },
      settlement: { tx: "ab".repeat(32), cost_usdc: "0.21" },
    } as unknown as marketplace.HireSettlement);
    vi.mocked(wallet.connectWallet).mockResolvedValue({ publicKey: "GWALLET" } as Awaited<ReturnType<typeof wallet.connectWallet>>);
    vi.mocked(wallet.signTransaction).mockResolvedValue("SIGNED");

    render(<DebatePage />);
    await userEvent.click(screen.getByRole("button", { name: /PostgreSQL or MongoDB/ }));
    await userEvent.click(await screen.findByRole("button", { name: es["debate.connectAndPay"] as string }));

    expect(await screen.findByText("Use PostgreSQL")).toBeInTheDocument();
    expect(screen.getByText("0.21 USDC")).toBeInTheDocument();
    expect(screen.getByText("Compliance: PASS")).toBeInTheDocument();
    expect(marketplace.prepareDeposit).toHaveBeenCalledWith("adr-debate", "0.3", "GWALLET");
    expect(marketplace.runHire).toHaveBeenCalledWith("t1", expect.any(Function));
  });

  test("a refusal is worded in the reader's language", async () => {
    vi.mocked(marketplace.quoteHire).mockRejectedValue(new ApiError(429, "too_many_requests", "Too many requests"));
    render(<DebatePage />);
    await userEvent.click(screen.getByRole("button", { name: /PostgreSQL or MongoDB/ }));
    expect(await screen.findByText(es["api.error.too_many_requests"] as string, { exact: false })).toBeInTheDocument();
  });
});
