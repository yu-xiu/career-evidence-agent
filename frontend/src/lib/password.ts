/** Sign-up password rules. Sign in must not apply these to existing accounts. */

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 72;

const LETTER = /\p{L}/u;
const SYMBOL = /[^\p{L}\p{N}\s]/u;

const COMMON_PASSWORDS = new Set(
  [
    "password",
    "password1",
    "password12",
    "password123",
    "password1234",
    "password12345",
    "password123456",
    "passw0rd",
    "12345678",
    "123456789",
    "1234567890",
    "123456789012",
    "qwertyuiop",
    "qwerty123",
    "qwerty1234",
    "qwerty12345",
    "qwerty123456",
    "letmein",
    "welcome",
    "welcome123",
    "admin123",
    "iloveyou",
    "monkey",
    "dragon",
    "master",
    "abc123",
    "abc123456",
    "11111111",
    "00000000",
    "daresume",
    "daresume123",
  ].map((value) => value.toLowerCase()),
);

export const SIGNUP_PASSWORD_HINT = "At least one letter, and at least one symbol.";

function folded(password: string): string {
  return password.toLowerCase().replace(/\s+/g, "");
}

function variants(password: string): string[] {
  const lower = password.toLowerCase();
  const nospace = folded(password);
  const alnum = lower.replace(/[^\p{L}\p{N}]+/gu, "");
  return [...new Set([lower, nospace, alnum])];
}

function isCommonPassword(password: string, email: string): boolean {
  const forms = variants(password);
  if (forms.some((form) => COMMON_PASSWORDS.has(form))) return true;
  const local = (email.split("@")[0] ?? "").toLowerCase().replace(/\s+/g, "");
  if (local.length >= 4 && forms.some((form) => form.includes(local))) return true;
  const distinct = new Set(folded(password)).size;
  return distinct > 0 && distinct < 4;
}

/** Returns a user-facing reason, or null if the password may be submitted. */
export function signupPasswordIssue(password: string, email: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return "Use at least 12 characters.";
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return "Use at most 72 characters.";
  }
  if (!LETTER.test(password)) {
    return "Include at least one letter. A passphrase is fine.";
  }
  if (!SYMBOL.test(password)) {
    return "Include a symbol, such as ! ? or #. Spaces alone are not enough.";
  }
  if (isCommonPassword(password, email)) {
    return "That password is too common. Choose another.";
  }
  return null;
}

export function signInBackoffMs(failures: number): number {
  if (failures < 3) return 0;
  return Math.min(16_000, 1000 * 2 ** (failures - 3));
}

export function mapAuthError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : "";
  const message = raw.toLowerCase();
  if (!message) return fallback;

  if (message.includes("invalid login credentials")) return "Email or password is wrong.";
  if (message.includes("email not confirmed")) {
    return "Check your email for the 6-digit code, then try again.";
  }
  if (message.includes("user already registered") || message.includes("already been registered")) {
    return "An account with that email already exists. Sign in instead.";
  }
  if (message.includes("weak") || message.includes("pwned") || message.includes("leaked") || message.includes("password is known")) {
    return "That password is too common. Choose another.";
  }
  if (message.includes("password should be at least")) {
    return "Use at least 12 characters.";
  }
  if (
    message.includes("rate limit") ||
    message.includes("over_request_rate_limit") ||
    message.includes("over_email_send_rate_limit") ||
    message.includes("for security purposes")
  ) {
    return "Too many attempts. Wait a few seconds, then try again.";
  }
  if (message.includes("token") && (message.includes("invalid") || message.includes("expired"))) {
    return "That code did not match. Try again.";
  }
  if (message.includes("unable to validate email") || message.includes("invalid email")) {
    return "Enter a valid email address.";
  }
  return raw || fallback;
}
