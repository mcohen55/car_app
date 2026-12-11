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
  private header = '7DF';
  /** Other computers' codes (UDS 19 02 replies), by address. Missing = that module doesn't answer. */
  private static readonly MODULES: Record<string, string> = {
    '760': '59020D' + '40401309', // ABS: C0040, circuit open, failing now
    '737': '59020D' + '80501108', // Airbags: B0050, short to ground, stored
    '726': '59020D',
    '720': '59020D',
    '730': '59020D',
    '716': '59020D',
    '7E1': '59020D',
    '7D0': '59020D',
  };

  /** Data bytes (hex) for a Mode 01 PID at time t, or null if this demo car doesn't have it. */
  private data(pid: string, t: number): string | null {
    const cycle = (Math.sin(t / 9) + 1) / 2; // 0..1 slow accel/decel
    const speed = 20 + cycle * 85 + Math.sin(t * 1.7) * 3; // km/h
    const rpm = 750 + speed * 22 + Math.sin(t * 2.3) * 120;
    const coolant = Math.min(92, 40 + t * 1.5);
    const w = (n: number) => hex(n, 2);
    switch (pid) {
      case '04': return hex((18 + cycle * 45) * 2.55);
      case '05': return hex(coolant + 40);
      case '06': return hex(128 + Math.sin(t * 3) * 4);
      case '07': return hex(128 + 5);
      case '08': return hex(128 + Math.cos(t * 3) * 4);
      case '09': return hex(128 + 3);
      case '0B': return hex(35 + cycle * 50);
      case '0C': return w(rpm * 4);
      case '0D': return hex(speed);
      case '0E': return hex((14 + cycle * 10 + 64) * 2);
      case '0F': return hex(28 + 40);
      case '10': return w((3 + speed * 0.16) * 100);
      case '11': return hex((12 + cycle * 30) * 2.55);
      case '1F': return w(t);
      case '23': return w(1100 + cycle * 600);
      case '2F': return hex(0.62 * 255);
      case '31': return w(1240);
      case '33': return hex(100);
      case '3C': return w((420 + cycle * 180 + 40) * 10);
      case '42': return w(14.2 * 1000);
      case '44': return w(32768);
      case '46': return hex(22 + 40);
      case '49': return hex((14 + cycle * 30) * 2.55);
      case '5C': return hex(coolant + 2 + 40);
      default: return null;
    }
  }

  private static readonly PIDS = ['04', '05', '06', '07', '08', '09', '0B', '0C', '0D', '0E', '0F', '10', '11', '1F', '23', '2F', '31', '33', '3C', '42', '44', '46', '49', '5C'];

  /** Supported-PID bitmap for base 00/20/40/60, with the "next range supported" bit set where needed. */
  private bitmap(base: number): string {
    let bits = 0;
    for (const p of DemoTransport.PIDS) {
      const n = parseInt(p, 16) - base;
      if (n >= 1 && n <= 32) bits |= 1 << (32 - n);
    }
    if (base < 0x60) bits |= 1; // more ranges follow
    return (bits >>> 0).toString(16).toUpperCase().padStart(8, '0');
  }

  async send(cmd: string): Promise<string> {
    await new Promise((r) => setTimeout(r, 25));
    const c = cmd.toUpperCase();
    if (c.startsWith('ATSH')) this.header = c.slice(4);
    if (c.startsWith('AT')) return c === 'ATDPN' ? 'A6\r\r>' : 'OK\r\r>';
    const t = (Date.now() - this.t0) / 1000;
    const r = (body: string) => `${body}\r\r>`;
    if (/^01(00|20|40|60)$/.test(c)) return r(c.replace(/^01/, '41') + this.bitmap(parseInt(c.slice(2), 16)));
    // Freeze frame: as if P0133 set while cruising at about 45 mph.
    if (c === '020200') return r('420200' + (this.codes[0] ?? '0000'));
    const ff = c.match(/^02([0-9A-F]{2})00$/);
    if (ff) {
      const d = this.codes.length ? this.data(ff[1], 14) : null;
      return r(d ? `42${ff[1]}00${d}` : 'NO DATA');
    }
    // Mode 06 misfire counts: six cylinders, number 4 misfiring.
    if (c === '06A0') return r('46A0FE000000');
    const m6 = c.match(/^06A([2-7])$/);
    if (m6) {
      const mid = 'A' + m6[1];
      const n = m6[1] === '5' ? 38 : m6[1] === '3' ? 2 : 0;
      const rec = (tid: string, v: number) => mid + tid + '24' + hex(v, 2) + '0000' + 'FFFF';
      return r('46' + rec('0B', Math.round(n * 0.7)) + rec('0C', n));
    }
    // Ford transmission temperature (Mode 22): warms a little behind the coolant.
    if (c === '221E1C') return r('621E1C' + hex(Math.min(88, 30 + t * 1.2) * 16, 2));
    if (c.startsWith('1902')) {
      const reply = DemoTransport.MODULES[this.header];
      return r(reply ?? 'NO DATA');
    }
    switch (c) {
      case '0101':
        return r('4101' + hex((this.codes.length ? 0x80 : 0) | this.codes.length) + '076500');
      case '03':
        return r('43' + hex(this.codes.length) + this.codes.join(''));
      case '07':
        return r(this.codes.length ? '47010171' : '4700');
      case '0A':
        return r(this.codes.length ? '4A010133' : '4A00');
      case '04':
        this.codes = [];
        return r('44');
      case '0902':
        return r('014\r0:490201314654\r1:4D553841484A4C\r2:41313233343536');
    }
    const m = c.match(/^01([0-9A-F]{2})$/);
    const d = m && this.data(m[1], t);
    return r(m && d ? `41${m[1]}${d}` : 'NO DATA');
  }

  async disconnect() {}
}
