import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bluetooth, Gauge as GaugeIcon, Laptop, Smartphone, Wrench, CalendarCheck, Check, Loader2 } from 'lucide-react';
import { db, type Vehicle } from '../db';
import { templateFor } from '../data/schedules';
import { paintsFor } from '../data/paints';
import { CarArt } from '../components/CarArt';
import { Brand } from '../components/Brand';
import { bluetoothSupported } from '../lib/obd/elm327';
import { cleanVin, decodeVin, isVin, type DecodedVin } from '../lib/vin';
import { useVehicles } from '../state/vehicle';

const isIos = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);

function Steps({ at }: { at: number }) {
  return (
    <div className="ob-steps" aria-label={`Step ${at} of 3`}>
      {[1, 2, 3].map((i) => <i key={i} className={i <= at ? 'on' : ''} />)}
    </div>
  );
}

/** Step 1: the car. A VIN fills in everything; typing year, make and model works too. Mileage is the only other question. */
function AddCar({ onDone }: { onDone: (v: Vehicle) => void }) {
  const { setActiveId } = useVehicles();
  const [vin, setVin] = useState('');
  const [manual, setManual] = useState(false);
  const [car, setCar] = useState<DecodedVin>();
  const [looking, setLooking] = useState(false);
  const [msg, setMsg] = useState<string>();
  const [form, setForm] = useState({ year: '', make: '', model: '' });
  const [miles, setMiles] = useState('');
  const [paint, setPaint] = useState('');

  const lookUp = async (v: string) => {
    setLooking(true);
    setMsg(undefined);
    try {
      const d = await decodeVin(v);
      if (d) setCar(d);
      else setMsg('That VIN didn’t match a car. Check it against the sticker inside the driver’s door, or enter the car by hand.');
    } catch {
      setMsg('Couldn’t look up the VIN right now. Enter the car by hand instead.');
    } finally {
      setLooking(false);
    }
  };
  const onVin = (raw: string) => {
    const v = cleanVin(raw).slice(0, 17);
    setVin(v);
    setCar(undefined);
    if (isVin(v)) void lookUp(v);
  };

  const chosen: DecodedVin | undefined = car ?? (form.year && form.make && form.model ? { year: Number(form.year), make: form.make.trim(), model: form.model.trim() } : undefined);
  const odometer = Number(miles.replace(/[^0-9]/g, ''));
  const ready = !!chosen && miles !== '' && odometer >= 0;

  const save = async () => {
    if (!chosen) return;
    const t = templateFor(chosen);
    const now = new Date().toISOString();
    const v = {
      nickname: '', year: chosen.year, make: chosen.make, model: chosen.model, trim: chosen.trim, engine: chosen.engine,
      vin: car ? vin : undefined, paint: paint || paintsFor(chosen)[0].name, odometer, odometerUpdatedAt: now,
      templateId: t.id, schedule: t.items, createdAt: now,
    } as Omit<Vehicle, 'id'>;
    const id = (await db.vehicles.add(v as Vehicle)) as number;
    setActiveId(id);
    onDone({ ...(v as Vehicle), id });
  };

  return (
    <>
      <div className="ob-body">
        <Steps at={1} />
        <h1>Add your car</h1>
        {!manual ? (
          <>
            <label className={`ob-field ${isVin(vin) ? 'done' : ''}`}>
              <span>VIN</span>
              <input value={vin} onChange={(e) => onVin(e.target.value)} placeholder="17 characters" autoCapitalize="characters" autoComplete="off" spellCheck={false} inputMode="text" aria-describedby="vin-where" />
              {looking && <Loader2 size={18} className="spin" />}
            </label>
            <p id="vin-where" className="small dim">On the driver’s door sticker, your insurance card, or the corner of the windshield.</p>
          </>
        ) : (
          <div className="ob-manual">
            <label className="ob-field"><span>Year</span><input inputMode="numeric" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="2017" /></label>
            <label className="ob-field"><span>Make</span><input value={form.make} onChange={(e) => setForm({ ...form, make: e.target.value })} placeholder="Ford" /></label>
            <label className="ob-field"><span>Model</span><input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="Explorer" /></label>
          </div>
        )}
        {msg && <p className="small" style={{ color: 'var(--warn)' }}>{msg}</p>}
        {chosen && (
          <div className="ob-car">
            <div className="ob-car-art"><CarArt vehicle={{ make: chosen.make, model: chosen.model, paint: paint || paintsFor(chosen)[0].name }} /></div>
            <div>
              <div className="ob-car-name">{chosen.year} {chosen.make} {chosen.model}{chosen.trim ? ` ${chosen.trim}` : ''}</div>
              {chosen.engine && <div className="dim small">{chosen.engine}</div>}
              {car && <div className="ob-found"><Check size={14} />Found from your VIN</div>}
            </div>
          </div>
        )}
        {chosen && (
          <div className="group">
            <label className="group-row">
              <span className="dim">Mileage</span>
              <input className="ob-inline num" inputMode="numeric" value={miles} onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 7); setMiles(d ? Number(d).toLocaleString('en-US') : ''); }} placeholder="Odometer" aria-label="Mileage" />
              <span className="dim">mi</span>
            </label>
            <div className="group-row ob-paints" role="radiogroup" aria-label="Color">
              <span className="dim">Color</span>
              <span className="ob-swatches">
                {paintsFor(chosen).slice(0, 7).map((p) => (
                  <button key={p.name} type="button" role="radio" aria-checked={paint === p.name} aria-label={p.name} title={p.name} className={paint === p.name ? 'on' : ''} style={{ background: p.hex }} onClick={() => setPaint(p.name)} />
                ))}
              </span>
            </div>
          </div>
        )}
      </div>
      <div className="ob-foot">
        <button className="btn primary lg" disabled={!ready} onClick={save}>Continue</button>
        <button className="btn ghost" onClick={() => { setManual(!manual); setCar(undefined); setMsg(undefined); }}>
          {manual ? 'Use the VIN instead' : 'Enter year, make and model instead'}
        </button>
      </div>
    </>
  );
}

/** Step 2: what live data needs, answered for this device. Skipping is fine: maintenance, manuals and history work without an adapter. */
function Adapter({ onNext }: { onNext: () => void }) {
  const [has, setHas] = useState<'yes' | 'no'>();
  const ble = bluetoothSupported();
  const ios = isIos();
  return (
    <>
      <div className="ob-body">
        <Steps at={2} />
        <h1>Connect an adapter</h1>
        <p className="dim">A small Bluetooth plug under the dash lets WrenchRookie read your engine live and check warning lights.</p>
        <div className="group" role="radiogroup" aria-label="Do you have an adapter?">
          <button className="group-row ob-choice" role="radio" aria-checked={has === 'yes'} onClick={() => setHas('yes')}><Bluetooth size={20} /><span>I have a Bluetooth adapter</span>{has === 'yes' && <Check size={18} className="ob-tick" />}</button>
          <button className="group-row ob-choice" role="radio" aria-checked={has === 'no'} onClick={() => setHas('no')}><Wrench size={20} /><span>Not yet</span>{has === 'no' && <Check size={18} className="ob-tick" />}</button>
        </div>
        {has === 'no' && (
          <div className="ob-note">
            <b>Look for “Bluetooth LE” or “BLE” on the box.</b> WrenchRookie is tested with the Veepeak OBDCheck BLE+ (about $20). Classic Bluetooth and Wi-Fi adapters can’t connect to a browser. Everything else works without one.
          </div>
        )}
        {has === 'yes' && (
          <div className={`ob-check ${ble ? 'ok' : 'no'}`}>
            {ios ? <Smartphone size={20} /> : <Laptop size={20} />}
            <div>
              {ble ? (
                <><b>This browser can connect.</b> Plug the adapter in, turn the key to On, and connect from the Drive screen.</>
              ) : ios ? (
                <><b>Safari can’t use Bluetooth.</b> Get the free <a href="https://apps.apple.com/app/id1492822055" target="_blank" rel="noreferrer">Bluefy browser</a>, open wrenchrookie.vercel.app there and sign in. Everything you add here will be waiting.</>
              ) : (
                <><b>This browser can’t use Bluetooth.</b> Open WrenchRookie in Chrome or Edge on this computer, or in Bluefy on an iPhone.</>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="ob-foot">
        <button className="btn primary lg" disabled={!has} onClick={onNext}>Continue</button>
        <button className="btn ghost" onClick={onNext}>Skip for now</button>
      </div>
    </>
  );
}

const GOALS = [
  { id: 'service', to: '/', icon: CalendarCheck, title: 'Stay on top of maintenance', sub: 'What’s due next, from the factory schedule' },
  { id: 'live', to: '/dashboard', icon: GaugeIcon, title: 'See live engine data', sub: 'Gauges, warnings and every drive saved' },
  { id: 'fix', to: '/fix', icon: Wrench, title: 'Fix a problem', sub: 'A warning light, a noise, a trouble code' },
] as const;

/** Step 3: what they came for decides the first screen. */
function Goal({ onPick }: { onPick: (to: string) => void }) {
  const [pick, setPick] = useState<string>();
  const g = GOALS.find((x) => x.id === pick);
  return (
    <>
      <div className="ob-body">
        <Steps at={3} />
        <h1>What brings you here?</h1>
        <div className="ob-goals" role="radiogroup" aria-label="What brings you here?">
          {GOALS.map(({ id, icon: Icon, title, sub }) => (
            <button key={id} role="radio" aria-checked={pick === id} className={`ob-goal ${pick === id ? 'on' : ''}`} onClick={() => setPick(id)}>
              <Icon size={22} />
              <span><b>{title}</b><span className="dim small">{sub}</span></span>
            </button>
          ))}
        </div>
      </div>
      <div className="ob-foot">
        <button className="btn primary lg" disabled={!g} onClick={() => g && onPick(g.to)}>Start</button>
      </div>
    </>
  );
}

export default function WelcomePage() {
  const nav = useNavigate();
  const [step, setStep] = useState(1);
  return (
    <div className="ob">
      <div className="ob-brand"><Brand /></div>
      <div className="ob-card">
        {step === 1 && <AddCar onDone={() => setStep(2)} />}
        {step === 2 && <Adapter onNext={() => setStep(3)} />}
        {step === 3 && <Goal onPick={(to) => nav(to, { replace: true })} />}
      </div>
    </div>
  );
}
