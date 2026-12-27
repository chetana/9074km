<script lang="ts" module>
	import type FileViewer from './FileViewer.svelte';

	// La visionneuse (zoom, raccourcis, cache des voisines) est hors du bundle initial du coffre.
	let Viewer = $state.raw<typeof FileViewer | null>(null);
	export async function loadViewer() {
		try { Viewer ??= (await import('./FileViewer.svelte')).default; } catch { /* réessayé à la prochaine ouverture */ }
	}
</script>

<script lang="ts">
	import { onMount, type ComponentProps } from 'svelte';

	let props: ComponentProps<typeof FileViewer> = $props();
	onMount(() => void loadViewer().then(() => { if (!Viewer) props.onClose(); }));
</script>

{#if Viewer}<Viewer {...props} />{/if}
