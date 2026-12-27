/**
 * The app frame with and without a session.
 *
 * The public catalogue (issue #2) renders this frame for visitors, so it has
 * to work with no address: no profile lookup, no wallet preparation (which
 * would trigger a signature prompt), and a way to connect instead of a
 * balance and a sign-out button.
 */

import { act, render, screen } from "@testing-library/react";
import { forgetCachedBalance } from "@/lib/balance-cache";
import { es } from "@/lib/i18n/es";
import { USER } from "@/test/code-review-fixtures";

vi.mock("@/lib/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: vi.fn(() => "/agents"),
}));

vi.mock("@/lib/account", () => ({
  getProfile: vi.fn().mockResolvedValue({ display_name: "Ana" }),
  signOut: vi.fn(),
}));

vi.mock("@/lib/marketplace", () => ({
  prepareWallet: vi.fn().mockResolvedValue({ usdc_balance: "5.0000000" }),
}));

const funds = vi.hoisted(() => ({ readUsdcBalance: vi.fn() }));
vi.mock("@/lib/payments/usdc", () => funds);

vi.mock("@/components/escrow-bar", () => ({
  EscrowBar: () => null,
}));

import { ok } from "@/test/answers";
import { usePathname } from "@/lib/navigation";
import { AppShell } from "@/components/app-shell";
import { getProfile } from "@/lib/account";
import { prepareWallet } from "@/lib/marketplace";

beforeEach(() => {
  vi.clearAllMocks();
  funds.readUsdcBalance.mockResolvedValue("5");
});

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
    for (const link of connect) expect(link).toHaveAttribute("href", "/login?returnTo=%2Fagents");

    expect(screen.queryByText(es["auth.signOut"], { exact: false })).not.toBeInTheDocument();
    expect(getProfile).not.toHaveBeenCalled();
    expect(prepareWallet).not.toHaveBeenCalled();
  });

  test("a signed-in person gets the wallet block and sign-out, as before", () => {
    render(<AppShell address="GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUV"><p>x</p></AppShell>);

    expect(screen.queryByText(es["shell.guestTitle"])).not.toBeInTheDocument();
    expect(screen.getByText(es["auth.signOut"], { exact: false })).toBeInTheDocument();
    expect(getProfile).toHaveBeenCalled();
  });

  test("the balance is read from Stellar once per while, not on every screen, and never minted", async () => {
    const address = "GBALANCE234567ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJ";
    localStorage.clear();
    const first = render(<AppShell address={address}><p>x</p></AppShell>);
    await vi.waitFor(() => expect(localStorage.length).toBeGreaterThan(0));
    first.unmount();
    expect(funds.readUsdcBalance).toHaveBeenCalledWith(address);
    funds.readUsdcBalance.mockClear();

    render(<AppShell address={address}><p>y</p></AppShell>);
    expect(funds.readUsdcBalance).not.toHaveBeenCalled();
    expect(prepareWallet).not.toHaveBeenCalled();
    expect(await screen.findByText("5", { exact: false })).toBeInTheDocument();

    // A payment on this screen moves it.
    funds.readUsdcBalance.mockResolvedValue("4.5");
    act(() => forgetCachedBalance(address));
    expect(await screen.findByText("4.5")).toBeInTheDocument();
    localStorage.clear();
  });

  describe("the access list", () => {
    const answer = (access: object) =>
      vi.stubGlobal("fetch", vi.fn(async () => ok({ user: USER, csrf: "x", access })));
    const link = () => document.querySelector('.side-nav a[href="/code-review/access"]');

    beforeEach(() => {
      sessionStorage.clear();
      document.documentElement.dataset.github = "";
    });
    afterEach(() => {
      delete document.documentElement.dataset.github;
      vi.unstubAllGlobals();
    });

    test("is in an admin's menu with how many wait, and is the active section there", async () => {
      answer({ status: "approved", admin: true, pending: 3 });
      vi.mocked(usePathname).mockReturnValue("/code-review/access");
      render(<AppShell address={null}><p>x</p></AppShell>);
      await vi.waitFor(() => expect(link()).toHaveTextContent(`${es["cr.access.title"]}3`));
      expect(link()).toHaveAttribute("aria-current", "page");
      expect(document.querySelector('.side-nav a[href="/code-review"]')).not.toHaveAttribute("aria-current");
      vi.mocked(usePathname).mockReturnValue("/agents");
    });

    test("is not in anyone else's, and a visitor asks nothing", async () => {
      answer({ status: "approved", admin: false, pending: 0 });
      sessionStorage.setItem("brujula:admin-pending", "2");
      const { unmount } = render(<AppShell address={null}><p>x</p></AppShell>);
      await vi.waitFor(() => expect(sessionStorage.getItem("brujula:admin-pending")).toBeNull());
      await vi.waitFor(() => expect(link()).toBeNull());
      unmount();

      delete document.documentElement.dataset.github;
      vi.mocked(fetch).mockClear();
      render(<AppShell address={null}><p>x</p></AppShell>);
      expect(fetch).not.toHaveBeenCalled();
      expect(link()).toBeNull();
    });
  });
});
