import { defineConfig } from '@playwright/test'
import base from '../playwright.config'

// Spec « pile réelle » : les serveurs 5175/5176 sont lancés à part (e2e/support/partage-stack.sh).
export default defineConfig({ ...base, testDir: '.', webServer: undefined,
	// Les projets gardent leurs filtres ; seule cette spec est passée en argument.
	 retries: 0, workers: 1, outputDir: '../test-results' })
