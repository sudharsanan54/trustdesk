/** Only a page on this site. Anything else could send people to a copy of it. */
export function safePath(value: string | null | undefined): string {
  const base = 'https://site.invalid';
  if (!value?.startsWith('/') || !URL.canParse(value, base)) return '/companies';
  const { origin, pathname, search } = new URL(value, base);
  // Browsers shorten "/.//evil.example" to "//evil.example", which is another site.
  const ours = origin === base && !pathname.startsWith('//') && !pathname.startsWith('/auth/');
  return ours ? pathname + search : '/companies';
}
