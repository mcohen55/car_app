import { useId } from 'react';
import { CAR_SVG } from './carArtData';
import { bodyStyleFor, paintFor } from '../data/paints';
import type { Vehicle } from '../db';

function mix(hex: string, toward: string, amount: number) {
  const a = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const b = [1, 3, 5].map((i) => parseInt(toward.slice(i, i + 2), 16));
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, '0')).join('');
}

/** A side-view drawing of the car in its paint color. Decorative: the name is always shown beside it. */
export function CarArt({ vehicle, width, className }: { vehicle: Pick<Vehicle, 'make' | 'model' | 'paint' | 'picture'>; width?: number | string; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  if (vehicle.picture)
    return <img className={`car-pic ${className ?? ''}`} src={vehicle.picture} alt="" style={width === undefined ? undefined : { width }} />;
  const base = paintFor(vehicle).hex;
  const svg = CAR_SVG[bodyStyleFor(vehicle)]
    .replace(/__P__/g, `c${id}`)
    .replace(/\{\{base\}\}/g, base)
    .replace(/\{\{(#[0-9a-f]{6}):([\d.]+)\}\}/g, (_, to: string, amt: string) => mix(base, to, Number(amt)));
  return (
    <svg
      className={className}
      viewBox="0 0 700 270"
      width={width}
      style={width === undefined ? { width: '100%', height: 'auto' } : undefined}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
