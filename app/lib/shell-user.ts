/** One full name, split for the greeting and the avatar's initial. */
export function shellUser(name: string, role: string) {
  const [firstName = '', ...rest] = name.trim().split(/\s+/);
  return { firstName, lastName: rest.join(' '), role, avatarUrl: null };
}
