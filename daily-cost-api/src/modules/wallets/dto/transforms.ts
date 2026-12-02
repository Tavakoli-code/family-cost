/** Trims and collapses runs of whitespace: "  Home   cash " -> "Home cash". */
export const normalizeName = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value;

/** "true" / "false" -> boolean; anything else is left alone so IsBoolean rejects it. */
export const toBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;
