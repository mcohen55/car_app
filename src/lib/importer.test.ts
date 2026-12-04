import { describe, expect, it } from 'vitest';
import { historyToCsv, matchItems, parseCsv, rowsFromCsv } from './importer';
import { TEMPLATES } from '../data/schedules';

const ford = TEMPLATES.find((t) => t.id === 'ford-explorer-2016-2019')!.items;
const honda = TEMPLATES.find((t) => t.id === 'honda-crv-2007-2011')!.items;

describe('CSV parsing', () => {
  it('handles quotes, commas and newlines', () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n1,2,3\n')).toEqual([['a', 'b, c', 'd "e"'], ['1', '2', '3']]);
  });
});

describe('matching receipt lines to schedule items', () => {
  it('matches common dealer wording on the Explorer', () => {
    const { ids, unmatched } = matchItems(
      ['Oil & filter change - synthetic blend', 'Tire rotation', 'Multi-point inspection', 'Replace wiper blades'],
      ford,
    );
    expect(ids.sort()).toEqual(['mpi', 'oil', 'rotate']);
    expect(unmatched).toEqual(['Replace wiper blades']);
  });
  it('tells cabin and engine air filters apart', () => {
    expect(matchItems(['Cabin air filter'], ford).ids).toEqual(['cabin']);
    expect(matchItems(['Engine air filter'], ford).ids).toEqual(['air']);
  });
  it('separates belt inspection from replacement', () => {
    expect(matchItems(['Replace serpentine belt'], ford).ids).toEqual(['belt']);
    expect(matchItems(['Inspect drive belt'], ford).ids).toEqual(['beltinspect']);
  });
  it('maps oil + filter to the Honda B item, which also counts as the oil change', () => {
    expect(matchItems(['Oil and oil filter change'], honda).ids.sort()).toEqual(['oil', 'oilfilter']);
    expect(matchItems(['Oil and filter changed'], honda).ids.sort()).toEqual(['oil', 'oilfilter']);
    expect(matchItems(['Oil and filter changed'], ford).ids).toEqual(['oil']);
  });
  it('does not count an oil pan drain plug as an oil change', () => {
    expect(matchItems(['Oil pan drain plug replaced'], honda).ids).toEqual([]);
    expect(matchItems(['Oil pan drain plug replaced'], ford).ids).toEqual([]);
  });
});

describe('importing a history file', () => {
  const csv = [
    'Date,Mileage,Work Performed,Total,Dealer,Notes',
    '3/14/2024,"61,250",Oil change; Tire rotation; Cabin air filter,$89.95,Ford of Town,',
    '2023-09-02,52100,Transmission fluid service,240,Quick Lube,Customer declined brakes',
    ',55000,Oil change,,,',
  ].join('\n');
  it('reads rows with aliased headers and US dates', () => {
    const rows = rowsFromCsv(csv, ford);
    expect(rows[0]).toMatchObject({ date: '2024-03-14', odometer: 61250, cost: 89.95, shop: 'Ford of Town' });
    expect(rows[0].itemIds.sort()).toEqual(['cabin', 'oil', 'rotate']);
    expect(rows[1].itemIds).toEqual(['atf']);
    expect(rows[1].notes).toBe('Customer declined brakes');
    expect(rows[2].problems).toContain('missing or unreadable date');
  });
  it('round-trips through export', () => {
    const out = historyToCsv([{ date: '2024-03-14', odometer: 61250, itemIds: ['oil', 'rotate'], cost: 89.95, shop: 'Ford, Inc' }], ford);
    const back = rowsFromCsv(out, ford);
    expect(back[0]).toMatchObject({ date: '2024-03-14', odometer: 61250, shop: 'Ford, Inc' });
    expect(back[0].itemIds.sort()).toEqual(['oil', 'rotate']);
  });
});
