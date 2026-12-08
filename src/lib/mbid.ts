/** A MusicBrainz id from a server or a tag, lower case, or undefined when it isn't one (blank, or several joined). */
export function mbidOf(v: unknown): string | undefined {
  const id = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : undefined;
}
