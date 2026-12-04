// Generic SAE J2012 trouble code descriptions plus plain-English notes for the most common codes.
// Manufacturer-specific codes (P1xxx, etc.) should be looked up in the vehicle's own service manual.

export type Severity = 'high' | 'medium' | 'low' | 'unknown';

export interface DtcInfo {
  title: string;
  severity: Severity;
  causes: string[];
  symptoms: string[];
  /** Words to search for in the service manual. */
  searchTerms: string[];
}

const TITLES: Record<string, string> = {
  P0010: 'Intake camshaft position actuator circuit (Bank 1)',
  P0011: 'Intake camshaft timing over-advanced (Bank 1)',
  P0012: 'Intake camshaft timing over-retarded (Bank 1)',
  P0013: 'Exhaust camshaft position actuator circuit (Bank 1)',
  P0014: 'Exhaust camshaft timing over-advanced (Bank 1)',
  P0016: 'Crankshaft / camshaft position correlation (Bank 1 Sensor A)',
  P0017: 'Crankshaft / camshaft position correlation (Bank 1 Sensor B)',
  P0018: 'Crankshaft / camshaft position correlation (Bank 2 Sensor A)',
  P0020: 'Intake camshaft position actuator circuit (Bank 2)',
  P0021: 'Intake camshaft timing over-advanced (Bank 2)',
  P0022: 'Intake camshaft timing over-retarded (Bank 2)',
  P0030: 'O2 sensor heater control circuit (Bank 1 Sensor 1)',
  P0036: 'O2 sensor heater control circuit (Bank 1 Sensor 2)',
  P0050: 'O2 sensor heater control circuit (Bank 2 Sensor 1)',
  P0068: 'MAP / MAF to throttle position correlation',
  P0087: 'Fuel rail / system pressure too low',
  P0088: 'Fuel rail / system pressure too high',
  P0101: 'Mass air flow sensor range / performance',
  P0102: 'Mass air flow sensor circuit low',
  P0103: 'Mass air flow sensor circuit high',
  P0106: 'Manifold absolute pressure sensor range / performance',
  P0107: 'Manifold absolute pressure sensor circuit low',
  P0108: 'Manifold absolute pressure sensor circuit high',
  P0111: 'Intake air temperature sensor range / performance',
  P0112: 'Intake air temperature sensor circuit low',
  P0113: 'Intake air temperature sensor circuit high',
  P0116: 'Engine coolant temperature sensor range / performance',
  P0117: 'Engine coolant temperature sensor circuit low',
  P0118: 'Engine coolant temperature sensor circuit high',
  P0121: 'Throttle position sensor A range / performance',
  P0122: 'Throttle position sensor A circuit low',
  P0123: 'Throttle position sensor A circuit high',
  P0125: 'Insufficient coolant temperature for closed loop fuel control',
  P0128: 'Coolant thermostat (coolant temperature below regulating temperature)',
  P0130: 'O2 sensor circuit (Bank 1 Sensor 1)',
  P0131: 'O2 sensor circuit low voltage (Bank 1 Sensor 1)',
  P0132: 'O2 sensor circuit high voltage (Bank 1 Sensor 1)',
  P0133: 'O2 sensor slow response (Bank 1 Sensor 1)',
  P0134: 'O2 sensor no activity detected (Bank 1 Sensor 1)',
  P0135: 'O2 sensor heater circuit (Bank 1 Sensor 1)',
  P0136: 'O2 sensor circuit (Bank 1 Sensor 2)',
  P0137: 'O2 sensor circuit low voltage (Bank 1 Sensor 2)',
  P0138: 'O2 sensor circuit high voltage (Bank 1 Sensor 2)',
  P0139: 'O2 sensor slow response (Bank 1 Sensor 2)',
  P0141: 'O2 sensor heater circuit (Bank 1 Sensor 2)',
  P0151: 'O2 sensor circuit low voltage (Bank 2 Sensor 1)',
  P0153: 'O2 sensor slow response (Bank 2 Sensor 1)',
  P0155: 'O2 sensor heater circuit (Bank 2 Sensor 1)',
  P0161: 'O2 sensor heater circuit (Bank 2 Sensor 2)',
  P0171: 'System too lean (Bank 1)',
  P0172: 'System too rich (Bank 1)',
  P0174: 'System too lean (Bank 2)',
  P0175: 'System too rich (Bank 2)',
  P0191: 'Fuel rail pressure sensor range / performance',
  P0193: 'Fuel rail pressure sensor circuit high',
  P0201: 'Injector circuit / open, cylinder 1',
  P0202: 'Injector circuit / open, cylinder 2',
  P0203: 'Injector circuit / open, cylinder 3',
  P0204: 'Injector circuit / open, cylinder 4',
  P0205: 'Injector circuit / open, cylinder 5',
  P0206: 'Injector circuit / open, cylinder 6',
  P0217: 'Engine coolant over-temperature condition',
  P0219: 'Engine overspeed condition',
  P0234: 'Turbocharger / supercharger overboost condition',
  P0236: 'Turbocharger boost sensor A circuit range / performance',
  P0299: 'Turbocharger / supercharger underboost',
  P0300: 'Random / multiple cylinder misfire detected',
  P0301: 'Cylinder 1 misfire detected',
  P0302: 'Cylinder 2 misfire detected',
  P0303: 'Cylinder 3 misfire detected',
  P0304: 'Cylinder 4 misfire detected',
  P0305: 'Cylinder 5 misfire detected',
  P0306: 'Cylinder 6 misfire detected',
  P0315: 'Crankshaft position system variation not learned',
  P0320: 'Ignition / distributor engine speed input circuit',
  P0325: 'Knock sensor 1 circuit (Bank 1)',
  P0330: 'Knock sensor 2 circuit (Bank 2)',
  P0335: 'Crankshaft position sensor A circuit',
  P0340: 'Camshaft position sensor A circuit (Bank 1)',
  P0341: 'Camshaft position sensor A range / performance (Bank 1)',
  P0345: 'Camshaft position sensor A circuit (Bank 2)',
  P0351: 'Ignition coil A primary / secondary circuit',
  P0352: 'Ignition coil B primary / secondary circuit',
  P0353: 'Ignition coil C primary / secondary circuit',
  P0354: 'Ignition coil D primary / secondary circuit',
  P0355: 'Ignition coil E primary / secondary circuit',
  P0356: 'Ignition coil F primary / secondary circuit',
  P0400: 'Exhaust gas recirculation flow',
  P0401: 'Exhaust gas recirculation flow insufficient',
  P0402: 'Exhaust gas recirculation flow excessive',
  P0411: 'Secondary air injection system incorrect flow',
  P0420: 'Catalyst system efficiency below threshold (Bank 1)',
  P0430: 'Catalyst system efficiency below threshold (Bank 2)',
  P0440: 'Evaporative emission system',
  P0441: 'Evaporative emission system incorrect purge flow',
  P0442: 'Evaporative emission system leak detected (small leak)',
  P0443: 'Evaporative emission system purge control valve circuit',
  P0446: 'Evaporative emission system vent control circuit',
  P0449: 'Evaporative emission system vent valve / solenoid circuit',
  P0451: 'Evaporative emission system pressure sensor range / performance',
  P0455: 'Evaporative emission system leak detected (large leak)',
  P0456: 'Evaporative emission system leak detected (very small leak)',
  P0457: 'Evaporative emission system leak detected (fuel cap loose / off)',
  P0461: 'Fuel level sensor A circuit range / performance',
  P0496: 'Evaporative emission system high purge flow',
  P0497: 'Evaporative emission system low purge flow',
  P0500: 'Vehicle speed sensor A',
  P0505: 'Idle air control system',
  P0506: 'Idle air control system RPM lower than expected',
  P0507: 'Idle air control system RPM higher than expected',
  P0520: 'Engine oil pressure sensor / switch circuit',
  P0521: 'Engine oil pressure sensor / switch range / performance',
  P0562: 'System voltage low',
  P0563: 'System voltage high',
  P0571: 'Brake switch A circuit',
  P0600: 'Serial communication link',
  P0601: 'Internal control module memory checksum error',
  P0603: 'Internal control module keep-alive memory error',
  P0606: 'Control module processor',
  P0700: 'Transmission control system (MIL request)',
  P0705: 'Transmission range sensor circuit (PRNDL input)',
  P0715: 'Input / turbine speed sensor A circuit',
  P0720: 'Output speed sensor circuit',
  P0730: 'Incorrect gear ratio',
  P0740: 'Torque converter clutch solenoid circuit / open',
  P0741: 'Torque converter clutch solenoid circuit performance / stuck off',
  P0750: 'Shift solenoid A',
  P0755: 'Shift solenoid B',
  P0780: 'Shift error',
  P2096: 'Post catalyst fuel trim system too lean (Bank 1)',
  P2097: 'Post catalyst fuel trim system too rich (Bank 1)',
  P2098: 'Post catalyst fuel trim system too lean (Bank 2)',
  P2135: 'Throttle / pedal position sensor A / B voltage correlation',
  P2187: 'System too lean at idle (Bank 1)',
  P2188: 'System too rich at idle (Bank 1)',
  P2195: 'O2 sensor signal biased / stuck lean (Bank 1 Sensor 1)',
  P2196: 'O2 sensor signal biased / stuck rich (Bank 1 Sensor 1)',
  P2270: 'O2 sensor signal biased / stuck lean (Bank 1 Sensor 2)',
  P2646: 'Rocker arm actuator A system performance / stuck off (Bank 1)',
  U0001: 'High speed CAN communication bus',
  U0073: 'Control module communication bus A off',
  U0100: 'Lost communication with ECM / PCM A',
  U0101: 'Lost communication with TCM',
  U0121: 'Lost communication with anti-lock brake system (ABS) module',
  U0140: 'Lost communication with body control module',
  U0155: 'Lost communication with instrument panel cluster',
  C0035: 'Left front wheel speed sensor circuit',
  C0040: 'Right front wheel speed sensor circuit',
  C0045: 'Left rear wheel speed sensor circuit',
  C0050: 'Right rear wheel speed sensor circuit',
};

type Detail = Omit<DtcInfo, 'title'>;

const DETAILS: Record<string, Detail> = {
  P0171: {
    severity: 'medium',
    causes: ['Vacuum leak (cracked hose, intake gasket, PCV)', 'Dirty or failing mass air flow sensor', 'Weak fuel pump or clogged fuel filter', 'Exhaust leak ahead of the front O2 sensor'],
    symptoms: ['Rough idle', 'Hesitation on acceleration', 'Lower fuel economy'],
    searchTerms: ['fuel trim', 'lean', 'vacuum leak', 'mass air flow'],
  },
  P0174: {
    severity: 'medium',
    causes: ['Vacuum leak', 'Dirty mass air flow sensor', 'Low fuel pressure'],
    symptoms: ['Rough idle', 'Hesitation'],
    searchTerms: ['fuel trim', 'lean', 'vacuum leak'],
  },
  P0172: {
    severity: 'medium',
    causes: ['Leaking injector', 'Faulty fuel pressure regulator', 'Dirty mass air flow sensor', 'Clogged air filter'],
    symptoms: ['Black smoke', 'Fuel smell', 'Poor fuel economy'],
    searchTerms: ['fuel trim', 'rich', 'injector', 'fuel pressure'],
  },
  P0300: {
    severity: 'high',
    causes: ['Worn spark plugs or bad coils', 'Vacuum leak', 'Low fuel pressure', 'Low compression'],
    symptoms: ['Shaking or stumbling', 'Flashing check engine light', 'Loss of power'],
    searchTerms: ['misfire', 'spark plug', 'ignition coil'],
  },
  P0301: {
    severity: 'high',
    causes: ['Spark plug or ignition coil on cylinder 1', 'Injector on cylinder 1', 'Low compression on cylinder 1'],
    symptoms: ['Shaking at idle', 'Flashing check engine light'],
    searchTerms: ['misfire', 'spark plug', 'ignition coil'],
  },
  P0420: {
    severity: 'medium',
    causes: ['Worn catalytic converter', 'Faulty downstream O2 sensor', 'Exhaust leak', 'Engine misfire or rich running damaged the converter'],
    symptoms: ['Usually none', 'Failed emissions test', 'Sometimes a rotten egg smell'],
    searchTerms: ['catalyst', 'catalytic converter', 'heated oxygen sensor'],
  },
  P0430: {
    severity: 'medium',
    causes: ['Worn catalytic converter (Bank 2)', 'Faulty downstream O2 sensor', 'Exhaust leak'],
    symptoms: ['Usually none', 'Failed emissions test'],
    searchTerms: ['catalyst', 'catalytic converter', 'heated oxygen sensor'],
  },
  P0442: {
    severity: 'low',
    causes: ['Loose or worn gas cap seal', 'Cracked EVAP hose', 'Leaking purge or vent valve'],
    symptoms: ['None you will feel', 'Possible faint fuel smell'],
    searchTerms: ['evaporative', 'EVAP', 'purge', 'canister'],
  },
  P0455: {
    severity: 'low',
    causes: ['Gas cap missing or not tightened', 'Disconnected EVAP hose', 'Stuck-open vent valve'],
    symptoms: ['Fuel smell', 'Otherwise none'],
    searchTerms: ['evaporative', 'EVAP', 'fuel filler cap'],
  },
  P0456: {
    severity: 'low',
    causes: ['Gas cap seal', 'Tiny crack in an EVAP hose', 'Purge or vent valve leaking'],
    symptoms: ['None'],
    searchTerms: ['evaporative', 'EVAP', 'leak'],
  },
  P0457: {
    severity: 'low',
    causes: ['Gas cap loose or missing'],
    symptoms: ['None. Tighten the cap until it clicks, the light clears after a few drives.'],
    searchTerms: ['fuel filler cap', 'evaporative'],
  },
  P0128: {
    severity: 'low',
    causes: ['Thermostat stuck open', 'Low coolant', 'Faulty coolant temperature sensor'],
    symptoms: ['Weak cabin heat', 'Temperature gauge reads low', 'Lower fuel economy'],
    searchTerms: ['thermostat', 'coolant temperature'],
  },
  P0217: {
    severity: 'high',
    causes: ['Low coolant or leak', 'Failed water pump or thermostat', 'Radiator fan not working'],
    symptoms: ['Overheating', 'Steam', 'Reduced power mode'],
    searchTerms: ['overheat', 'coolant', 'cooling system', 'water pump'],
  },
  P0299: {
    severity: 'medium',
    causes: ['Boost leak (intercooler hose or clamp)', 'Wastegate sticking', 'Turbo wear'],
    symptoms: ['Loss of power', 'Whistling or hissing under boost'],
    searchTerms: ['turbocharger', 'boost', 'charge air cooler', 'wastegate'],
  },
  P0101: {
    severity: 'medium',
    causes: ['Dirty mass air flow sensor', 'Air leak after the sensor', 'Clogged air filter'],
    symptoms: ['Hesitation', 'Rough idle', 'Stalling'],
    searchTerms: ['mass air flow', 'MAF'],
  },
  P0135: {
    severity: 'low',
    causes: ['Failed O2 sensor heater element', 'Blown fuse or wiring fault'],
    symptoms: ['Usually none', 'Slightly worse fuel economy when cold'],
    searchTerms: ['heated oxygen sensor', 'O2 sensor', 'air fuel ratio sensor'],
  },
  P0340: {
    severity: 'high',
    causes: ['Failed camshaft position sensor', 'Wiring or connector fault', 'Timing chain stretch'],
    symptoms: ['Hard starting', 'Stalling', 'No start'],
    searchTerms: ['camshaft position sensor', 'CMP'],
  },
  P0335: {
    severity: 'high',
    causes: ['Failed crankshaft position sensor', 'Wiring fault', 'Damaged reluctor ring'],
    symptoms: ['No start', 'Stalling', 'Tachometer drops to zero'],
    searchTerms: ['crankshaft position sensor', 'CKP'],
  },
  P0401: {
    severity: 'medium',
    causes: ['Carbon-clogged EGR passages', 'Failed EGR valve', 'Faulty EGR pressure sensor'],
    symptoms: ['Pinging under load', 'Failed emissions test'],
    searchTerms: ['EGR', 'exhaust gas recirculation'],
  },
  P0700: {
    severity: 'medium',
    causes: ['The transmission computer stored its own code. Read transmission codes for the detail.'],
    symptoms: ['Harsh or delayed shifts', 'Limp mode'],
    searchTerms: ['transmission', 'diagnostic trouble code'],
  },
  P0562: {
    severity: 'medium',
    causes: ['Weak battery', 'Failing alternator', 'Loose or corroded battery terminals'],
    symptoms: ['Dim lights', 'Slow cranking', 'Electrical glitches'],
    searchTerms: ['charging system', 'battery', 'generator', 'alternator'],
  },
  P0506: {
    severity: 'low',
    causes: ['Dirty throttle body', 'Vacuum leak', 'Idle relearn needed after battery disconnect'],
    symptoms: ['Low or unstable idle', 'Stalling when stopping'],
    searchTerms: ['idle', 'throttle body'],
  },
  P0011: {
    severity: 'medium',
    causes: ['Low or dirty engine oil', 'Sticking oil control (VVT) solenoid', 'Worn timing chain'],
    symptoms: ['Rough idle', 'Rattle on startup'],
    searchTerms: ['variable camshaft timing', 'oil control solenoid', 'camshaft timing'],
  },
  P0016: {
    severity: 'medium',
    causes: ['Stretched timing chain or jumped tooth', 'Faulty cam or crank sensor', 'Low oil pressure'],
    symptoms: ['Rattle on startup', 'Rough running'],
    searchTerms: ['timing chain', 'camshaft position', 'crankshaft position'],
  },
};

const DEFAULT_SEARCH_FROM_TITLE = (title: string) =>
  title
    .replace(/\(.*?\)/g, '')
    .split(/[\/,]/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 3)
    .slice(0, 2);

const severityFor = (code: string): Severity => {
  if (/^P03/.test(code) || /^P021[79]/.test(code) || /^P033|^P034/.test(code)) return 'high';
  if (/^P04[4-5]/.test(code)) return 'low';
  if (/^U/.test(code)) return 'medium';
  return 'medium';
};

export const DTC_LIBRARY: Record<string, DtcInfo> = Object.fromEntries(
  Object.entries(TITLES).map(([code, title]) => {
    const d = DETAILS[code];
    return [
      code,
      {
        title,
        severity: d?.severity ?? severityFor(code),
        causes: d?.causes ?? [],
        symptoms: d?.symptoms ?? [],
        searchTerms: d?.searchTerms ?? DEFAULT_SEARCH_FROM_TITLE(title),
      },
    ];
  }),
);

export const SEVERITY_TEXT: Record<Severity, string> = {
  high: 'Fix soon. Can damage the engine or catalytic converter if ignored.',
  medium: 'Get it checked. Safe to drive short-term in most cases.',
  low: 'Minor. Usually an emissions issue you will not feel.',
  unknown: 'Severity unknown. Check your service manual.',
};
