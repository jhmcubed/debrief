/**
 * The fights the front page opens on: sburb's own (outside.wiki/sburb). The Fractured Archive is kept on their page and
 * Mad Angel is that boss's best, so outside.wiki goes on showing both, in 3D too. The Nex kills aren't kept: they leave
 * the page after 30 days. Copies of the smaller ones ship with the site (public/demo) and are read from there when the
 * relay doesn't have them for everyone.
 */
export interface Demo {
  channel: string;
  id: string;
  title: string;
  note: string;
  /** the boss, as its kill line names it, and the kill's time (for the compare picker, without reading the fight) */
  boss: string;
  time: string;
  /** a copy of the recording at public/demo/<channel>-<id>.jsonl.gz */
  bundled: boolean;
}

export const DEMOS: Demo[] = [
  {
    channel: "sburb",
    id: "m1jV6hHBoE1b-RtMsZt66g",
    title: "Nex, a quick kill",
    note: "0:58.80 with a twisted bow, in a big team",
    boss: "Nex",
    time: "0:58.80",
    bundled: true,
  },
  {
    channel: "sburb",
    id: "uBiIMn2U-balKiow4qAnmw",
    title: "Nex, a slow kill",
    note: "2:23.40: where did the time go?",
    boss: "Nex",
    time: "2:23.40",
    bundled: true,
  },
  {
    channel: "sburb",
    id: "UV0R_qgP1joM_F9P72cpAw",
    title: "The Fractured Archive",
    note: "a three-player raid, every boss a split, 28:28.80",
    boss: "The Fractured Archive",
    time: "28:28.80",
    bundled: false,
  },
  {
    channel: "sburb",
    id: "uHlUXPpYLOT_ekdjGyGP2A",
    title: "Mad Angel",
    note: "1:19.20, soulreaper axe and an elder maul",
    boss: "Mad Angel",
    time: "1:19.20",
    bundled: true,
  },
];

/** Two of them held against each other: the front page's compare. */
export const COMPARES: { channel: string; a: string; b: string; title: string; note: string }[] = [
  {
    channel: "sburb",
    a: "uBiIMn2U-balKiow4qAnmw",
    b: "m1jV6hHBoE1b-RtMsZt66g",
    title: "Nex, the slow kill against the quick one",
    note: "lined up phase by phase: where 1:24.60 went",
  },
];

export const bundledUrl = (d: { channel: string; id: string }) => `demo/${d.channel}-${d.id}.jsonl.gz`;

export const demoOf = (channel: string, id: string) => DEMOS.find((d) => d.channel === channel && d.id === id) ?? null;
