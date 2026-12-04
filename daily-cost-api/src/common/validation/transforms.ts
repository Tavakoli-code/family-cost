export const normalizeName = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value;

export const toBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export const lowercase = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.toLowerCase() : value;

export const normalizeNote = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const note = value.replace(/\r\n?/g, '\n').trim();
  return note === '' ? undefined : note;
};
