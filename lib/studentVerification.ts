/**
 * Shared student identity verification helpers for unauthenticated endpoints
 * (Student Portal lookup & LINE Bot account binding) to enforce PDPA protection.
 */

const THAI_PREFIX_REGEX = /^(นางสาว|เด็กชาย|เด็กหญิง|น\.ส\.|ด\.ช\.|ด\.ญ\.|นาย|นาง)\s*/i;

/**
 * Normalizes a student name by stripping common Thai honorific prefixes,
 * collapsing whitespace, and lowercasing.
 */
export function stripThaiNamePrefix(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(THAI_PREFIX_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Checks whether a caller-supplied verification input has minimum length
 * after stripping Thai prefixes and spaces.
 */
export function isValidStudentVerifyInput(raw: string): boolean {
  return stripThaiNamePrefix(raw).length >= 2;
}

/**
 * Verifies caller-supplied Thai/English student name against the stored full name.
 *
 * Prevents weak 2–3 character prefix brute-forcing while keeping legitimate
 * first-name or surname lookups working:
 *  - Full normalized name match
 *  - Exact match on any space-separated name token (first name or surname, >= 2 chars)
 *  - Prefix match only when input has >= 5 characters (or >= full token length)
 */
export function matchesStudentNameVerification(fullName: string, verifyInput: string): boolean {
  const cleanFull = stripThaiNamePrefix(fullName);
  const cleanInput = stripThaiNamePrefix(verifyInput);
  if (!cleanFull || cleanInput.length < 2) return false;
  if (cleanFull === cleanInput) return true;

  const tokens = cleanFull.split(' ').filter(Boolean);
  return tokens.some((token) => {
    if (token === cleanInput) return true;
    return cleanInput.length >= 5 && token.startsWith(cleanInput);
  });
}
