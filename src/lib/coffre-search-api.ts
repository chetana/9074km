import { auth } from './auth';
import type { EventDTO } from './events-types';
import type { MediaKindFilter, SortOrder } from './coffre-search';

export interface SearchResult {
	events: EventDTO[];
	eventsTotal: number;
	media: { path: string; day: string; kind: 'image' | 'video' }[];
	mediaTotal: number;
}

export async function fetchSearch(q: string, kind: MediaKindFilter, sort: SortOrder, all: boolean, signal: AbortSignal): Promise<SearchResult> {
	const qs = new URLSearchParams({ q, kind, sort, ...(all ? { all: '1' } : {}) });
	const res = await fetch(`/api/coffre/search?${qs}`, { credentials: 'include', signal });
	if (res.status === 401) auth.signOutSilent();
	if (!res.ok) throw new Error(`API error ${res.status}`);
	return res.json();
}
