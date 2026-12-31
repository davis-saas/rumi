// What the five cards of the guide show. What they say is in client/text/, under `guide`. client/guide.js draws them, and
// test/guide.test.js checks every set here.
//
// A picture is 320 wide and 250 high, whatever the size of the screen. In it lie
//   sets:  { tiles, at: [x, y], mine, from, gap }   on the table. `mine` just came from the rack and has the gold line of the
//          game. `from` says for each tile how far away its way begins, or null when it doesn't move.
//   edge                   how far down the rack begins. Without it the picture shows only the table.
//   rack:  { tiles, at }   tiles that stay on the rack
//   slots: [x, y]          an empty place, where a tile was
// With `halves` it is two pictures side by side. While one of them moves, the other lies in the shade.

/** The tiles of 'r7 b7 J', one by one. */
export const row = (tiles) => tiles.split(' ').filter(Boolean);

export const CARDS = [
  {
    name: 'goal',
    tile: 52,
    sets: [{ tiles: 'o1 o2 o3', mine: 'o1 o2 o3', at: [26, 16], from: [[0, 158], [0, 158], [0, 158]] }],
    edge: 162,
    slots: [[26, 174], [81, 174], [136, 174]],
  },
  {
    name: 'sets',
    tile: 54,
    sets: [
      { tiles: 'r7 b7 k7', at: [75, 14], from: [null, null, [70, 0]] },
      { tiles: 'b4 b5 b6', at: [75, 134], from: [null, null, [70, 0]] },
    ],
  },
  {
    name: 'turn',
    halves: true,
    tile: 40,
    sets: [{ tiles: 'k10 k11 k12', mine: 'k10 k11 k12', at: [10, 14], from: [null, null, [0, 106]] }],
    edge: 110,
    rack: [{ tiles: 'r2 b5', at: [184, 120] }],
    slots: [[10, 120], [53, 120], [96, 120]],
  },
  {
    name: 'first',
    tile: 48,
    sets: [{ tiles: 'r10 b10 k10', mine: 'r10 b10 k10', gap: 22, at: [14, 30], from: [[0, 146], [0, 146], [0, 146]] }],
    edge: 162,
    rack: [{ tiles: 'o4 b2', at: [212, 176] }],
    slots: [[14, 176], [84, 176], [154, 176]],
  },
  {
    name: 'table',
    tile: 44,
    sets: [
      { tiles: 'b4 J b6', mine: 'b4', at: [20, 14], from: [[0, 171], null, null] },
      { tiles: 'b7 r7 k7', mine: 'r7 k7', at: [161, 100], from: [[0, -86], [0, 85], [0, 85]] },
    ],
    edge: 175,
    slots: [[161, 14], [20, 185], [208, 185], [255, 185]],
  },
];
