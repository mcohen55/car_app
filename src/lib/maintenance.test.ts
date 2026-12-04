import { describe, expect, it } from 'vitest';
import { addMonths, computeDue, fuelEconomy, sortByUrgency } from './maintenance';
import { parseMinderCode, templateFor } from '../data/schedules';
import { pageLabel, rankPages } from './manual';

const oil = { id: 'oil', name: 'Oil', category: 'Engine' as const, intervalMiles: 10000, intervalMonths: 12 };

describe('computeDue', () => {
  it('is unknown with no history', () => {
    expect(computeDue(oil, [], { odometer: 50000 }, '2026-12-04').state).toBe('unknown');
  });
  it('is ok well inside the interval', () => {
    const d = computeDue(oil, [{ itemIds: ['oil'], date: '2026-10-01', odometer: 48000 }], { odometer: 50000 }, '2026-12-04');
    expect(d.state).toBe('ok');
    expect(d.dueAtMiles).toBe(58000);
    expect(d.milesLeft).toBe(8000);
    expect(d.dueOn).toBe('2027-10-01');
  });
  it('is due soon within 1,000 miles', () => {
    const d = computeDue(oil, [{ itemIds: ['oil'], date: '2026-10-01', odometer: 40500 }], { odometer: 50000 }, '2026-12-04');
    expect(d.state).toBe('soon');
  });
  it('is overdue by miles', () => {
    expect(computeDue(oil, [{ itemIds: ['oil'], date: '2026-10-01', odometer: 39000 }], { odometer: 50000 }, '2026-12-04').state).toBe('overdue');
  });
  it('is overdue by date even with low miles', () => {
    expect(computeDue(oil, [{ itemIds: ['oil'], date: '2025-11-01', odometer: 49000 }], { odometer: 50000 }, '2026-12-04').state).toBe('overdue');
  });
  it('uses the most recent record', () => {
    const recs = [
      { itemIds: ['oil'], date: '2025-01-01', odometer: 30000 },
      { itemIds: ['oil', 'rotate'], date: '2026-09-01', odometer: 47000 },
    ];
    expect(computeDue(oil, recs, { odometer: 50000 }, '2026-12-04').dueAtMiles).toBe(57000);
  });
  it('handles first-at milestones without history', () => {
    const coolant = { id: 'coolant', name: 'Coolant', category: 'Fluids' as const, firstAtMiles: 100000, intervalMiles: 50000 };
    const d = computeDue(coolant, [], { odometer: 99500 }, '2026-12-04');
    expect(d.state).toBe('soon');
    expect(d.dueAtMiles).toBe(100000);
  });
  it('sorts overdue first', () => {
    const list = sortByUrgency([
      computeDue(oil, [{ itemIds: ['oil'], date: '2026-10-01', odometer: 48000 }], { odometer: 50000 }, '2026-12-04'),
      computeDue(oil, [{ itemIds: ['oil'], date: '2026-10-01', odometer: 30000 }], { odometer: 50000 }, '2026-12-04'),
    ]);
    expect(list[0].state).toBe('overdue');
  });
});

describe('dates', () => {
  it('clamps month ends', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-03-15', 12)).toBe('2027-03-15');
  });
});

describe('templates', () => {
  it('picks the Explorer and CR-V schedules', () => {
    expect(templateFor({ make: 'Ford', model: 'Explorer', year: 2017 }).id).toBe('ford-explorer-2016-2019');
    expect(templateFor({ make: 'Honda', model: 'CR-V', year: 2011 }).id).toBe('honda-crv-2007-2011');
    expect(templateFor({ make: 'Toyota', model: 'Land Cruiser', year: 1997 }).id).toBe('generic');
  });
  it('parses Maintenance Minder codes', () => {
    expect(parseMinderCode('b12')).toEqual(['B', '1', '2']);
    expect(parseMinderCode('A 1 6')).toEqual(['A', '1', '6']);
  });
});

describe('fuel economy', () => {
  it('computes MPG between full fill-ups, including partials', () => {
    const r = fuelEconomy([
      { odometer: 1000, gallons: 10, full: true },
      { odometer: 1150, gallons: 5, full: false },
      { odometer: 1400, gallons: 11, full: true },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].mpg).toBeCloseTo(25, 5);
  });
});

describe('manual search', () => {
  const pages = [
    { page: 1, text: 'Contents. Brakes. Engine.' },
    { page: 2, text: 'Front brake caliper. Caliper mounting bolt torque: 108 N·m (80 ft·lbf).' },
    { page: 3, text: 'Rear brake caliper removal.' },
  ];
  it('ranks the page with all terms and a spec first', () => {
    const hits = rankPages(pages, 'front caliper bolt torque');
    expect(hits[0].page).toBe(2);
    expect(hits[0].snippet).toMatch(/caliper/i);
  });
  it('returns nothing for stop words only', () => {
    expect(rankPages(pages, 'how to the')).toEqual([]);
  });
});

describe('service manual page labels and headings', () => {
  const pages = [
    { page: 10, text: 'Brakes\nContents\nFront Brake Pad Inspection and Replacement ........ 19-12\nFront Brake Caliper ........ 19-16\nRear Brake ........ 19-20\nParking ........ 19-30\nHose ........ 19-34\n\n19-1\n' },
    { page: 25, text: 'Conventional Brake Components\nFront Brake Caliper Replacement\n1. Remove the caliper bolts. Torque 108 N-m.\n\n19-16\n' },
    { page: 40, text: 'Suspension\nKnuckle Replacement\nRemove the brake caliper and hang it.\n\n18-20\n' },
  ];
  it('reads printed page numbers', () => {
    expect(pageLabel(pages[1].text)).toBe('19-16');
  });
  it('jumps to a printed page number', () => {
    expect(rankPages(pages, 'page 19-16')[0].page).toBe(25);
    expect(rankPages(pages, '18-20')[0].page).toBe(40);
  });
  it('ranks the procedure page above the contents page', () => {
    const hits = rankPages(pages, 'front brake caliper replacement');
    expect(hits[0].page).toBe(25);
    expect(hits[0].title).toMatch(/Caliper Replacement/);
  });
});
