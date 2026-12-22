import { describe, it, expect } from 'vitest'
import { buildEventNameUser } from './khmer-guards'
import {
	containsForeignScript, containsGluedLatin, cleanKhmer, detectIsChet,
	pickTranslation, pickSuggestion, termsEchoed, splitIntoChunks, translateBudget,
	glossaryEchoed, numbersPreserved, tendernessAdded, pronounSwapped,
	khmerRatioTooLow, khmerTooShort, khmerRepetition, looksTruncatedJson, frEnIdentical,
	suspectKhmerIssue, structuralKhmerIssue, maskForeignScript,
	buildTranslateSystem, buildBatchTranslateSystem, buildBatchTranslateUser, pickBatchTranslations,
	buildTranslateUser,
} from './khmer-guards'

describe('containsForeignScript', () => {
	it('détecte le thaï (piège historique : khmer et thaï se ressemblent)', () => {
		expect(containsForeignScript('សួស្តី ไทย')).toBe(true)
	})
	it('détecte le chinois/japonais/coréen/arabe/cyrillique/hébreu', () => {
		expect(containsForeignScript('中文')).toBe(true)
		expect(containsForeignScript('日本語')).toBe(true)
		expect(containsForeignScript('한국어')).toBe(true)
		expect(containsForeignScript('العربية')).toBe(true)
		expect(containsForeignScript('Привет')).toBe(true)
		expect(containsForeignScript('שלום')).toBe(true)
	})
	it('détecte un mélange khmer + arabe (incident réel du 22/12/2026 : « حلم » dans le khmer)', () => {
		expect(containsForeignScript('សួស្តី حلم បងស្រលាញ់អូន')).toBe(true)
		// toutes les plages arabes demandées, pas seulement l'arabe de base U+0600–06FF
		for (const cp of [0x062D, 0x0660, 0x0700, 0x0750, 0x0780, 0x0870, 0x08A0, 0xFB50, 0xFE70]) {
			expect(containsForeignScript(`ខ្មែរ ${String.fromCodePoint(cp)}`)).toBe(true)
		}
	})
	it('laisse passer du khmer pur, du latin, des chiffres, de la ponctuation et des emoji', () => {
		expect(containsForeignScript('អូនស្រលាញ់បង 😘 12€ !')).toBe(false)
		// diacritiques khmers empilés, noms latins, chiffres khmers, ponctuation française, emoji
		expect(containsForeignScript('សួស្តីបង iPhone 15, ២០ នាទី « ok » 😘')).toBe(false)
	})
	it('gère undefined sans planter', () => {
		expect(containsForeignScript(undefined)).toBe(false)
	})
})

describe('maskForeignScript — journal translation-issues expurgé', () => {
	it('remplace les runs de script étranger par un marqueur sans toucher au khmer ni au français', () => {
		expect(maskForeignScript('ពួកគេលក់កាហ្វេ حلم នៅខាងក្រោម'))
			.toBe('ពួកគេលក់កាហ្វេ [script étranger] នៅខាងក្រោម')
		expect(maskForeignScript('សួស្តី 😘 12€ !')).toBe('សួស្តី 😘 12€ !')
		expect(maskForeignScript(undefined)).toBe('')
	})
})

describe('containsGluedLatin', () => {
	it(`détecte la corruption réelle du 22/09 : latin collé sans espace au milieu d\'un mot khmer`, () => {
		expect(containsGluedLatin('បងទើបកែបុortonexus')).toBe(true)
	})
	it('ne signale PAS un vrai nom propre latin séparé par une espace (faux positif à éviter)', () => {
		expect(containsGluedLatin('បង iPhone អូន')).toBe(false)
		expect(containsGluedLatin('WhatsApp អូន')).toBe(false)
	})
	it('laisse passer chiffres, ponctuation, emoji seuls avec du khmer', () => {
		expect(containsGluedLatin('អូន 123 ខៀវ ។ 😘')).toBe(false)
	})
	it('un seul caractère latin collé ne déclenche pas (seuil {2,})', () => {
		expect(containsGluedLatin('អូនXអូន')).toBe(false)
	})
	it('deux caractères latins collés ou plus déclenchent', () => {
		expect(containsGluedLatin('អូនXYអូន')).toBe(true)
	})
})

describe('cleanKhmer', () => {
	it('retire une glose de romanisation entre parenthèses', () => {
		expect(cleanKhmer('កែ (kê)')).toBe('កែ')
	})
	it('ne touche pas une parenthèse contenant du khmer', () => {
		expect(cleanKhmer('អូន (ស្រលាញ់) បង')).toBe('អូន (ស្រលាញ់) បង')
	})
	it('compresse les espaces multiples', () => {
		expect(cleanKhmer('អូន   បង')).toBe('អូន បង')
	})
	it('gère undefined sans planter', () => {
		expect(cleanKhmer(undefined)).toBe('')
	})
})

describe('detectIsChet', () => {
	it('reconnaît "Chet" et "Chetana"', () => {
		expect(detectIsChet('Chet')).toBe(true)
		expect(detectIsChet('Chetana')).toBe(true)
	})
	it('reconnaît "Chétana" (accent composé, NFD)', () => {
		expect(detectIsChet('Chétana')).toBe(true)
	})
	it('renvoie false pour Lys/Vornsok', () => {
		expect(detectIsChet('Lys')).toBe(false)
		expect(detectIsChet('Vornsok')).toBe(false)
	})
	it('renvoie null si auteur inconnu (aucun accord forcé)', () => {
		expect(detectIsChet(undefined)).toBe(null)
		expect(detectIsChet('')).toBe(null)
	})
})

describe('splitIntoChunks', () => {
	it('ne découpe pas un texte plus court que maxLen', () => {
		expect(splitIntoChunks('bonjour', 100)).toEqual(['bonjour'])
	})
	it('découpe aux frontières de phrase khmères (។) et occidentales', () => {
		const text = 'Phrase un. Phrase deux។ Phrase trois!'
		const chunks = splitIntoChunks(text, 15)
		expect(chunks.join('')).toBe(text) // rien de perdu
		expect(chunks.every(c => c.length <= 15 || !c.includes(' '))).toBe(true)
	})
	it('découpe dur une phrase seule plus longue que maxLen, sans rien perdre', () => {
		const text = 'a'.repeat(50)
		const chunks = splitIntoChunks(text, 10)
		expect(chunks.join('')).toBe(text)
		expect(chunks.every(c => c.length <= 10)).toBe(true)
	})
})

describe('translateBudget', () => {
	it('a un plancher de 1024 même pour un texte très court', () => {
		expect(translateBudget('hi')).toBe(1024)
	})
	it('grandit proportionnellement au texte (facteur 4 par défaut)', () => {
		const text = 'a'.repeat(1000)
		expect(translateBudget(text)).toBe(4000)
	})
	it('est plafonné à MAX_OUTPUT_CEILING (8192)', () => {
		const text = 'a'.repeat(100000)
		expect(translateBudget(text)).toBe(8192)
	})
})

const okTranslationJson = JSON.stringify({
	lang: 'fr', terms: [], en: 'Hello', kh: 'សួស្តី', fr: 'Bonjour',
})

describe('pickTranslation', () => {
	it('accepte une sortie bien formée et pick uniquement les clés attendues', () => {
		const t = pickTranslation(JSON.stringify({
			lang: 'fr', terms: [{ src: 'bonjour', kh: 'សួស្តី' }], en: 'Hello', kh: 'សួស្តី', fr: 'Bonjour',
			unexpectedExtraKey: 'ignoré',
		}))
		expect(t).toEqual({ lang: 'fr', en: 'Hello', kh: 'សួស្តី', fr: 'Bonjour', terms: [{ src: 'bonjour', kh: 'សួស្តី' }] })
	})
	it('rejette un champ kh vide', () => {
		expect(() => pickTranslation(JSON.stringify({ lang: 'fr', terms: [], en: 'Hello', kh: '', fr: 'Bonjour' })))
			.toThrow(/kh manquant\/vide/)
	})
	it('rejette un champ fr manquant', () => {
		expect(() => pickTranslation(JSON.stringify({ lang: 'fr', terms: [], en: 'Hello', kh: 'សួស្តី' })))
			.toThrow(/fr manquant\/vide/)
	})
	it('rejette le placeholder du schéma recopié tel quel (bug réel possible)', () => {
		expect(() => pickTranslation(JSON.stringify({ lang: 'fr', terms: [], en: 'Hello', kh: 'អត្ថបទជាភាសាខ្មែរ', fr: 'Bonjour' })))
			.toThrow(/placeholder/)
	})
	it('rejette kh identique à fr (probable non-traduction)', () => {
		expect(() => pickTranslation(JSON.stringify({ lang: 'fr', terms: [], en: 'Hello', kh: 'Bonjour', fr: 'Bonjour' })))
			.toThrow(/identique/)
	})
	it('lang invalide devient une chaîne vide plutôt que de planter', () => {
		const t = pickTranslation(JSON.stringify({ lang: 'xx', terms: [], en: 'Hello', kh: 'សួស្តី', fr: 'Bonjour' }))
		expect(t.lang).toBe('')
	})
	it('filtre les entrées de terms malformées', () => {
		const t = pickTranslation(JSON.stringify({
			lang: 'fr', terms: [{ src: 'ok', kh: 'ok' }, { src: 'sans kh' }, 'pas un objet', null],
			en: 'Hello', kh: 'សួស្តី', fr: 'Bonjour',
		}))
		expect(t.terms).toEqual([{ src: 'ok', kh: 'ok' }])
	})
})

describe('termsEchoed', () => {
	it('true si tous les termes annoncés apparaissent dans le khmer final', () => {
		expect(termsEchoed({ kh: 'អូនមានអាលែកហ្ស៊ីនឹងល្ង', terms: [{ src: 'allergie', kh: 'អាលែកហ្ស៊ី' }, { src: 'sésame', kh: 'ល្ង' }] })).toBe(true)
	})
	it('false si un terme annoncé est absent (génération qui a divergé)', () => {
		expect(termsEchoed({ kh: 'អូនមានអាឡែស៊ីនឹងល្ង', terms: [{ src: 'allergie', kh: 'អាលែកហ្ស៊ី' }] })).toBe(false)
	})
	it('true trivialement si aucun terme difficile annoncé', () => {
		expect(termsEchoed({ kh: 'អូនស្រលាញ់បង', terms: [] })).toBe(true)
	})
	it('ignore la glose fr/en du terme (variantes "doué / fort" jamais présentes telles quelles)', () => {
		// cas réel du banc du 24/09 : traduction correcte, escaladée à tort quand fr/en étaient vérifiés
		expect(termsEchoed({
			kh: 'បងពូកែធ្វើណាស់',
			terms: [{ src: 'ពូកែ', kh: 'ពូកែ', fr: 'doué / fort', en: 'good at / skilled' }],
		})).toBe(true)
	})
	it(`accepte un terme à alternatives si l\'une est présente ("ឡេវ / គ្រាប់ឡេវ")`, () => {
		expect(termsEchoed({ kh: 'បងឃើញឡេវអាវថ្មីរបស់អូនទេ?', terms: [{ src: 'boutons', kh: 'ឡេវ / គ្រាប់ឡេវ' }] })).toBe(true)
	})
	it('ignore un terme inventé, absent du message source', () => {
		const t = { kh: 'បងបានលាបឡេលើមុខ ស្បែកបងទន់រលោងណាស់', terms: [{ src: 'ma chérie', kh: 'អូន' }] }
		expect(termsEchoed(t, "J'ai mis de la crème sur mon visage, ma peau est toute douce")).toBe(true)
		expect(termsEchoed(t, "Bonjour ma chérie, j'ai mis de la crème")).toBe(false) // là il est vraiment dans la source
	})
	it('vérifie un terme à trous ("ចាប់ផ្ដើម...ឡើងវិញ") morceau par morceau', () => {
		expect(termsEchoed({ kh: 'បងត្រូវតែចាប់ផ្ដើមកីឡាឡើងវិញអោយបាន', terms: [{ src: 'se remettre à', kh: 'ចាប់ផ្ដើម...ឡើងវិញ' }] })).toBe(true)
		expect(termsEchoed({ kh: 'បងត្រូវតែចាប់ផ្ដើមកីឡាម្ដងទៀត', terms: [{ src: 'se remettre à', kh: 'ចាប់ផ្ដើម…ឡើងវិញ' }] })).toBe(false)
	})
})

describe('glossaryEchoed', () => {
	it('bug réel du 24/09 : "ma chérie" (Chet→Lys) doit produire អូន/អូនសម្លាញ់ en khmer', () => {
		expect(glossaryEchoed('Bonjour ma chérie, je suis dans le train', { kh: 'សួស្តីអូនសម្លាញ់ បងនៅលើរថភ្លើង', fr: '', en: '' }, true)).toBe(true)
		expect(glossaryEchoed('Bonjour ma chérie, je suis dans le train', { kh: 'សួស្តីចង្អុរអូន បងនៅលើរថភ្លើង', fr: '', en: '' }, true)).toBe(false)
	})
	it(`ne s\'applique pas dans le mauvais sens (Lys écrit "mon chéri", pas "ma chérie")`, () => {
		// "ma chérie" est une entrée authorIsChet:true — un message de Lys ne la déclenche jamais
		expect(glossaryEchoed('Bonjour ma chérie', { kh: 'ខុសទាំងស្រុង', fr: '', en: '' }, false)).toBe(true)
	})
	it('លក់ (vendre) ≠ dormir : le bug réel des 12-13/10/2026 est refusé, la bonne traduction acceptée', () => {
		const src = 'បងបានមើលការលក់អូនទេ ថ្ងៃនេះអូនលក់ដាច់ណាស់'
		expect(glossaryEchoed(src, { kh: '', fr: "Tu as veillé sur moi pendant mon sommeil, chéri ? J'ai tellement bien dormi aujourd'hui", en: 'Did you watch over me while I was sleeping? I slept so deeply today' }, false)).toBe(false)
		expect(glossaryEchoed(src, { kh: '', fr: "Tu as vu mes ventes, chéri ? J'ai beaucoup vendu aujourd'hui", en: 'Did you see my sales, darling? I sold a lot today' }, false)).toBe(true)
	})
	it('ដេកលក់ (s\'endormir) n\'est PAS soumis à la règle vendre', () => {
		expect(glossaryEchoed('អូនដេកលក់ស្រួលណាស់', { kh: '', fr: "J'ai très bien dormi", en: 'I slept very well' }, false)).toBe(true)
	})
	it('ប្ដីសម្លាញ់ (source khmer) exige "mari"/"husband" dans le fr/en', () => {
		expect(glossaryEchoed('ញាំទឹកឲ្យបានច្រើនផងណាប្ដីសម្លាញ់', { kh: '', fr: 'Bois de l\'eau, mon cher mari', en: 'Drink water, my dear husband' }, false)).toBe(true)
		expect(glossaryEchoed('ញាំទឹកឲ្យបានច្រើនផងណាប្ដីសម្លាញ់', { kh: '', fr: 'Bois de l\'eau, chéri', en: 'Drink water, darling' }, false)).toBe(false)
	})
	it('true trivialement si aucune entrée du glossaire ne concerne cette phrase', () => {
		expect(glossaryEchoed('Tu as vu les infos ce matin ?', { kh: 'x', fr: 'y', en: 'z' }, true)).toBe(true)
	})
	// Incidents mesurés du 26/09/2026 (lease translation-issues S3 du journal lys) :
	// interjections latines collées en tête de mot khmer + traduction littéraire qui rate le ton oral.
	it('bug réel du 26/09 (1) : "Ohhhhh" doit être translittéré, jamais de lettres latines dans le khmer', () => {
		// BAD réel : "អូhhhh ល្អទេស្មើ អូនដើរលេងក្នុងម៉ាស៊ីនត្រជាក់ហ្នឹង"
		expect(glossaryEchoed('Ohhhhh trop bien tu te balades a ac', { kh: 'អូhhhh ល្អទេស្មើ អូនដើរលេង', fr: '', en: '' }, true)).toBe(false)
		// FIXED réel : "អូហូ ល្អខ្លាំងណាស់ អូនដើរលេង"
		expect(glossaryEchoed('Ohhhhh trop bien tu te balades a ac', { kh: 'អូហូ ល្អខ្លាំងណាស់ អូនដើរលេង', fr: '', en: '' }, true)).toBe(true)
	})
	it('bug réel du 26/09 (2) : "Ahhhh" collé — même garde-fou', () => {
		// BAD réel : "អhhhh អូនទាំងពីរធ្វើត្រូវហើយ..."
		expect(glossaryEchoed('Ahhhh vous avez raison de profiter de ce jour sans pluie', { kh: 'អhhhh អូនទាំងពីរធ្វើត្រូវហើយ', fr: '', en: '' }, true)).toBe(false)
		// FIXED réel : "អា៎ ពិតជាត្រឹមត្រូវហើយ..."
		expect(glossaryEchoed('Ahhhh vous avez raison de profiter de ce jour sans pluie', { kh: 'អា៎ ពិតជាត្រឹមត្រូវហើយ', fr: '', en: '' }, true)).toBe(true)
	})
	it('bug réel du 26/09 (4) : reprise du mal qui passe → តែមិនអីទេ (le BAD littéraire le rate, le FIXED il le répare)', () => {
		// BAD réel : "បងមើលទៅនៅហត់ដែរ តែធូរជាងមុនហើយ" — aucun មិនអីទេ (garde-fou existant "mais ça va")
		expect(glossaryEchoed("J'ai encore l'air fatigué mais ça va mieux, j'espère que ce weekend de repos m'aidera", { kh: 'បងមើលទៅនៅហត់ដែរ តែធូរជាងមុនហើយ', fr: '', en: '' }, true)).toBe(false)
		// FIXED réel : "តែមិនអីទេវាធូរស្រាលជាងដើមសប្ដាហ៍"
		expect(glossaryEchoed("J'ai encore l'air fatigué mais ça va mieux, j'espère que ce weekend de repos m'aidera", { kh: 'បងនៅតែមើលទៅហត់ តែមិនអីទេ', fr: '', en: '' }, true)).toBe(true)
	})
})

describe('numbersPreserved', () => {
	it('bug réel du 24/09 : "22h" doit ressortir en ១០ (12h) ou ២២ dans le khmer', () => {
		expect(numbersPreserved('je suis rentré vers 22h', 'បងបានទៅដល់ផ្ទះម៉ោង១០យប់')).toBe(true)
		expect(numbersPreserved('je suis rentré vers 22h', 'បងបានទៅដល់ផ្ទះម៉ោង២២')).toBe(true)
		expect(numbersPreserved('je suis rentré vers 22h', 'បងបានទៅដល់ផ្ទះម៉ោងប្រាំបីរាត្រី')).toBe(false) // "8" en lettres, aucun chiffre
	})
	it('accepte les chiffres khmers natifs', () => {
		expect(numbersPreserved('rendez-vous à 8h30', 'ណាត់ជួបម៉ោង៨:៣០ព្រឹក')).toBe(true)
	})
	it('true trivialement si la source ne contient aucun nombre à unité', () => {
		expect(numbersPreserved('je pense à toi', 'អូននឹកបង')).toBe(true)
	})
})

describe('pickSuggestion', () => {
	const base = { lang: 'fr', terms: [], en: 'Hello', kh: 'សួស្តី', fr: 'Bonjour', corrected: 'Bonjour', question: 'Tu voulais dire ?' }
	it('accepte une sortie bien formée', () => {
		const s = pickSuggestion(JSON.stringify(base))
		expect(s.corrected).toBe('Bonjour')
		expect(s.lessons).toBeUndefined()
	})
	it('rejette un champ corrected manquant', () => {
		const { corrected, ...rest } = base
		expect(() => pickSuggestion(JSON.stringify(rest))).toThrow(/corrected manquant\/vide/)
	})
	it('garde les lessons si présentes et bien formées', () => {
		const s = pickSuggestion(JSON.stringify({ ...base, lessons: [{ original: 'a', corrected: 'b', explanation: 'c' }] }))
		expect(s.lessons).toEqual([{ original: 'a', corrected: 'b', explanation: 'c' }])
	})
})

describe('glossaryEchoed — champ avoid (dérives réelles du 24/09 après-midi)', () => {
	it('"oui" de Chet : បាទ attendu, ចា៎ស (le oui féminin) rejeté', () => {
		const src = "oui c'était bon ce repas, je suis content hihi"
		expect(glossaryEchoed(src, { kh: 'បាទ បាយហ្នឹងឆ្ងាញ់ បងសប្បាយចិត្ត', fr: '', en: '' }, true)).toBe(true)
		expect(glossaryEchoed(src, { kh: 'ចា៎ស បាយហ្នឹងឆ្ងាញ់ បងអរហ្នឹង', fr: '', en: '' }, true)).toBe(false)
	})
	it(`"content" rendu par un "je t'aime" (ស្រលាញ់) est rejeté`, () => {
		expect(glossaryEchoed('je suis content', { kh: 'បងស្រលាញ់អូនណាស់', fr: '', en: '' }, null)).toBe(false)
	})
	it(`"je ne m'ennuie pas" exige ធុញទ្រាន់/អផ្សុក, pas un mot inventé`, () => {
		expect(glossaryEchoed("au travail je ne m'ennuie pas", { kh: 'នៅកន្លែងធ្វើការ បងមិនធុញទ្រាន់ទេ', fr: '', en: '' }, true)).toBe(true)
		expect(glossaryEchoed("au travail je ne m'ennuie pas", { kh: 'នៅកន្លែងធ្វើការ បងមិនស្អប់ខ្ពស់ទេ', fr: '', en: '' }, true)).toBe(false)
	})
	it('អូនតូច : "notre petit" rejeté, sauf si la source dit យើង (nous)', () => {
		const t = { kh: '', fr: 'Peut-être que notre petit ne veut pas', en: 'Maybe our little one' }
		expect(glossaryEchoed('ប្រហែលអូនតូចនឹងមិនទាន់ចង់', t, false)).toBe(false)
		expect(glossaryEchoed('ប្រហែលអូនតូចរបស់យើងមិនទាន់ចង់', t, false)).toBe(true)
	})
})

describe('tendernessAdded', () => {
	it(`bug réel du 24/09 : "je suis content" traduit "je t'aime très fort"`, () => {
		expect(tendernessAdded("oui c'était bon ce repas, je suis content hihi", { kh: 'ចា៎ស អាហារហ្នឹងឆ្ងាញ់មែន បងស្រលាញ់អូនណាស់ហីហី', fr: '', en: '' })).toBe(true)
	})
	it(`"darling" ajouté en anglais alors que la phrase n'a aucun mot tendre`, () => {
		expect(tendernessAdded('courage à toi aussi', { kh: '', fr: 'courage à toi aussi', en: 'Hang in there too, darling.' })).toBe(true)
	})
	it(`laisse passer un mot tendre ou un je t'aime présents dans la source`, () => {
		expect(tendernessAdded('courage ma chérie', { kh: '', fr: 'courage ma chérie', en: 'hang in there, darling' })).toBe(false)
		expect(tendernessAdded("je t'aime", { kh: 'បងស្រលាញ់អូន', fr: "je t'aime", en: 'I love you' })).toBe(false)
	})
	it('ne juge pas une source khmère (interpeller par អូន/បង y est normal)', () => {
		expect(tendernessAdded('អូនស្រលាញ់បង', { kh: 'អូនស្រលាញ់បង', fr: "Je t'aime, chéri", en: 'I love you, darling' })).toBe(false)
	})
})

describe('pronounSwapped', () => {
	it(`bug réel du 24/09 : Lys parle d'elle, le khmer lui fait dire បង`, () => {
		expect(pronounSwapped("J'ai fini le travail plus tôt aujourd'hui", 'ថ្ងៃនេះបងចប់ការមុនម្លេះ', false)).toBe(true)
		expect(pronounSwapped("J'ai fini le travail plus tôt aujourd'hui", 'ថ្ងៃនេះអូនចប់ការមុនម្លេះ', false)).toBe(false)
	})
	it('Chet parle de lui : អូន interdit', () => {
		expect(pronounSwapped('Je suis tellement fatigué ce soir', 'អូនហត់ណាស់យប់នេះ', true)).toBe(true)
		expect(pronounSwapped('Je suis tellement fatigué ce soir', 'បងហត់ណាស់យប់នេះ', true)).toBe(false)
	})
	it('ignore les faux amis បង្ហាញ (montrer), បងប្អូន (frères et sœurs), ប្អូន (cadet)', () => {
		expect(pronounSwapped('Je vais montrer la photo à mes frères et sœurs', 'អូននឹងបង្ហាញរូបទៅបងប្អូន', false)).toBe(false)
		expect(pronounSwapped('Je vais voir mon petit frère', 'បងនឹងទៅលេងប្អូនប្រុស', true)).toBe(false)
	})
	it('ne juge pas une phrase avec « tu » (les deux pronoms y sont légitimes) ni une source khmère', () => {
		expect(pronounSwapped("je t'aime", 'បងស្រលាញ់អូន', true)).toBe(false)
		expect(pronounSwapped('Tu as mangé ?', 'អូនញ៉ាំបាយហើយឬនៅ?', true)).toBe(false)
		// faux positif mesuré à l'éval : « ma chérie » s'adresse à Lys sans « tu »
		expect(pronounSwapped('Bonjour ma chérie, je suis rentré vers 22h', 'សួស្តីអូនសម្លាញ់ បងត្រឡប់មកផ្ទះវិញម៉ោង១០យប់', true)).toBe(false)
		expect(pronounSwapped('អូនហត់', 'អូនហត់', true)).toBe(false)
	})
})

// ── Garde-fous anti-sortie-suspecte renforcés (item 61, chantier 4 — 02/12/2026) ──
// Chaque règle est calibrée sur les 118 sorties stockées de evals/baseline-2026-12-02.json :
// zéro drapeau sur les sorties bonnes (floor mesuré : ratio khmer ≥ 71 %, longueur ≥ 45 %),
// drapeau sur les échecs documentés (fr==en) et sur les familles de corruption historiques
// (journal translation-issues). Les seuils sont volontairement LOIN du floor des sorties valides.

describe('khmerRatioTooLow — ratio du bloc khmer U+1780–17FF', () => {
	it('drapeau : sortie censée khmer presque entièrement en latin (corruption type បុortonexus étendue)', () => {
		expect(khmerRatioTooLow('this is a failure, no khmer at all in here')).toBe(true)
		expect(khmerRatioTooLow('This is latin text ក with barely any ស khmer characters in the whole output')).toBe(true) // 2 kh / ~78
	})
	it('pas de drapeau : la sortie la plus latinisée de la baseline (71 % khmer, សំបុត្រ + Disneyland) passe', () => {
		expect(khmerRatioTooLow('មិនថាជាសំបុត្រយន្តហោះរបស់អូន ឬសំបុត្រ Disney ឡែណដ។')).toBe(false)
		expect(khmerRatioTooLow('បងហត់ណាស់យប់នេះ នឹកអូនណាស់។')).toBe(false)
	})
	it('pas de drapeau sur les micro-sorties (< 12 caractères) : un nom latin isolé y domine forcément', () => {
		expect(khmerRatioTooLow('iPhone 15')).toBe(false)
		expect(khmerRatioTooLow('OK 👍')).toBe(false)
		expect(khmerRatioTooLow('')).toBe(false)
		expect(khmerRatioTooLow(undefined)).toBe(false)
	})
	it('les chiffres khmers (U+17E0–17E9) comptent comme khmer : "១៥€" n\'est pas suspect', () => {
		expect(khmerRatioTooLow('១៥ អឺរ៉ូ ទៀត។')).toBe(false)
	})
})

describe('khmerTooShort — sortie khmère anormalement courte (< 40 % de l\'entrée)', () => {
	it('drapeau : une entrée longue rendue en 2 mots (sortie tronquée en cours de génération)', () => {
		expect(khmerTooShort('Bonjour ma chérie, je suis rentré vers 22h et je pars au travail demain tôt', 'បាទ អូន។')).toBe(true)
		expect(khmerTooShort("J'ai mis de la crème sur mon visage, ma peau est toute douce, bisous", 'បាទអូន។')).toBe(true)
	})
	it('pas de drapeau : la traduction la plus compacte de la baseline (45 %, ហត់ = 1 mot pour tout) passe', () => {
		expect(khmerTooShort('Je suis tellement fatigué ce soir', 'បងហត់ណាស់យប់នេះ')).toBe(false)
		expect(khmerTooShort("J'ai mis de la crème sur mon visage, ma peau est toute douce", 'បងដាក់ក្រែមលើមុខ ស្បែកបងទន់អស់។')).toBe(false)
	})
	it('ne juge pas une source khmère (kh = correction du khmer, longueur ~1:1)', () => {
		expect(khmerTooShort('អូនហត់ណាស់យប់នេះ', 'អូនហត់')).toBe(false)
	})
	it('pas de drapeau sur les micro-sorties (< 6 caractères) : réponse d\'un mot déjà rejetée par la forme', () => {
		expect(khmerTooShort('Bonjour ma chérie, je suis rentré vers 22h', 'OK')).toBe(false)
		expect(khmerTooShort('Bonjour', '')).toBe(false)
	})
})

describe('khmerRepetition — boucles de répétition (hallucination en boucle)', () => {
	it('drapeau : un token répété 4 fois de suite', () => {
		expect(khmerRepetition('ហត់ ហត់ ហត់ ហត់ យប់នេះ')).toBe(true)
	})
	it('drapeau : un bigramme répété (boucle typique de génération)', () => {
		expect(khmerRepetition('នឹកអូន ណាស់ នឹកអូន ណាស់ នឹកអូន ណាស់')).toBe(true)
	})
	it('drapeau : le texte entier dupliqué', () => {
		expect(khmerRepetition('បងហត់ណាស់យប់នេះ នឹកអូនណាស់បងហត់ណាស់យប់នេះ នឹកអូនណាស់')).toBe(true)
	})
	it('pas de drapeau : les répétitions légitimes du khmer (ស៊ូៗ, rires, insistance courte)', () => {
		expect(khmerRepetition('បងត្រូវស៊ូៗ អូនស្តារវិញឆាប់។')).toBe(false)
		expect(khmerRepetition('ហាហា ហាហា បងពូកែធ្វើណាស់')).toBe(false)
		expect(khmerRepetition('បងហត់ ហត់ យប់នេះ')).toBe(false) // 2 fois seulement, pas 4
		expect(khmerRepetition('អូននឹកបងណាស់។')).toBe(false)
		expect(khmerRepetition('')).toBe(false)
		expect(khmerRepetition(undefined)).toBe(false)
	})
})

describe('looksTruncatedJson — JSON coupé (MAX_TOKENS / coupure réseau)', () => {
	it('drapeau : JSON coupé en pleine chaîne (le cas réel du 02/12 : "Unexpected end of JSON input")', () => {
		expect(looksTruncatedJson('{"lang":"fr","terms":[],"en":"I think","kh":"អ')).toBe(true)
		expect(looksTruncatedJson('{"lang":"fr"')).toBe(true)
		expect(looksTruncatedJson('{"results":[{"i":1,"kh":"អ},{"i":2')).toBe(true)
	})
	it('pas de drapeau : JSON complet, chaîne vide, ou texte non-JSON (refus du modèle ≠ troncature)', () => {
		expect(looksTruncatedJson('{"lang":"fr","terms":[],"en":"ok","kh":"អូ","fr":"ok"}')).toBe(false)
		expect(looksTruncatedJson('')).toBe(false)
		expect(looksTruncatedJson('pas json du tout')).toBe(false)
		expect(looksTruncatedJson(undefined)).toBe(false)
	})
	it('distingue troncature et JSON invalide complet (accolades équilibrées mais contenu faux)', () => {
		expect(looksTruncatedJson('{lang: fr}')).toBe(false) // malformé mais PAS tronqué
	})
})

describe('frEnIdentical — "en" contenant le français (non-traduction, échec réel du 02/12)', () => {
	it('drapeau : le cas réel — khmer source, fr et en identiques ("Chéri, as-tu déjà mangé ?" dans les 2)', () => {
		expect(frEnIdentical('បងញ៉ាំបាយហើយឬនៅ?', 'Chéri, as-tu déjà mangé ?', 'Chéri, as-tu déjà mangé ?')).toBe(true)
	})
	it('pas de drapeau : en traduit vraiment, ou rendu identique trop court pour juger', () => {
		expect(frEnIdentical('បងញ៉ាំបាយហើយឬនៅ?', 'Chéri, as-tu déjà mangé ?', 'Have you eaten yet?')).toBe(false)
		expect(frEnIdentical('បងញ៉ាំបាយហើយឬនៅ?', 'OK', 'OK')).toBe(false)
		expect(frEnIdentical('បងញ៉ាំបាយហើយឬនៅ?', '', '')).toBe(false)
	})
	it('ne juge pas une source fr/en : un rendu fr===en y reste possible pour un nom pur', () => {
		expect(frEnIdentical('Disneyland Paris', 'Disneyland Paris', 'Disneyland Paris')).toBe(false)
	})
})

describe('suspectKhmerIssue — chaîne de décision unique (prod vertex.ts + éval)', () => {
	// Ordre : corruption certaine (script/latin collé) → heuristiques structurelles renforcées
	// (02/12/2026) → heuristiques de sens (glossaire, nombres, tendresse, pronoms).
	it('échec réel du 02/12 (gemini-lite) : fr==en pour une source khmère → fr_en_identical', () => {
		expect(suspectKhmerIssue('បងញ៉ាំបាយហើយឬនៅ?', {
			kh: 'បងញ៉ាំបាយហើយឬនៅ?', fr: 'Chéri, as-tu déjà mangé ?', en: 'Chéri, as-tu déjà mangé ?',
		}, false)).toBe('fr_en_identical')
	})
	it('les sorties valides de la baseline ne déclenchent RIEN (même la plus compacte et la plus latinisée)', () => {
		expect(suspectKhmerIssue('Je suis tellement fatigué ce soir', {
			kh: 'បងហត់ណាស់យប់នេះ', fr: 'Je suis tellement fatigué ce soir', en: "I'm so tired tonight",
		}, true)).toBeNull()
		expect(suspectKhmerIssue('le billet pour Disneyland', {
			kh: 'មិនថាជាសំបុត្រយន្តហោះរបស់អូន ឬសំបុត្រ Disney ឡែណដ។', fr: 'billet', en: 'ticket',
		}, false)).toBeNull()
	})
	it('la corruption historique reste attrapée AVANT les nouvelles règles (latin collé → glued_latin)', () => {
		expect(suspectKhmerIssue('les boutons', {
			kh: 'បុortonexus នៅលើមុខ', fr: 'les boutons', en: 'pimples',
		}, true)).toBe('glued_latin')
	})
	it('une sortie tronquée en cours de génération → too_short', () => {
		expect(suspectKhmerIssue('Bonjour ma chérie, je suis rentré vers 22h et je pars au travail tôt demain', {
			kh: 'បាទ អូន។', fr: 'Bonjour', en: 'Hello',
		}, true)).toBe('too_short')
	})
	it('un mélange khmer + arabe est une corruption structurelle (jamais masquée par une heuristique de sens)', () => {
		const t = { kh: 'ពួកគេលក់កាហ្វេ حلم នៅខាងក្រោម', fr: 'Ils vendent du café', en: 'They sell coffee' }
		expect(structuralKhmerIssue('Ils vendent du café', t)).toBe('foreign_script')
		expect(suspectKhmerIssue('Ils vendent du café', t, true)).toBe('foreign_script')
	})
})

describe('buildEventNameUser', () => {
	it('contient le nom, le contexte évènement et la consigne noms propres/translittération', () => {
		const u = buildEventNameUser('Disneyland Paris')
		expect(u).toContain('Message : "Disneyland Paris"')
		expect(u).toContain("NOM d'un évènement de couple")
		expect(u).toContain('noms propres')
		expect(u).toContain('translittère')
	})
	it('neutralise les guillemets du nom (ne casse pas la citation)', () => {
		expect(buildEventNameUser('Le "Grand" soir')).toContain('Message : "Le \'Grand\' soir"')
	})
	it('conserve le khmer tel quel', () => {
		expect(buildEventNameUser('ដំណើរកម្សាន្ត')).toContain('"ដំណើរកម្សាន្ត"')
	})
})

describe('buildBatchTranslateSystem / buildBatchTranslateUser (batch)', () => {
	it('le system batch garde les règles communes + schéma tableau results', () => {
		const s = buildBatchTranslateSystem('Chet')
		expect(s).toContain('CONTEXTE DU COUPLE')
		expect(s).toContain('GLOSSAIRE')
		expect(s).toContain('"results"')
		expect(s).toContain('"i"')
		// auteur Chet : la règle pronoms បង/អូน reste présente dans le batch
		expect(s).toContain('AUTEUR DE CE MESSAGE = CHET')
	})
	it('le system single garde son schéma historique (pas de régression de prompt)', () => {
		const s = buildTranslateSystem('Chet')
		expect(s).toContain('{"lang":"code_langue","terms":')
		expect(s).not.toContain('"results"')
	})
	it('le user batch liste les textes numérotés avec leur contexte, guillemets neutralisés', () => {
		const u = buildBatchTranslateUser([
			{ text: 'Disneyland "Paris"' },
			{ text: 'Voyage', context: 'Chet: on part où ?' },
		])
		expect(u).toContain('indépendants')
		expect(u).toContain('1.')
		expect(u).toContain('2.')
		expect(u).toContain("'Paris'")
		expect(u).toContain('contexte récent')
		expect(u).toContain('Voyage')
	})
})

describe('caching du prompt système (chantier item 61 — cache implicite Gemini)', () => {
	// Caching implicite Gemini 2.5 : actif par défaut, remise 90 % sur les tokens cachés, plancher
	// 2 048 tokens, hit = préfixe byte-identique d'un appel à l'autre (doc Vertex "context-cache-overview").
	// Le system est le seul préfixe cacheable (systemInstruction envoyé séparément du user dans
	// geminiRequest) : il doit être déterministe par auteur et sans contenu variable.
	it('le system est déterministe : deux appels au même auteur → byte-identique (préfixe cacheable)', () => {
		expect(buildTranslateSystem('Chet')).toBe(buildTranslateSystem('Chet'))
		expect(buildTranslateSystem('Lys')).toBe(buildTranslateSystem('Lys'))
		expect(buildBatchTranslateSystem('Chet')).toBe(buildBatchTranslateSystem('Chet'))
	})
	it('le system ne contient aucun contenu variable (date, horodatage, id)', () => {
		for (const a of ['Chet', 'Lys', undefined]) {
			expect(buildTranslateSystem(a)).not.toMatch(/\d{4}-\d{2}-\d{2}|\bnow\b|new Date/i)
			expect(buildBatchTranslateSystem(a)).not.toMatch(/\d{4}-\d{2}-\d{2}|\bnow\b|new Date/i)
		}
	})
	it('la partie variable (message, contexte) vit dans le user, en FIN de prompt', () => {
		// Le system ne contient jamais le message traduit : le préfixe cacheable ne bouge pas d'un
		// appel à l'autre, seul le user (après le system) est retraité au prix plein.
		const s = buildTranslateSystem('Chet')
		expect(s).not.toContain('CONVERSATION RÉCENTE')
		expect(s).not.toContain('Message : "')
		const u = buildTranslateUser('Bonjour', 'Chet: salut')
		expect(u.trimEnd().endsWith('Bonjour"')).toBe(true) // la variable est la dernière chose envoyée
	})
	it('les variantes (single/batch, Chet/Lys) partagent le même corps de règles avant le schéma', () => {
		// Deux prompts qui divergent au premier token différent cassent le cache après ce token :
		// le corps commun (contexte, règles, glossaires) doit être identique AVANT le schéma de sortie.
		// Le batch insère son paragraphe « Rôle ici » entre les glossaires et son schéma — divergence
		// assumée (schéma différent), mais tout ce que le single a avant son « Réponds UNIQUEMENT »
		// doit être présent tel quel dans le batch.
		const cut = buildTranslateSystem('Chet').indexOf('Réponds UNIQUEMENT')
		expect(buildBatchTranslateSystem('Chet').startsWith(buildTranslateSystem('Chet').slice(0, cut))).toBe(true)
		// Même chose pour les 2 auteurs : la seule divergence est le bloc auteur, elle tombe au même
		// endroit dans les deux variantes (2 préfixes stables, 2 entrées de cache indépendantes).
		expect(buildTranslateSystem('Chet').indexOf('AUTEUR DE CE MESSAGE'))
			.toBe(buildTranslateSystem('Lys').indexOf('AUTEUR DE CE MESSAGE'))
	})
})

describe('pickBatchTranslations', () => {
	it('parse un tableau complet et rend les items dans l\'ordre des indices', () => {
		const raw = JSON.stringify({ results: [
			{ i: 2, lang: 'en', en: 'Trip', kh: 'ដំណើរ', fr: 'Voyage' },
			{ i: 1, lang: 'fr', en: 'Wedding', kh: 'អាពាហ៍ពិលាភ', fr: 'Mariage' },
		] })
		expect(pickBatchTranslations(raw, 2).map(t => t.fr)).toEqual(['Mariage', 'Voyage'])
	})
	it('throw sur JSON cassé, tableau de mauvaise taille, index dupliqué ou manquant', () => {
		expect(() => pickBatchTranslations('pas json', 2)).toThrow()
		expect(() => pickBatchTranslations('{"results":[]}', 2)).toThrow()
		expect(() => pickBatchTranslations('{"results":[{"i":1,"lang":"fr","en":"a","kh":"ក","fr":"b"}]}', 2)).toThrow()
		expect(() => pickBatchTranslations('{"results":[{"i":1,"lang":"fr","en":"a","kh":"ក","fr":"b"},{"i":1,"lang":"fr","en":"c","kh":"ដ","fr":"d"}]}', 2)).toThrow()
	})
	it('throw sur champ vide ou kh identique à fr/en (non-traduction)', () => {
		expect(() => pickBatchTranslations('{"results":[{"i":1,"lang":"fr","en":"","kh":"ក","fr":"b"}]}', 1)).toThrow()
		expect(() => pickBatchTranslations('{"results":[{"i":1,"lang":"fr","en":"a","kh":"a","fr":"a"}]}', 1)).toThrow()
	})
})
