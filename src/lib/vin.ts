/** Look up a car from its VIN with the US government's free vPIC service (NHTSA). No key needed. */

export interface DecodedVin {
  year: number;
  make: string;
  model: string;
  trim?: string;
  engine?: string;
}

const NAME_FIX: Record<string, string> = { BMW: 'BMW', GMC: 'GMC', MINI: 'MINI', RAM: 'Ram', KIA: 'Kia', ECOBOOST: 'EcoBoost' };

/** "FORD" -> "Ford", "MERCEDES-BENZ" -> "Mercedes-Benz" */
export function titleCase(s: string): string {
  const t = s.trim();
  if (NAME_FIX[t.toUpperCase()]) return NAME_FIX[t.toUpperCase()];
  return t.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

/** VINs are 17 characters and never use I, O or Q. */
export function cleanVin(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[IOQ]/g, '');
}
export const isVin = (v: string) => /^[A-HJ-NPR-Z0-9]{17}$/.test(v);

export function parseVpic(row: Record<string, string>): DecodedVin | undefined {
  const year = Number(row.ModelYear);
  if (!year || !row.Make || !row.Model) return undefined;
  const litres = row.DisplacementL ? `${Number(row.DisplacementL).toFixed(1)}L` : '';
  const cyl = row.EngineCylinders ? (Number(row.EngineCylinders) <= 4 ? `${row.EngineCylinders}-cylinder` : `V${row.EngineCylinders}`) : '';
  const engine = [litres, row.EngineModel && /ecoboost|hybrid|turbo/i.test(row.EngineModel) ? titleCase(row.EngineModel) : '', cyl].filter(Boolean).join(' ');
  return { year, make: titleCase(row.Make), model: row.Model.trim(), trim: row.Trim?.trim() || undefined, engine: engine || undefined };
}

export async function decodeVin(vin: string): Promise<DecodedVin | undefined> {
  const r = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`);
  if (!r.ok) throw new Error('lookup failed');
  const j = (await r.json()) as { Results?: Record<string, string>[] };
  return j.Results?.[0] ? parseVpic(j.Results[0]) : undefined;
}
