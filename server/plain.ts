// What people may read when something fails. Raw text from Jira, Teamwork Graph or Forge SQL goes to the log only.

/** An error written for people: its message is shown as it is. */
export class Plain extends Error {}

/** The person has not yet allowed PARITY to act for them. This error must leave the resolver as it is: Forge answers it with its consent prompt. */
export const needsConsent = (e: any): boolean => e?.name === 'NEEDS_AUTHENTICATION_ERR' || e?.constructor?.name === 'NeedsAuthenticationError';

export function say(e: any): string {
  if (e instanceof Plain) return e.message;
  if (e?.from === 'graph') return 'Teamwork Graph did not answer.';
  const s = Number(e?.status);
  if (!s) return 'PARITY could not finish this. Reload the page and try again.';
  if (s === 401 || s === 403) return 'Jira did not allow this. Check that you are an administrator of this site, then try again.';
  if (s === 404) return 'Jira could not find this item. It may have been deleted.';
  if (s === 429) return 'Jira is busy. Wait a minute, then try again.';
  return s >= 500 ? 'Jira did not answer. Try again in a minute.' : 'Jira did not accept this change. Reload the page and try again.';
}
