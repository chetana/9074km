import React, { useCallback, useEffect, useState } from 'react'
import {
	AppState,
	Pressable,
	SafeAreaView,
	ScrollView,
	StatusBar as NativeStatusBar,
	StyleSheet,
	Switch,
	Text,
	View,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { appConfig } from './src/config'
import { authorNameFromSession, getSession, signIn, signOut, type StoredSession } from './src/auth'
import { isPaused, setPaused, getQueueItems, initDb } from './src/db'
import { ensureMediaPermission, getMediaPermission, type MediaPermission } from './src/media'
import { runBackup, type BackupProgress } from './src/backup-engine'
import {
	getBackgroundAvailability,
	isAutoBackupRegistered,
	registerAutoBackup,
	unregisterAutoBackup,
} from './src/background'
import { progressStats, type QueueItem } from './src/lib/queue-logic'

function errorText(e: unknown): string {
	return e instanceof Error ? e.message : String(e)
}

export default function App() {
	const [session, setSession] = useState<StoredSession | null | undefined>(undefined)
	const [permission, setPermission] = useState<MediaPermission | null>(null)
	const [autoOn, setAutoOn] = useState(false)
	const [backgroundAvailability, setBackgroundAvailability] = useState<'available' | 'restricted' | 'unknown'>('unknown')
	const [paused, setPausedState] = useState(false)
	const [items, setItems] = useState<QueueItem[]>([])
	const [progress, setProgress] = useState<BackupProgress | null>(null)
	const [busy, setBusy] = useState(false)
	const [message, setMessage] = useState<string | null>(null)

	const refresh = useCallback(async () => {
		try {
			await initDb()
			const [s, p, auto, isPausedNow, queue, availability] = await Promise.all([
				getSession(),
				getMediaPermission(),
				isAutoBackupRegistered(),
				isPaused(),
				getQueueItems(),
				getBackgroundAvailability(),
			])
			setSession(s)
			setPermission(p)
			setAutoOn(auto)
			setPausedState(isPausedNow)
			setItems(queue)
			setBackgroundAvailability(availability)
		} catch (e) {
			setMessage(`Lecture de l’état impossible : ${errorText(e)}`)
		}
	}, [])

	useEffect(() => {
		void refresh()
		const sub = AppState.addEventListener('change', (state) => {
			if (state === 'active') void refresh()
		})
		return () => sub.remove()
	}, [refresh])

	async function handleSignIn() {
		if (busy) return
		if (!appConfig.valid) {
			setMessage('Configuration incomplète : renseigne les variables EXPO_PUBLIC_ avant de te connecter.')
			return
		}
		setBusy(true)
		setMessage(null)
		try {
			const res = await signIn()
			setSession(res.session)
			await refresh()
			setMessage('Connexion réussie.')
		} catch (e) {
			setMessage(errorText(e))
		} finally {
			setBusy(false)
		}
	}

	async function handleSignOut() {
		if (busy) return
		setBusy(true)
		setMessage(null)
		try {
			await unregisterAutoBackup().catch(() => undefined)
			setAutoOn(false)
			await signOut()
			setSession(null)
			setMessage('Déconnecté. La file locale est conservée, aucune photo n’a été supprimée.')
			await refresh()
		} catch (e) {
			setMessage(errorText(e))
		} finally {
			setBusy(false)
		}
	}

	async function handlePermission() {
		if (busy) return
		try {
			const p = await ensureMediaPermission({ request: true })
			setPermission(p)
			if (!p.granted) setMessage('Accès aux photos et vidéos non accordé. Autorise-le dans les réglages Android de l’app.')
			else if (p.limited) setMessage('Accès limité accordé : seules les photos sélectionnées seront sauvegardées.')
		} catch (e) {
			setMessage(errorText(e))
		}
	}

	async function handleToggleAuto(value: boolean) {
		if (busy) return
		setMessage(null)
		try {
			if (!value) {
				await unregisterAutoBackup()
				setAutoOn(false)
				setMessage('Sauvegarde automatique désactivée. La file et les photos restent intactes.')
				return
			}
			if (!appConfig.valid) {
				setMessage('Configuration incomplète : impossible d’activer la sauvegarde automatique.')
				return
			}
			if (!session) {
				setMessage('Connecte-toi d’abord à Logto.')
				return
			}
			const p = await ensureMediaPermission({ request: true })
			setPermission(p)
			if (!p.granted) {
				setMessage('Autorise l’accès aux photos et vidéos avant d’activer la sauvegarde automatique.')
				return
			}
			await registerAutoBackup()
			setAutoOn(true)
			setMessage('Sauvegarde automatique activée : Android décide du moment (délai minimum ~15 min, Wi-Fi et charge requis).')
		} catch (e) {
			setMessage(errorText(e))
		}
	}

	async function handleTogglePause() {
		if (busy) return
		try {
			const next = !paused
			await setPaused(next)
			setPausedState(next)
			setMessage(next ? 'Pause demandée : le fichier en cours se termine puis la file attend.' : 'Reprise : la file repart au prochain passage ou avec « Sauvegarder maintenant ».')
		} catch (e) {
			setMessage(errorText(e))
		}
	}

	async function handleSaveNow() {
		if (busy) return
		setBusy(true)
		setMessage(null)
		setProgress(null)
		try {
			if (!appConfig.valid) {
				setMessage('Configuration incomplète : renseigne les variables EXPO_PUBLIC_ avant de sauvegarder.')
				return
			}
			if (!session) {
				setMessage('Connecte-toi d’abord à Logto.')
				return
			}
			if (paused) {
				await setPaused(false)
				setPausedState(false)
			}
			const p = await ensureMediaPermission({ request: true })
			setPermission(p)
			if (!p.granted) {
				setMessage('Autorise l’accès aux photos et vidéos pour sauvegarder.')
				return
			}
			const result = await runBackup({ source: 'manual', onProgress: setProgress })
			await refresh()
			if (result.authRequired) {
				setMessage('Session Logto expirée : reconnecte-toi.')
				setSession(null)
			} else if (result.forbidden) {
				setMessage('Ce compte n’est pas autorisé à accéder au coffre (403).')
			} else if (result.permissionRequired) {
				setMessage('Autorise l’accès aux photos et vidéos pour sauvegarder.')
			} else if (result.skipped === 'paused') {
				setMessage('Sauvegarde en pause.')
			} else if (result.error) {
				setMessage(`Sauvegarde interrompue : ${result.error}`)
			} else {
				setMessage(
					`Sauvegarde terminée : ${result.processed} fichier(s) envoyé(s), ${result.failed} échec(s), ${result.remaining} restant(s).`
				)
			}
		} catch (e) {
			setMessage(errorText(e))
		} finally {
			setBusy(false)
		}
	}

	const stats = progressStats(items, 0)
	const livePercent =
		progress && progress.totalToProcess > 0
			? Math.min(100, Math.round(((progress.processed + (progress.currentFraction || 0)) / progress.totalToProcess) * 100))
			: stats.percent
	const firstName = session ? authorNameFromSession(session) : null

	return (
		<SafeAreaView style={styles.safe}>
			<StatusBar style="dark" />
			<ScrollView contentContainerStyle={styles.content}>
				<Text style={styles.title}>Lys · Sauvegarde</Text>
				<Text style={styles.subtitle}>Sauvegarde automatique des photos et vidéos vers le coffre lys.chetana.fr</Text>

				{!appConfig.valid && (
					<View style={[styles.card, styles.warnCard]}>
						<Text style={styles.cardTitle}>Configuration manquante</Text>
						{appConfig.errors.map((err) => (
							<Text key={err} style={styles.warnText}>
								• {err}
							</Text>
						))}
						<Text style={styles.hint}>
							Renseigne EXPO_PUBLIC_LOGTO_ENDPOINT, EXPO_PUBLIC_LOGTO_APP_ID (et éventuellement EXPO_PUBLIC_LYS_API_URL,
							EXPO_PUBLIC_LOGTO_REDIRECT_URI) dans android-app/.env puis rebuild.
						</Text>
					</View>
				)}

				<View style={styles.card}>
					<Text style={styles.cardTitle}>Compte Logto</Text>
					{session === undefined ? (
						<Text style={styles.text}>Lecture de la session…</Text>
					) : session ? (
						<>
							<Text style={styles.text}>Connecté : {session.user.name || session.user.email}</Text>
							<Text style={styles.hint}>{session.user.email}</Text>
							<Pressable style={[styles.button, styles.secondary, busy && styles.disabled]} disabled={busy} onPress={handleSignOut}>
								<Text style={styles.secondaryText}>Se déconnecter</Text>
							</Pressable>
						</>
					) : (
						<>
							<Text style={styles.text}>Non connecté. Connexion Logto native PKCE (aucun secret embarqué).</Text>
							<Pressable style={[styles.button, busy && styles.disabled]} disabled={busy} onPress={handleSignIn}>
								<Text style={styles.buttonText}>{busy ? 'Connexion…' : 'Se connecter avec Logto'}</Text>
							</Pressable>
						</>
					)}
				</View>

				<View style={styles.card}>
					<Text style={styles.cardTitle}>Autorisation média</Text>
					<Text style={styles.text}>
						{permission === null
							? 'Vérification…'
							: permission.granted
								? permission.limited
									? 'Accès limité (photos sélectionnées seulement).'
									: 'Accès aux photos et vidéos accordé.'
								: 'Accès refusé ou non demandé.'}
					</Text>
					{!permission?.granted && (
						<Pressable style={[styles.button, styles.secondary]} onPress={handlePermission}>
							<Text style={styles.secondaryText}>Autoriser l’accès</Text>
						</Pressable>
					)}
					{permission?.granted && (
						<Text style={styles.hint}>Tes fichiers d’origine ne sont jamais supprimés ni déplacés par l’app.</Text>
					)}
				</View>

				<View style={styles.card}>
					<View style={styles.rowBetween}>
						<View style={styles.flex}>
							<Text style={styles.cardTitle}>Sauvegarde automatique</Text>
							<Text style={styles.hint}>Wi-Fi + batterie en charge, toutes les ~15 min minimum (Android décide).</Text>
						</View>
						<Switch value={autoOn} onValueChange={handleToggleAuto} disabled={busy} />
					</View>
					<Text style={styles.hint}>
						{backgroundAvailability === 'restricted'
							? 'Tâches de fond restreintes par Android (mode économie/restrictions constructeur).'
							: 'Les restrictions Android (Doze, optimisation batterie, constructeur) peuvent espacer ou retarder les passages.'}
					</Text>
					<Pressable style={[styles.button, styles.secondary, busy && styles.disabled]} disabled={busy} onPress={handleTogglePause}>
						<Text style={styles.secondaryText}>{paused ? 'Reprendre la file' : 'Mettre en pause'}</Text>
					</Pressable>
				</View>

				<View style={styles.card}>
					<Text style={styles.cardTitle}>Sauvegarde maintenant</Text>
					<Pressable style={[styles.button, busy && styles.disabled]} disabled={busy} onPress={handleSaveNow}>
						<Text style={styles.buttonText}>{busy ? 'Sauvegarde en cours…' : 'Sauvegarder maintenant'}</Text>
					</Pressable>
					{progress && busy && (
						<View style={styles.progressBox}>
							<Text style={styles.progressTitle}>{progress.message}</Text>
							{progress.currentName ? <Text style={styles.hint} numberOfLines={1}>{progress.currentName}</Text> : null}
							<Text style={styles.progressPercent}>
								{livePercent} % · {progress.processed}/{progress.totalToProcess || '…'} · {progress.failed} échec(s)
							</Text>
						</View>
					)}
					<View style={styles.statsRow}>
						<View style={styles.stat}><Text style={styles.statNumber}>{stats.total}</Text><Text style={styles.statLabel}>repérés</Text></View>
						<View style={styles.stat}><Text style={styles.statNumber}>{stats.done}</Text><Text style={styles.statLabel}>envoyés</Text></View>
						<View style={styles.stat}><Text style={styles.statNumber}>{stats.remaining}</Text><Text style={styles.statLabel}>restants</Text></View>
						<View style={styles.stat}><Text style={styles.statNumber}>{stats.failed}</Text><Text style={styles.statLabel}>échecs</Text></View>
					</View>
					{items.length > 0 && (
						<Text style={styles.hint}>
							Progression globale : {stats.percent} %{stats.doneBytes > 0 ? ` · ${(stats.doneBytes / 1048576).toFixed(1)} Mo envoyés` : ''}
							{firstName ? ` · auteur : ${firstName}` : ''}
						</Text>
					)}
				</View>

				{message ? (
					<View style={styles.messageBox}>
						<Text style={styles.messageText}>{message}</Text>
					</View>
				) : null}

				<Text style={styles.footer}>
					Photo : JPEG ≤ 1600 px, qualité 0.75, EXIF conservé. Vidéo : H.264 ~480p, 1 Mbit/s. Aucune suppression locale par défaut.
				</Text>
			</ScrollView>
		</SafeAreaView>
	)
}

const styles = StyleSheet.create({
	safe: { flex: 1, backgroundColor: '#fff7f2', paddingTop: NativeStatusBar.currentHeight ?? 0 },
	content: { padding: 16, paddingBottom: 40, gap: 12 },
	title: { fontSize: 24, fontWeight: '700', color: '#4a2a3a' },
	subtitle: { fontSize: 13, color: '#7a5a6a', marginBottom: 4, lineHeight: 18 },
	card: { backgroundColor: '#ffffff', borderRadius: 16, padding: 14, gap: 8, borderWidth: 1, borderColor: '#f2dfe5' },
	cardTitle: { fontSize: 15, fontWeight: '700', color: '#4a2a3a' },
	text: { fontSize: 14, color: '#4a2a3a', lineHeight: 20 },
	hint: { fontSize: 12, color: '#7a5a6a', lineHeight: 17 },
	warnCard: { backgroundColor: '#fff1f4', borderColor: '#ffc7d4' },
	warnText: { fontSize: 13, color: '#a1143f', lineHeight: 18 },
	rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
	flex: { flex: 1 },
	button: { backgroundColor: '#c2185b', borderRadius: 999, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center', marginTop: 4 },
	buttonText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
	secondary: { backgroundColor: '#fbe6ed' },
	secondaryText: { color: '#a1143f', fontWeight: '700', fontSize: 14 },
	disabled: { opacity: 0.5 },
	progressBox: { backgroundColor: '#fff7f2', borderRadius: 12, padding: 10, gap: 2, marginTop: 4 },
	progressTitle: { fontSize: 14, fontWeight: '600', color: '#4a2a3a' },
	progressPercent: { fontSize: 13, color: '#a1143f', fontWeight: '600' },
	statsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
	stat: { flex: 1, backgroundColor: '#fff7f2', borderRadius: 12, paddingVertical: 8, alignItems: 'center' },
	statNumber: { fontSize: 17, fontWeight: '700', color: '#4a2a3a' },
	statLabel: { fontSize: 11, color: '#7a5a6a' },
	messageBox: { backgroundColor: '#f5e9ff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#e2ceff' },
	messageText: { fontSize: 13, color: '#4a2a3a', lineHeight: 18 },
	footer: { fontSize: 11, color: '#9a7f8c', lineHeight: 16, textAlign: 'center', marginTop: 4 },
})
