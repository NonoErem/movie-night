const KEY = 'movie-night.invite';

/**
 * Keeps the code from an invite link until it has been used. The code is after "#",
 * which browsers never send to a server, so it does not end up in server logs.
 */
export function rememberInvite(hash = location.hash): void {
  const code = new URLSearchParams(hash.slice(1)).get('invite');
  if (!code) return;
  localStorage.setItem(KEY, code);
  history.replaceState(null, '', location.pathname + location.search);
}

export const pendingInvite = () => localStorage.getItem(KEY);
export const forgetInvite = () => localStorage.removeItem(KEY);
