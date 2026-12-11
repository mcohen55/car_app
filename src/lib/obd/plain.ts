// Plain-English help for a trouble code: what the jargon in its title means and what to do next.
import type { Severity } from '../../data/dtcCodes';

/** Words that show up in official code titles, in driver's terms. Checked in order; first match of each wins. */
const GLOSSARY: [RegExp, string, string][] = [
  [/bank\s*1/i, 'Bank 1', 'The side of the engine that has cylinder 1. A four-cylinder engine only has Bank 1.'],
  [/bank\s*2/i, 'Bank 2', 'The other side of a V6 or V8 engine, the side without cylinder 1.'],
  [/sensor\s*1\b/i, 'Sensor 1', 'The sensor before the catalytic converter, closest to the engine.'],
  [/sensor\s*2\b/i, 'Sensor 2', 'The sensor after the catalytic converter, further down the exhaust.'],
  [/\bO2\b|oxygen sensor/i, 'O2 sensor', 'A sensor in the exhaust that checks how much fuel is being burned, so the engine can mix fuel and air correctly.'],
  [/heater/i, 'Heater circuit', 'O2 sensors have a small built-in heater so they work right after a cold start. This part is about that heater or its wiring.'],
  [/circuit low/i, 'Circuit low', 'The computer sees a lower voltage than it should on that wire. Usually a damaged wire, a loose plug or a failed sensor.'],
  [/circuit high/i, 'Circuit high', 'The computer sees a higher voltage than it should on that wire. Often a wire shorted to power, or a failed sensor.'],
  [/range\s*\/?\s*performance/i, 'Range / performance', 'The part answers, but its readings don’t make sense next to the car’s other sensors.'],
  [/\bcircuit\b/i, 'Circuit', 'The wiring between the computer and the part: wires, plugs and fuses, as well as the part itself.'],
  [/catalyst|catalytic/i, 'Catalyst', 'The catalytic converter, which cleans the exhaust. Required to pass emissions.'],
  [/below threshold/i, 'Below threshold', 'It isn’t working as well as the minimum the computer accepts.'],
  [/\bevap|evaporative/i, 'EVAP system', 'Hoses and valves that trap fuel vapor from the tank instead of letting it out into the air. A loose gas cap is the most common cause.'],
  [/misfire/i, 'Misfire', 'A cylinder didn’t burn its fuel properly. You may feel a shake or stumble.'],
  [/fuel trim|system too lean|too lean/i, 'Lean', 'The engine is getting too much air or too little fuel.'],
  [/too rich|system too rich/i, 'Rich', 'The engine is getting too much fuel or too little air.'],
  [/\bMAF\b|mass air ?flow/i, 'MAF sensor', 'Measures how much air goes into the engine so it can add the right amount of fuel.'],
  [/\bMAP\b|manifold absolute pressure/i, 'MAP sensor', 'Measures the air pressure inside the engine’s intake.'],
  [/throttle/i, 'Throttle', 'The valve that opens when you press the gas pedal to let air into the engine.'],
  [/camshaft|crankshaft/i, 'Camshaft / crankshaft', 'The spinning shafts that time the engine’s valves and pistons. Their sensors tell the computer exactly where the engine is in its turn.'],
  [/actuator/i, 'Actuator', 'A small motor or valve the computer moves to change something.'],
  [/solenoid/i, 'Solenoid', 'An electric valve the computer switches on and off.'],
  [/correlation/i, 'Correlation', 'Two sensors that should agree with each other don’t.'],
  [/intermittent/i, 'Intermittent', 'It comes and goes, which can make it harder to find.'],
  [/\bECM\b|\bPCM\b/i, 'PCM / ECM', 'The engine computer.'],
  [/\bCAN\b|lost communication|communication/i, 'Lost communication', 'Two of the car’s computers stopped hearing each other. Often a weak battery, a loose plug or a wiring fault.'],
];

export function glossaryFor(title: string): { term: string; meaning: string }[] {
  const out: { term: string; meaning: string }[] = [];
  for (const [re, term, meaning] of GLOSSARY) if (re.test(title) && !out.some((g) => g.term === term)) out.push({ term, meaning });
  return out.slice(0, 5);
}

/** What the area of the car is, by the code's first letter, in plain words. */
const AREA: Record<string, string> = {
  P: 'the engine or transmission',
  C: 'the brakes, steering or suspension',
  B: 'the body: things like airbags, seats, lights, locks or climate control',
  U: 'the network that lets the car’s computers talk to each other',
};

/** How worried to be and what to do, by how serious the code is. */
export const WHAT_TO_DO: Record<Severity, { worry: string; next: string }> = {
  high: { worry: 'Get this looked at soon.', next: 'Avoid long drives until it’s checked. If the check-engine light is flashing or the car runs badly, pull over and stop the engine.' },
  medium: { worry: 'Not an emergency, but don’t ignore it.', next: 'Plan to fix it in the next few weeks. Left alone it can get worse.' },
  low: { worry: 'Usually minor.', next: 'Safe to drive. Fix it when convenient; it may stop you passing an emissions test.' },
  unknown: { worry: 'We don’t have notes for this code yet.', next: 'Look it up in your manual or tap Fix it myself for a step-by-step guide.' },
};

/** One or two sentences on what a code means, built from its official title and the area of the car. */
export function plainSummary(code: string, title: string, known: boolean, module?: string): string {
  const area = AREA[code[0]] ?? 'the car';
  const who = module ? `The ${module} computer` : code[0] === 'P' ? 'The engine computer' : 'One of the car’s computers';
  if (!known && /manufacturer|not in the built-in/i.test(title)) return `${who} noticed a problem with ${area}. This exact code is specific to your car’s maker, so the manual or a step-by-step guide will have the details.`;
  // Keep acronyms like "O2" or "EVAP" as they are; lower-case an ordinary first word.
  const t = /^[A-Z][a-z]/.test(title) ? title.charAt(0).toLowerCase() + title.slice(1) : title;
  return `${who} noticed a problem with ${area}: ${t}.`;
}
