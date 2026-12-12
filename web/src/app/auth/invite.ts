const KEY = 'movie-night.invite';
const GROUP_KEY = 'movie-night.group-code';

/**
 * Keeps the codes from an invite link (#invite=...) or a group link (#group=...) until they have been
 * used. They are after "#", which browsers never send to a server, so they do not end up in server logs.
 */
export function rememberInvite(hash = location.hash): void {
  const params = new URLSearchParams(hash.slice(1));
  const invite = params.get('invite');
  const group = params.get('group');
  if (invite) localStorage.setItem(KEY, invite);
  if (group) localStorage.setItem(GROUP_KEY, group);
  if (invite || group) history.replaceState(null, '', location.pathname + location.search);
}

export const pendingInvite = () => localStorage.getItem(KEY);
export const forgetInvite = () => localStorage.removeItem(KEY);
export const pendingGroup = () => localStorage.getItem(GROUP_KEY);
export const forgetGroup = () => localStorage.removeItem(GROUP_KEY);

/** The address that lets someone in and puts them in the group, once they have chosen a name. */
export const groupLink = (code: string, origin = location.origin) => `${origin}/#group=${encodeURIComponent(code)}`;
