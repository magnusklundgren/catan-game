import type { Resource } from '../shared/board.ts';

export const C = {
  sand: '#ecd9b0', sandDark: '#d8bf8e', sandWet: '#cbb287',
  forest: '#5c9a62', pine: '#2f7050', pineLight: '#478a5c', birch: '#8dbb62', trunk: '#7a563f', bark: '#efe9dc',
  field: '#d3a247', barley: '#f0c65a', barleyLight: '#f8da83', soil: '#b98836',
  heath: '#9cbd72', heathLight: '#adc985', heather: '#b07fbd', heatherLight: '#caa0d2', wool: '#fbf7ee', face: '#3b3a45',
  clay: '#b5654a', clayRim: '#ca8063', pit: ['#8c3b2a', '#96432f', '#833526'], yard: '#dcae8c', kiln: '#f0dcc0', brick: ['#b8492c', '#c8573a', '#a83f27'],
  rock: '#8793a5', basalt: ['#66738a', '#73819a', '#8391a8', '#94a1b6'], moss: '#93b07a',
  cream: '#fdf6e8', ink: '#2c3444', hot: '#d5402f', wood: '#c9986a', woodDark: '#9c6f4a', white: '#ffffff',
  fog: ['#4f4c7d', '#a9a5cf'], glow: '#ffd873',
} as const;

export const RESOURCE_COLOUR: Record<Resource, string> = {
  timber: '#2f7a55', barley: '#dda02f', wool: '#7fa84a', clay: '#b84a2b', stone: '#4b5567',
};

/** Colours also differ by a mark on the roof, for anyone who can't tell two apart. */
export const PLAYER_COLOURS = [
  { id: 'red', hex: '#dc3b35', mark: 'circle' },
  { id: 'blue', hex: '#2b64d8', mark: 'plus' },
  { id: 'orange', hex: '#f58a1f', mark: 'triangle' },
  { id: 'violet', hex: '#8a41c4', mark: 'double' },
  { id: 'black', hex: '#313747', mark: 'bar' },
  { id: 'white', hex: '#f7f7f5', mark: 'ring' },
] as const;
export type PlayerColour = (typeof PLAYER_COLOURS)[number];
