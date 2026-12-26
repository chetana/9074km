<script lang="ts">
	// Confirmation de suppression définitive, commune à la vue Dates et à la vue évènement.
	import ConfirmSheet from './ConfirmSheet.svelte';
	import { S } from '$lib/selection-i18n';
	import { T } from '$lib/events-i18n';
	import { fillT } from '$lib/events-ui';
	import { khmerDigits } from '$lib/selection-bulk';

	interface Props { open: boolean; count: number; onConfirm: () => void; onclose: () => void }
	let { open, count, onConfirm, onclose }: Props = $props();
</script>

<ConfirmSheet
	{open}
	danger
	title={{ fr: fillT(S.deleteMediaQ.fr, { n: count }), kh: S.deleteMediaQ.kh.replace('{n}', khmerDigits(count)) }}
	note={S.deleteMediaNote}
	confirm={T.deleteForever}
	{onConfirm}
	{onclose}
/>
