<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import type EventForm from './EventForm.svelte';

	// Formulaire d'évènement chargé à la première ouverture (budget du bundle initial du coffre).
	let props: ComponentProps<typeof EventForm> = $props();
	let Form = $state<typeof EventForm | null>(null);
	$effect(() => {
		if (props.open && !Form) void import('./EventForm.svelte').then((m) => (Form = m.default));
	});
</script>

{#if Form}<Form {...props} />{/if}
