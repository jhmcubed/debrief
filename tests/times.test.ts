import { clean, clock, fromChats, mainKill, seconds } from "../src/analysis/times";

const game = (t: number, text: string, type = "GAMEMESSAGE") => ({ t, type, text });

describe("kill times, read from the game's own lines", () => {
  it("reads a kill and its personal best (sburb's quick Nex)", () => {
    const { kills, splits } = fromChats(
      [game(97, "Your Nex kill count is: 156."), game(97, "Fight duration: 0:58.80. Personal best: 0:48.60")],
      103,
    );
    expect(splits).toEqual([]);
    expect(kills).toEqual([{ boss: "Nex", time: "0:58.80", sec: 58.8, pb: "0:48.60", best: false, t: 97, team: null }]);
  });

  it("names the boss when the time comes before the kill count (RuneLite's out-of-order personal best)", () => {
    const { kills } = fromChats([game(40, "Fight duration: 0:33.60 (new personal best)"), game(41, "Your Duke Sucellus kill count is: 1,824.")], 50);
    expect(kills[0]).toMatchObject({ boss: "Duke Sucellus", time: "0:33.60", pb: "0:33.60", best: true });
  });

  it("calls a time equal to the best it names a best", () => {
    const { kills } = fromChats([game(9, "Your Mad Angel kill count is: 332."), game(9, "Fight duration: 0:52.20. Personal best: 0:52.20")], 20);
    expect(kills[0].best).toBe(true);
  });

  it("reads a raid's line, with its team size", () => {
    const { kills } = fromChats(
      [game(3000, "Congratulations - your raid is complete! Team size: 3 players Duration: 28:12.00 Personal best: 24:01.20")],
      3100,
    );
    expect(kills[0]).toMatchObject({ time: "28:12.00", pb: "24:01.20", team: "3 players", best: false });
  });

  it("takes the game's colour tags out, and leaves other people's chat alone", () => {
    const { kills } = fromChats(
      [
        game(5, "Your <col=ff0000>Nex</col> kill count is: <col=ff0000>12</col>."),
        game(5, "Fight duration: <col=ff0000>1:21.00</col>. Personal best: 0:48.60"),
        game(6, "Fight duration: 0:01.20 (new personal best)", "PUBLICCHAT"),
      ],
      10,
    );
    expect(kills).toHaveLength(1);
    expect(kills[0]).toMatchObject({ boss: "Nex", time: "1:21.00" });
  });
});

describe("splits", () => {
  // sburb's Fractured Archive, as the game wrote it (two attempts: the first ends at Ocellus)
  const archive = [
    game(206, "Challenge complete: Archive Guardian. Duration: 2:23.40. Total: 2:23.40. Personal best: 2:22.20"),
    game(234, "Challenge started: Ezekiel."),
    game(609, "Challenge started: Archive Guardian."),
    game(882, "Challenge complete: Archive Guardian. Duration: 2:43.80. Total: 2:43.80. Personal best: 2:22.20"),
    game(900, "Challenge started: Ezekiel."),
    game(1215, "Challenge complete: Ezekiel. Duration: 3:09.00. Total: 6:03.60. Personal best: 3:04.20"),
    game(1277, "Challenge started: Moia."),
    game(1586, "Challenge complete: Moia. Duration: 3:05.40. Total: 9:46.20 (new personal best)"),
    game(2614, "Challenge started: Ocellus."),
    game(6354, "Challenge started: Ocellus."),
    game(7678, "Challenge complete: Ocellus. Duration: 13:14.40. Total: 28:28.80. Personal best: 10:14.40"),
    game(7678, "The Fractured Archive: Total completion time: 28:28.80. Personal best: 24:45.00"),
    game(7678, "Your completed Fractured Archive count is: 36."),
  ];

  it("reads each boss of the Fractured Archive as a split, and the whole run as the kill", () => {
    const { kills, splits } = fromChats(archive, 7881);
    expect(splits.map((s) => [s.name, s.from, s.to, s.time])).toEqual([
      // (no start line: as long before its end as its own duration, 239 ticks, which would be before the recording)
      ["Archive Guardian", 0, 206, "2:23.40"],
      ["Archive Guardian", 609, 882, "2:43.80"],
      ["Ezekiel", 900, 1215, "3:09.00"],
      ["Moia", 1277, 1586, "3:05.40"],
      // (started twice: the second start is the one that finished)
      ["Ocellus", 6354, 7678, "13:14.40"],
    ]);
    expect(splits.find((s) => s.name === "Moia")!.best).toBe(true);
    expect(kills).toHaveLength(1);
    expect(mainKill({ kills, splits })).toMatchObject({ boss: "Fractured Archive", time: "28:28.80", pb: "24:45.00", t: 7678 });
  });

  it("runs a wave to the next one's start, and the last to the recording's end", () => {
    const { splits } = fromChats([game(10, "Wave: 1"), game(50, "Wave: 2"), game(90, "Wave: 3")], 120);
    expect(splits.map((s) => [s.name, s.from, s.to])).toEqual([
      ["wave 1", 10, 50],
      ["wave 2", 50, 90],
      ["wave 3", 90, 120],
    ]);
  });

  it("gives a timed wave its own duration", () => {
    const { splits } = fromChats([game(10, "Wave: 1"), game(60, "Wave: 1 duration: 0:30.00. Personal best: 0:25.80")], 100);
    expect(splits).toEqual([{ name: "wave 1", from: 10, to: 60, time: "0:30.00", sec: 30, pb: "0:25.80", best: false }]);
  });
});

describe("times as the game writes them", () => {
  it("reads h:mm:ss", () => {
    expect(seconds("0:58.80")).toBeCloseTo(58.8);
    expect(seconds("1:02:03.4")).toBeCloseTo(3723.4);
  });
  it("writes ticks as the game does", () => {
    expect(clock(98)).toBe("0:58.80");
    expect(clock(239)).toBe("2:23.40");
    expect(clock(6001)).toBe("1:00:00.60");
  });
  it("cleans a line", () => {
    expect(clean("<col=ff0000>Oh</col>  dear<br>me")).toBe("Oh dear me");
    expect(clean(null)).toBe("");
  });
});
