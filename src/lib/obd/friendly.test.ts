import { describe, expect, it } from 'vitest';
import { friendlyBleError } from './elm327';

describe('friendlyBleError', () => {
  it('stays quiet when the user cancels the picker', () => {
    expect(friendlyBleError(new Error('User cancelled the requestDevice() chooser.'))).toBe('');
  });
  it('explains a bare numeric code from an iPhone Bluetooth browser', () => {
    expect(friendlyBleError(new Error('2'))).toMatch(/Bluetooth isn’t ready \(code 2\)/);
    expect(friendlyBleError('2')).toMatch(/Settings › Bluefy/);
  });
  it('keeps the car-side messages as they are', () => {
    const m = 'The adapter could not talk to the car. Turn the ignition on (or start the engine) and try again.';
    expect(friendlyBleError(new Error(m))).toBe(m);
  });
  it('never shows an empty or raw message', () => {
    expect(friendlyBleError(new Error('weird'))).toMatch(/Couldn’t connect to the adapter \(weird\)/);
  });
});
