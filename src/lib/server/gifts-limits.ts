import { createUserLimiter } from './events-limits'

const HOUR = 3_600_000

/** 30 créations de cadeau par heure et par utilisateur (même plafond que les évènements). */
export const giftCreateLimiter = createUserLimiter(HOUR, 30)

export function resetGiftLimitsForTests() {
	giftCreateLimiter.reset()
}
