// Scénarios « la vraie vie en France » — contenu 100 % statique (aucun LLM, aucun appel réseau).
// 5 situations du quotidien, 3 choix par étape (un seul adapté), feedback doux et expressions utiles.
// La logique (points, étoiles, progression) est pure pour être testée sans navigateur.

export type ChoiceQuality = 'ideal' | 'ok' | 'off';

export interface ScenarioChoice {
	id: string;
	/** Réponse possible de Lys, en français. */
	text: string;
	quality: ChoiceQuality;
	/** Explication douce : pourquoi c'est bien, ou ce qu'on dirait plutôt. */
	feedback: string;
}

export interface ScenarioStep {
	id: string;
	/** Personnage qui parle (boulangère, pharmacienne…). */
	speaker: string;
	/** Réplique en français A2/B1. */
	line: string;
	choices: ScenarioChoice[];
}

export interface ScenarioExpression {
	fr: string;
	kh: string;
}

export interface Scenario {
	id: string;
	icon: 'croissant' | 'pill' | 'stethoscope' | 'users' | 'train';
	tint: 'gold' | 'mint' | 'lavender' | 'peach' | 'rose';
	level: 'A2' | 'B1';
	title: string;
	titleKh: string;
	place: string;
	placeKh: string;
	intro: string;
	goal: string;
	character: { name: string; role: string };
	steps: ScenarioStep[];
	expressions: ScenarioExpression[];
}

const c = (
	id: string,
	text: string,
	quality: ChoiceQuality,
	feedback: string
): ScenarioChoice => ({ id, text, quality, feedback });

export const SCENARIOS: Scenario[] = [
	{
		id: 'boulangerie',
		icon: 'croissant',
		tint: 'gold',
		level: 'A2',
		title: 'À la boulangerie',
		titleKh: 'នៅហាងនំបុ័ង',
		place: 'Boulangerie du quartier',
		placeKh: 'ហាងនំបុ័ងក្បែរផ្ទះ',
		intro: "Samedi matin, 8 h. Lys entre dans la boulangerie du quartier. Ça sent bon le pain chaud.",
		goal: 'Commander du pain, payer et dire au revoir.',
		character: { name: 'Mme Dubois', role: 'La boulangère' },
		steps: [
			{
				id: 'b1',
				speaker: 'La boulangère',
				line: "Bonjour madame ! Qu'est-ce que je vous sers ?",
				choices: [
					c('b1-a', "Bonjour ! Je voudrais une baguette tradition, s'il vous plaît.", 'ideal',
						"Très bien ! « Je voudrais…, s'il vous plaît » est la formule polie pour commander."),
					c('b1-b', "Bonjour. Une baguette.", 'ok',
						"C'est compris, mais un peu sec. Ajoute « Je voudrais…, s'il vous plaît » pour être plus douce."),
					c('b1-c', "Bonjour, combien coûte la France ?", 'off',
						"La boulangère ne comprend pas. Ici, on commande le pain : « Je voudrais une baguette, s'il vous plaît. »"),
				],
			},
			{
				id: 'b2',
				speaker: 'La boulangère',
				line: 'Et avec ça ?',
				choices: [
					c('b2-a', 'Je vais aussi prendre deux croissants, s\'il vous plaît.', 'ideal',
						"Parfait ! « Je vais aussi prendre… » enchaîne naturellement la commande."),
					c('b2-b', 'Oui. Croissants deux.', 'ok',
						"On comprend, mais en français on dit « deux croissants ». Essaie : « Deux croissants, s'il vous plaît. »"),
					c('b2-c', 'Non, merci, au revoir.', 'off',
						"Tu n'as pas encore payé ! Reste un peu : « Deux croissants, s'il vous plaît. »"),
				],
			},
			{
				id: 'b3',
				speaker: 'La boulangère',
				line: 'Ça fait 3 euros 20. Vous réglez par carte ou en espèces ?',
				choices: [
					c('b3-a', "Par carte, s'il vous plaît.", 'ideal',
						"Très bien ! « Par carte » ou « en espèces » sont les deux réponses naturelles."),
					c('b3-b', 'Oui, carte.', 'ok',
						"On comprend. Une phrase complète est plus polie : « Par carte, s'il vous plaît. »"),
					c('b3-c', 'Merci beaucoup, bonne journée !', 'off',
						"La boulangère attend le paiement. Réponds à sa question : « Par carte, s'il vous plaît. »"),
				],
			},
			{
				id: 'b4',
				speaker: 'La boulangère',
				line: "Voilà, c'est réglé. Vous voulez un sac ?",
				choices: [
					c('b4-a', "Non merci, j'ai mon sac.", 'ideal',
						"Très bien ! Refuser poliment avec « Non merci » est parfait."),
					c('b4-b', 'Pas de sac.', 'ok',
						"C'est clair, mais un peu direct. « Non merci, pas de sac » est plus doux."),
					c('b4-c', 'Oui, je veux tout le magasin.', 'off',
						"Petite blague ! Ici, réponds simplement « Non merci » ou « Oui, s'il vous plaît »."),
				],
			},
			{
				id: 'b5',
				speaker: 'La boulangère',
				line: 'Bonne journée madame ! À bientôt.',
				choices: [
					c('b5-a', 'Merci, vous aussi. À bientôt !', 'ideal',
						"Très bien ! « Vous aussi » renvoie gentiment la formule."),
					c('b5-b', 'Merci.', 'ok',
						"C'est gentil, mais un peu court. « Merci, vous aussi ! » est plus chaleureux."),
					c('b5-c', "Je m'appelle Lys, et vous ?", 'off',
						"La conversation se termine. On répond simplement : « Merci, vous aussi. Au revoir ! »"),
				],
			},
		],
		expressions: [
			{ fr: "Bonjour madame ! Qu'est-ce que je vous sers ?", kh: 'សួស្តី! តើខ្ញុំលក់អ្វីឱ្យអ្នក?' },
			{ fr: "Je voudrais une baguette, s'il vous plaît.", kh: 'ខ្ញុំចង់បាននំបុ័ងមួយ សូម' },
			{ fr: 'Et avec ça ?', kh: 'ហើយបន្ថែមអ្វីទៀត?' },
			{ fr: "Ça fait 3 euros 20.", kh: 'សរុប 3 អឺរ៉ូ 20' },
			{ fr: 'Par carte ou en espèces ?', kh: 'បង់ដោយកាត ឬសាច់ប្រាក់?' },
			{ fr: 'Bonne journée, vous aussi !', kh: 'ថ្ងៃល្អ អ្នកក៏ដូចគ្នា!' },
		],
	},
	{
		id: 'pharmacie',
		icon: 'pill',
		tint: 'mint',
		level: 'A2',
		title: 'À la pharmacie',
		titleKh: 'នៅហាងឱសថ',
		place: 'Pharmacie du centre',
		placeKh: 'ហាងឱសថកណ្តាលក្រុង',
		intro: "Lys a mal à la gorge depuis hier. Elle entre dans la pharmacie et s'approche du comptoir.",
		goal: 'Expliquer son symptôme, répondre aux questions et comprendre le traitement.',
		character: { name: 'Mme Sok', role: 'La pharmacienne' },
		steps: [
			{
				id: 'p1',
				speaker: 'La pharmacienne',
				line: 'Bonjour ! Je peux vous aider ?',
				choices: [
					c('p1-a', "Bonjour, j'ai mal à la gorge depuis hier.", 'ideal',
						"Très bien ! « J'ai mal à… » + « depuis… » décrit le problème et sa durée."),
					c('p1-b', 'Bonjour, gorge.', 'ok',
						"On comprend, mais une phrase complète aide la pharmacienne : « J'ai mal à la gorge. »"),
					c('p1-c', 'Bonjour, je voudrais un croissant.', 'off',
						"Ici, on est à la pharmacie. Dis ce qui te gêne : « J'ai mal à la gorge. »"),
				],
			},
			{
				id: 'p2',
				speaker: 'La pharmacienne',
				line: 'Vous avez de la fièvre ou de la toux ?',
				choices: [
					c('p2-a', "Non, pas de fièvre. Mais j'ai un peu de toux le soir.", 'ideal',
						"Très bien ! « Pas de fièvre » et « un peu de toux » sont naturels."),
					c('p2-b', 'Non fièvre, toux.', 'ok',
						"C'est clair. Avec de petits mots, c'est plus fluide : « Non, pas de fièvre, mais un peu de toux. »"),
					c('p2-c', "Je ne sais pas, je ne parle pas français.", 'off',
						"Tu peux quand même répondre : « Non, pas de fièvre. » Et au besoin : « Vous pouvez parler lentement ? »"),
				],
			},
			{
				id: 'p3',
				speaker: 'La pharmacienne',
				line: 'Je vous conseille des pastilles pour la gorge. Vous êtes allergique à quelque chose ?',
				choices: [
					c('p3-a', 'Oui, je suis allergique aux arachides.', 'ideal',
						"Très important, tu l'as dit clairement ! « Je suis allergique à… » est la bonne formule."),
					c('p3-b', 'Oui, allergique.', 'ok',
						"La pharmacienne a besoin de savoir à quoi : « Je suis allergique aux arachides. »"),
					c('p3-c', 'Non, merci, au revoir.', 'off',
						"C'est une question de sécurité. Réponds : « Non, je ne suis pas allergique » ou « Oui, je suis allergique à… »."),
				],
			},
			{
				id: 'p4',
				speaker: 'La pharmacienne',
				line: "Ces pastilles sont sans sucre. Vous en prenez une toutes les deux heures. C'est clair ?",
				choices: [
					c('p4-a', "Oui, merci. Une toutes les deux heures, c'est bien ça ?", 'ideal',
						"Excellent ! Répéter pour confirmer évite les erreurs de dosage."),
					c('p4-b', "Oui oui, d'accord.", 'ok',
						"C'est bien. Pour être sûre, reformule : « Une toutes les deux heures, c'est bien ça ? »"),
					c('p4-c', "Je n'ai rien compris, je prends tout le paquet.", 'off',
						"Pas de panique : demande « Vous pouvez répéter, s'il vous plaît ? » et relis la notice."),
				],
			},
			{
				id: 'p5',
				speaker: 'La pharmacienne',
				line: 'Voilà. Vous pouvez payer à la caisse. Bon courage !',
				choices: [
					c('p5-a', 'Merci beaucoup pour vos conseils. Bonne journée !', 'ideal',
						"Très bien ! Remercier pour les conseils est une belle façon de finir."),
					c('p5-b', 'Merci.', 'ok',
						"Court mais poli. « Merci beaucoup, bonne journée ! » est plus chaleureux."),
					c('p5-c', "Je ne paie pas, c'est gratuit ?", 'off',
						"En France, on paie à la caisse, souvent avec la carte Vitale. Dis : « Merci, je vais payer à la caisse. »"),
				],
			},
		],
		expressions: [
			{ fr: 'Je peux vous aider ?', kh: 'តើខ្ញុំអាចជួយអ្នកបានទេ?' },
			{ fr: "J'ai mal à la gorge.", kh: 'ខ្ញុំឈឺបំពង់ក' },
			{ fr: 'depuis hier', kh: 'តាំងពីម្សិលមិញ' },
			{ fr: "Je suis allergique à…", kh: 'ខ្ញុំមានអាលែកហ្ស៊ីនឹង…' },
			{ fr: 'Vous pouvez répéter ?', kh: 'អ្នកអាចនិយាយម្តងទៀតបានទេ?' },
			{ fr: 'une toutes les deux heures', kh: 'មួយគ្រាប់រៀងរាល់ពីរម៉ោង' },
		],
	},
	{
		id: 'medecin',
		icon: 'stethoscope',
		tint: 'lavender',
		level: 'B1',
		title: 'Chez le médecin',
		titleKh: 'នៅជួបវេជ្ជបណ្ឌិត',
		place: 'Cabinet médical',
		placeKh: 'គ្លីនិកឯកជន',
		intro: "Lys a rendez-vous chez le médecin. Dans la salle d'attente, elle est un peu stressée. Le docteur l'appelle.",
		goal: 'Décrire ses symptômes, répondre aux questions et reformuler les consignes.',
		character: { name: 'Docteur Martin', role: 'Le médecin' },
		steps: [
			{
				id: 'm1',
				speaker: 'Le docteur',
				line: "Bonjour madame, asseyez-vous. Qu'est-ce qui vous amène aujourd'hui ?",
				choices: [
					c('m1-a', "Bonjour docteur. J'ai des maux de tête depuis trois jours et je dors mal.", 'ideal',
						"Très bien ! Décrire les symptômes et leur durée aide beaucoup le médecin."),
					c('m1-b', 'Bonjour, tête.', 'ok',
						"On devine, mais sois plus précise : « J'ai mal à la tête depuis trois jours. »"),
					c('m1-c', 'Bonjour, je voudrais une baguette.', 'off',
						"Petite blague ? Ici, parle de ta santé : « J'ai mal à la tête depuis trois jours. »"),
				],
			},
			{
				id: 'm2',
				speaker: 'Le docteur',
				line: 'Vous avez déjà eu ça avant ?',
				choices: [
					c('m2-a', 'Oui, parfois quand je travaille beaucoup. Mais jamais aussi longtemps.', 'ideal',
						"Très bien ! « Parfois, quand… » + « mais » donne un contexte clair."),
					c('m2-b', 'Oui, avant.', 'ok',
						"C'est un début. Ajoute quand : « Oui, parfois quand je travaille beaucoup. »"),
					c('m2-c', 'Non, je ne sais pas.', 'off',
						"La question porte sur le passé. Tu peux dire : « Non, c'est la première fois. »"),
				],
			},
			{
				id: 'm3',
				speaker: 'Le docteur',
				line: 'Je vais vous examiner. Vous prenez des médicaments en ce moment ?',
				choices: [
					c('m3-a', "Seulement des vitamines, pas d'autres médicaments.", 'ideal',
						"Très bien ! « Seulement » et « pas d'autres » sont précis et utiles."),
					c('m3-b', 'Oui, vitamines.', 'ok',
						"C'est compréhensible. « Seulement des vitamines » est plus précis."),
					c('m3-c', 'Oui, beaucoup de choses.', 'off',
						"Le médecin a besoin de savoir quoi. Cite le nom : « Je prends seulement des vitamines. »"),
				],
			},
			{
				id: 'm4',
				speaker: 'Le docteur',
				line: "Ce n'est pas grave : c'est surtout de la fatigue. Je vous prescris du repos et un arrêt de travail de deux jours. Vous avez des questions ?",
				choices: [
					c('m4-a', "Oui : est-ce que je peux continuer à travailler sur l'ordinateur ?", 'ideal',
						"Bonne question ! Poser une question précise montre que tu as compris."),
					c('m4-b', "Non, ça va. Merci.", 'ok',
						"Très bien aussi. Si tu as un doute, n'hésite pas : « Est-ce que je peux… ? »"),
					c('m4-c', 'Oui, vous êtes sûr que je vais mourir ?', 'off',
						"Pas de panique ! Le médecin a dit que ce n'était pas grave. Demande simplement : « Est-ce que je peux travailler ? »"),
				],
			},
			{
				id: 'm5',
				speaker: 'Le docteur',
				line: "Voilà l'ordonnance. Vous allez à la pharmacie en bas, et vous revenez dans une semaine si ça ne va pas mieux.",
				choices: [
					c('m5-a', "D'accord, merci docteur. Je reviens dans une semaine si ça ne va pas mieux.", 'ideal',
						"Parfait ! Tu as reformulé la consigne, c'est la meilleure façon de vérifier qu'on a compris."),
					c('m5-b', "D'accord, merci.", 'ok',
						"Poli et clair. Reformuler rassure toujours : « Je reviens dans une semaine si ça ne s'améliore pas. »"),
					c('m5-c', 'Je ne reviens plus jamais.', 'off',
						"Le médecin propose un suivi. Réponds : « D'accord, je reviens dans une semaine si ça ne va pas mieux. »"),
				],
			},
		],
		expressions: [
			{ fr: "Qu'est-ce qui vous amène ?", kh: 'តើអ្នកមានបញ្ហាអ្វី?' },
			{ fr: "J'ai mal à la tête depuis trois jours.", kh: 'ខ្ញុំឈឺក្បាលតាំងពីបីថ្ងៃមក' },
			{ fr: 'Je dors mal.', kh: 'ខ្ញុំគេងមិនលក់' },
			{ fr: "Ce n'est pas grave.", kh: 'មិនធ្ងន់ធ្ងរទេ' },
			{ fr: 'Vous prenez des médicaments ?', kh: 'តើអ្នកញ៉ាំថ្នាំអ្វីខ្លះ?' },
			{ fr: 'une ordonnance', kh: 'វេជ្ជបញ្ជា' },
		],
	},
	{
		id: 'voisin',
		icon: 'users',
		tint: 'peach',
		level: 'A2',
		title: 'Avec le voisin',
		titleKh: 'ជាមួយអ្នកជិតខាង',
		place: "Couloir de l'immeuble",
		placeKh: 'ច្រករបៀងអគារ',
		intro: "Lys croise Marc, son voisin, dans le couloir de l'immeuble. Il tient un grand carton.",
		goal: 'Saluer, faire connaissance et accepter une invitation.',
		character: { name: 'Marc', role: 'Le voisin du deuxième' },
		steps: [
			{
				id: 'v1',
				speaker: 'Marc',
				line: 'Bonjour Lys ! Ça va ?',
				choices: [
					c('v1-a', 'Bonjour Marc ! Ça va bien, merci. Et vous ?', 'ideal',
						"Très bien ! « Et vous ? » renvoie la question poliment."),
					c('v1-b', 'Bonjour, ça va.', 'ok',
						"C'est correct. Ajoute « merci » et « et vous ? » pour être plus sympathique."),
					c('v1-c', 'Oui, au revoir.', 'off',
						"Marc te dit bonjour. Réponds : « Bonjour ! Ça va bien, merci. Et vous ? »"),
				],
			},
			{
				id: 'v2',
				speaker: 'Marc',
				line: "Ça va, merci. Je viens de déménager, j'ai encore plein de cartons. Tu habites ici depuis longtemps ?",
				choices: [
					c('v2-a', 'Oui, depuis deux ans. Je vis au troisième étage avec mon mari.', 'ideal',
						"Très bien ! « Depuis + durée » et « je vis avec… » sont naturels."),
					c('v2-b', 'Oui, deux ans.', 'ok',
						"C'est clair. Une phrase complète est plus conviviale : « Oui, depuis deux ans. »"),
					c('v2-c', 'Non, je suis un fantôme.', 'off',
						"Petite blague ! Dis simplement : « Oui, depuis deux ans. »"),
				],
			},
			{
				id: 'v3',
				speaker: 'Marc',
				line: "Ah, super ! Moi je suis au deuxième. Si tu as besoin de quelque chose, n'hésite pas.",
				choices: [
					c('v3-a', "Merci, c'est gentil ! Si vous avez besoin d'aide pour les cartons, dites-le-moi.", 'ideal',
						"Très bien ! Proposer son aide avec « si…, dites-le-moi » est très chaleureux."),
					c('v3-b', 'Merci.', 'ok',
						"Poli. Tu peux ajouter : « Si vous avez besoin d'aide, n'hésitez pas. »"),
					c('v3-c', "Je n'ai besoin de rien, jamais.", 'off',
						"C'est un peu sec. « Merci, c'est gentil » suffit pour accepter ou refuser."),
				],
			},
			{
				id: 'v4',
				speaker: 'Marc',
				line: 'Merci beaucoup ! Tu veux un café vendredi soir pour fêter mon arrivée ?',
				choices: [
					c('v4-a', "Avec plaisir ! Vendredi, ça me va. À quelle heure ?", 'ideal',
						"Parfait ! « Avec plaisir » accepte l'invitation avec chaleur."),
					c('v4-b', 'Oui, vendredi.', 'ok',
						"C'est oui ! Ajoute « avec plaisir » et demande l'heure : « À quelle heure ? »"),
					c('v4-c', 'Non, je déteste le café et les voisins.', 'off',
						"Un peu fort ! Refuse poliment si tu ne peux pas : « Désolée, vendredi je ne peux pas. »"),
				],
			},
			{
				id: 'v5',
				speaker: 'Marc',
				line: 'Vers 19 h, chez moi. À vendredi !',
				choices: [
					c('v5-a', 'Super, à vendredi 19 h ! Bon courage avec les cartons.', 'ideal',
						"Très bien ! Répéter le rendez-vous confirme et « bon courage » est une belle attention."),
					c('v5-b', "D'accord, à vendredi.", 'ok',
						"C'est clair. Ajoute l'heure : « À vendredi 19 h ! »"),
					c('v5-c', "D'accord, à demain 7 h.", 'off',
						"Attention, le rendez-vous est vendredi à 19 h. Répète : « À vendredi 19 h ! »"),
				],
			},
		],
		expressions: [
			{ fr: 'Ça va ? — Et vous ?', kh: 'សុខសប្បាយទេ? — ហើយអ្នក?' },
			{ fr: 'Je viens de déménager.', kh: 'ខ្ញុំទើបតែផ្លាស់ផ្ទះ' },
			{ fr: 'depuis deux ans', kh: 'តាំងពីពីរឆ្នាំមក' },
			{ fr: "Si tu as besoin, n'hésite pas.", kh: 'បើអ្នកត្រូវការអ្វី កុំស្ទាក់ស្ទើរ' },
			{ fr: 'Avec plaisir !', kh: 'ដោយក្តីរីករាយ!' },
			{ fr: 'À quelle heure ?', kh: 'ម៉ោងប៉ុន្មាន?' },
		],
	},
	{
		id: 'rer',
		icon: 'train',
		tint: 'rose',
		level: 'B1',
		title: 'Prendre le RER',
		titleKh: 'ជិះរថភ្លើង RER',
		place: 'Gare du Nord',
		placeKh: 'ស្ថានីយ Gare du Nord',
		intro: "Lys doit prendre le RER B pour aller à l'aéroport. Le quai est bondé et elle ne comprend pas l'annonce. Elle s'approche d'un agent.",
		goal: "Demander son chemin, reformuler et valider son titre de transport.",
		character: { name: 'M. Diallo', role: 'Agent RER' },
		steps: [
			{
				id: 'r1',
				speaker: "L'agent RER",
				line: 'Bonjour madame, je peux vous aider ?',
				choices: [
					c('r1-a', "Bonjour, je cherche le RER B pour l'aéroport Charles-de-Gaulle. C'est bien ce quai ?", 'ideal',
						"Très bien ! Nommer la ligne et la destination, puis vérifier le quai : parfait."),
					c('r1-b', 'Bonjour, aéroport ?', 'ok',
						"On comprend l'idée. Une phrase complète est plus claire : « Je cherche le RER B pour l'aéroport. »"),
					c('r1-c', 'Bonjour, où est la boulangerie ?', 'off',
						"Ici, on cherche le train. Dis : « Je cherche le RER B pour l'aéroport. »"),
				],
			},
			{
				id: 'r2',
				speaker: "L'agent RER",
				line: "Non, ce quai est pour Robinson. Pour l'aéroport, il faut prendre l'autre côté, voie 4.",
				choices: [
					c('r2-a', "Ah, merci ! Donc je traverse le pont et je prends la voie 4, c'est ça ?", 'ideal',
						"Excellent ! Reformuler avec « donc » et « c'est ça ? » confirme la direction."),
					c('r2-b', "D'accord, voie 4.", 'ok',
						"C'est bon. Vérifie quand même : « Donc je prends la voie 4, c'est bien ça ? »"),
					c('r2-c', 'Je prends quand même ce train ?', 'off',
						"Non, ce train ne va pas à l'aéroport. Demande : « Donc je dois aller voie 4 ? »"),
				],
			},
			{
				id: 'r3',
				speaker: "L'agent RER",
				line: "N'oubliez pas de valider votre billet avant de monter. Vous avez un titre de transport ?",
				choices: [
					c('r3-a', "Oui, j'ai rechargé mon passe Navigo hier. Je le valide tout de suite.", 'ideal',
						"Très bien ! « Valider son titre de transport » est le vocabulaire du métro et du RER."),
					c('r3-b', "Oui, j'ai un ticket.", 'ok',
						"C'est bon. Précise : « J'ai rechargé mon passe Navigo. »"),
					c('r3-c', 'Non, je voyage toujours gratuitement.', 'off',
						"Attention, sans titre de transport c'est une amende. Dis : « Oui, j'ai mon passe Navigo. »"),
				],
			},
			{
				id: 'r4',
				speaker: 'Une annonce',
				line: 'Le prochain train a dix minutes de retard. Il ne s\'arrête pas à toutes les gares.',
				choices: [
					c('r4-a', "D'accord. Est-ce qu'il s'arrête à Aéroport Charles-de-Gaulle 2 ?", 'ideal',
						"Très bien ! Vérifier que ton arrêt est desservi évite les mauvaises surprises."),
					c('r4-b', "D'accord, merci.", 'ok',
						"C'est poli. Si tu as un doute, demande : « Il s'arrête à l'aéroport ? »"),
					c('r4-c', 'Pourquoi il est en retard ? Je veux un remboursement !', 'off',
						"Se plaindre fort n'aide pas. Reste calme : « D'accord. Il s'arrête à l'aéroport ? »"),
				],
			},
			{
				id: 'r5',
				speaker: "L'agent RER",
				line: 'Le train est sur la voie 4. Bon voyage !',
				choices: [
					c('r5-a', 'Merci beaucoup pour votre aide ! Bonne journée.', 'ideal',
						"Très bien ! Remercier l'agent qui t'a guidée est naturel et chaleureux."),
					c('r5-b', 'Merci.', 'ok',
						"Poli. Tu peux dire : « Merci beaucoup pour votre aide ! »"),
					c('r5-c', "C'est tout ?", 'off',
						"C'est un peu sec. Un simple « Merci beaucoup, bonne journée ! » fait plaisir."),
				],
			},
		],
		expressions: [
			{ fr: 'Je cherche le RER B pour…', kh: 'ខ្ញុំកំពុងរក RER B ទៅ…' },
			{ fr: "C'est bien ce quai ?", kh: 'នេះជាចង្កេះរថភ្លើងត្រូវទេ?' },
			{ fr: "Il faut prendre l'autre côté.", kh: 'ត្រូវយកផ្លូវម្ខាងទៀត' },
			{ fr: 'Il a dix minutes de retard.', kh: 'វាយឺតដប់នាទី' },
			{ fr: "Il s'arrête à… ?", kh: 'តើវាឈប់នៅ…ទេ?' },
			{ fr: 'valider son billet', kh: 'ស្គេនសំបុត្រ' },
		],
	},
];

export const QUALITY_POINTS: Record<ChoiceQuality, number> = {
	ideal: 1,
	ok: 0.5,
	off: 0,
};

export function getScenario(id: string): Scenario | undefined {
	return SCENARIOS.find((s) => s.id === id);
}

/** Choix considéré comme la réponse adaptée (exactement un par étape). */
export function bestChoice(step: ScenarioStep): ScenarioChoice {
	const ideal = step.choices.find((ch) => ch.quality === 'ideal');
	if (!ideal) throw new Error(`Étape ${step.id} sans choix adapté`);
	return ideal;
}

/** Points d'une réponse (ideal = 1, ok = 0,5, off = 0). Une étape sans réponse ne compte pas. */
export function pointsFor(quality: ChoiceQuality | null | undefined): number {
	return quality ? QUALITY_POINTS[quality] : 0;
}

export interface ScenarioResult {
	earned: number;
	max: number;
	ratio: number;
	stars: 1 | 2 | 3;
	answered: number;
}

/**
 * Calcule le bilan d'un scénario à partir des qualités choisies, dans l'ordre des étapes.
 * Les réponses manquantes (null/undefined) valent 0 point ; le maximum reste le nombre d'étapes.
 */
export function scoreScenario(
	scenario: Scenario,
	picks: readonly (ChoiceQuality | null | undefined)[]
): ScenarioResult {
	const max = scenario.steps.length;
	let earned = 0;
	let answered = 0;
	for (let i = 0; i < scenario.steps.length; i++) {
		const q = picks[i];
		if (!q) continue;
		answered++;
		earned += QUALITY_POINTS[q] ?? 0;
	}
	const ratio = max > 0 ? earned / max : 0;
	return { earned, max, ratio, stars: starsForRatio(ratio), answered };
}

/** Étoiles encourageantes : jamais 0 (finir un scénario mérite toujours une étoile). */
export function starsForRatio(ratio: number): 1 | 2 | 3 {
	if (ratio >= 0.8) return 3;
	if (ratio >= 0.5) return 2;
	return 1;
}

/** Message de fin, toujours positif, adapté au nombre d'étoiles. */
export function encouragementFor(stars: 1 | 2 | 3): string {
	if (stars === 3) return 'Excellent ! Tu as trouvé les réponses les plus naturelles.';
	if (stars === 2) return "Très bien ! Tu te fais comprendre. Rejoue pour affiner les formules.";
	return "Bravo d'avoir été jusqu'au bout ! Relis les expressions utiles, puis réessaie.";
}

/** Titre doux du retour affiché après un choix. */
export function feedbackTitle(quality: ChoiceQuality): string {
	if (quality === 'ideal') return 'Très bien !';
	if (quality === 'ok') return 'On comprend !';
	return 'Pas tout à fait, mais pas grave';
}
