import { GiftApiError, fetchGifts } from './gifts-api'
import type { GiftDTO } from './gifts-types'

// État partagé de la chronologie des cadeaux. Rien n'est chargé tant que load() n'est pas appelé.
class GiftsStore {
	list = $state<GiftDTO[]>([]);
	loading = $state(false);
	failed = $state(false);
	offline = $state(false);
	hydrated = $state(false);

	async load() {
		this.loading = true;
		this.failed = false;
		try {
			this.list = await fetchGifts();
			this.offline = false;
			this.hydrated = true;
		} catch (e) {
			if (e instanceof GiftApiError && e.status === 0) this.offline = true;
			this.failed = this.list.length === 0;
		} finally {
			this.loading = false;
		}
	}

	upsert(gift: GiftDTO) {
		const i = this.list.findIndex((g) => g.id === gift.id);
		const next = i >= 0 ? this.list.map((g) => (g.id === gift.id ? gift : g)) : [...this.list, gift];
		// Le serveur trie déjà, on garde le même ordre ici pour un affichage immédiat stable.
		this.list = [...next].sort((a, b) => a.dateStart.localeCompare(b.dateStart) || a.id - b.id);
	}

	remove(id: number) {
		this.list = this.list.filter((g) => g.id !== id);
	}

	resetForTests() {
		this.list = [];
		this.loading = false;
		this.failed = false;
		this.offline = false;
		this.hydrated = false;
	}
}

export const giftsStore = new GiftsStore();
