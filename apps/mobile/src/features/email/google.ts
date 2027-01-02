import { GoogleSignin, isErrorWithCode, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { ApiError, GOOGLE_WEB_CLIENT_ID } from '../../lib';
import { googleError } from '../auth';

/** Read only: Altus can't send, change or delete mail with it. */
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

/** Google won't give access without the person: they removed it, or it expired. */
export class ReconnectNeeded extends ApiError {
  constructor() {
    super('GMAIL_RECONNECT', 'Google needs you to connect Gmail again.');
  }
}

function chooseMailbox(address?: string): void {
  // The account is named so that a silent sign-in never falls back to the one used for Altus.
  GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, scopes: [GMAIL_SCOPE], ...(address ? { accountName: address } : {}) });
}

/**
 * Shows Google's account picker and asks for read access to that mailbox. Resolves its address, or
 * null if the person backed out. The mailbox can be another Google account than the Altus sign-in.
 */
export async function connectGmail(): Promise<string | null> {
  let response;
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    chooseMailbox();
    // Without this Google silently reuses the last account instead of showing the picker.
    await GoogleSignin.signOut().catch(() => undefined);
    response = await GoogleSignin.signIn();
  } catch (e) {
    throw googleError(e);
  }
  if (!isSuccessResponse(response)) return null;
  // Google lets people sign in and leave the mail box unticked.
  if (!response.data.scopes.includes(GMAIL_SCOPE)) {
    throw new ApiError('GMAIL_SCOPE', 'Google didn’t give access to Gmail. Connect again and allow “View your email messages”.');
  }
  return response.data.user.email;
}

/** An access token for the connected mailbox, without showing anything. Lasts about an hour; Android caches it. */
export async function gmailToken(address: string): Promise<string> {
  chooseMailbox(address);
  let response;
  try {
    response = await GoogleSignin.signInSilently();
  } catch (e) {
    throw googleError(e);
  }
  const same = response.type === 'success' && response.data.user.email.toLowerCase() === address.toLowerCase();
  if (!same || !response.data?.scopes.includes(GMAIL_SCOPE)) throw new ReconnectNeeded();
  try {
    return (await GoogleSignin.getTokens()).accessToken;
  } catch (e) {
    // A network failure passes; anything else means Google wants the person (it can't ask with no app open).
    throw isErrorWithCode(e) && String(e.code) === NETWORK_ERROR ? googleError(e) : new ReconnectNeeded();
  }
}

/** Android's CommonStatusCodes.NETWORK_ERROR, as the native module reports it. */
const NETWORK_ERROR = '7';

/** Gmail refused this token: the next gmailToken() fetches a new one instead of the cached one. */
export async function forgetToken(token: string): Promise<void> {
  await GoogleSignin.clearCachedAccessToken(token).catch(() => undefined);
}

/** Turn off: gives the access back to Google too, best effort (it can also be removed in the Google account). */
export async function disconnectGmail(address: string): Promise<void> {
  try {
    chooseMailbox(address);
    const response = await GoogleSignin.signInSilently();
    if (response.type === 'success' && response.data.user.email.toLowerCase() === address.toLowerCase()) await GoogleSignin.revokeAccess();
  } catch {
    // Offline, or already removed: capture is off on this phone either way.
  }
}
