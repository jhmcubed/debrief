import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Showcase } from "../src/views/Showcase";

const QUICK_NEX = "m1jV6hHBoE1b-RtMsZt66g";

afterEach(() => vi.unstubAllGlobals());

describe("the front page's first screen", () => {
  it("plays the quick Nex kill from the site's own copy, with its numbers and the ways in", async () => {
    const gz = readFileSync(resolve(__dirname, `../public/demo/sburb-${QUICK_NEX}.jsonl.gz`));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes(`demo/sburb-${QUICK_NEX}`) ? new Response(gz, { status: 200 }) : new Response("not here", { status: 404 }),
      ),
    );
    const open = vi.fn();
    const compare = vi.fn();
    render(<Showcase open={open} compare={compare} openBoss={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("reading the fight");

    const hero = screen.getByRole("region", { name: "debrief at work" });
    expect(await within(hero).findByText(/0:58\.80/, { selector: "dd" })).toBeInTheDocument();
    expect(within(hero).getByText("lost ticks", { selector: "dt" })).toBeInTheDocument();
    expect(within(hero).getByLabelText("Nex timeline, playing")).toBeInTheDocument();

    fireEvent.click(within(hero).getByRole("button", { name: /study this kill/ }));
    expect(open).toHaveBeenCalledWith("sburb", QUICK_NEX);
    fireEvent.click(within(hero).getByRole("button", { name: /hold a slow one against it/ }));
    expect(compare).toHaveBeenCalled();

    const what = screen.getByRole("region", { name: "what it does" });
    expect(within(what).getByRole("heading", { name: "an MCP server for Claude" })).toBeInTheDocument();
    expect(within(what).getByText("coach_encounter")).toBeInTheDocument();
  });

  it("keeps the still picture when the fight can't be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("not here", { status: 404 })));
    render(<Showcase open={() => {}} />);
    expect(screen.getByRole("img", { name: /Debrief on a Nex kill/ })).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });
});
