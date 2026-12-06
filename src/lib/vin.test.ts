import { describe, expect, it } from 'vitest';
import { cleanVin, isVin, parseVpic, titleCase } from './vin';

describe('vin', () => {
  it('cleans and checks', () => {
    expect(cleanVin(' 1fm5k8ht4hga1234-5 ')).toBe('1FM5K8HT4HGA12345');
    expect(isVin('1FM5K8HT4HGA12345')).toBe(true);
    expect(isVin('1FM5K8HT4HGA1234')).toBe(false);
  });
  it('title-cases makes', () => {
    expect(titleCase('FORD')).toBe('Ford');
    expect(titleCase('MERCEDES-BENZ')).toBe('Mercedes-Benz');
    expect(titleCase('BMW')).toBe('BMW');
  });
  it('parses a vPIC row', () => {
    expect(parseVpic({ ModelYear: '2017', Make: 'FORD', Model: 'Explorer', Trim: 'Platinum', DisplacementL: '3.5', EngineCylinders: '6', EngineModel: 'EcoBoost' })).toEqual({
      year: 2017, make: 'Ford', model: 'Explorer', trim: 'Platinum', engine: '3.5L EcoBoost V6',
    });
    expect(parseVpic({ ModelYear: '', Make: '', Model: '' })).toBeUndefined();
  });
});
