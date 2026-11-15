import { describe, expect, it } from 'vitest';
import { fileKindOf, isCoverImage, isValidStorageKey, parentKey } from './FileReference';

// Pure file rules (D-09, docs/00-architecture.md §7).

describe('storage keys', () => {
  it('accepts relative "/" keys in Hebrew; refuses absolute paths, drive letters, "\\", "..", empty parts', () => {
    expect(isValidStorageKey('לקוחה א/חורף 2027/נייסי/main.ai')).toBe(true);
    for (const key of ['', '/a', 'C:/a', 'c:a', 'a\b', 'a/../b', '..', 'a//b', './a', 'a/b?', 'a/b*.ai']) {
      expect(isValidStorageKey(key), key).toBe(false);
    }
  });
});

describe('parent folder', () => {
  it('is the key without its last part', () => {
    expect(parentKey('ארנסטר/קיץ 27 רוזס/אילוסטרטור/a.ai')).toBe('ארנסטר/קיץ 27 רוזס/אילוסטרטור');
    expect(parentKey('a.ai')).toBe('');
  });
});

describe('file kinds', () => {
  it('by extension, ignoring case', () => {
    expect(fileKindOf('main.AI')).toEqual({ type: 'illustrator', mime: 'application/illustrator' });
    expect(fileKindOf('תיק.pdf').type).toBe('pdf');
    expect(fileKindOf('front.JPG').type).toBe('image');
    expect(fileKindOf('notes').type).toBe('other');
    expect(isCoverImage('a.webp')).toBe(true);
    expect(isCoverImage('a.ai')).toBe(false);
  });
});
