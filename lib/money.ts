// Shared money formatter for the portal pages. Enforced by: lib/payClient.test.ts ("formatCents").

/** Integer cents → "$4,800" / "$466.67"; never a float division, never a locale-dependent symbol. */
export function formatCents(cents: number): string {
  const dollars = Math.floor(cents / 100);
  const remainder = cents % 100;
  const whole = dollars.toLocaleString("en-US");
  return remainder === 0 ? `$${whole}` : `$${whole}.${String(remainder).padStart(2, "0")}`;
}
