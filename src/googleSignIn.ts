import { TurboModuleRegistry } from 'react-native';
import { HttpError, oauthExchange } from './api';

const GOOGLE_WEB_CLIENT_ID = '570066117191-b0ob663u6klf2a7v80381h570jsagkqe.apps.googleusercontent.com';
let configured = false;

export async function chooseGoogleAccount(mode: 'account-list' | 'google-dialog' = 'google-dialog') {
  if (!TurboModuleRegistry.get('NitroModules')) {
    throw new Error('Google sign-in needs the latest LitLoop Android APK.');
  }

  const {
    GoogleOneTapSignIn,
    isCancelledResponse,
    isSuccessResponse,
    isNoSavedCredentialFoundResponse,
    isErrorWithCode,
    statusCodes,
  } = await import('react-native-nitro-google-signin');
  if (!configured) {
    GoogleOneTapSignIn.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
    configured = true;
  }

  let token: string;
  try {
    await GoogleOneTapSignIn.checkPlayServices();
    // Use the explicit Google button flow for a user-initiated sign-in.
    let response =
      mode === 'google-dialog'
        ? await GoogleOneTapSignIn.presentExplicitSignIn()
        : await GoogleOneTapSignIn.createAccount();
    if (mode === 'google-dialog' && isNoSavedCredentialFoundResponse(response)) {
      response = await GoogleOneTapSignIn.createAccount();
    }
    if (isCancelledResponse(response)) return null;
    if (!isSuccessResponse(response) || !response.data.idToken) {
      throw new Error(
        'No Google account was returned. Add a Google account in Android settings and try again.',
      );
    }
    token = response.data.idToken;
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) return null;
      if (error.code === statusCodes.DEVELOPER_ERROR) {
        throw new Error(
          'Google rejected the app registration (DEVELOPER_ERROR). Check the Android OAuth package and signing certificate.',
        );
      }
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error('Update Google Play services and try again.');
      }
    }
    if (isErrorWithCode(error) && error.code === statusCodes.ONE_TAP_START_FAILED) {
      throw new Error(
        'Android could not open Google sign-in (ONE_TAP_START_FAILED). You can try the other Google dialog.',
      );
    }
    throw error;
  }

  try {
    try {
      return await oauthExchange(token);
    } catch (error) {
      if (
        !(error instanceof TypeError) &&
        !(error instanceof HttpError && [502, 503, 504].includes(error.status))
      ) {
        throw error;
      }
      return await oauthExchange(token);
    }
  } catch (error) {
    if (error instanceof HttpError) {
      throw new Error(
        error.status === 401
          ? 'Google sign-in expired or could not be verified. Choose your account again.'
          : error.status === 403
            ? 'This LitLoop account is inactive.'
            : 'LitLoop could not complete Google sign-in. Try again. (HTTP ' + error.status + ')',
      );
    }
    throw error;
  }
}
