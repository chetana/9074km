import { describe, it, expect } from 'vitest';
import {
	SCENARIOS, QUALITY_POINTS, getScenario, bestChoice, pointsFor, scoreScenario,
	starsForRatio, encouragementFor, feedbackTitle, type Scenario, type ScenarioStep,
} from './scenarios';

describe('scénarios « la vraie vie en France »', () => {
	it('contient les 5 situations attendues', () => {
		expect(SCENARIOS.map((s) => s.id)).toEqual(['boulangerie', 'pharmacie', 'medecin', 'voisin', 'rer']);
	});

	it.each(SCENARIOS.map((s) => [s.id, s] as const))('%s : structure éditoriale complète', (_id, s: Scenario) => {
		expect(s.title.trim().length).toBeGreaterThan(0);
		expect(s.titleKh.trim().length).toBeGreaterThan(0);
		expect(s.intro.trim().length).toBeGreaterThan(0);
		expect(s.character.name.trim().length).toBeGreaterThan(0);
		expect(s.steps.length).toBeGreaterThanOrEqual(4);
		expect(s.steps.length).toBeLessThanOrEqual(6);
		expect(s.expressions.length).toBeGreaterThanOrEqual(4);
		expect(s.expressions.length).toBeLessThanOrEqual(6);

		const stepIds = new Set<string>();
		const choiceIds = new Set<string>();
		for (const step of s.steps) {
			expect(stepIds.has(step.id), `étape en double ${step.id}`).toBe(false);
			stepIds.add(step.id);
			expect(step.line.trim().length).toBeGreaterThan(0);
			expect(step.speaker.trim().length).toBeGreaterThan(0);
			expect(step.choices).toHaveLength(3);
			expect(step.choices.filter((c) => c.quality === 'ideal')).toHaveLength(1);
			for (const ch of step.choices) {
				expect(choiceIds.has(ch.id), `choix en double ${ch.id}`).toBe(false);
				choiceIds.add(ch.id);
				expect(ch.text.trim().length).toBeGreaterThan(0);
				expect(ch.feedback.trim().length).toBeGreaterThan(10);
				expect(['ideal', 'ok', 'off']).toContain(ch.quality);
			}
		}
		for (const e of s.expressions) {
			expect(e.fr.trim().length).toBeGreaterThan(0);
			expect(e.kh.trim().length).toBeGreaterThan(0);
		}
	});

	it('getScenario retrouve une situation et renvoie undefined sinon', () => {
		expect(getScenario('rer')?.title).toBe('Prendre le RER');
		expect(getScenario('inconnu')).toBeUndefined();
	});

	it('bestChoice renvoie l’unique choix adapté, et signale une étape sans réponse adaptée', () => {
		const step = SCENARIOS[0].steps[0];
		expect(bestChoice(step).quality).toBe('ideal');
		expect(step.choices.filter((c) => c.id === bestChoice(step).id)).toHaveLength(1);
		const broken: ScenarioStep = {
			id: 'x', speaker: 'X', line: 'X',
			choices: [{ id: 'a', text: 'a', quality: 'ok', feedback: 'f' }],
		};
		expect(() => bestChoice(broken)).toThrow();
	});

	it('pointsFor et QUALITY_POINTS : 1 / 0,5 / 0, rien pour une étape sans réponse', () => {
		expect(QUALITY_POINTS).toEqual({ ideal: 1, ok: 0.5, off: 0 });
		expect(pointsFor('ideal')).toBe(1);
		expect(pointsFor('ok')).toBe(0.5);
		expect(pointsFor('off')).toBe(0);
		expect(pointsFor(null)).toBe(0);
		expect(pointsFor(undefined)).toBe(0);
	});

	it('scoreScenario : toutes les bonnes réponses donnent le maximum et 3 étoiles', () => {
		for (const s of SCENARIOS) {
			const picks = s.steps.map(() => 'ideal' as const);
			const r = scoreScenario(s, picks);
			expect(r.earned).toBe(s.steps.length);
			expect(r.max).toBe(s.steps.length);
			expect(r.ratio).toBe(1);
			expect(r.stars).toBe(3);
			expect(r.answered).toBe(s.steps.length);
		}
	});

	it('scoreScenario : mélange idéal / ok / off / sans réponse', () => {
		const s = SCENARIOS[0]; // 5 étapes
		const r = scoreScenario(s, ['ideal', 'ok', 'off', null, 'ideal']);
		expect(r.earned).toBe(2.5);
		expect(r.max).toBe(5);
		expect(r.ratio).toBe(0.5);
		expect(r.stars).toBe(2);
		expect(r.answered).toBe(4);
	});

	it('scoreScenario : toutes les réponses ratées restent encourageantes (1 étoile, jamais 0)', () => {
		const s = SCENARIOS[1];
		const r = scoreScenario(s, s.steps.map(() => 'off' as const));
		expect(r.earned).toBe(0);
		expect(r.stars).toBe(1);
	});

	it('starsForRatio : seuils 0,8 (3 étoiles) et 0,5 (2 étoiles)', () => {
		expect(starsForRatio(1)).toBe(3);
		expect(starsForRatio(0.8)).toBe(3);
		expect(starsForRatio(0.79)).toBe(2);
		expect(starsForRatio(0.5)).toBe(2);
		expect(starsForRatio(0.49)).toBe(1);
		expect(starsForRatio(0)).toBe(1);
		expect(starsForRatio(0)).toBeGreaterThanOrEqual(1);
	});

	it('les messages de fin et de retour sont toujours positifs et non vides', () => {
		for (const stars of [1, 2, 3] as const) {
			expect(encouragementFor(stars).length).toBeGreaterThan(15);
		}
		for (const q of ['ideal', 'ok', 'off'] as const) {
			expect(feedbackTitle(q).length).toBeGreaterThan(3);
		}
		expect(feedbackTitle('ideal')).not.toBe(feedbackTitle('off'));
	});
});
