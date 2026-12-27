<script lang="ts">
	// Le diaporama du coffre + « retour » du téléphone, chargés au premier lancement.
	import { onMount, type ComponentProps } from 'svelte';
	import { pushOverlayEntry } from '$lib/overlay';
	import Slideshow from '../../coffre/components/Slideshow.svelte';

	let { onClose, ...props }: ComponentProps<typeof Slideshow> = $props();

	let overlay: ReturnType<typeof pushOverlayEntry> | null = null;
	onMount(() => {
		overlay = pushOverlayEntry(() => { overlay = null; onClose(); });
		return () => overlay?.dispose();
	});
</script>

<Slideshow {...props} onClose={() => (overlay ? overlay.close() : onClose())} />
