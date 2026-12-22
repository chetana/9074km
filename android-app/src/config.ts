import Constants from 'expo-constants'
import { resolveAppConfig } from './lib/config-core'

type Extra = Record<string, string | undefined>

const extra = ((Constants.expoConfig?.extra ?? {}) as Extra) || {}

// Variables EXPO_PUBLIC_* lues en notation directe (inlinées par Expo au build).
export const appConfig = resolveAppConfig({
	apiUrl: process.env.EXPO_PUBLIC_LYS_API_URL ?? extra.apiUrl,
	logtoEndpoint: process.env.EXPO_PUBLIC_LOGTO_ENDPOINT ?? extra.logtoEndpoint,
	logtoAppId: process.env.EXPO_PUBLIC_LOGTO_APP_ID ?? extra.logtoAppId,
	redirectUri: process.env.EXPO_PUBLIC_LOGTO_REDIRECT_URI ?? extra.redirectUri,
})
