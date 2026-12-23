// Histoires à choix illustrées — contenu statique, branches pures, glossaire khmer local.
// Aucun backend, aucun LLM : la progression est un simple localStorage (fonctions testables avec un faux Storage).
import { ART_ALT, type ArtId } from './story-art';

export interface StoryGloss {
	fr: string;
	kh: string;
}

export interface StoryChoice {
	id: string;
	label: string;
	to: string;
}

export interface StoryScene {
	id: string;
	art: ArtId;
	/** Texte français ; les mots à glossaire s'écrivent [[mot]] ou [[mot|clé]]. */
	text: string;
	/** Absent sur une fin. */
	choices?: StoryChoice[];
	/** Présent sur une fin : titre court de la fin. */
	endingLabel?: string;
}

export interface Story {
	id: string;
	title: string;
	titleKh: string;
	subtitle: string;
	level: 'A2' | 'B1';
	start: string;
	scenes: StoryScene[];
	glossary: Record<string, StoryGloss>;
}

const choice = (id: string, label: string, to: string): StoryChoice => ({ id, label, to });

export const STORIES: Story[] = [
	{
		id: 'journee-paris',
		title: 'Une journée à Paris',
		titleKh: 'មួយថ្ងៃនៅប៉ារីស',
		subtitle: 'Une matinée libre, un banc au soleil, une glace à la vanille.',
		level: 'A2',
		start: 'matin',
		scenes: [
			{
				id: 'matin',
				art: 'paris-matin',
				text: "Samedi matin, Lys arrive à Paris. Le ciel est bleu et les rues sont encore [[calmes|calme]]. Elle a toute la journée devant elle. Que fait-elle d'abord ?",
				choices: [
					choice('matin-boulangerie', 'Elle entre dans une boulangerie.', 'boulangerie'),
					choice('matin-quai', 'Elle marche vers la Seine.', 'quai'),
				],
			},
			{
				id: 'boulangerie',
				art: 'boulangerie',
				text: "Dans la [[boulangerie]], une dame lui sourit : « Bonjour ! Qu'est-ce que je vous sers ? » Lys hésite : tout a l'air délicieux. Elle choisit…",
				choices: [
					choice('boul-croissant', "Un croissant tout chaud, à emporter.", 'jardin'),
					choice('boul-baguette', 'Une baguette tradition, et elle repart vers les quais.', 'quai'),
				],
			},
			{
				id: 'quai',
				art: 'quai',
				text: "Sur les [[quais|quai]] de la [[Seine]], les [[bouquinistes|bouquiniste]] ouvrent leurs boîtes vertes. Un [[peintre]] dessine le pont. Lys s'approche pour regarder.",
				choices: [
					choice('quai-portrait', 'Elle demande au peintre de faire son portrait.', 'fin-portrait'),
					choice('quai-carte', "Elle achète une carte et continue à marcher au bord de l'eau.", 'fin-quai'),
				],
			},
			{
				id: 'jardin',
				art: 'jardin',
				text: 'Dans le [[jardin]], Lys trouve un [[banc]] au soleil. Une femme joue de la [[musique]] et un enfant court après un ballon rouge. Le temps passe doucement.',
				choices: [
					choice('jardin-musique', "Elle s'assoit et écoute la musique jusqu'à midi.", 'fin-jardin'),
					choice('jardin-glace', 'Elle achète une glace à la vanille.', 'fin-glace'),
				],
			},
			{
				id: 'fin-jardin',
				art: 'fin-jardin',
				endingLabel: 'Un banc au soleil',
				text: "Lys ferme les yeux et écoute la musique. Quand elle les rouvre, le [[soleil]] est haut dans le ciel. Elle se lève, légère, prête pour le reste de la journée.",
			},
			{
				id: 'fin-glace',
				art: 'fin-glace',
				endingLabel: 'La glace à la vanille',
				text: "Avec sa [[glace]] à la main, Lys marche doucement sous les arbres. Une goutte coule sur ses doigts et elle rit toute seule. Paris, c'est aussi simple que ça : un jardin, du soleil et une glace.",
			},
			{
				id: 'fin-quai',
				art: 'fin-quai',
				endingLabel: "Au bord de l'eau",
				text: "Lys glisse la carte postale dans son sac et s'arrête près du pont. L'eau brille, un bateau passe en douceur. Elle respire un grand coup : elle se sent presque chez elle.",
			},
			{
				id: 'fin-portrait',
				art: 'fin-portrait',
				endingLabel: 'Le portrait du peintre',
				text: 'Le peintre ajoute une dernière touche, puis retourne le chevalet avec un sourire. Sur le papier, Lys a les yeux brillants. Elle garde le portrait bien droit et remercie chaleureusement.',
			},
		],
		glossary: {
			calme: { fr: 'calme', kh: 'ស្ងប់ស្ងាត់' },
			boulangerie: { fr: 'boulangerie', kh: 'ហាងនំបុ័ង' },
			quai: { fr: 'quai', kh: 'ច្រាំងទន្លេ' },
			Seine: { fr: 'la Seine', kh: 'ទន្លេសែន' },
			bouquiniste: { fr: 'bouquiniste', kh: 'អ្នកលក់សៀវភៅចាស់' },
			peintre: { fr: 'peintre', kh: 'វិចិត្រករ' },
			jardin: { fr: 'jardin', kh: 'សួន' },
			banc: { fr: 'banc', kh: 'កៅអីវែង' },
			musique: { fr: 'musique', kh: 'តន្ត្រី' },
			soleil: { fr: 'soleil', kh: 'ព្រះអាទិត្យ' },
			glace: { fr: 'glace', kh: 'ការ៉េម' },
		},
	},
	{
		id: 'marche-noel',
		title: 'Le marché de Noël',
		titleKh: 'ផ្សារបុណ្យណូអែល',
		subtitle: 'Strasbourg, décembre : des lumières, des épices et un petit verre bien chaud.',
		level: 'A2',
		start: 'arrivee',
		scenes: [
			{
				id: 'arrivee',
				art: 'noel-arrivee',
				text: "Décembre. La nuit tombe sur Strasbourg. Des milliers de petites [[lumières|lumiere]] brillent sur la place du [[marché de Noël|marche-noel]]. Ça sent le chocolat chaud et les épices. Lys se promène entre les [[chalets|chalet]] en bois.",
				choices: [
					choice('noel-chalet', "Elle s'approche d'un chalet qui vend des boissons chaudes.", 'chalet'),
					choice('noel-artisan', "Elle s'arrête devant l'étal d'un artisan.", 'artisan'),
				],
			},
			{
				id: 'chalet',
				art: 'noel-chalet',
				text: "Le marchand lui sourit : « Un [[vin chaud|vin-chaud]] ou un [[chocolat chaud|chocolat-chaud]] ? Ça va vous réchauffer ! » Lys a [[froid]] aux mains. Elle réfléchit un instant.",
				choices: [
					choice('chalet-chocolat', 'Elle commande un chocolat chaud.', 'grand-sapin'),
					choice('chalet-chemin', "Elle demande son chemin et découvre l'atelier d'un artisan.", 'artisan'),
				],
			},
			{
				id: 'artisan',
				art: 'noel-artisan',
				text: "Dans une petite boutique, un [[artisan]] peint des [[boules de Noël|boule-noel]] en [[verre]]. Il tend un pinceau à Lys : « Vous voulez essayer ? »",
				choices: [
					choice('artisan-peindre', 'Elle accepte et peint une étoile dorée.', 'fin-boule'),
					choice('artisan-bredele', 'Elle remercie et préfère rentrer avec des bredele.', 'fin-bredele'),
				],
			},
			{
				id: 'grand-sapin',
				art: 'noel-sapin',
				text: "Sous le grand [[sapin]], un [[chœur|choeur]] chante « Douce Nuit ». Les [[lumières|lumiere]] dansent sur les visages. Lys serre sa boule peinte contre elle et se sent heureuse.",
				choices: [
					choice('sapin-concert', "Elle reste écouter le concert jusqu'à la fin.", 'fin-concert'),
					choice('sapin-bredele', 'Elle achète des bredele pour la route et rentre au chaud.', 'fin-bredele'),
				],
			},
			{
				id: 'fin-boule',
				art: 'noel-artisan',
				endingLabel: 'La boule en verre',
				text: "Lys admire son [[étoile|etoile]] dorée : la boule brille comme un petit soleil. Elle la range avec précaution dans son sac. Ce soir, elle l'accrochera sur son sapin.",
			},
			{
				id: 'fin-bredele',
				art: 'noel-bredele',
				endingLabel: 'Le parfum des épices',
				text: "Lys rentre avec un petit paquet de [[bredele]] bien chaud. Dans le train, elle croque un biscuit et sourit : Noël a un goût de pain d'épices et de lumière.",
			},
			{
				id: 'fin-concert',
				art: 'noel-concert',
				endingLabel: 'Douce Nuit sous les lumières',
				text: "Quand le [[chœur|choeur]] chante la dernière note, tout le monde applaudit. Lys a les joues roses et le cœur léger. Elle repart lentement, avec un morceau de Noël plein les yeux.",
			},
		],
		glossary: {
			lumiere: { fr: 'lumière', kh: 'ពន្លឺ' },
			'marche-noel': { fr: 'marché de Noël', kh: 'ផ្សារបុណ្យណូអែល' },
			chalet: { fr: 'chalet', kh: 'ខ្ទមឈើ' },
			'vin-chaud': { fr: 'vin chaud', kh: 'ស្រាក្តៅ' },
			'chocolat-chaud': { fr: 'chocolat chaud', kh: 'សូកូឡាក្តៅ' },
			froid: { fr: 'froid', kh: 'ត្រជាក់' },
			artisan: { fr: 'artisan', kh: 'សិប្បករ' },
			'boule-noel': { fr: 'boule de Noël', kh: 'បាល់បុណ្យណូអែល' },
			verre: { fr: 'verre', kh: 'កញ្ចក់' },
			etoile: { fr: 'étoile', kh: 'ផ្កាយ' },
			sapin: { fr: 'sapin', kh: 'ដើមណូអែល' },
			choeur: { fr: 'chœur', kh: 'ក្រុមចម្រៀង' },
			bredele: { fr: 'bredele', kh: 'នំបុណ្យណូអែលអាល់សាស់' },
		},
	},
];

export function getStory(id: string): Story | undefined {
	return STORIES.find((s) => s.id === id);
}

export function sceneById(story: Story, sceneId: string): StoryScene | undefined {
	return story.scenes.find((s) => s.id === sceneId);
}

export function isEnding(scene: StoryScene | undefined): boolean {
	return !!scene?.endingLabel;
}

export function endingScenes(story: Story): StoryScene[] {
	return story.scenes.filter((s) => !!s.endingLabel);
}

// ── Glossaire dans le texte ─────────────────────────────────────────────────

export interface StoryTextSegment {
	kind: 'text' | 'term';
	text: string;
	/** Clé du glossaire (segments « term » seulement). */
	key?: string;
	/** Traduction khmère (vide si clé inconnue — le validateur la signale). */
	kh?: string;
}

const TERM_RE = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

/** Découpe un texte à marqueurs [[mot]] / [[mot|clé]] en segments lisibles et termes cliquables. */
export function parseStoryText(text: string, glossary: Record<string, StoryGloss>): StoryTextSegment[] {
	const out: StoryTextSegment[] = [];
	let last = 0;
	TERM_RE.lastIndex = 0;
	let m: RegExpExecArray | null;
	while ((m = TERM_RE.exec(text)) !== null) {
		if (m.index > last) out.push({ kind: 'text', text: text.slice(last, m.index) });
		const display = m[1].trim();
		const key = (m[2] ?? m[1]).trim();
		out.push({ kind: 'term', text: display, key, kh: glossary[key]?.kh ?? '' });
		last = TERM_RE.lastIndex;
	}
	if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
	return out;
}

/** Texte lisible sans marqueurs (choix, aria-label, tests). */
export function plainStoryText(text: string): string {
	return text.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, '$1');
}

// ── Validation éditoriale (utilisée par les tests) ──────────────────────────

export function storyIssues(story: Story): string[] {
	const issues: string[] = [];
	const ids = new Set<string>();
	for (const s of story.scenes) {
		if (ids.has(s.id)) issues.push(`scène en double : ${s.id}`);
		ids.add(s.id);
		if (!(s.art in ART_ALT)) issues.push(`illustration inconnue (${s.id}) : ${s.art}`);
		if (!s.text.trim()) issues.push(`texte vide : ${s.id}`);
	}
	if (!ids.has(story.start)) issues.push(`scène de départ inconnue : ${story.start}`);

	const usedGloss = new Set<string>();
	for (const scene of story.scenes) {
		TERM_RE.lastIndex = 0;
		let m: RegExpExecArray | null;
		while ((m = TERM_RE.exec(scene.text)) !== null) {
			const key = (m[2] ?? m[1]).trim();
			usedGloss.add(key);
			const g = story.glossary[key];
			if (!g) issues.push(`terme sans glossaire (${scene.id}) : ${key}`);
			else if (!g.kh.trim() || !g.fr.trim()) issues.push(`glossaire incomplet : ${key}`);
		}
		for (const key of Object.keys(story.glossary)) {
			if (!story.glossary[key].kh.trim()) issues.push(`traduction khmère vide : ${key}`);
		}
		if (scene.endingLabel) {
			if (!scene.endingLabel.trim()) issues.push(`libellé de fin vide : ${scene.id}`);
			if (scene.choices?.length) issues.push(`une fin ne doit pas avoir de choix : ${scene.id}`);
		} else {
			if (!scene.choices || scene.choices.length < 2 || scene.choices.length > 3) {
				issues.push(`scène ${scene.id} : 2 ou 3 choix attendus`);
			}
			const choiceIds = new Set<string>();
			for (const ch of scene.choices ?? []) {
				if (choiceIds.has(ch.id)) issues.push(`choix en double (${scene.id}) : ${ch.id}`);
				choiceIds.add(ch.id);
				if (!ch.label.trim()) issues.push(`choix sans libellé (${scene.id}) : ${ch.id}`);
				if (!ids.has(ch.to)) issues.push(`cible inconnue (${scene.id} → ${ch.to})`);
				if (ch.to === scene.id) issues.push(`boucle immédiate (${scene.id})`);
			}
		}
	}
	for (const key of Object.keys(story.glossary)) {
		if (!usedGloss.has(key)) issues.push(`terme du glossaire jamais utilisé dans le texte : ${key}`);
	}
	if (endingScenes(story).length < 2) issues.push('au moins deux fins sont attendues');

	// Accessibilité de toutes les scènes depuis le départ.
	const seen = new Set<string>();
	const stack = [story.start];
	while (stack.length) {
		const id = stack.pop()!;
		if (seen.has(id)) continue;
		seen.add(id);
		const scene = sceneById(story, id);
		for (const ch of scene?.choices ?? []) stack.push(ch.to);
	}
	for (const s of story.scenes) {
		if (!seen.has(s.id)) issues.push(`scène inaccessible : ${s.id}`);
	}
	return issues;
}

/** Longueurs (en scènes, fin comprise) des parcours possibles ; Infinity si boucle. */
export function playthroughLengths(story: Story): { min: number; max: number } {
	let min = Infinity;
	let max = 0;
	const walk = (id: string, depth: number, path: Set<string>) => {
		if (path.has(id)) {
			max = Infinity;
			return;
		}
		const scene = sceneById(story, id);
		if (!scene) return;
		const nextPath = new Set(path);
		nextPath.add(id);
		if (scene.endingLabel) {
			min = Math.min(min, depth);
			max = Math.max(max, depth);
			return;
		}
		for (const ch of scene.choices ?? []) walk(ch.to, depth + 1, nextPath);
	};
	walk(story.start, 1, new Set());
	return { min, max };
}

// ── Progression locale (localStorage, sans backend) ────────────────────────

export const STORY_STORAGE_KEY = 'lys-fun-stories-v1';

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export interface StoryProgress {
	/** Scène courante (ou dernière scène lue si terminée). */
	sceneId: string;
	/** Parcours de la partie en cours (scènes visitées, fin comprise). */
	path: string[];
	/** Toutes les scènes déjà lues (toutes parties confondues). */
	seen: string[];
	/** Fins déjà découvertes (identifiants de scènes de fin). */
	endings: string[];
	finished: boolean;
}

export type StoryProgressMap = Record<string, StoryProgress>;

function sanitizeEntry(raw: unknown): StoryProgress | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	const strings = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
	const sceneId = typeof r.sceneId === 'string' ? r.sceneId : '';
	if (!sceneId) return null;
	return {
		sceneId,
		path: strings(r.path).length ? strings(r.path) : [sceneId],
		seen: strings(r.seen),
		endings: strings(r.endings),
		finished: r.finished === true,
	};
}

/** Lit la progression ; un stockage absent, vide ou corrompu renvoie une carte vide. */
export function loadStoryProgress(storage?: StorageLike | null): StoryProgressMap {
	if (!storage) return {};
	try {
		const raw = storage.getItem(STORY_STORAGE_KEY);
		if (!raw) return {};
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
		const out: StoryProgressMap = {};
		for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
			const entry = sanitizeEntry(value);
			if (entry) out[id] = entry;
		}
		return out;
	} catch {
		return {};
	}
}

export function saveStoryProgress(storage: StorageLike | null | undefined, map: StoryProgressMap): void {
	if (!storage) return;
	try {
		storage.setItem(STORY_STORAGE_KEY, JSON.stringify(map));
	} catch {
		/* stockage plein ou interdit (navigation privée) : la partie reste jouable en mémoire */
	}
}

function validScene(story: Story, id: string | undefined): boolean {
	return !!id && story.scenes.some((s) => s.id === id);
}

/**
 * Démarre ou reprend une histoire. Une partie en cours reprend à sa scène ;
 * une histoire terminée repart du début en gardant les fins déjà découvertes.
 */
export function beginStory(
	map: StoryProgressMap,
	story: Story
): { map: StoryProgressMap; sceneId: string } {
	const prev = map[story.id];
	if (prev && !prev.finished && validScene(story, prev.sceneId)) {
		return { map, sceneId: prev.sceneId };
	}
	const seen = new Set(prev?.seen ?? []);
	seen.add(story.start);
	const entry: StoryProgress = {
		sceneId: story.start,
		path: [story.start],
		seen: [...seen],
		endings: [...(prev?.endings ?? [])],
		finished: false,
	};
	return { map: { ...map, [story.id]: entry }, sceneId: story.start };
}

/** Avance vers une scène cible (choix valide). Une scène de fin marque l'histoire terminée. */
export function moveToScene(map: StoryProgressMap, story: Story, sceneId: string): StoryProgressMap {
	const scene = sceneById(story, sceneId);
	const entry = map[story.id];
	if (!scene || !entry) return map;
	const ending = !!scene.endingLabel;
	const path = entry.path[entry.path.length - 1] === sceneId ? entry.path : [...entry.path, sceneId];
	const endings = ending && !entry.endings.includes(sceneId) ? [...entry.endings, sceneId] : entry.endings;
	const seen = entry.seen.includes(sceneId) ? entry.seen : [...entry.seen, sceneId];
	return {
		...map,
		[story.id]: { sceneId, path, seen, endings, finished: ending },
	};
}
