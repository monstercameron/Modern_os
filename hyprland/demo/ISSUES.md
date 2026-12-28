# Shell bugs seen while using the demo

For whoever owns `shell/`. Checked against `shell/` as of READY FOR DEMO, 2026-12-28 11:09.

1. A floating window keeps its pixel position when the screen shrinks, so it can
   end up partly off screen (resize the VM window from 2304x1440 to 1400x900).
2. Start screen: the tiles' entrance takes several seconds in software at
   2880x1800 (still overlapping at 1.5 s, settled by about 5 s).
