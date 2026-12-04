// Factory maintenance schedule templates. Each item is editable in the app; the notes say where
// the interval comes from so the owner can verify it against their own owner's manual.

export interface ScheduleItem {
  id: string;
  name: string;
  category: 'Engine' | 'Fluids' | 'Filters' | 'Tires & brakes' | 'Inspection' | 'Ignition';
  intervalMiles?: number;
  intervalMonths?: number;
  /** First service happens at this mileage, then every intervalMiles after. */
  firstAtMiles?: number;
  firstAtMonths?: number;
  notes?: string;
  /** Honda Maintenance Minder code this item belongs to (A, B, 1-6). */
  minderCode?: string;
  manualSearch?: string[];
}

export interface ScheduleTemplate {
  id: string;
  label: string;
  match: (v: { make: string; model: string; year: number }) => boolean;
  source: string;
  intro?: string;
  items: ScheduleItem[];
}

const FORD_EXPLORER_2016_2019: ScheduleTemplate = {
  id: 'ford-explorer-2016-2019',
  label: 'Ford Explorer 2016–2019 (normal schedule)',
  match: (v) => /ford/i.test(v.make) && /explorer/i.test(v.model) && v.year >= 2016 && v.year <= 2019,
  source: '2017 Ford Explorer Owner’s Manual, Scheduled Maintenance (normal schedule)',
  intro:
    'Your Explorer has an Intelligent Oil-Life Monitor. Change oil when the dash says so, but never go past 10,000 miles or 1 year.',
  items: [
    { id: 'oil', name: 'Engine oil & filter', category: 'Engine', intervalMiles: 10000, intervalMonths: 12, notes: 'Or sooner when the oil-life monitor reaches 0%.', manualSearch: ['engine oil', 'oil filter'] },
    { id: 'rotate', name: 'Rotate tires & check tread', category: 'Tires & brakes', intervalMiles: 10000, intervalMonths: 12, notes: 'Done at every oil change.', manualSearch: ['tire rotation'] },
    { id: 'mpi', name: 'Multi-point inspection (brakes, suspension, steering, exhaust, belts, fluids)', category: 'Inspection', intervalMiles: 10000, intervalMonths: 12, notes: 'Done at every oil change.' },
    { id: 'cabin', name: 'Cabin air filter', category: 'Filters', intervalMiles: 20000, manualSearch: ['cabin air filter'] },
    { id: 'air', name: 'Engine air filter', category: 'Filters', intervalMiles: 30000, manualSearch: ['air filter', 'air cleaner'] },
    { id: 'brakefluid', name: 'Brake fluid', category: 'Fluids', intervalMonths: 36, manualSearch: ['brake fluid'] },
    { id: 'plugs', name: 'Spark plugs', category: 'Ignition', intervalMiles: 100000, notes: '3.5L EcoBoost. Some later schedules list 60,000 miles for EcoBoost engines; check yours.', manualSearch: ['spark plug'] },
    { id: 'coolant', name: 'Engine coolant', category: 'Fluids', firstAtMiles: 100000, firstAtMonths: 120, intervalMiles: 50000, intervalMonths: 60, notes: 'First at 100,000 miles or 10 years, then every 50,000 miles or 5 years.', manualSearch: ['coolant', 'engine coolant'] },
    { id: 'atf', name: 'Automatic transmission fluid', category: 'Fluids', intervalMiles: 150000, manualSearch: ['transmission fluid'] },
    { id: 'ptu', name: 'Power transfer unit fluid (AWD)', category: 'Fluids', intervalMiles: 150000, manualSearch: ['power transfer unit'] },
    { id: 'rdu', name: 'Rear drive unit fluid (AWD)', category: 'Fluids', intervalMiles: 150000, manualSearch: ['rear drive unit', 'rear axle'] },
    { id: 'belt', name: 'Accessory drive belt', category: 'Engine', intervalMiles: 150000, notes: 'Replace if not done in the last 100,000 miles.', manualSearch: ['drive belt'] },
  ],
};

const HONDA_CRV_2007_2011: ScheduleTemplate = {
  id: 'honda-crv-2007-2011',
  label: 'Honda CR-V 2007–2011 (Maintenance Minder)',
  match: (v) => /honda/i.test(v.make) && /cr-?v/i.test(v.model) && v.year >= 2007 && v.year <= 2011,
  source: '2011 Honda CR-V Owner’s Manual, Maintenance Minder',
  intro:
    'Your CR-V uses the Maintenance Minder. When the dash shows a code like “B12”, log a service and type that code to tick off every item at once. Mileages below are typical estimates for normal driving.',
  items: [
    { id: 'oil', name: 'Engine oil', category: 'Engine', minderCode: 'A', intervalMiles: 7500, intervalMonths: 12, notes: 'Minder A. Follow the oil-life %, typically 5,000–7,500 miles.', manualSearch: ['engine oil'] },
    { id: 'oilfilter', name: 'Oil filter + full inspection', category: 'Inspection', minderCode: 'B', intervalMiles: 15000, intervalMonths: 12, notes: 'Minder B: oil and filter, inspect brakes, parking brake, steering, suspension, boots, brake lines, fluids, exhaust and fuel lines.', manualSearch: ['oil filter', 'brake pads'] },
    { id: 'rotate', name: 'Rotate tires', category: 'Tires & brakes', minderCode: '1', intervalMiles: 7500, manualSearch: ['tire rotation'] },
    { id: 'air', name: 'Engine air filter', category: 'Filters', minderCode: '2', intervalMiles: 30000, manualSearch: ['air cleaner element'] },
    { id: 'cabin', name: 'Dust & pollen (cabin) filter', category: 'Filters', minderCode: '2', intervalMiles: 15000, manualSearch: ['dust and pollen filter'] },
    { id: 'belt', name: 'Inspect drive belt', category: 'Inspection', minderCode: '2', intervalMiles: 30000, manualSearch: ['drive belt'] },
    { id: 'atf', name: 'Automatic transmission fluid', category: 'Fluids', minderCode: '3', intervalMiles: 30000, notes: 'Use Honda ATF DW-1.', manualSearch: ['automatic transmission fluid'] },
    { id: 'plugs', name: 'Spark plugs', category: 'Ignition', minderCode: '4', intervalMiles: 105000, manualSearch: ['spark plug'] },
    { id: 'valves', name: 'Inspect valve clearance', category: 'Engine', minderCode: '4', intervalMiles: 105000, manualSearch: ['valve clearance'] },
    { id: 'coolant', name: 'Engine coolant', category: 'Fluids', minderCode: '5', firstAtMiles: 120000, firstAtMonths: 120, intervalMiles: 60000, intervalMonths: 60, manualSearch: ['engine coolant'] },
    { id: 'diff', name: 'Rear differential fluid (4WD)', category: 'Fluids', minderCode: '6', intervalMiles: 30000, notes: 'Use Honda Dual Pump Fluid II.', manualSearch: ['rear differential', 'dual pump'] },
    { id: 'brakefluid', name: 'Brake fluid', category: 'Fluids', intervalMonths: 36, notes: 'Every 3 years regardless of mileage.', manualSearch: ['brake fluid'] },
  ],
};

const GENERIC: ScheduleTemplate = {
  id: 'generic',
  label: 'General schedule',
  match: () => true,
  source: 'Typical intervals for modern gasoline cars. Replace with your owner’s manual numbers.',
  items: [
    { id: 'oil', name: 'Engine oil & filter', category: 'Engine', intervalMiles: 5000, intervalMonths: 6 },
    { id: 'rotate', name: 'Rotate tires', category: 'Tires & brakes', intervalMiles: 7500 },
    { id: 'cabin', name: 'Cabin air filter', category: 'Filters', intervalMiles: 15000, intervalMonths: 12 },
    { id: 'air', name: 'Engine air filter', category: 'Filters', intervalMiles: 30000 },
    { id: 'brakefluid', name: 'Brake fluid', category: 'Fluids', intervalMonths: 36 },
    { id: 'coolant', name: 'Engine coolant', category: 'Fluids', intervalMiles: 100000, intervalMonths: 120 },
    { id: 'atf', name: 'Transmission fluid', category: 'Fluids', intervalMiles: 60000 },
    { id: 'plugs', name: 'Spark plugs', category: 'Ignition', intervalMiles: 100000 },
  ],
};

export const TEMPLATES: ScheduleTemplate[] = [FORD_EXPLORER_2016_2019, HONDA_CRV_2007_2011, GENERIC];

export function templateFor(v: { make: string; model: string; year: number }): ScheduleTemplate {
  return TEMPLATES.find((t) => t.match(v)) ?? GENERIC;
}

/** "B12" -> ['B', '1', '2'] */
export function parseMinderCode(input: string): string[] {
  return [...new Set(input.toUpperCase().replace(/[^AB1-6]/g, '').split(''))];
}
