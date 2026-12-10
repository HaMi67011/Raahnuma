const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const LOCAL_ORIGIN = 'https://raahnuma.local';

export function getSafeLocalPath(value: string | null | undefined, fallback = '/'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
  if (value.includes('\\') || CONTROL_CHARACTERS.test(value)) return fallback;

  try {
    const decoded = decodeURIComponent(value);
    if (decoded.startsWith('//') || decoded.includes('\\') || CONTROL_CHARACTERS.test(decoded)) {
      return fallback;
    }

    const url = new URL(value, LOCAL_ORIGIN);
    if (url.origin !== LOCAL_ORIGIN) return fallback;
    return value;
  } catch {
    return fallback;
  }
}

export function buildOAuthCallbackUrl(origin: string, next: string): string {
  const url = new URL('/auth/callback', origin);
  url.searchParams.set('next', getSafeLocalPath(next));
  return url.toString();
}
