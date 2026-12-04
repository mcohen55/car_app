import { describe, expect, it } from 'vitest';
import realChangelog from '../../CHANGELOG.md?raw';
import { APP_VERSION, parseChangelog, releasesFor } from './release';

const md = `# What's new

Intro.

## Coming next

_Hint for writers._

- Upcoming thing

## 1.1.0 (January 2, 2027)

- Added **bold** feature
- Fixed a bug

## 1.0.0 (December 4, 2026)

The first official release.

- First
`;

describe('changelog', () => {
  it('splits releases and items', () => {
    const r = parseChangelog(md);
    expect(r.map((x) => x.version)).toEqual([null, '1.1.0', '1.0.0']);
    expect(r[1].items).toEqual(['Added **bold** feature', 'Fixed a bug']);
    expect(r[2].notes).toEqual(['The first official release.']);
    expect(r[0].notes).toEqual([]);
  });

  it('hides "Coming next" in the real app', () => {
    expect(releasesFor('production', md).map((x) => x.version)).toEqual(['1.1.0', '1.0.0']);
    expect(releasesFor('test', md)[0].title).toBe('Coming next');
  });

  it('the real CHANGELOG has an entry for the current package version', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(parseChangelog(realChangelog).some((r) => r.version === APP_VERSION)).toBe(true);
  });
});
