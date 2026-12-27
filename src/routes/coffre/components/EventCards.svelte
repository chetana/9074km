<script lang="ts">
	import type { ReaderLang } from '$lib/events-ui';
	import EventCandidates from './EventCandidates.svelte';
	import EventSummary from './EventSummary.svelte';

	interface Props {
		eventId: number;
		version: number;
		count: number;
		loading: boolean;
		readerLang: ReaderLang;
		onAdded: () => Promise<void>;
	}
	let { eventId, version, count, loading, readerLang, onAdded }: Props = $props();
</script>

<EventCandidates {eventId} {readerLang} {onAdded} refresh={`${version}:${count}`} />
{#if count > 0 && !loading}
	{#key `${version}:${count}`}<EventSummary {eventId} />{/key}
{/if}
