/**
 * The World view's art palette (world-view design D8): warm neutral
 * materials in one module. Room colours come from World and state colours
 * from the style guide's role tokens, used only for light and marks; none
 * of those are here.
 */
export const ISLES_PALETTE = {
  grass: 0xa3bf7f,
  grassEdge: 0x8fae6c,
  sand: 0xe8d7ae,
  rockDeep: 0x5f5a54,
  pad: 0xd9cfbd,
  civicPad: 0xe4c79f,
  massing: 0xf2eee6,
  civicMassing: 0xf0dcbf,
  /** Stale rooms, agents and islands: greyed toward this. */
  stale: 0x9a9c9f,
  wall: 0xf1e8d8,
  brick: 0xc98f72,
  trim: 0xe4dccd,
  floor: 0xc9a57d,
  /** A room's rug and roof without a chosen colour. */
  rug: 0xd8c8a8,
  roof: 0xb4664e,
  door: 0x6a4a34,
  desk: 0x9b7653,
  deskLeg: 0x6f5440,
  chair: 0x5d6b78,
  deck: 0xb89b77,
  counter: 0xe9dcc4,
  post: 0x7d6a55,
  bench: 0x8a6a4c,
  table: 0xd9c4a0,
  /** Bridges: deck, rails and piers. */
  bridgeDeck: 0xa58b6c,
  bridgeDown: 0x4a4744,
  bridgeRail: 0x7a6650,
  bridgePier: 0x6c645b,
  gatePost: 0xe8dfcf,
  gateBar: 0x6a5a48,
  /** Lane lamps: lit, dim and dark (D4). */
  lampLit: 0xffd27a,
  lampDim: 0x9a8350,
  lampDark: 0x2b2a28,
  /**
   * A ready runtime's lane lamp: the teal of its dot in the island's label
   * (isles.css `.isles-label-runtimes`), as the prototype's lane lights.
   */
  laneLit: 0x5fd3c4,
  /** Window glass with no light behind it. */
  glass: 0x46525c,
  skyZenith: 0x6ea6da,
  skyHorizon: 0xdde8ee,
  skyZenithNight: 0x0f1733,
  skyHorizonNight: 0x2c3762,
  hemisphereGround: 0x6b6250,
  sun: 0xfff1d8,
  moon: 0x9fb2e6,
  rain: 0xb8c6d2,
  snow: 0xffffff,
} as const;
