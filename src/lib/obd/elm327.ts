/// <reference types="web-bluetooth" />
// ELM327 over Bluetooth Low Energy (Web Bluetooth). Tested profile: Veepeak OBDCheck BLE+.

export interface ObdTransport {
  readonly name: string;
  send(cmd: string, timeoutMs?: number): Promise<string>;
  disconnect(): Promise<void>;
  onDisconnect?: () => void;
}

// Service UUIDs used by common BLE ELM327 adapters (Veepeak, Vgate, vLinker, OBDLink CX).
// Written out in full: some iPhone Web Bluetooth browsers (Bluefy) don't accept the short numeric form.
const full = (short: number) => `0000${short.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;
const SERVICES: BluetoothServiceUUID[] = [
  full(0xfff0),
  full(0xffe0),
  full(0x18f0),
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

export const bluetoothSupported = () => typeof navigator !== 'undefined' && 'bluetooth' in navigator;

export class Elm327Ble implements ObdTransport {
  name = 'OBD adapter';
  onDisconnect?: () => void;
  private device?: BluetoothDevice;
  private writer?: BluetoothRemoteGATTCharacteristic;
  private buffer = '';
  private pending?: { resolve: (s: string) => void; reject: (e: Error) => void; timer: number };
  private queue: Promise<unknown> = Promise.resolve();

  async connect(): Promise<void> {
    const device = await navigator.bluetooth.requestDevice({
      filters: [
        ...SERVICES.map((s) => ({ services: [s] })),
        { namePrefix: 'VEEPEAK' },
        { namePrefix: 'OBD' },
        { namePrefix: 'V-LINK' },
        { namePrefix: 'vLinker' },
      ],
      optionalServices: SERVICES,
    });
    this.device = device;
    this.name = device.name || this.name;
    device.addEventListener('gattserverdisconnected', () => this.onDisconnect?.());

    const server = await device.gatt!.connect();
    // Ask for all services at once; if the browser can't, ask for each known one.
    let services: BluetoothRemoteGATTService[] = await server.getPrimaryServices().catch(() => []);
    if (!services.length) {
      for (const s of SERVICES) {
        const svc = await server.getPrimaryService(s).catch(() => undefined);
        if (svc) services.push(svc);
      }
    }
    let notifier: BluetoothRemoteGATTCharacteristic | undefined;
    for (const service of services) {
      const chars = await service.getCharacteristics().catch(() => []);
      for (const c of chars) {
        if (!notifier && (c.properties.notify || c.properties.indicate)) notifier = c;
        if (!this.writer && (c.properties.write || c.properties.writeWithoutResponse)) this.writer = c;
      }
      if (notifier && this.writer) break;
    }
    if (!notifier || !this.writer) throw new Error('This adapter does not expose a serial service the app recognizes.');

    await notifier.startNotifications();
    notifier.addEventListener('characteristicvaluechanged', (e) => {
      const value = (e.target as BluetoothRemoteGATTCharacteristic).value!;
      this.buffer += new TextDecoder().decode(value);
      if (this.buffer.includes('>') && this.pending) {
        const out = this.buffer;
        this.buffer = '';
        clearTimeout(this.pending.timer);
        this.pending.resolve(out);
        this.pending = undefined;
      }
    });
  }

  send(cmd: string, timeoutMs = 4000): Promise<string> {
    const run = () =>
      new Promise<string>((resolve, reject) => {
        this.buffer = '';
        const timer = window.setTimeout(() => {
          this.pending = undefined;
          reject(new Error(`No response to ${cmd}`));
        }, timeoutMs);
        this.pending = { resolve, reject, timer };
        const data: BufferSource = new TextEncoder().encode(cmd + "\r") as Uint8Array<ArrayBuffer>;
        const w = this.writer!;
        writeChar(w, data).catch(
          (err) => {
            clearTimeout(timer);
            this.pending = undefined;
            reject(err);
          },
        );
      });
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  async disconnect() {
    this.device?.gatt?.disconnect();
  }
}

/** Write using whichever write call this browser has (older iPhone Web Bluetooth browsers only have writeValue). */
function writeChar(w: BluetoothRemoteGATTCharacteristic, data: BufferSource): Promise<void> {
  if (w.properties.writeWithoutResponse && typeof w.writeValueWithoutResponse === 'function')
    return w.writeValueWithoutResponse(data);
  if (typeof w.writeValueWithResponse === 'function') return w.writeValueWithResponse(data);
  return w.writeValue(data);
}

/** Standard ELM327 setup: reset, echo/linefeeds/spaces/headers off, adaptive timing, auto protocol. */
export async function initElm(t: ObdTransport): Promise<string> {
  await t.send('ATZ', 6000);
  for (const c of ['ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATAT1', 'ATSP0']) await t.send(c);
  // First real request triggers the protocol search, which can take a while.
  const r = await t.send('0100', 15000);
  if (/UNABLE TO CONNECT|NO DATA|ERROR/i.test(r)) {
    throw new Error('The adapter could not talk to the car. Turn the ignition on (or start the engine) and try again.');
  }
  const proto = await t.send('ATDPN').catch(() => '');
  return proto.replace(/[>\s]/g, '');
}

/** Parse a supported-PIDs bitmap response ("4100BE3EB813") into the set of PID hex strings. */
export function parseSupported(raw: string, base: number): Set<string> {
  const out = new Set<string>();
  const hex = raw.replace(/[\s>]/g, '').toUpperCase();
  const tag = '41' + base.toString(16).toUpperCase().padStart(2, '0');
  const idx = hex.indexOf(tag);
  if (idx === -1) return out;
  const bits = parseInt(hex.slice(idx + 4, idx + 12), 16);
  if (Number.isNaN(bits)) return out;
  for (let i = 0; i < 32; i++) {
    if (bits & (1 << (31 - i))) out.add((base + i + 1).toString(16).toUpperCase().padStart(2, '0'));
  }
  return out;
}
