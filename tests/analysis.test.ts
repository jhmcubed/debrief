import { gzipSync } from "node:zlib";
import { findAttacks } from "../src/analysis/attacks";
import { TICK_ATTACK, TICK_COOLDOWN, TICK_LOST, TICK_NO_TARGET, damage, lostTicks } from "../src/analysis/combat";
import { study } from "../src/analysis/study";
import { FightBuilder, ME, weaponAt, type Fight } from "../src/recording/fight";
import { parseBytes } from "../src/recording/parse";
import { fixture } from "./fixtures";

// ---- a recording written by hand: one player with a twisted bow, one Nex, 21 ticks

const BOW = 20997;
const MAUL = 21003;
const BLOWPIPE = 12926;
const DART = 807;
const NEX = { k: "npc", i: 7, id: 11278 };

interface Opts {
  /** ticks on which an anim line says the player began an animation */
  anims?: Record<number, number>;
  /** the player's pose per tick ([animation, frame]); default none */
  pose?: (t: number) => [number, number];
  spec?: (t: number) => number;
  weapon?: number;
  nexDiesAt?: number;
  meDiesAt?: number;
  ticks?: number;
  /** what the recording calls the fight */
  label?: string;
  /** more lines, as they are */
  extra?: object[];
}

function lines({ anims = {}, pose = () => [-1, -1], spec = () => 1000, weapon = BOW, nexDiesAt, meDiesAt, ticks = 21, label = "Nex", extra = [] }: Opts) {
  const out: object[] = [
    { t: 0, c: 0, e: "header", format: 6, label, player: "sburb", startedMs: 1764547200000 },
    ...extra,
    { t: 0, c: 0, e: "itemdef", id: BOW, name: "Twisted bow" },
    { t: 0, c: 0, e: "itemdef", id: MAUL, name: "Elder maul" },
    { t: 0, c: 0, e: "npcdef", def: { id: 11278, name: "Nex" } },
    { t: 0, c: 0, e: "items", which: "worn", items: [[-1, 0], [-1, 0], [-1, 0], [weapon, 1]] },
  ];
  for (let t = 0; t < ticks; t++) {
    const [a, af] = pose(t);
    const alive = nexDiesAt == null || t < nexDiesAt;
    out.push({
      t,
      c: t * 30,
      e: "tick",
      me: { who: { k: "me" }, x: 3000, y: 3000, a, af, hpNow: meDiesAt != null && t >= meDiesAt ? 0 : 99, hpMax: 99, prayNow: 70, prayMax: 99, run: 100, spec: spec(t), int: NEX, prayers: t >= 3 ? ["PROTECT_FROM_MAGIC"] : [] },
      ui: { style: 1 },
      npcs: [{ who: NEX, x: 3002, y: 3002, a: -1, af: 0, hp: [alive ? 20 : 0, 30] }],
    });
    if (anims[t] != null) out.push({ t, c: t * 30, e: "anim", who: { k: "me" }, a: anims[t] });
    out.push({ t, c: t * 30, e: "gfx", id: 1 });
  }
  out.push({ t: 4, c: 120, e: "hit", who: NEX, type: 16, amount: 30, mine: true, others: false });
  out.push({ t: 5, c: 150, e: "hit", who: { k: "me" }, type: 16, amount: 12, mine: true, others: false });
  // (a cyan max hit is a shield's, and a prayer drain isn't health: neither is damage)
  out.push({ t: 6, c: 180, e: "hit", who: NEX, type: 44, amount: 7610, mine: true, others: false });
  out.push({ t: 6, c: 180, e: "hit", who: { k: "me" }, type: 60, amount: 5, mine: false, others: false });
  if (nexDiesAt != null) out.push({ t: nexDiesAt, c: 0, e: "death", who: NEX });
  if (meDiesAt != null) out.push({ t: meDiesAt, c: 0, e: "death", who: { k: "me" } });
  return out.map((o) => JSON.stringify(o));
}

function build(o: Opts): Fight {
  const b = new FightBuilder();
  for (const l of lines(o)) b.feedText(l);
  return b.finish();
}

describe("reading a recording", () => {
  it("reads gzipped and plain recordings the same, across chunks, past a crash's half line", async () => {
    const text = lines({ anims: { 2: 426 } }).join("\n") + '\n{"t":21,"c":630,"e":"tick","me":{"hpN';
    const plain = await parseBytes(new TextEncoder().encode(text));
    const gz = await parseBytes(new Uint8Array(gzipSync(text)));
    expect(gz.ticks).toBe(plain.ticks);
    expect([...gz.me.hp]).toEqual([...plain.me.hp]);
    expect(plain.header).toMatchObject({ label: "Nex", player: "sburb" });
    expect(plain.foes.map((f) => f.name)).toEqual(["Nex"]);
    expect(plain.itemNames[BOW]).toBe("Twisted bow");
    expect(weaponAt(plain, 10)).toBe(BOW);
  });

  it("keeps the recording's length from lines it doesn't read", () => {
    const b = new FightBuilder();
    for (const l of lines({ ticks: 5 })) b.feedText(l);
    b.feedText('{"t":40,"c":1200,"e":"gfx","id":99}');
    expect(b.finish().ticks).toBe(41);
  });

  it("lets a tick the file lacks borrow the one before it, without starting its animation again", () => {
    const b = new FightBuilder();
    for (const l of lines({ ticks: 6, pose: () => [426, 3] })) if (!l.includes('"t":3,') || !l.includes('"tick"')) b.feedText(l);
    const f = b.finish();
    expect(f.me.hp[3]).toBe(99);
    expect(f.me.anim[3]).toBe(-1);
  });
});

describe("attacks", () => {
  it("names an attack from the weapon and its animation", () => {
    const f = build({ anims: { 2: 426, 10: 426 } });
    expect(findAttacks(f).map((a) => [a.t, a.name, a.cooldown, a.sure, a.spec])).toEqual([
      [2, "Twisted bow", 5, true, false],
      [10, "Twisted bow", 5, true, false],
    ]);
  });

  it("finds an attack from the pose when the anim line is missing", () => {
    const f = build({ pose: (t) => (t < 2 ? [-1, -1] : [426, t - 2]) });
    expect(findAttacks(f).map((a) => a.t)).toEqual([2]);
  });

  it("counts an animation's frames starting over as an attack once the weapon is ready, and sooner as it looping", () => {
    // a blowpipe and darts: their animations start over every 2 ticks (their speed) with no anim line
    const pipe = build({ weapon: BLOWPIPE, pose: (t) => (t < 2 ? [-1, -1] : [5061, (t - 2) % 2]) });
    expect(findAttacks(pipe).map((a) => a.t)).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
    const darts = build({ weapon: DART, pose: (t) => (t < 2 || t > 8 ? [-1, -1] : [7554, ((t - 2) % 2) * 6]) });
    expect(findAttacks(darts).map((a) => a.t)).toEqual([2, 4, 6, 8]);
    // the bow's animation (5 ticks) wrapping round 3 ticks in and ending: one shot, then the next on 10
    const bow = build({ anims: { 2: 426, 10: 426 }, pose: (t) => (t >= 2 && t < 7 ? [426, ((t - 2) % 3) * 8] : t >= 10 ? [426, 0] : [-1, -1]) });
    expect(findAttacks(bow).map((a) => a.t)).toEqual([2, 10]);
  });

  it("doesn't count an attack twice when its anim line and its pose agree", () => {
    const f = build({ anims: { 2: 426 }, pose: (t) => (t >= 3 && t < 6 ? [426, t - 3] : [-1, -1]) });
    expect(findAttacks(f).map((a) => a.t)).toEqual([2]);
  });

  it("calls a special a special when the bar drops", () => {
    const f = build({ weapon: MAUL, anims: { 4: 11124 }, spec: (t) => (t > 4 ? 500 : 1000) });
    const [a] = findAttacks(f);
    expect(a).toMatchObject({ t: 4, name: "Elder maul special", spec: true, sure: true });
  });

  it("marks an attack it can only guess at as unsure, and counts no tick lost on the guess", () => {
    // a bow's animation with no weapon known: Blert's own guess, an unknown bow of no known speed
    const f = build({ weapon: -1, anims: { 2: 426, 10: 426 } });
    const attacks = findAttacks(f);
    expect(attacks[0]).toMatchObject({ name: "Unknown bow", sure: false, cooldown: 0 });
    expect(lostTicks(f, attacks, []).lost).toBe(0);
  });
});

describe("lost ticks", () => {
  it("counts the ready ticks with no attack while the target lives, and not the ones after it dies", () => {
    // bow attacks on 2 and 10 (cooldown 5): ready on 7, so 7, 8, 9 are lost; Nex dies on 12, so 15..20 had nothing to hit
    const f = build({ anims: { 2: 426, 10: 426 }, nexDiesAt: 12 });
    const lost = lostTicks(f, findAttacks(f), []);
    expect(lost.lost).toBe(3);
    expect(lost.noTarget).toBe(6);
    expect([...lost.state.slice(0, 16)]).toEqual([
      0, 0, TICK_ATTACK, TICK_COOLDOWN, TICK_COOLDOWN, TICK_COOLDOWN, TICK_COOLDOWN, TICK_LOST, TICK_LOST, TICK_LOST, TICK_ATTACK,
      TICK_COOLDOWN, TICK_COOLDOWN, TICK_COOLDOWN, TICK_COOLDOWN, TICK_NO_TARGET,
    ]);
  });

  it("stops at a split's edge", () => {
    const f = build({ anims: { 2: 426, 10: 426 }, nexDiesAt: 12 });
    const split = { name: "room", from: 0, to: 8, time: null, sec: null, pb: null, best: false };
    expect(lostTicks(f, findAttacks(f), [split]).lost).toBe(1);
  });

  it("puts a lost tick down to the recorder's timing when the next attack came that much too soon", () => {
    // stamped late: 2, 8 (+6: tick 7 looks lost), 12 (+4: one too soon). The shot on 8 was really on 7.
    const late = build({ anims: { 2: 426, 8: 426, 12: 426 }, nexDiesAt: 14 });
    expect(lostTicks(late, findAttacks(late), []).lost).toBe(0);
    // stamped early: 2, 6 (+4: one too soon), 12 (+6: tick 11 looks lost). The shot on 6 was really on 7.
    const early = build({ anims: { 2: 426, 6: 426, 12: 426 }, nexDiesAt: 14 });
    expect(lostTicks(early, findAttacks(early), []).lost).toBe(0);
    // a real gap stays lost: 2, 10 (+8), 14 (+4) explains one of the three
    const gap = build({ anims: { 2: 426, 10: 426, 14: 426 }, nexDiesAt: 16 });
    expect(lostTicks(gap, findAttacks(gap), []).lost).toBe(2);
    // and an attack two or more ticks early is the game's doing (a punish with no delay): it explains nothing
    const punish = build({ anims: { 2: 426, 10: 426, 12: 426 }, nexDiesAt: 14 });
    expect(lostTicks(punish, findAttacks(punish), []).lost).toBe(3);
  });

  it("stops when the player dies", () => {
    const f = build({ anims: { 2: 426 }, meDiesAt: 9 });
    expect(f.deaths.some((d) => d.who === ME)).toBe(true);
    expect(lostTicks(f, findAttacks(f), []).lost).toBe(2);
  });
});

describe("damage", () => {
  it("counts the hits that take hitpoints as damage, and a shield's on their own", () => {
    const d = damage(build({}));
    expect(d).toMatchObject({ dealtTotal: 30, hits: 1, maxHit: 30, takenTotal: 12, barTotal: 7610 });
    expect(d.mineHitsOnFoe.get(7)).toBe(2);
  });

  it("finds the main foe by the kill line's name when the recording calls the fight something else", () => {
    const f = build({
      label: "Somewhere Else",
      extra: [
        { t: 15, c: 450, e: "chat", type: "GAMEMESSAGE", text: "Your Nex kill count is: 3." },
        { t: 15, c: 450, e: "chat", type: "GAMEMESSAGE", text: "Fight duration: 0:09.00. Personal best: 0:08.40" },
      ],
    });
    const s = study(f);
    expect(s.name).toBe("Nex");
    expect(s.main?.name).toBe("Nex");
    expect(s.log.some((r) => r.kind === "dealt" && r.text === "7610 on Nex's shield")).toBe(true);
  });
});

// ---- sburb's own fights, as the relay served them

describe("sburb's fights", () => {
  it("a quick Nex: 0:58.80, twelve twisted bow shots", async () => {
    const s = study(await fixture("nexFast"));
    expect(s.kill).toMatchObject({ boss: "Nex", time: "0:58.80", pb: "0:48.60", best: false, t: 97 });
    expect(s.main).toMatchObject({ name: "Nex", diedAt: 88 });
    expect(s.counts).toEqual([{ name: "Twisted bow", n: 12, sure: true }]);
    expect(s.attacks.every((a) => a.cooldown === 5)).toBe(true);
    expect(s.lost).toMatchObject({ lost: 7, noTarget: 35 });
    expect(s.damage).toMatchObject({ dealtTotal: 47, hits: 12, maxHit: 30, takenTotal: 40 });
    expect(s.foes.map((x) => x.name)).toEqual(["Nex", "Umbra", "Fumus", "Cruor", "Glacies"]);
  });

  it("a slow Nex: 2:23.40, 39 shots", async () => {
    const s = study(await fixture("nexSlow"));
    expect(s.kill).toMatchObject({ time: "2:23.40", t: 240 });
    expect(s.counts).toEqual([{ name: "Twisted bow", n: 39, sure: true }]);
    expect(s.lost.lost).toBe(9);
  });

  it("Mad Angel: a maul special, then the axe without a tick lost", async () => {
    const s = study(await fixture("madAngel"));
    expect(s.kill).toMatchObject({ boss: "Mad Angel", time: "1:19.20", pb: "0:52.20" });
    expect(s.counts).toEqual([
      { name: "Soulreaper axe", n: 24, sure: true },
      { name: "Elder maul special", n: 1, sure: true },
    ]);
    expect(s.attacks[0]).toMatchObject({ t: 4, name: "Elder maul special", spec: true });
    expect(s.lost.lost).toBe(0);
    expect(s.log.some((r) => r.kind === "gear" && r.text === "wielded Soulreaper axe")).toBe(true);
  });

  it("Duke Sucellus: 1:52.80, the attacks starting once the boss wakes", async () => {
    const s = study(await fixture("duke"));
    expect(s.kill).toMatchObject({ boss: "Duke Sucellus", time: "1:52.80", pb: "0:33.60", t: 465 });
    expect(s.counts.map((c) => [c.name, c.n])).toEqual([
      ["Soulreaper axe", 27],
      ["Elder maul special", 2],
    ]);
    expect(s.attacks[0].t).toBe(278);
  });

  it.each(["nexFast", "nexSlow", "madAngel", "duke"] as const)("%s: holds together", async (name) => {
    const s = study(await fixture(name));
    const f = s.fight;
    // every column is the fight's length
    for (const col of Object.values(f.me)) expect(col.length).toBe(f.ticks);
    // no attack comes before the last one's weapon is ready again
    for (let i = 1; i < s.attacks.length; i++) expect(s.attacks[i].t - s.attacks[i - 1].t).toBeGreaterThanOrEqual(s.attacks[i - 1].cooldown);
    // the lanes and the numbers agree
    expect(s.lost.state.filter((x) => x === TICK_LOST).length).toBe(s.lost.lost);
    expect(s.lost.state.filter((x) => x === TICK_ATTACK).length).toBe(s.attacks.length);
    expect(s.damage.dealt.reduce((a, b) => a + b, 0)).toBe(s.damage.dealtTotal);
    // the log is in tick order, with a line per attack and nobody's public chat
    for (let i = 1; i < s.log.length; i++) expect(s.log[i].t).toBeGreaterThanOrEqual(s.log[i - 1].t);
    expect(s.log.filter((r) => r.kind === "attack").length).toBe(s.attacks.length);
    const said = new Set(f.chats.filter((c) => c.type === "PUBLICCHAT").map((c) => c.text));
    expect(s.log.some((r) => r.kind === "chat" && said.has(r.text))).toBe(false);
  });
});
