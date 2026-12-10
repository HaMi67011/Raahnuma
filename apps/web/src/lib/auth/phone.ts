export function normalizePakistanPhone(input: string): string | null {
  const compact = input.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;

  let nationalNumber: string;
  if (/^03\d{9}$/.test(compact)) {
    nationalNumber = compact.slice(1);
  } else if (/^92\d{10}$/.test(compact)) {
    nationalNumber = compact.slice(2);
  } else if (/^\+92\d{10}$/.test(compact)) {
    nationalNumber = compact.slice(3);
  } else {
    return null;
  }

  if (!/^3\d{9}$/.test(nationalNumber)) return null;
  return `+92${nationalNumber}`;
}
