import { describe, expect, it } from 'vitest';
import { draftFrom, splitTotals, type ScanResult } from './scan';
import { isDone, type Vehicle } from '../db';

const vehicle = {
  id: 7, nickname: 'Explorer', year: 2017, make: 'Ford', model: 'Explorer', odometer: 90000, odometerUpdatedAt: '', templateId: 'x', createdAt: '',
  schedule: [{ id: 'oil', name: 'Engine oil and filter', category: 'Engine' }, { id: 'rotate', name: 'Rotate tires', category: 'Tires' }],
} as unknown as Vehicle;

const base: ScanResult = {
  readable: true, problem: null, docType: 'bill', shop: 'Main St Auto', date: '2026-11-02', odometer: 88123, documentNumber: 'RO-1',
  vehicleOnDocument: null, summary: 'Oil change and rotation', partsTotal: null, laborTotal: null, taxTotal: null, total: null,
  lineItems: [
    { description: 'Synthetic oil 6 qt', category: 'fluid', partNumber: 'XO-5W30', quantity: 6, amount: 48 },
    { description: 'Oil change labor', category: 'labor', partNumber: null, quantity: null, amount: 30 },
    { description: 'Sales tax', category: 'tax', partNumber: null, quantity: null, amount: 3.5 },
  ],
  scheduleItemIds: ['oil', 'rotate', 'made-up'], recommendations: [{ description: 'Front brake pads', estimatedCost: 260, urgency: 'soon' }], notes: null,
};

describe('draftFrom', () => {
  it('fills a bill draft and keeps only schedule ids the car has', () => {
    const d = draftFrom(base, vehicle, '2026-12-04');
    expect(d.kind).toBe('bill');
    expect(d.itemIds).toEqual(['oil', 'rotate']);
    expect(d.odometer).toBe('88123');
    expect(d.total).toBe('81.50'); // summed from lines when no total was printed
    expect(d.recommendations[0]).toMatchObject({ description: 'Front brake pads (soon)', amount: 260 });
    expect(d.saveRecommendations).toBe(true);
  });
  it('prefers the printed total, and falls back to today for an unreadable date', () => {
    const d = draftFrom({ ...base, docType: 'estimate', total: 99.99, date: '11/02/26', odometer: null }, vehicle, '2026-12-04');
    expect(d.kind).toBe('estimate');
    expect(d.total).toBe('99.99');
    expect(d.date).toBe('2026-12-04');
    expect(d.odometer).toBe('');
  });
});

it('splits parts, labor and other', () => {
  const d = draftFrom(base, vehicle, '2026-12-04');
  expect(splitTotals(d.lineItems)).toEqual({ parts: 48, labor: 30, other: 3.5 });
});

it('estimates never count as done maintenance', () => {
  expect(isDone({ status: 'estimate' } as never)).toBe(false);
  expect(isDone({} as never)).toBe(true);
});
