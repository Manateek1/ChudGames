export const PIRATES_KEY = "pirates.empire.v1";
export const PIRATES_GRAPHICS = "pirates.graphics";
export function describeEmpire(raw: string) {
  try {
    const { version, name, bank, xp, saved } = JSON.parse(raw);
    if (version === 1 && typeof name === "string" && [bank, xp, saved].every(Number.isFinite))
      return (
        name +
        " · Level " +
        (1 + Math.floor(xp / 100)) +
        " · " +
        bank.toLocaleString() +
        " coins · " +
        new Date(saved).toLocaleString()
      );
  } catch {
    /* Skip invalid backups. */
  }
  return "";
}
