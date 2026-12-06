import type { ReactNode } from 'react';
import { BookOpen, Gauge as GaugeIcon, Wrench } from 'lucide-react';
import { Brand } from './Brand';
import { CarArt } from './CarArt';

const EXPLORER = { make: 'Ford', model: 'Explorer', paint: 'Blue Jeans Metallic', picture: '/cars/explorer-2017-blue.webp' };

/** Signed-out screens: a navy brand panel (what the app does) beside the form. On a phone the panel becomes a header. */
export function AuthPanel({ children }: { children: ReactNode }) {
  return (
    <div className="auth-split">
      <aside className="auth-brand-panel">
        <Brand size={44} />
        <div className="auth-pitch">
          <h2>Your car, explained in plain English.</h2>
          <ul>
            <li><GaugeIcon size={18} />Live engine data from a $20 adapter</li>
            <li><Wrench size={18} />Warning lights decoded, with a fix rated for you</li>
            <li><BookOpen size={18} />Your manual and service history, searchable</li>
          </ul>
        </div>
        <CarArt vehicle={EXPLORER} className="auth-car" />
      </aside>
      <main className="auth-main">{children}</main>
    </div>
  );
}

