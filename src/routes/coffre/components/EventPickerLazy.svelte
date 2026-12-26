<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import type EventPicker from './EventPicker.svelte';

	// Sélecteur d’évènement chargé à la première ouverture (budget du bundle initial du coffre).
	let props: ComponentProps<typeof EventPicker> = $props();
	let Loaded = $state<typeof EventPicker | null>(null);
	$effect(() => {
		if (props.open && !Loaded) void import('./EventPicker.svelte').then((m) => (Loaded = m.default));
	});
</script>

{#if Loaded}<Loaded {...props} />{/if}
