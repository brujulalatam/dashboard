/**
 * Tests for DebatePage — x402 payment gated architecture debate.
 */

import { render, screen } from "@testing-library/react";
import { es } from "@/lib/i18n/es";

vi.mock("@/lib/marketplace", () => ({
  hireAgent: vi.fn(),
  buildPayment: vi.fn(),
  submitPayment: vi.fn(),
  prepareWallet: vi.fn(),
  streamExecution: vi.fn(),
  getResult: vi.fn(),
}));

vi.mock("@/lib/wallet", () => ({
  connectWallet: vi.fn(),
  signTransaction: vi.fn(),
}));

vi.mock("@/lib/wallet-auth", () => ({
  getWalletAuthHeader: vi.fn(),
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
});
