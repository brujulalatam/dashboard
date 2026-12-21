/**
 * The app frame with and without a session.
 *
 * The public catalogue (issue #2) renders this frame for visitors, so it has
 * to work with no address: no profile lookup, no wallet preparation (which
 * would trigger a signature prompt), and a way to connect instead of a
 * balance and a sign-out button.
 */

import { render, screen } from "@testing-library/react";
import { es } from "@/lib/i18n/es";

vi.mock("@/lib/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: vi.fn(() => "/agentes"),
}));

vi.mock("@/lib/account", () => ({
  getProfile: vi.fn().mockResolvedValue({ display_name: "Ana" }),
  signOut: vi.fn(),
}));

vi.mock("@/lib/marketplace", () => ({
  prepareWallet: vi.fn().mockResolvedValue({ usdc_balance_display: "5" }),
}));

vi.mock("@/components/escrow-bar", () => ({
  EscrowBar: () => null,
}));

import { usePathname } from "@/lib/navigation";
import { AppShell } from "@/components/app-shell";
import { getProfile } from "@/lib/account";
import { prepareWallet } from "@/lib/marketplace";

beforeEach(() => vi.clearAllMocks());

describe("AppShell", () => {
  test.each([null, "GACCOUNT"])("isolates the Mainnet registry from the marketplace session (%s)", address => {
    vi.mocked(usePathname).mockReturnValueOnce("/mainnet");
    const { container } = render(<AppShell address={address}><p>registry</p></AppShell>);
    expect(container.querySelector(".status-pill")).toHaveTextContent("Mainnet");
    expect(container.querySelector(".side-wallet")).toHaveTextContent("Mainnet");
    expect(container).not.toHaveTextContent("Testnet");
    expect(prepareWallet).not.toHaveBeenCalled();
    expect(getProfile).not.toHaveBeenCalled();
  });

  test("a visitor gets a connect link back to the same page, and no account calls", () => {
    render(<AppShell address={null}><p>catalogue</p></AppShell>);

    expect(screen.getByText("catalogue")).toBeInTheDocument();
    expect(screen.getByText(es["shell.guestTitle"])).toBeInTheDocument();
    const connect = screen.getAllByRole("link", { name: es["shell.guestConnect"] });
    expect(connect.length).toBeGreaterThan(0);
    for (const link of connect) expect(link).toHaveAttribute("href", "/login?volver=%2Fagentes");

    expect(screen.queryByText(es["auth.signOut"], { exact: false })).not.toBeInTheDocument();
    expect(getProfile).not.toHaveBeenCalled();
    expect(prepareWallet).not.toHaveBeenCalled();
  });

  test("a signed-in person gets the wallet block and sign-out, as before", () => {
    render(<AppShell address="GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUV"><p>x</p></AppShell>);

    expect(screen.queryByText(es["shell.guestTitle"])).not.toBeInTheDocument();
    expect(screen.getByText(es["auth.signOut"], { exact: false })).toBeInTheDocument();
    expect(getProfile).toHaveBeenCalled();
    expect(prepareWallet).toHaveBeenCalled();
  });

  test("the balance is asked for once per while, not on every screen", async () => {
    const address = "GBALANCE234567ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJ";
    localStorage.clear();
    const first = render(<AppShell address={address}><p>x</p></AppShell>);
    await vi.waitFor(() => expect(localStorage.length).toBeGreaterThan(0));
    first.unmount();
    vi.mocked(prepareWallet).mockClear();

    render(<AppShell address={address}><p>y</p></AppShell>);
    expect(prepareWallet).not.toHaveBeenCalled();
    expect(await screen.findByText("5", { exact: false })).toBeInTheDocument();
    localStorage.clear();
  });
});
