// Illustrations maison des histoires : SVG dessinés localement (aucun service d'image externe).
// Les libellés servent d'alternative accessible (aria-label) et de garde-fou de test.

export const ART_ALT = {
	'paris-matin': 'Paris au matin : toits, cheminées et ciel bleu',
	'boulangerie': 'Façade d’une boulangerie avec pain et croissants derrière la vitrine',
	'quai': 'Quais de Seine, boîtes vertes des bouquinistes et pont',
	'jardin': 'Jardin ensoleillé avec un banc, un arbre et un ballon rouge',
	'fin-jardin': 'Banc sous un arbre au coucher du soleil',
	'fin-glace': 'Glace à la vanille dans le jardin',
	'fin-quai': 'Bateau sur la Seine près du pont',
	'fin-portrait': 'Portrait dessiné sur un chevalet au bord de l’eau',
	'noel-arrivee': 'Place d’un marché de Noël illuminé avec sapin et chalets',
	'noel-chalet': 'Chalet en bois avec boissons chaudes fumantes',
	'noel-artisan': 'Atelier d’artisan avec boules de Noël en verre suspendues',
	'noel-sapin': 'Grand sapin de Noël étoilé sous la neige',
	'noel-concert': 'Chœur sous le grand sapin, notes de musique',
	'noel-bredele': 'Paquet de bredele et biscuits de Noël près d’une fenêtre',
} as const;

export type ArtId = keyof typeof ART_ALT;

export const ART_IDS = Object.keys(ART_ALT) as ArtId[];
