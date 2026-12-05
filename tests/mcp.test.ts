import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../mcp/tools";

// The Outside MCP server, end to end through the MCP SDK's own client: a stand-in relay serves sburb's two Nex kills
// (tests/fixtures) and their list; nothing leaves the machine.

const RELAY = "https://relay.test";
const FAST = "m1jV6hHBoE1b-RtMsZt66g";
const SLOW = "uBiIMn2U-balKiow4qAnmw";
const fixture = (f: string) => readFileSync(fileURLToPath(new URL("./fixtures/" + f, import.meta.url)));

const fight = (id: string, at: number, ticks: number, time: string) => ({
  id, foe: "Nex", label: "Nex", at, ticks, died: false, taken: 40, dealt: 4000, size: 1, public: true,
  times: [{ boss: "Nex", time, t: ticks - 2, pb: "0:48.60" }], kc: 300,
});
const LIST = {
  fights: [fight(SLOW, 1796000000000, 250, "2:23.40"), fight(FAST, 1795900000000, 100, "0:58.80")],
  history: [
    { key: "nex", boss: "Nex", at: 1795800000000, t: 1, time: "1:10.00" },
    { key: "nex", boss: "Nex", at: 1795900000000, t: 1, time: "0:58.80", id: FAST },
    { key: "nex", boss: "Nex", at: 1796000000000, t: 1, time: "2:23.40", id: SLOW },
  ],
};

function relay() {
  const asked: { url: string; body?: string }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    asked.push({ url, body: init?.body as string | undefined });
    const path = url.slice(RELAY.length);
    const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
    if (path === "/channels") return json({ channels: [{ channel: "sburb", name: "sburb", game: true }, { channel: "frog_ntoad", name: "Frog n Toad" }] });
    if (path === "/fights/sburb") return json(LIST);
    if (path === `/fights/sburb/${FAST}.jsonl.gz`) return new Response(fixture("sburb-nex-fast.jsonl.gz"));
    if (path === `/fights/sburb/${SLOW}.jsonl.gz`) return new Response(fixture("sburb-nex-slow.jsonl.gz"));
    if (path === "/hiscores/nex?limit=2") return json({ boss: "nex", rows: [{ rank: 1, channel: "sburb", name: "sburb", team: "", seconds: 58.8, time: "0:58.80", fight: FAST, at: 1795900000000, kills: 3 }] });
    if (path === "/array/fights") return json({ fights: [], bosses: [{ boss: "Nex", key: "nex", day: 3, week: 9 }], every: [{ boss: "Nex", key: "nex", n: 2, last: 1796000000000 }] });
    if (path === `/recap/sburb/${SLOW}` && init?.method === "POST") return json({ id: SLOW, recap: "a slow nex.", cached: false, model: "@cf/test", facts: JSON.parse(String(init.body)).facts });
    return json({ error: "no such thing" }, 404);
  }) as typeof fetch;
  return { fetcher, asked };
}

async function connect() {
  const r = relay();
  const server = createServer(r.fetcher, RELAY);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const res = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
    return { error: !!res.isError, text: res.content[0].text, value: res.isError ? null : JSON.parse(res.content[0].text) };
  };
  return { client, call, asked: r.asked };
}

describe("the Outside MCP server", () => {
  it("lists its tools, each read-only but the recap", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["boss_activity", "coach_encounter", "compare_encounters", "find_player", "hiscores", "kill_history", "list_encounters", "personal_bests", "practice_link", "recap_encounter", "recent_events"],
    );
    for (const t of tools) expect(t.annotations?.readOnlyHint).toBe(t.name !== "recap_encounter");
  });

  it("finds a page by any spelling of its name", async () => {
    const { call } = await connect();
    expect((await call("find_player", { name: "frog n toad" })).value).toEqual([{ player: "frog_ntoad", name: "Frog n Toad", transmitting: false, page: "https://outside.wiki/frog_ntoad" }]);
    expect((await call("list_encounters", { player: "SBURB" })).value.player).toBe("sburb");
    const none = await call("list_encounters", { player: "nobody" });
    expect(none.error).toBe(true);
    expect(none.text).toMatch(/no page on outside.wiki called "nobody"/);
  });

  it("gives encounters, personal bests and kill history from one list read", async () => {
    const { call, asked } = await connect();
    const list = (await call("list_encounters", { player: "sburb", boss: "nex" })).value;
    expect(list.encounters.map((e: { id: string }) => e.id)).toEqual([SLOW, FAST]);
    expect(list.encounters[1]).toMatchObject({ kill_time: "0:58.80", personal_best: "0:48.60", kill_count: 300, study: `https://debrief.outside.wiki/?f=sburb/${FAST}` });
    const pbs = (await call("personal_bests", { player: "sburb" })).value;
    expect(pbs).toEqual([expect.objectContaining({ boss: "Nex", best: "0:58.80", kills_timed: 3, recording: { id: FAST, study: `https://debrief.outside.wiki/?f=sburb/${FAST}` } })]);
    const hist = (await call("kill_history", { player: "sburb", boss: "Nex" })).value;
    expect(hist.map((h: { quickest_so_far: boolean }) => h.quickest_so_far)).toEqual([true, true, false]);
    // (the list read once, the pages once: kept for a minute)
    expect(asked.filter((a) => a.url.endsWith("/fights/sburb")).length).toBe(1);
    expect(asked.filter((a) => a.url.endsWith("/channels")).length).toBe(1);
  });

  it("coaches one encounter from its ticks", async () => {
    const { call } = await connect();
    const c = (await call("coach_encounter", { player: "sburb", id: SLOW })).value;
    expect(c.boss).toBe("Nex");
    expect(c.lost_ticks.total).toBe(9);
    expect(c.lost_ticks.longest[0]).toMatchObject({ tick: 68, ticks: 3, phase: "Umbra", weapon: "Twisted bow" });
    expect(c.damage_taken.ticks_without_protection).toBe(13);
    expect(c.practise).toEqual({ t: 65, why: "the longest stretch of lost ticks (3)", at: "0:39.00", link: `https://outside.wiki/sburb/fight/${SLOW}?t=65` });
  });

  it("compares a kill with the page's quickest of its boss, and says where the time went", async () => {
    const { call } = await connect();
    const c = (await call("compare_encounters", { player: "sburb", id: SLOW })).value;
    expect(c.against.id).toBe(FAST);
    expect(c.lined_up_by).toBe("phases");
    expect(c.most_time_lost).toEqual({ stretch: "blood", seconds: 27 });
    expect(c.study).toBe(`https://debrief.outside.wiki/?f=sburb/${SLOW}&vs=sburb/${FAST}`);
  });

  it("links the moment worth practising, or the tick asked for", async () => {
    const { call } = await connect();
    expect((await call("practice_link", { player: "sburb", id: SLOW })).value).toMatchObject({ tick: 65, replay: `https://outside.wiki/sburb/fight/${SLOW}?t=65` });
    expect((await call("practice_link", { player: "sburb", id: FAST, tick: 30 })).value).toMatchObject({ at: "0:18.00", study: `https://debrief.outside.wiki/?f=sburb/${FAST}&t=30` });
  });

  it("asks the relay for a recap with the coach's numbers only", async () => {
    const { call, asked } = await connect();
    const r = (await call("recap_encounter", { player: "sburb", id: SLOW })).value;
    expect(r.recap).toBe("a slow nex.");
    const sent = JSON.parse(asked.find((a) => a.url.includes("/recap/"))!.body!);
    expect(sent.facts).toMatchObject({ v: 1, lost_ticks: 9, protection_off_ticks: 13, phase_ticks: [21, 16, 29, 18, 54, 15, 20, 17, 50] });
    expect(JSON.stringify(sent)).not.toMatch(/Umbra|Twisted|Nex/);
  });

  it("reads the hiscores, a boss's by its key", async () => {
    const { call } = await connect();
    const h = (await call("hiscores", { boss: "Nex", limit: 2 })).value;
    expect(h).toEqual([{ rank: 1, player: "sburb", name: "sburb", team: null, time: "0:58.80", when: "2026-11-28 21:06 UTC", kills_timed: 3, study: `https://debrief.outside.wiki/?f=sburb/${FAST}` }]);
  });

  it("says the busiest bosses across Outside", async () => {
    const { call } = await connect();
    const a = (await call("boss_activity", {})).value;
    expect(a.busiest[0]).toEqual({ boss: "Nex", key: "nex", day: 3, week: 9 });
    expect(a.every[0]).toMatchObject({ boss: "Nex", up: 2 });
  });
});
