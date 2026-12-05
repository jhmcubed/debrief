import { act, fireEvent, render, screen } from "@testing-library/react";
import { study } from "../src/analysis/study";
import { createTimeline } from "@jhmcubed/timeline/store";
import { CoachPanel } from "../src/views/Coach";
import { fixture } from "./fixtures";

const SLOW = "uBiIMn2U-balKiow4qAnmw";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("the coach on the study page", () => {
  it("says what's worth working on, each a tick to jump to", async () => {
    const s = study(await fixture("nexSlow"));
    const tl = createTimeline(s.fight.ticks);
    render(<CoachPanel study={s} channel="sburb" id={SLOW} tl={tl} open />);
    expect(screen.getByText(/9 lost ticks \(5\.4 s\)/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByTitle("to tick 68")[0]);
    expect(tl.get().t).toBe(68);
    expect(screen.getByRole("link", { name: "open it on outside.wiki" })).toHaveAttribute("href", `https://outside.wiki/sburb/fight/${SLOW}?t=65`);
  });

  it("asks the relay for a recap only when pressed, with the numbers alone", async () => {
    const s = study(await fixture("nexSlow"));
    const asked: { url: string; body: string }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      asked.push({ url, body: String(init.body) });
      return json({ recap: "a slow nex, most of it in blood.", model: "@cf/test" });
    });
    render(<CoachPanel study={s} channel="sburb" id={SLOW} tl={createTimeline(s.fight.ticks)} open />);
    expect(asked).toEqual([]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "recap it" })));
    expect(await screen.findByText(/a slow nex, most of it in blood\./)).toBeInTheDocument();
    expect(asked[0].url).toBe(`https://relay.ghillie.workers.dev/recap/sburb/${SLOW}`);
    expect(JSON.parse(asked[0].body).facts.lost_ticks).toBe(9);
  });

  it("says why when the relay can't write one", async () => {
    const s = study(await fixture("nexFast"));
    vi.stubGlobal("fetch", async () => json({ error: "the day's recaps are written: try again after 00:00 UTC" }, 429));
    render(<CoachPanel study={s} channel="sburb" id={SLOW} tl={createTimeline(s.fight.ticks)} open />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "recap it" })));
    expect(await screen.findByText(/the day's recaps are written/)).toBeInTheDocument();
  });

  it("offers no recap for a fight the relay doesn't have", async () => {
    const s = study(await fixture("nexFast"));
    render(<CoachPanel study={s} channel="sburb" id={SLOW} tl={createTimeline(s.fight.ticks)} open={false} />);
    expect(screen.queryByRole("button", { name: "recap it" })).toBeNull();
  });
});
