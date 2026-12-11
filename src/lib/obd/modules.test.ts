import { describe, expect, it } from 'vitest';
import { failureTypeText, moduleCodeState, modulesFor, parseUdsDtcs, statusBits } from './modules';
import { parseDtcResponse } from './dtc';
import { glossaryFor, plainSummary } from './plain';

describe('module trouble codes (UDS 19 02)', () => {
  it('reads codes from a single-frame reply', () => {
    expect(parseUdsDtcs('59020D40401309\r>')).toEqual([{ code: 'C0040', failureType: '13', status: '09' }]);
  });
  it('reads a multi-frame reply with two codes', () => {
    const raw = '00B\r0:59020D404013\r1:09805011080000\r>';
    expect(parseUdsDtcs(raw)?.map((c) => c.code)).toEqual(['C0040', 'B0050']);
  });
  it('treats an empty list as no codes, and a refusal or silence as no answer', () => {
    expect(parseUdsDtcs('59020D\r>')).toEqual([]);
    expect(parseUdsDtcs('7F1911\r>')).toBeNull();
    expect(parseUdsDtcs('NO DATA\r>')).toBeNull();
  });
  it('skips a "busy, wait" reply before the answer', () => {
    expect(parseUdsDtcs('7F1978\r59020D80501108\r>')?.[0].code).toBe('B0050');
  });
  it('describes status and failure type', () => {
    expect(moduleCodeState('09')).toBe('active');
    expect(moduleCodeState('08')).toBe('stored');
    expect(moduleCodeState('04')).toBe('pending');
    expect(statusBits('09')).toEqual(['failing right now', 'confirmed (stored)']);
    expect(failureTypeText('13')).toMatch(/open/);
  });
  it('only knows Ford-family addresses for now', () => {
    expect(modulesFor('Ford').length).toBeGreaterThan(5);
    expect(modulesFor('Honda')).toEqual([]);
  });
});

describe('permanent codes (Mode 0A)', () => {
  it('parses a 4A reply', () => {
    expect(parseDtcResponse('4A010133\r>', '4A')).toEqual(['P0133']);
    expect(parseDtcResponse('4A00\r>', '4A')).toEqual([]);
  });
});

describe('plain English', () => {
  it('keeps acronyms and explains jargon', () => {
    expect(plainSummary('P0133', 'O2 sensor slow response (Bank 1 Sensor 1)', true)).toContain('O2 sensor slow response');
    expect(glossaryFor('O2 sensor slow response (Bank 1 Sensor 1)').map((g) => g.term)).toEqual(['Bank 1', 'Sensor 1', 'O2 sensor']);
  });
});
