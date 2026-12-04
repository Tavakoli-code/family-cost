import {
  lowercase,
  normalizeName,
  normalizeNote,
  toBoolean,
} from './transforms';

type Transform = (params: { value: unknown }) => unknown;
const run = (fn: Transform, value: unknown) => fn({ value });

describe('normalizeName', () => {
  it('trims and collapses whitespace', () => {
    expect(run(normalizeName, '  Home \t  cash\n')).toBe('Home cash');
  });
  it('leaves other types alone so validation can reject them', () => {
    expect(run(normalizeName, 5)).toBe(5);
    expect(run(normalizeName, null)).toBeNull();
  });
});

describe('toBoolean', () => {
  it('converts only "true" and "false"', () => {
    expect(run(toBoolean, 'true')).toBe(true);
    expect(run(toBoolean, 'false')).toBe(false);
    expect(run(toBoolean, 'yes')).toBe('yes');
    expect(run(toBoolean, '')).toBe('');
  });
});

describe('lowercase', () => {
  it('lowercases strings', () => {
    expect(run(lowercase, '00000000-0000-4000-8000-0000000000AB')).toBe(
      '00000000-0000-4000-8000-0000000000ab',
    );
  });
  it('leaves other types alone', () => {
    expect(run(lowercase, 7)).toBe(7);
    expect(run(lowercase, undefined)).toBeUndefined();
  });
});

describe('normalizeNote', () => {
  it('trims the edges and keeps inner text', () => {
    expect(run(normalizeNote, '  Vegetables and bread  ')).toBe(
      'Vegetables and bread',
    );
  });
  it('unifies line endings and keeps several lines', () => {
    expect(run(normalizeNote, 'one\r\ntwo\rthree\nfour')).toBe(
      'one\ntwo\nthree\nfour',
    );
  });
  it('turns a blank note into "no note"', () => {
    expect(run(normalizeNote, '')).toBeUndefined();
    expect(run(normalizeNote, '  \n\t ')).toBeUndefined();
  });
  it('leaves other types alone so validation can reject them', () => {
    expect(run(normalizeNote, 5)).toBe(5);
    expect(run(normalizeNote, null)).toBeNull();
  });
});
