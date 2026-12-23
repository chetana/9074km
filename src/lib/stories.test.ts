import { describe, it, expect } from 'vitest';
import {
	STORIES, STORY_STORAGE_KEY, getStory, sceneById, isEnding, endingScenes,
	parseStoryText, plainStoryText, storyIssues, playthroughLengths,
	loadStoryProgress, saveStoryProgress, beginStory, moveToScene,
	type Story, type StorageLike, type StoryProgressMap,
} from './stories';
import { ART_ALT, ART_IDS } from './story-art';

const fakeStorage = (initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } => {
	const data = { ...initial };
	return {
		data,
		getItem: (k) => (k in data ? data[k] : null),
		setItem: (k, v) => { data[k] = v; },
	};
};

describe('histoires à choix illustrées', () => {
	it('propose les 2 histoires attendues et toutes leurs illustrations existent', () => {
		expect(STORIES.map((s) => s.id)).toEqual(['journee-paris', 'marche-noel']);
		for (const s of STORIES) {
			for (const scene of s.scenes) {
				expect(ART_IDS).toContain(scene.art);
				expect(ART_ALT[scene.art].length).toBeGreaterThan(10);
			}
		}
	});

	it.each(STORIES.map((s) => [s.id, s] as const))('%s : aucune incohérence éditoriale', (_id, s: Story) => {
		expect(storyIssues(s)).toEqual([]);
	});

	it.each(STORIES.map((s) => [s.id, s] as const))('%s : 3 à 4 scènes par partie et au moins 2 fins', (_id, s: Story) => {
		const lengths = playthroughLengths(s);
		expect(lengths.min).toBeGreaterThanOrEqual(3);
		expect(lengths.max).toBeLessThanOrEqual(4);
		expect(endingScenes(s).length).toBeGreaterThanOrEqual(2);

		// Chaque fin est réellement atteignable depuis le départ.
		const reached = new Set<string>();
		const walk = (id: string, seen: Set<string>) => {
			if (seen.has(id)) return;
			if (reached.has(id)) return;
			const scene = sceneById(s, id);
			if (!scene) return;
			const next = new Set(seen).add(id);
			if (scene.endingLabel) reached.add(id);
			for (const ch of scene.choices ?? []) walk(ch.to, next);
		};
		walk(s.start, new Set());
		expect([...reached].sort()).toEqual(endingScenes(s).map((e) => e.id).sort());
	});

	it('les choix mènent à des scènes ou des fins différentes', () => {
		for (const s of STORIES) {
			for (const scene of s.scenes) {
				if (scene.endingLabel) continue;
				const targets = (scene.choices ?? []).map((c) => c.to);
				expect(new Set(targets).size, `cibles identiques dans ${s.id}/${scene.id}`).toBe(targets.length);
			}
		}
	});

	it('glossaire khmer : chaque mot difficile du texte a sa traduction', () => {
		for (const s of STORIES) {
			expect(Object.keys(s.glossary).length).toBeGreaterThanOrEqual(10);
			for (const g of Object.values(s.glossary)) {
				expect(g.fr.trim().length).toBeGreaterThan(0);
				expect(g.kh.trim().length).toBeGreaterThan(0);
				// script khmer uniquement (pas de latin perdu dans la traduction)
				expect(/[\u1780-\u17FF]/.test(g.kh), `khmer attendu : ${g.kh}`).toBe(true);
			}
		}
	});

	it('parseStoryText découpe texte et termes, avec la bonne traduction', () => {
		const story = getStory('journee-paris')!;
		const text = 'Dans la [[boulangerie]], un [[peintre|peintre]] regarde.';
		const segs = parseStoryText(text, story.glossary);
		expect(segs.map((s) => s.kind)).toEqual(['text', 'term', 'text', 'term', 'text']);
		expect(segs[0].text).toBe('Dans la ');
		expect(segs[1]).toMatchObject({ text: 'boulangerie', key: 'boulangerie', kh: story.glossary.boulangerie.kh });
		expect(segs[3]).toMatchObject({ text: 'peintre', key: 'peintre', kh: story.glossary.peintre.kh });
		expect(segs.map((s) => s.text).join('')).toBe(plainStoryText(text));
		expect(plainStoryText(text)).not.toContain('[[');
	});

	it('parseStoryText gère un marqueur inconnu sans casser le rendu', () => {
		const segs = parseStoryText('Un [[mot]] ici', {});
		expect(segs[1]).toMatchObject({ kind: 'term', text: 'mot', key: 'mot', kh: '' });
	});

	it('storyIssues détecte une cible morte, un glossaire manquant et une scène inaccessible', () => {
		const broken: Story = {
			id: 'test', title: 'T', titleKh: 'T', subtitle: '', level: 'A2', start: 'a',
			scenes: [
				{ id: 'a', art: 'jardin', text: 'Un [[inconnu]] ici.', choices: [
					{ id: 'c1', label: 'ok', to: 'a' },
					{ id: 'c2', label: 'mort', to: 'nulle-part' },
				] },
				{ id: 'b', art: 'jardin', text: 'Scène isolée.', endingLabel: 'Fin' },
			],
			glossary: {},
		};
		const issues = storyIssues(broken);
		expect(issues.some((i) => i.includes('terme sans glossaire'))).toBe(true);
		expect(issues.some((i) => i.includes('cible inconnue'))).toBe(true);
		expect(issues.some((i) => i.includes('boucle immédiate'))).toBe(true);
		expect(issues.some((i) => i.includes('inaccessible'))).toBe(true);
		expect(issues.some((i) => i.includes('deux fins'))).toBe(true);
	});

	describe('progression locale', () => {
		const story = getStory('journee-paris')!;

		it('commence au départ, avance de scène en scène et enregistre la fin', () => {
			let map: StoryProgressMap = {};
			const begun = beginStory(map, story);
			expect(begun.sceneId).toBe(story.start);
			map = begun.map;
			expect(map[story.id]).toMatchObject({ sceneId: 'matin', finished: false, endings: [] });
			expect(map[story.id].path).toEqual(['matin']);

			map = moveToScene(map, story, 'boulangerie');
			expect(map[story.id].sceneId).toBe('boulangerie');
			expect(map[story.id].path).toEqual(['matin', 'boulangerie']);
			expect(map[story.id].finished).toBe(false);

			map = moveToScene(map, story, 'jardin');
			map = moveToScene(map, story, 'fin-glace');
			expect(map[story.id].sceneId).toBe('fin-glace');
			expect(map[story.id].finished).toBe(true);
			expect(map[story.id].endings).toEqual(['fin-glace']);
			expect(map[story.id].path).toEqual(['matin', 'boulangerie', 'jardin', 'fin-glace']);
			expect(map[story.id].seen).toEqual(['matin', 'boulangerie', 'jardin', 'fin-glace']);
		});

		it('reprend une partie en cours, mais une histoire terminée repart du début en gardant les fins', () => {
			let map = beginStory({}, story).map;
			map = moveToScene(map, story, 'quai');
			const resumed = beginStory(map, story);
			expect(resumed.sceneId).toBe('quai');
			expect(resumed.map).toBe(map);

			map = moveToScene(map, story, 'fin-portrait');
			const restarted = beginStory(map, story);
			expect(restarted.sceneId).toBe('matin');
			const e = restarted.map[story.id];
			expect(e.finished).toBe(false);
			expect(e.path).toEqual(['matin']);
			expect(e.endings).toEqual(['fin-portrait']);
			expect(e.seen).toContain('quai');
			expect(e.seen).toContain('fin-portrait');

			// Une autre fin s'ajoute sans doublon.
			let m2 = moveToScene(restarted.map, story, 'quai');
			m2 = moveToScene(m2, story, 'fin-portrait');
			expect(m2[story.id].endings).toEqual(['fin-portrait']);
			// Nouvelle partie : la fin déjà vue ne se duplique pas, une nouvelle fin s'ajoute.
			let m3 = beginStory(m2, story).map;
			m3 = moveToScene(m3, story, 'quai');
			m3 = moveToScene(m3, story, 'fin-portrait');
			expect(m3[story.id].endings).toEqual(['fin-portrait']);
			let m4 = beginStory(m3, story).map;
			m4 = moveToScene(m4, story, 'boulangerie');
			m4 = moveToScene(m4, story, 'jardin');
			m4 = moveToScene(m4, story, 'fin-glace');
			expect(m4[story.id].endings).toEqual(['fin-portrait', 'fin-glace']);
		});

		it('une histoire terminée repart au début même si on force la scène de fin', () => {
			let map = beginStory({}, story).map;
			map = moveToScene(map, story, 'quai');
			map = moveToScene(map, story, 'fin-quai');
			expect(map[story.id].finished).toBe(true);
			const again = beginStory(map, story);
			expect(again.sceneId).toBe('matin');
			expect(again.map[story.id].endings).toEqual(['fin-quai']);
		});

		it('moveToScene ignore une scène inconnue ou une histoire non commencée', () => {
			const map = beginStory({}, story).map;
			expect(moveToScene(map, story, 'nulle-part')).toBe(map);
			expect(moveToScene({}, story, 'quai')).toEqual({});
		});

		it('load / save : aller-retour fiable, stockage corrompu ou absent toléré', () => {
			const storage = fakeStorage();
			let map = beginStory({}, story).map;
			map = moveToScene(map, story, 'boulangerie');
			saveStoryProgress(storage, map);
			expect(storage.data[STORY_STORAGE_KEY]).toBeTypeOf('string');
			expect(loadStoryProgress(storage)).toEqual(map);

			expect(loadStoryProgress(fakeStorage({ [STORY_STORAGE_KEY]: '{pas du json' }))).toEqual({});
			expect(loadStoryProgress(fakeStorage({ [STORY_STORAGE_KEY]: '[]' }))).toEqual({});
			expect(loadStoryProgress(fakeStorage({ [STORY_STORAGE_KEY]: JSON.stringify({ a: { sceneId: 3 }, b: null, c: { sceneId: 'x', finished: 'oui' } }) })))
				.toEqual({ c: { sceneId: 'x', path: ['x'], seen: [], endings: [], finished: false } });
			expect(loadStoryProgress(null)).toEqual({});
			expect(() => saveStoryProgress(null, map)).not.toThrow();
			const throwing: StorageLike = { getItem: () => { throw new Error('non'); }, setItem: () => { throw new Error('non'); } };
			expect(loadStoryProgress(throwing)).toEqual({});
			expect(() => saveStoryProgress(throwing, map)).not.toThrow();
		});
	});
});
