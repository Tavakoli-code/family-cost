import {
  generateInvitationCode,
  normalizeInvitationCode,
} from './invitation-code';
import {
  INVITATION_CODE_ALPHABET,
  INVITATION_CODE_LENGTH,
} from './invitations.constants';

describe('invitation code alphabet', () => {
  it('has no duplicates and none of the ambiguous characters', () => {
    expect(new Set(INVITATION_CODE_ALPHABET).size).toBe(INVITATION_CODE_ALPHABET.length);
    for (const ambiguous of '01IOL') {
      expect(INVITATION_CODE_ALPHABET).not.toContain(ambiguous);
    }
    expect(INVITATION_CODE_ALPHABET).toMatch(/^[A-Z2-9]+$/);
  });
});

describe('generateInvitationCode', () => {
  it('returns 8 characters from the alphabet', () => {
    for (let i = 0; i < 500; i++) {
      const code = generateInvitationCode();
      expect(code).toHaveLength(INVITATION_CODE_LENGTH);
      expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{8}$/);
    }
  });

  it('does not repeat in a realistic sample', () => {
    const codes = new Set(Array.from({ length: 2000 }, generateInvitationCode));
    expect(codes.size).toBe(2000);
  });

  it('uses the whole alphabet', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) for (const ch of generateInvitationCode()) seen.add(ch);
    expect(seen.size).toBe(INVITATION_CODE_ALPHABET.length);
  });
});

describe('normalizeInvitationCode', () => {
  it.each([
    ['ABCDEFGH', 'ABCDEFGH'],
    ['abcdefgh', 'ABCDEFGH'],
    [' abcd-efgh ', 'ABCDEFGH'],
    ['ABCD EFGH', 'ABCDEFGH'],
    ['abcd - efgh', 'ABCDEFGH'],
    ['2345-6789', '23456789'],
  ])('cleans %p', (raw, expected) => {
    expect(normalizeInvitationCode(raw)).toBe(expected);
  });

  it.each([
    ['too short', 'ABCDEFG'],
    ['too long', 'ABCDEFGHJ'],
    ['empty', ''],
    ['ambiguous 0', 'ABCDEFG0'],
    ['ambiguous O', 'ABCDEFGO'],
    ['ambiguous 1', 'ABCDEFG1'],
    ['ambiguous I', 'ABCDEFGI'],
    ['ambiguous L', 'ABCDEFGL'],
    ['symbols', 'ABCDEF!H'],
    ['regex characters', '.*.*.*.*'],
  ])('returns null for %s', (_name, raw) => {
    expect(normalizeInvitationCode(raw)).toBeNull();
  });
});