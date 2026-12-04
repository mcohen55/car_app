import { describe, expect, it } from 'vitest';
import { pagePath, youtubeId } from './pageImages';

describe('youtubeId', () => {
  it('reads the common link shapes', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=abc123XYZ_-&t=40')).toBe('abc123XYZ_-');
    expect(youtubeId('https://youtu.be/abc123XYZ_-?si=x')).toBe('abc123XYZ_-');
    expect(youtubeId('https://m.youtube.com/watch?v=abc123XYZ_-')).toBe('abc123XYZ_-');
    expect(youtubeId('https://www.youtube.com/shorts/abc123XYZ_-')).toBe('abc123XYZ_-');
    expect(youtubeId('https://www.youtube-nocookie.com/embed/abc123XYZ_-')).toBe('abc123XYZ_-');
  });
  it('ignores other sites and junk', () => {
    expect(youtubeId('https://vimeo.com/12345')).toBeUndefined();
    expect(youtubeId('https://www.youtube.com/channel/UCxyz')).toBeUndefined();
    expect(youtubeId('not a url')).toBeUndefined();
  });
});

describe('pagePath', () => {
  it('puts the owner id first, as the storage rules require', () => {
    expect(pagePath('u1', 'm1', 12)).toBe('u1/m1/12.jpg');
  });
});
