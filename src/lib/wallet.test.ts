/**
 * Tests for wallet.ts — Stellar Wallets Kit with localStorage persistence.
 */

const { mockSignMessage, mockNetwork } = vi.hoisted(() => ({
  mockSignMessage: vi.fn(),
  mockNetwork: vi.fn(),
}));
const { mockAuthModal, mockSignTransaction, mockGetAddress, mockDisconnect, mockInit, mockSetWallet } =
  vi.hoisted(() => ({
    mockAuthModal: vi.fn(),
    mockSignTransaction: vi.fn(),
    mockGetAddress: vi.fn(),
    mockDisconnect: vi.fn(),
    mockInit: vi.fn(),
    mockSetWallet: vi.fn(),
  }));

vi.mock("@creit.tech/stellar-wallets-kit", () => ({
  StellarWalletsKit: {
    init: mockInit,
    authModal: mockAuthModal,
    signMessage: mockSignMessage,
    getNetwork: mockNetwork,
    signTransaction: mockSignTransaction,
    getAddress: mockGetAddress,
    disconnect: mockDisconnect,
    setWallet: mockSetWallet,
  },
  Networks: {
    TESTNET: "Test SDF Network ; September 2015",
    PUBLIC: "Public Global Stellar Network ; September 2015",
  },
}));

vi.mock("@creit.tech/stellar-wallets-kit/modules/utils", () => ({
  defaultModules: () => [],
}));

// signTransaction now performs a network mismatch check via the Freighter
// standalone API. In jsdom there is no Freighter, so getNetwork would hang
// waiting for a content-script response. Stub it so the call resolves
// immediately and signTransaction proceeds.
vi.mock("@stellar/freighter-api", () => ({
  getNetwork: vi.fn().mockResolvedValue({ network: "TESTNET", networkPassphrase: "" }),
}));

// Mock localStorage
const mockStorage: Record<string, string> = {};
const localStorageMock = {
  getItem: vi.fn((key: string) => mockStorage[key] ?? null),
  setItem: vi.fn((key: string, value: string) => {
    mockStorage[key] = value;
  }),
  removeItem: vi.fn((key: string) => {
    delete mockStorage[key];
  }),
  clear: vi.fn(() => {
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
  }),
  length: 0,
  key: vi.fn(),
};
Object.defineProperty(global, "localStorage", { value: localStorageMock, writable: true });

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  localStorageMock.clear();
});

describe("connectWallet", () => {
  test("returns publicKey from authModal", async () => {
    mockAuthModal.mockResolvedValueOnce({ address: "GABCDEF..." });
    const { connectWallet } = await import("@/lib/wallet");
    const result = await connectWallet();
    expect(result.publicKey).toBe("GABCDEF...");
  });

  test("saves publicKey to localStorage on connect", async () => {
    mockAuthModal.mockResolvedValueOnce({ address: "GUSER123" });
    const { connectWallet } = await import("@/lib/wallet");
    await connectWallet();
    expect(localStorageMock.setItem).toHaveBeenCalledWith("wallet_public_key", "GUSER123");
  });

  test("initializes SDK on first call", async () => {
    mockAuthModal.mockResolvedValueOnce({ address: "G..." });
    const { connectWallet } = await import("@/lib/wallet");
    await connectWallet();
    expect(mockInit).toHaveBeenCalledTimes(1);
  });
});

describe("disconnect", () => {
  test("clears localStorage on disconnect", async () => {
    mockAuthModal.mockResolvedValueOnce({ address: "G..." });
    const { connectWallet, disconnect } = await import("@/lib/wallet");
    await connectWallet();
    await disconnect();
    expect(localStorageMock.removeItem).toHaveBeenCalledWith("wallet_public_key");
  });
});

describe("getSavedWallet", () => {
  test("returns null when no wallet saved", async () => {
    const { getSavedWallet } = await import("@/lib/wallet");
    expect(getSavedWallet()).toBeNull();
  });

  test("returns saved publicKey from localStorage", async () => {
    mockStorage["wallet_public_key"] = "GSAVED123";
    const { getSavedWallet } = await import("@/lib/wallet");
    expect(getSavedWallet()).toBe("GSAVED123");
  });
});

describe("signTransaction", () => {
  test("returns signed XDR", async () => {
    mockAuthModal.mockResolvedValueOnce({ address: "G..." });
    mockSignTransaction.mockResolvedValueOnce({ signedTxXdr: "SIGNED_XDR_HERE" });
    const { connectWallet, signTransaction } = await import("@/lib/wallet");
    await connectWallet();
    const result = await signTransaction("UNSIGNED_XDR");
    expect(result).toBe("SIGNED_XDR_HERE");
  });
});

describe("getPublicKey", () => {
  test("returns address", async () => {
    mockAuthModal.mockResolvedValueOnce({ address: "G..." });
    mockGetAddress.mockResolvedValueOnce({ address: "GXYZ123" });
    const { connectWallet, getPublicKey } = await import("@/lib/wallet");
    await connectWallet();
    const key = await getPublicKey();
    expect(key).toBe("GXYZ123");
  });
});

describe("SEP-53", () => {
  test("rejects a different network before signing", async () => {
    mockNetwork.mockResolvedValueOnce({
      networkPassphrase: "Public Global Stellar Network ; September 2015",
    });
    const { signMessage } = await import("@/lib/wallet");
    await expect(signMessage("challenge", "GCLIENT")).rejects.toThrow("Stellar Testnet");
    expect(mockSignMessage).not.toHaveBeenCalled();
  });
  test("a cancelled message never falls back to a transaction", async () => {
    mockNetwork.mockResolvedValueOnce({ networkPassphrase: "Test SDF Network ; September 2015" });
    mockSignMessage.mockRejectedValueOnce(new Error("cancelled"));
    const { signMessage } = await import("@/lib/wallet");
    await expect(signMessage("challenge", "GCLIENT")).rejects.toThrow("cancelled");
    expect(mockSignTransaction).not.toHaveBeenCalled();
  });
  test("signs only with the requested wallet", async () => {
    mockNetwork.mockResolvedValueOnce({ networkPassphrase: "Test SDF Network ; September 2015" });
    mockSignMessage.mockResolvedValueOnce({ signedMessage: "signed", signerAddress: "GCLIENT" });
    const { signMessage } = await import("@/lib/wallet");
    expect(await signMessage("challenge", "GCLIENT")).toBe("signed");
    expect(mockSignMessage).toHaveBeenCalledWith(
      "challenge",
      expect.objectContaining({ address: "GCLIENT" }),
    );
  });
});

test("PUBLIC builds accept only the public network passphrase for message signing", async () => {
  vi.stubEnv("PUBLIC_STELLAR_NETWORK", "PUBLIC");
  try {
    const { signMessage } = await import("@/lib/wallet");
    const passphrase = "Public Global Stellar Network ; September 2015";
    mockNetwork.mockResolvedValueOnce({ networkPassphrase: "Test SDF Network ; September 2015" });
    await expect(signMessage("challenge", "GCLIENT")).rejects.toThrow("Mainnet");
    expect(mockSignMessage).not.toHaveBeenCalled();
    mockNetwork.mockResolvedValueOnce({ networkPassphrase: passphrase });
    mockSignMessage.mockResolvedValueOnce({ signedMessage: "signed", signerAddress: "GCLIENT" });
    await expect(signMessage("challenge", "GCLIENT")).resolves.toBe("signed");
    expect(mockSignMessage).toHaveBeenCalledWith("challenge", { address: "GCLIENT", networkPassphrase: passphrase });
  } finally {
    vi.unstubAllEnvs();
  }
});
