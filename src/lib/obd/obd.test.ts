import { describe, expect, it } from 'vitest';
import { PIDS, cleanLines, decodeMonitorStatus, decodePid, decodeVin, instantMpg } from './pids';
import { bytesToCode, explainCode, parseDtcResponse } from './dtc';
import { parseSupported } from './elm327';

describe('PID decoding', () => {
  it('decodes RPM with and without spaces', () => {
    expect(decodePid(PIDS.rpm, '41 0C 1A F8\r\r>')).toBe(1726);
    expect(decodePid(PIDS.rpm, '410C1AF8\r>')).toBe(1726);
  });
  it('decodes coolant temp and speed', () => {
    expect(decodePid(PIDS.coolant, '41057B>')).toBe(83);
    expect(decodePid(PIDS.speed, 'SEARCHING...\r410D3C\r>')).toBe(60);
  });
  it('returns null for NO DATA', () => {
    expect(decodePid(PIDS.rpm, 'NO DATA\r>')).toBeNull();
  });
  it('uses the first ECU when several answer', () => {
    expect(decodePid(PIDS.speed, '410D32\r410D32\r>')).toBe(50);
  });
  it('strips multi-frame indexes', () => {
    expect(cleanLines('014\r0: 49 02 01\r1: 31 46\r>')).toEqual(['014', '490201', '3146']);
  });
});

describe('monitor status (emissions readiness)', () => {
  it('reads MIL, code count and incomplete monitors', () => {
    // A=0x82: MIL on, 2 codes. B=0x07: misfire/fuel/components supported, all complete.
    // C=0x65: catalyst, evap, O2, O2 heater supported. D=0x04: evap incomplete.
    const s = decodeMonitorStatus('4101820765 04>'.replace(' ', ''))!;
    expect(s.milOn).toBe(true);
    expect(s.dtcCount).toBe(2);
    expect(s.monitors.find((m) => m.name === 'Evaporative system')?.ready).toBe(false);
    expect(s.monitors.find((m) => m.name === 'Catalyst')?.ready).toBe(true);
    expect(s.monitors).toHaveLength(7);
  });
});

describe('VIN', () => {
  it('decodes a multi-frame CAN VIN', () => {
    const raw = '014\r0:490201314654\r1:4D553841484A4C\r2:41313233343536\r>';
    expect(decodeVin(raw)).toBe('1FTMU8AHJLA123456');
  });
});

describe('trouble codes', () => {
  it('converts bytes to codes', () => {
    expect(bytesToCode(0x01, 0x33)).toBe('P0133');
    expect(bytesToCode(0x04, 0x20)).toBe('P0420');
    expect(bytesToCode(0xc1, 0x00)).toBe('U0100');
    expect(bytesToCode(0x41, 0x23)).toBe('C0123');
    expect(bytesToCode(0x00, 0x00)).toBeNull();
  });
  it('parses a CAN response with a count byte', () => {
    expect(parseDtcResponse('43020133 0442\r>'.replace(' ', ''))).toEqual(['P0133', 'P0442']);
  });
  it('parses a CAN response with zero codes', () => {
    expect(parseDtcResponse('4300\r>')).toEqual([]);
  });
  it('parses older-protocol responses padded with zeros', () => {
    expect(parseDtcResponse('43 01 33 04 20 00 00\r>')).toEqual(['P0133', 'P0420']);
  });
  it('parses a multi-frame CAN response', () => {
    const raw = '00A\r0: 43 04 01 33 04 20\r1: 03 01 01 71 00 00\r>';
    expect(parseDtcResponse(raw)).toEqual(['P0133', 'P0420', 'P0301', 'P0171']);
  });
  it('parses pending codes (mode 07)', () => {
    expect(parseDtcResponse('47010301\r>', '47')).toEqual(['P0301']);
  });
  it('explains known and manufacturer codes', () => {
    expect(explainCode('p0420').title).toMatch(/Catalyst/);
    expect(explainCode('P0420').causes.length).toBeGreaterThan(0);
    const mfr = explainCode('P1450');
    expect(mfr.generic).toBe(false);
    expect(mfr.known).toBe(false);
  });
});

describe('supported PIDs and MPG', () => {
  it('reads the supported bitmap', () => {
    const s = parseSupported('4100BE3EB813\r>', 0);
    expect(s.has('0C')).toBe(true);
    expect(s.has('0D')).toBe(true);
    expect(s.has('05')).toBe(true);
    expect(s.has('02')).toBe(false);
  });
  it('computes instant MPG', () => {
    expect(instantMpg(100, 20)!).toBeCloseTo(38.59, 1);
    expect(instantMpg(0, 5)).toBe(0);
    expect(instantMpg(50, 0)).toBeNull();
  });
});
