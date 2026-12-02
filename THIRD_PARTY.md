# Third-party material

## Blert's attack definitions

`src/data/blert-attacks.json` is `attack_definitions.json` from [blert-io/protos](https://github.com/blert-io/protos)
(commit 4f4a2e5, read 12/02/2026), trimmed to the fields Debrief reads (name, weapon ids, animation ids, cooldown,
category, special attack cost, continuous animation). Blert is the PvM tracker at [blert.io](https://blert.io).

```
MIT License

Copyright (c) 2024 blert-io

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## The game's fonts and icons

The fonts in `public/fonts` and the icons in `public/icons` are outside.wiki's. Created using intellectual property
belonging to Jagex Limited under the terms of Jagex's Fan Content Policy. This content is not endorsed by or affiliated
with Jagex.

## outside.wiki's times.js

`src/analysis/times.ts` is a port of outside.wiki's `times.js` (by the same author), whose patterns follow RuneLite's
ChatCommandsPlugin (BSD 2-Clause, github.com/runelite/runelite).
