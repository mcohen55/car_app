import type { Vehicle } from '../db';

export interface Paint { name: string; hex: string }

/** Factory colors for the cars we know; everything else gets the common colors. */
const FACTORY: { match: (v: Pick<Vehicle, 'make' | 'model'>) => boolean; paints: Paint[] }[] = [
  {
    match: (v) => /ford/i.test(v.make) && /explorer/i.test(v.model),
    paints: [
      { name: 'Blue Jeans', hex: '#2b3b55' },
      { name: 'Shadow Black', hex: '#141517' },
      { name: 'Oxford White', hex: '#f1f1ee' },
      { name: 'White Platinum', hex: '#e6e4dc' },
      { name: 'White Gold', hex: '#d3c8b0' },
      { name: 'Ingot Silver', hex: '#b4b8bd' },
      { name: 'Magnetic', hex: '#55585c' },
      { name: 'Smoked Quartz', hex: '#5e5650' },
      { name: 'Canyon Ridge', hex: '#8a6a4f' },
      { name: 'Ruby Red', hex: '#7d1018' },
    ],
  },
  {
    match: (v) => /honda/i.test(v.make) && /cr-?v/i.test(v.model),
    paints: [
      { name: 'Royal Blue', hex: '#22386e' },
      { name: 'Glacier Blue', hex: '#8fa6bd' },
      { name: 'Crystal Black', hex: '#141517' },
      { name: 'Taffeta White', hex: '#f1f1ee' },
      { name: 'Alabaster Silver', hex: '#c3c6ca' },
      { name: 'Polished Metal', hex: '#6f7378' },
      { name: 'Urban Titanium', hex: '#7a7166' },
      { name: 'Opal Sage', hex: '#8d9585' },
      { name: 'Tango Red', hex: '#8f0f1a' },
    ],
  },
];

const COMMON: Paint[] = [
  { name: 'Blue', hex: '#2b3f66' },
  { name: 'Black', hex: '#141517' },
  { name: 'White', hex: '#f1f1ee' },
  { name: 'Silver', hex: '#b9bcc0' },
  { name: 'Gray', hex: '#5d6166' },
  { name: 'Red', hex: '#8f121c' },
  { name: 'Green', hex: '#2f4a3a' },
  { name: 'Brown', hex: '#6b5241' },
  { name: 'Beige', hex: '#cbbd9f' },
  { name: 'Light blue', hex: '#8fa9c4' },
];

export function paintsFor(v: Pick<Vehicle, 'make' | 'model'>): Paint[] {
  return FACTORY.find((f) => f.match(v))?.paints ?? COMMON;
}

export function paintFor(v: Pick<Vehicle, 'make' | 'model' | 'paint'>): Paint {
  const list = paintsFor(v);
  return list.find((p) => p.name === v.paint) ?? COMMON.find((p) => p.name === v.paint) ?? { name: v.paint ?? '', hex: '#8a9099' };
}

const COMPACT = /cr-?v|rav4|escape|rogue|cx-?5|forester|tucson|sportage|equinox|compass|outback|hr-?v|crosstrek|bronco sport|kona|seltos|cx-?30|venue|trax|encore/i;

export function bodyStyleFor(v: Pick<Vehicle, 'model'>): 'large-suv' | 'compact-suv' {
  return COMPACT.test(v.model) ? 'compact-suv' : 'large-suv';
}
