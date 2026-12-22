import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'
import { runBackup } from './backup-engine'

export const BACKUP_TASK = 'lys-backup-task'
export const BACKGROUND_MIN_INTERVAL_MIN = 15

// Définition au chargement global du bundle (requis quand Android relance le process en tâche de fond).
if (!TaskManager.isTaskDefined(BACKUP_TASK)) {
	TaskManager.defineTask(BACKUP_TASK, async () => {
		try {
			const result = await runBackup({ source: 'background' })
			if (result.error && result.authRequired) console.warn('[background] sauvegarde en attente de connexion:', result.error)
			return BackgroundTask.BackgroundTaskResult.Success
		} catch (e) {
			console.warn('[background] échec:', e instanceof Error ? e.message : e)
			return BackgroundTask.BackgroundTaskResult.Failed
		}
	})
}

export async function registerAutoBackup(): Promise<void> {
	if (await TaskManager.isTaskRegisteredAsync(BACKUP_TASK)) return
	await BackgroundTask.registerTaskAsync(BACKUP_TASK, { minimumInterval: BACKGROUND_MIN_INTERVAL_MIN })
}

export async function unregisterAutoBackup(): Promise<void> {
	if (await TaskManager.isTaskRegisteredAsync(BACKUP_TASK)) await BackgroundTask.unregisterTaskAsync(BACKUP_TASK)
}

export async function isAutoBackupRegistered(): Promise<boolean> {
	try {
		return await TaskManager.isTaskRegisteredAsync(BACKUP_TASK)
	} catch {
		return false
	}
}

export async function getBackgroundAvailability(): Promise<'available' | 'restricted' | 'unknown'> {
	try {
		const status = await BackgroundTask.getStatusAsync()
		if (status === BackgroundTask.BackgroundTaskStatus.Available) return 'available'
		if (status === BackgroundTask.BackgroundTaskStatus.Restricted) return 'restricted'
		return 'unknown'
	} catch {
		return 'unknown'
	}
}

export async function triggerBackgroundForTesting(): Promise<boolean> {
	try {
		return await BackgroundTask.triggerTaskWorkerForTestingAsync()
	} catch {
		return false
	}
}
