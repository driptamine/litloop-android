import { TurboModuleRegistry } from 'react-native';
import { oauthExchange } from './api';

const GOOGLE_WEB_CLIENT_ID = '570066117191-b0ob663u6klf2a7v80381h570jsagkqe.apps.googleusercontent.com';
let configured = false;

export async function chooseGoogleAccount() {
  if (!TurboModuleRegistry.get('NitroModules')) {
    throw new Error('Google sign-in needs the latest LitLoop Android APK.');
  }

  const { GoogleOneTapSignIn, isCancelledResponse, isSuccessResponse } = await import('react-native-nitro-google-signin');
  if (!configured) {
    GoogleOneTapSignIn.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
    configured = true;
  }

  await GoogleOneTapSignIn.checkPlayServices();
  const response = await GoogleOneTapSignIn.presentExplicitSignIn();
  if (isCancelledResponse(response)) return null;
  if (!isSuccessResponse(response) || !response.data.idToken) {
    throw new Error('Google did not return an ID token.');
  }
  return oauthExchange(response.data.idToken);
}
