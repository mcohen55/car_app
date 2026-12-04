import type { ScheduleItem } from '../data/schedules';

/** Minimal RFC 4180 CSV parser (quotes, escaped quotes, commas and newlines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim()));
}

const csvField = (v: string | number | undefined) => {
  const s = v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Words that identify each standard schedule item in receipts and dealer printouts.
const KEYWORDS: Record<string, RegExp> = {
  oil: /\boil\b(?!.*(leak|level|check|pressure|seal|gasket|cooler|pan|plug|drain))(?!\s+filter\b(?!\s+chang)).*(chang|filter|service|replac)|\blof\b|lube oil filter/i,
  oilfilter: /oil (and |& |\+ )?(oil )?filter/i,
  rotate: /rotat/i,
  mpi: /multi.?point|maintenance inspection|\bmpi\b/i,
  cabin: /cabin|pollen|dust and pollen/i,
  air: /air (filter|cleaner)/i,
  plugs: /spark ?plug/i,
  coolant: /coolant|antifreeze|radiator flush/i,
  atf: /trans(mission)?.*(fluid|flush|service)|\batf\b/i,
  belt: /(drive|serpentine|accessory).*belt/i,
  beltinspect: /(drive|serpentine|accessory).*belt/i,
  brakefluid: /brake fluid|brake flush/i,
  diff: /differential|rear axle|diff fluid/i,
  rdu: /rear drive unit|rear axle|differential/i,
  ptu: /\bptu\b|power transfer|transfer case/i,
  valves: /valve (clearance|adjust)/i,
};

/** Match free-text service descriptions to schedule items. Unmatched text is returned for the notes. */
export function matchItems(descriptions: string[], schedule: ScheduleItem[]): { ids: string[]; unmatched: string[] } {
  const ids = new Set<string>();
  const unmatched: string[] = [];
  for (const raw of descriptions.map((d) => d.trim()).filter(Boolean)) {
    const lower = raw.toLowerCase();
    let hit = false;
    for (const item of schedule) {
      const re = KEYWORDS[item.id];
      if (lower === item.id || lower === item.name.toLowerCase() || (re && re.test(raw))) {
        if (item.id === 'air' && /cabin|pollen/i.test(raw)) continue;
        // Replacing a belt is not an inspection-only record, and vice versa.
        if (item.id === 'beltinspect' && !/inspect/i.test(raw)) continue;
        if (item.id === 'belt' && /inspect/i.test(raw) && schedule.some((i) => i.id === 'beltinspect')) continue;
        // On Honda schedules an oil-and-filter change is the B item, which includes the oil (A).
        if (item.id === 'oil' && /filter/i.test(raw) && schedule.some((i) => i.id === 'oilfilter')) continue;
        if (item.id === 'oilfilter' && schedule.some((i) => i.id === 'oil')) ids.add('oil');
        ids.add(item.id);
        hit = true;
      }
    }
    if (!hit) unmatched.push(raw);
  }
  return { ids: [...ids], unmatched };
}

export interface ImportRow {
  date: string;
  odometer: number;
  itemIds: string[];
  cost?: number;
  shop?: string;
  notes?: string;
  problems: string[];
}

const HEADER_ALIASES: Record<string, string[]> = {
  date: ['date', 'service date', 'date in'],
  odometer: ['odometer', 'mileage', 'miles', 'odo'],
  items: ['items', 'services', 'work', 'work performed', 'description', 'service'],
  cost: ['cost', 'total', 'amount', 'price'],
  shop: ['shop', 'dealer', 'location', 'source', 'vendor'],
  notes: ['notes', 'comments', 'note'],
};

function toIsoDate(s: string): string | null {
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/); // US m/d/y
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  }
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** Turn a service history CSV into records ready to save. Items may be separated by ";" or "|". */
export function rowsFromCsv(text: string, schedule: ScheduleItem[]): ImportRow[] {
  const [header, ...body] = parseCsv(text);
  if (!header) return [];
  const col = (key: string) => header.findIndex((h) => HEADER_ALIASES[key].includes(h.trim().toLowerCase()));
  const c = { date: col('date'), odometer: col('odometer'), items: col('items'), cost: col('cost'), shop: col('shop'), notes: col('notes') };
  return body.map((r) => {
    const problems: string[] = [];
    const date = c.date >= 0 ? toIsoDate(r[c.date] ?? '') : null;
    if (!date) problems.push('missing or unreadable date');
    const odometer = c.odometer >= 0 ? Number((r[c.odometer] ?? '').replace(/[^\d.]/g, '')) : NaN;
    if (!odometer) problems.push('missing mileage');
    const { ids, unmatched } = matchItems(c.items >= 0 ? (r[c.items] ?? '').split(/[;|]/) : [], schedule);
    // Repairs that aren't on the schedule (brakes, turbo, alignment) are still worth keeping as history.
    if (!ids.length && !unmatched.length) problems.push('no work listed');
    const costRaw = c.cost >= 0 ? (r[c.cost] ?? '').replace(/[^\d.]/g, '') : '';
    const notes = [unmatched.length ? `Also: ${unmatched.join('; ')}` : '', c.notes >= 0 ? r[c.notes]?.trim() : '']
      .filter(Boolean)
      .join(' · ');
    return {
      date: date ?? '',
      odometer: odometer || 0,
      itemIds: ids,
      cost: costRaw ? Number(costRaw) : undefined,
      shop: c.shop >= 0 ? r[c.shop]?.trim() || undefined : undefined,
      notes: notes || undefined,
      problems,
    };
  });
}

export function historyToCsv(
  records: { date: string; odometer: number; itemIds: string[]; cost?: number; shop?: string; notes?: string }[],
  schedule: ScheduleItem[],
): string {
  const name = (id: string) => schedule.find((i) => i.id === id)?.name ?? id;
  const lines = [['date', 'odometer', 'items', 'cost', 'shop', 'notes'].join(',')];
  for (const r of [...records].sort((a, b) => a.date.localeCompare(b.date)))
    lines.push([r.date, r.odometer, r.itemIds.map(name).join('; '), r.cost, r.shop, r.notes].map(csvField).join(','));
  return lines.join('\n') + '\n';
}
