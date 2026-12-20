// Configuration pure de l'app (testable sans Expo) : URL API + endpoints Logto.
export interface RawConfigInput {
	apiUrl?: string | null
	logtoEndpoint?: string | null
	logtoAppId?: string | null
	redirectUri?: string | null
}

export interface AppConfig {
	apiUrl: string
	logtoBase: string
	issuer: string
	discoveryUrl: string
	logtoAppId: string
	redirectUri: string
	valid: boolean
	errors: string[]
}

function trimSlash(s: string): string {
	return s.trim().replace(/\/+$/, '')
}

export function resolveAppConfig(input: RawConfigInput): AppConfig {
	const errors: string[] = []
	const apiRaw = trimSlash(input.apiUrl || 'https://lys.chetana.fr')
	const apiUrl = apiRaw || 'https://lys.chetana.fr'
	if (!/^https?:\/\//i.test(apiUrl)) errors.push('EXPO_PUBLIC_LYS_API_URL invalide (http/https attendu)')

	const rawEndpoint = trimSlash(input.logtoEndpoint || '')
	const logtoBase = rawEndpoint.replace(/\/oidc$/i, '').replace(/\/+$/, '')
	if (!logtoBase) errors.push('EXPO_PUBLIC_LOGTO_ENDPOINT manquant (ex. https://auth.chetana.fr)')
	else if (!/^https?:\/\//i.test(logtoBase)) errors.push('EXPO_PUBLIC_LOGTO_ENDPOINT invalide (http/https attendu)')

	const logtoAppId = (input.logtoAppId || '').trim()
	if (!logtoAppId) errors.push('EXPO_PUBLIC_LOGTO_APP_ID manquant (App ID de l’app native Logto)')

	const redirectUri = (input.redirectUri || 'lyssave://callback').trim()
	if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(redirectUri)) errors.push('EXPO_PUBLIC_LOGTO_REDIRECT_URI invalide (ex. lyssave://callback)')

	const issuer = logtoBase ? `${logtoBase}/oidc` : ''
	const discoveryUrl = issuer ? `${issuer}/.well-known/openid-configuration` : ''
	return { apiUrl, logtoBase, issuer, discoveryUrl, logtoAppId, redirectUri, valid: errors.length === 0, errors }
}
