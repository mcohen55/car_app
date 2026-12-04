import type { ObdTransport } from './elm327';

const hex = (n: number, bytes = 1) => Math.max(0, Math.round(n)).toString(16).toUpperCase().padStart(bytes * 2, '0');

/**
 * A fake ELM327 that answers like a real car, so the whole app can be tried without an adapter.
 * It simulates a warm-up and a gentle drive cycle, and stores two trouble codes.
 */
export class DemoTransport implements ObdTransport {
  name = 'Demo car';
  private t0 = Date.now();
  private codes = ['0133', '0442']; // P0133 + P0442 (raw hex)

  async send(cmd: string): Promise<string> {
    await new Promise((r) => setTimeout(r, 25));
    const c = cmd.toUpperCase();
    if (c.startsWith('AT')) return c === 'ATDPN' ? 'A6\r\r>' : 'OK\r\r>';
    const t = (Date.now() - this.t0) / 1000;
    const cycle = (Math.sin(t / 9) + 1) / 2; // 0..1 slow accel/decel
    const speed = 20 + cycle * 85 + Math.sin(t * 1.7) * 3; // km/h
    const rpm = 750 + speed * 22 + Math.sin(t * 2.3) * 120;
    const coolant = Math.min(92, 40 + t * 1.5);
    const r = (body: string) => `${body}\r\r>`;
    switch (c) {
      case '0100': return r('4100FFFFFFFF');
      case '0120': return r('4120FFFFFFFF');
      case '0140': return r('4140FFFFFFFE');
      case '010C': return r('410C' + hex(rpm * 4, 2));
      case '010D': return r('410D' + hex(speed));
      case '0105': return r('4105' + hex(coolant + 40));
      case '010F': return r('410F' + hex(28 + 40));
      case '0111': return r('4111' + hex((12 + cycle * 30) * 2.55));
      case '0104': return r('4104' + hex((18 + cycle * 45) * 2.55));
      case '0110': return r('4110' + hex((3 + speed * 0.16) * 100, 2));
      case '012F': return r('412F' + hex(0.62 * 255));
      case '0142': return r('4142' + hex(14.2 * 1000, 2));
      case '015C': return r('415C' + hex(coolant + 2 + 40));
      case '010B': return r('410B' + hex(35 + cycle * 50));
      case '0101':
        return r('4101' + hex((this.codes.length ? 0x80 : 0) | this.codes.length) + '076500');
      case '03':
        return r('43' + hex(this.codes.length) + this.codes.join(''));
      case '07':
        return r('4700');
      case '04':
        this.codes = [];
        return r('44');
      case '0902':
        return r('014\r0:490201314654\r1:4D553841484A4C\r2:41313233343536');
      default:
        return r('NO DATA');
    }
  }

  async disconnect() {}
}
