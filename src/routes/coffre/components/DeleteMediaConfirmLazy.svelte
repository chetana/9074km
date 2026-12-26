<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import type DeleteMediaConfirm from './DeleteMediaConfirm.svelte';

	// Confirmation de suppression chargée à la première demande (budget du bundle initial du coffre).
	let props: ComponentProps<typeof DeleteMediaConfirm> = $props();
	let Loaded = $state<typeof DeleteMediaConfirm | null>(null);
	$effect(() => {
		if (props.open && !Loaded) void import('./DeleteMediaConfirm.svelte').then((m) => (Loaded = m.default));
	});
</script>

{#if Loaded}<Loaded {...props} />{/if}
