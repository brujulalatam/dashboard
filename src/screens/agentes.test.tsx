import {mockRegistry} from "@/test/registry-fixture";
/**
 * The home page is the agent catalogue.
 *
 * This file used to test a landing page — hero, a five-step timeline, a
 * "Built by" section, two Connect Wallet buttons — and had been failing since
 * that landing was replaced by the catalogue. The sixteen assertions below it
 * describe a screen that no longer exists, so they are replaced rather than
 * patched.
 *
 * Text is read from the dictionary instead of written out, so these keep
 * passing in either language and do not break on a wording change.
 */

import type { MockedFunction } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { es } from "@/lib/i18n/es";

vi.mock("@/lib/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
}));

vi.mock("@/lib/api", () => ({
  getAgentCard: vi.fn(),
}));

import HomePage from "@/screens/agentes";
import { getAgentCard } from "@/lib/api";

const mockCard = getAgentCard as MockedFunction<typeof getAgentCard>;

const SKILLS = [
  {
    id: "pm-planner",
    name: "PM Planner",
    description: "Turns an idea into a plan",
    tags: ["pm", "planificación"],
    examples: ["Una app de barrio"],
  },
  {
    id: "deep-research",
    name: "Deep Research",
    description: "Researches a topic in depth",
    tags: ["research", "web"],
    examples: [],
  },
  // Left over from a test run. The catalogue must not show it.
  { id: "test-tool-1792540296", name: "Leftover", description: "x", tags: [], examples: [] },
];

afterEach(()=>vi.unstubAllGlobals())

beforeEach(() => {
  vi.clearAllMocks();
  mockRegistry(SKILLS.map(s=>s.id));
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/agentes");
});

describe("Catalogue", () => {
  test("shows a loading state before the registry answers", () => {
    mockCard.mockReturnValue(new Promise(() => {}) as any);
    render(<HomePage />);
    expect(screen.getByText(es["home.loading"] as string)).toBeInTheDocument();
  });

  test("lists the agents the registry returns, and hides test leftovers", async () => {
    mockCard.mockResolvedValue({ skills: SKILLS } as any);
    render(<HomePage />);

    await waitFor(() => {
      expect(screen.getByText("PM Planner")).toBeInTheDocument();
    });
    expect(screen.getByText("Deep Research")).toBeInTheDocument();
    expect(screen.queryByText("Leftover")).toBeNull();
  });

  test("the PM is featured and links to its registry record", async () => {
    mockCard.mockResolvedValue({ skills: SKILLS } as any);
    render(<HomePage />);

    await waitFor(() => {
      expect(screen.getByText(es["home.startHere"] as string)).toBeInTheDocument();
    });
    const featured = screen.getByText("PM Planner").closest("a");
    expect(featured).toHaveAttribute("href", "/explore?agent=pm-planner");
  });

  /**
   * The filter row showed one chip per tag — 25 of them. These are groups,
   * and only the ones that match something in the registry are offered.
   */
  test("tags are offered as groups, and only groups that match", async () => {
    mockCard.mockResolvedValue({ skills: SKILLS } as any);
    render(<HomePage />);

    await waitFor(() => {
      expect(screen.getByText(es["home.group.planning"] as string)).toBeInTheDocument();
    });
    expect(screen.getByText(es["home.group.research"] as string)).toBeInTheDocument();
    // Nothing in the registry is tagged for these two.
    expect(screen.queryByText(es["home.group.writing"] as string)).toBeNull();
    expect(screen.queryByText(es["home.group.technical"] as string)).toBeNull();
  });

  test("the planner disclosure keeps the registry examples and does not navigate", async () => {
    mockCard.mockResolvedValue({ skills: SKILLS } as any);
    const user = userEvent.setup();
    render(<HomePage />);
    const summary = await screen.findByText(es["home.details"] as string);
    expect(summary.closest("a")).toBeNull();
    await user.click(summary);
    expect(summary.closest("details")).toHaveAttribute("open");
    expect(screen.getByText(/Una app de barrio/)).toBeVisible();
    await user.click(summary);
    expect(summary.closest("details")).not.toHaveAttribute("open");
  });

  test("counts the featured agent once and updates the count with filters", async () => {
    mockCard.mockResolvedValue({ skills: SKILLS } as any);
    const user = userEvent.setup();
    render(<HomePage />);
    const count = await screen.findByText(es["home.also"] as string);
    expect(count).toHaveTextContent("2");
    await user.click(screen.getByText(es["home.group.research"] as string));
    expect(count).toHaveTextContent("1");
  });

  test("picking a group filters the list", async () => {
    const user = userEvent.setup();
    mockCard.mockResolvedValue({ skills: SKILLS } as any);
    render(<HomePage />);

    await waitFor(() => expect(screen.getByText("Deep Research")).toBeInTheDocument());
    await user.click(screen.getByText(es["home.group.research"] as string));

    expect(screen.getByText("Deep Research")).toBeInTheDocument();
    expect(screen.queryByText("PM Planner")).toBeNull();
  });

  /** Grouping replaced the chips; it must not have removed the tags. */
  test("an individual tag still works as a search term", async () => {
    const user = userEvent.setup();
    mockCard.mockResolvedValue({ skills: SKILLS } as any);
    render(<HomePage />);

    await waitFor(() => expect(screen.getByText("PM Planner")).toBeInTheDocument());
    await user.type(screen.getByLabelText(es["home.searchLabel"] as string), "web");

    expect(screen.getByText("Deep Research")).toBeInTheDocument();
    expect(screen.queryByText("PM Planner")).toBeNull();
  });

  test("a search that matches nothing says so", async () => {
    const user = userEvent.setup();
    mockCard.mockResolvedValue({ skills: SKILLS } as any);
    render(<HomePage />);

    await waitFor(() => expect(screen.getByText("PM Planner")).toBeInTheDocument());
    await user.type(screen.getByLabelText(es["home.searchLabel"] as string), "zzzz");

    expect(screen.getByText(es["home.empty"] as string)).toBeInTheDocument();
  });

  /**
   * A registry that cannot be reached is not an empty registry, and the two
   * must not look the same — that confusion is what `/explore` shipped.
   */
  test("a failed registry read is an error, not an empty catalogue", async () => {
    vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new Error("offline")))
    mockCard.mockRejectedValue(new Error("connection refused"));
    render(<HomePage />);

    await waitFor(() => {
      expect(screen.getByText(es["home.error"] as string)).toBeInTheDocument();
    });
    expect(screen.getByText("connection refused")).toBeInTheDocument();
    expect(screen.queryByText(es["home.empty"] as string)).toBeNull();
    expect(screen.queryByText(es["home.loading"] as string)).toBeNull();
  });

  /**
   * The landing (another origin now) sends what the person typed in the URL.
   * The catalogue shows it, opens the chip's group, keeps it for the next
   * screen and takes it out of the address bar.
   */
  test("a request from the landing is shown, filtered by its chip and kept for the next screen", async () => {
    window.history.replaceState(null, "", "/agentes?prompt=Qu%C3%A9%20pasa%20con%20los%20pagos&chip=Investigar");
    mockCard.mockResolvedValue({ skills: SKILLS } as any);
    render(<HomePage />);

    await waitFor(() => expect(screen.getByText("Deep Research")).toBeInTheDocument());
    expect(screen.getByTestId("landing-request")).toHaveTextContent("Qué pasa con los pagos");
    await waitFor(() => expect(screen.queryByText("PM Planner")).toBeNull());
    expect(window.location.search).toBe("");
    expect(JSON.parse(window.sessionStorage.getItem("brujula:pedido")!)).toEqual({
      prompt: "Qué pasa con los pagos",
      chip: "Investigar",
    });
  });
});
