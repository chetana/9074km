export type GiftGiver = 'chetana' | 'lys' | 'nous' | 'autres'
export type GiftKind = 'attention' | 'cadeau' | 'souvenir'
export type CoffreView = 'dates' | 'events' | 'gifts'

export interface GiftDTO {
	id: number
	dateStart: string // AAAA-MM-JJ
	title: string
	titleKh: string | null
	story: string | null
	storyKh: string | null
	giver: GiftGiver
	/** Précision libre du donneur quand giver = 'autres' (« Kevin & Barbara »). */
	giverLabel: string | null
	kind: GiftKind
	/** Clés S3 sous `cadeaux/...`, la première sert de couverture. */
	media: string[]
}
