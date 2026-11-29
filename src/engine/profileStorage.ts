let account: string | undefined;
const listeners = new Set<(key: string) => void>();

export const activeProfile = () => account;
export function selectProfile(userId: string | undefined) {
  account = userId;
}

export const profileKey = (key: string, userId: string | undefined) =>
  userId ? `chudgames.profile.${userId}.${key}` : key;

export const readProfileText = (key: string) => localStorage.getItem(profileKey(key, account));

export function writeProfileText(key: string, value: string) {
  const localKey = profileKey(key, account);
  if (localStorage.getItem(localKey) === value) return;
  localStorage.setItem(localKey, value);
  notifyProfileWrite(account, key);
}

export function notifyProfileWrite(userId: string | undefined, key: string) {
  if (userId && account === userId) for (const listener of listeners) listener(key);
}

export function onProfileWrite(listener: (key: string) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
