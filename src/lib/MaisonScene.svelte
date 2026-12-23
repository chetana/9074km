<script lang="ts">
	import type { SkyPhase } from './maison';

	interface Props {
		hour: number;
		phase: SkyPhase;
		colors: { top: string; mid: string; bot: string };
		lit: boolean;
		starsOpacity: number;
	}
	let { hour, phase, colors, lit, starsOpacity }: Props = $props();

	// Position du soleil (6h→18h) et de la lune (18h→6h) sur un arc doux.
	const sunT = $derived(Math.min(1, Math.max(0, (hour - 6) / 12)));
	const sunLeft = $derived(10 + 80 * sunT);
	const sunTop = $derived(46 - 30 * Math.sin(Math.PI * sunT));
	const sunOpacity = $derived(phase === 'night' ? 0 : phase === 'day' ? 1 : 0.8);

	const nightH = $derived(((hour - 18) % 24 + 24) % 24);
	const moonT = $derived(Math.min(1, nightH / 12));
	// La lune se lève dans le ciel dégagé à droite de la maison (sous la pastille de phase).
	const moonLeft = $derived(76 + 12 * Math.sin(Math.PI * moonT));
	const moonTop = $derived(28 - 6 * Math.sin(Math.PI * moonT));
	const moonOpacity = $derived(starsOpacity);

	// Étoiles à positions fixes (déterministes), tailles et délais variés — densité renforcée
	// dans les zones de ciel visibles (à droite de la maison, au-dessus du toit).
	const STARS = [
		[6, 12, 2.2], [14, 26, 1.4], [21, 8, 1.8], [29, 19, 2.6], [36, 7, 1.3],
		[44, 23, 2.0], [52, 10, 1.8], [59, 28, 2.6], [67, 6, 1.6], [73, 18, 2.4],
		[81, 9, 1.9], [88, 24, 2.6], [93, 13, 1.8], [10, 38, 1.2], [25, 34, 1.6],
		[49, 36, 1.3], [64, 39, 1.9], [79, 35, 1.6], [90, 40, 2.2], [4, 52, 1.2],
		[33, 46, 1.1], [70, 50, 1.2],
		// Bande de ciel dégagée à droite et au-dessus du toit
		[56, 15, 2.0], [62, 20, 1.5], [70, 12, 1.8], [84, 17, 2.2], [92, 30, 1.8],
		[95, 44, 2.1], [86, 54, 1.5], [80, 62, 1.7], [3, 34, 1.4], [8, 46, 1.6],
		[48, 42, 1.3], [66, 30, 1.4],
	] as const;

	const phaseClass = $derived(`phase-${phase}`);
</script>

<div
	class="scene {phaseClass}"
	class:is-lit={lit}
	style:--sky-top={colors.top}
	style:--sky-mid={colors.mid}
	style:--sky-bot={colors.bot}
	style:--stars-opacity={starsOpacity}
	style:--sun-left={`${sunLeft.toFixed(1)}%`}
	style:--sun-top={`${sunTop.toFixed(1)}%`}
	style:--sun-opacity={sunOpacity}
	style:--moon-left={`${moonLeft.toFixed(1)}%`}
	style:--moon-top={`${moonTop.toFixed(1)}%`}
	style:--moon-opacity={moonOpacity}
	aria-hidden="true"
>
	<div class="stars">
		{#each STARS as [x, y, size], i}
			<span
				class="star"
				style:left="{x}%"
				style:top="{y}%"
				style:width="{size}px"
				style:height="{size}px"
				style:animation-delay="{-(i * 0.47).toFixed(2)}s"
				style:animation-duration="{(3.1 + (i % 5) * 0.55).toFixed(2)}s"
			></span>
		{/each}
	</div>

	<div class="moon"></div>
	<div class="sun"></div>

	<div class="clouds">
		<svg class="cloud cloud-1" viewBox="0 0 140 54" aria-hidden="true">
			<path d="M22 46 C8 46 4 34 16 30 C14 16 34 10 44 22 C52 8 78 8 84 24 C98 18 116 26 114 38 C124 40 126 46 118 46 Z" />
		</svg>
		<svg class="cloud cloud-2" viewBox="0 0 140 54" aria-hidden="true">
			<path d="M22 46 C8 46 4 34 16 30 C14 16 34 10 44 22 C52 8 78 8 84 24 C98 18 116 26 114 38 C124 40 126 46 118 46 Z" />
		</svg>
		<svg class="cloud cloud-3" viewBox="0 0 140 54" aria-hidden="true">
			<path d="M22 46 C8 46 4 34 16 30 C14 16 34 10 44 22 C52 8 78 8 84 24 C98 18 116 26 114 38 C124 40 126 46 118 46 Z" />
		</svg>
	</div>

	<svg class="house" viewBox="0 0 640 320" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
		<defs>
			<linearGradient id="m-roof" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color="#F3B2A4" />
				<stop offset="100%" stop-color="#E38D84" />
			</linearGradient>
			<linearGradient id="m-body" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color="#FFF7EC" />
				<stop offset="100%" stop-color="#FDEAD9" />
			</linearGradient>
			<radialGradient id="m-glow" cx="50%" cy="50%" r="50%">
				<stop offset="0%" stop-color="#FFE39A" stop-opacity="0.95" />
				<stop offset="55%" stop-color="#FFD27A" stop-opacity="0.45" />
				<stop offset="100%" stop-color="#FFD27A" stop-opacity="0" />
			</radialGradient>
			<radialGradient id="m-ground-glow" cx="50%" cy="50%" r="50%">
				<stop offset="0%" stop-color="#FFE4A8" stop-opacity="0.55" />
				<stop offset="100%" stop-color="#FFE4A8" stop-opacity="0" />
			</radialGradient>
			<clipPath id="m-clip-che">
				<circle cx="236" cy="185" r="31" />
			</clipPath>
			<clipPath id="m-clip-lys">
				<circle cx="404" cy="185" r="31" />
			</clipPath>
		</defs>

		<!-- Collines et pelouse -->
		<path d="M0 270 Q 140 236 270 262 T 640 252 L 640 320 L 0 320 Z" fill="#DCEBCF" />
		<path d="M0 290 Q 170 268 330 286 T 640 282 L 640 320 L 0 320 Z" fill="#CDE2BF" />
		<ellipse class="ground-glow" cx="320" cy="296" rx="180" ry="30" fill="url(#m-ground-glow)" />

		<!-- Arbre à gauche -->
		<rect x="88" y="214" width="13" height="66" rx="5" fill="#C99C86" />
		<g class="tree">
			<circle cx="94" cy="182" r="46" fill="#B9D9AF" />
			<circle cx="130" cy="198" r="32" fill="#A9CEA1" />
			<circle cx="62" cy="202" r="30" fill="#C4E0BA" />
			<circle cx="102" cy="160" r="28" fill="#CBE5C0" />
		</g>

		<!-- Buissons à droite + fleurs -->
		<circle cx="530" cy="270" r="30" fill="#B4D6AB" />
		<circle cx="560" cy="276" r="24" fill="#A6CB9E" />
		<circle cx="504" cy="278" r="20" fill="#C0DDB6" />
		<circle cx="520" cy="262" r="4" fill="#F6B6C3" />
		<circle cx="544" cy="266" r="3.5" fill="#FFE39A" />
		<circle cx="558" cy="280" r="3.5" fill="#F6B6C3" />
		<circle cx="70" cy="286" r="3.5" fill="#FFE39A" />
		<circle cx="150" cy="282" r="3" fill="#F6B6C3" />

		<!-- Chemin de petits pas -->
		<ellipse cx="320" cy="304" rx="27" ry="7" fill="#F4DDC9" />
		<ellipse cx="306" cy="314" rx="20" ry="5" fill="#F4DDC9" opacity="0.85" />
		<ellipse cx="332" cy="316" rx="16" ry="4" fill="#F4DDC9" opacity="0.7" />

		<!-- Cheminée + fumée -->
		<rect x="398" y="56" width="34" height="76" rx="5" fill="#D98B80" />
		<rect x="390" y="48" width="50" height="13" rx="5" fill="#C97B72" />
		<rect x="404" y="70" width="22" height="4" rx="2" fill="#C97B72" opacity="0.5" />
		<circle class="smoke s1" cx="416" cy="40" r="10" fill="#FFF7EE" />
		<circle class="smoke s2" cx="422" cy="36" r="12" fill="#FFF7EE" />
		<circle class="smoke s3" cx="410" cy="32" r="8" fill="#FFF7EE" />

		<!-- Maison -->
		<rect x="182" y="126" width="276" height="160" rx="12" fill="url(#m-body)" stroke="#EACDBB" stroke-width="3" />
		<rect x="182" y="272" width="276" height="14" fill="#F0D4C3" />
		<path d="M152 140 L 320 38 L 488 140 Z" fill="url(#m-roof)" stroke="#D17F77" stroke-width="4" stroke-linejoin="round" />
		<path d="M168 136 L 320 48 L 472 136" fill="none" stroke="#F8C8BC" stroke-width="3" stroke-linecap="round" opacity="0.7" />
		<rect x="156" y="134" width="328" height="13" rx="6.5" fill="#D98B82" />

		<!-- Fenêtres avec avatars -->
		<g class="window window-che">
			<circle class="window-glow" cx="236" cy="185" r="74" fill="url(#m-glow)" />
			<circle cx="236" cy="185" r="41" fill="#FFF9F0" stroke="#E6C3B2" stroke-width="4" />
			<circle class="window-pane" cx="236" cy="185" r="35" />
			<g clip-path="url(#m-clip-che)">
				<g class="breathe breathe-che">
					<image class="avatar-img" href="/maison/avatar-chetana.webp" x="202" y="151" width="68" height="68" preserveAspectRatio="xMidYMid slice" />
					<image class="blink blink-che" href="/maison/avatar-chetana-blink.webp" x="202" y="151" width="68" height="68" preserveAspectRatio="xMidYMid slice" />
				</g>
			</g>
			<circle cx="236" cy="185" r="35" fill="none" stroke="#EAC7B7" stroke-width="2" opacity="0.85" />
			<circle cx="236" cy="143" r="3.2" fill="#EAB0A4" />
			<rect x="208" y="219" width="56" height="10" rx="4" fill="#D9A68E" />
			<circle cx="220" cy="217" r="4" fill="#F6B6C3" />
			<circle cx="236" cy="215" r="4" fill="#FFE39A" />
			<circle cx="252" cy="217" r="4" fill="#F6B6C3" />
		</g>

		<g class="window window-lys">
			<circle class="window-glow" cx="404" cy="185" r="74" fill="url(#m-glow)" />
			<circle cx="404" cy="185" r="41" fill="#FFF9F0" stroke="#E6C3B2" stroke-width="4" />
			<circle class="window-pane" cx="404" cy="185" r="35" />
			<g clip-path="url(#m-clip-lys)">
				<g class="breathe breathe-lys">
					<image class="avatar-img" href="/maison/avatar-lys.webp" x="370" y="151" width="68" height="68" preserveAspectRatio="xMidYMid slice" />
					<image class="blink blink-lys" href="/maison/avatar-lys-blink.webp" x="370" y="151" width="68" height="68" preserveAspectRatio="xMidYMid slice" />
				</g>
			</g>
			<circle cx="404" cy="185" r="35" fill="none" stroke="#EAC7B7" stroke-width="2" opacity="0.85" />
			<circle cx="404" cy="143" r="3.2" fill="#EAB0A4" />
			<rect x="376" y="219" width="56" height="10" rx="4" fill="#D9A68E" />
			<circle cx="388" cy="217" r="4" fill="#F6B6C3" />
			<circle cx="404" cy="215" r="4" fill="#FFE39A" />
			<circle cx="420" cy="217" r="4" fill="#F6B6C3" />
		</g>

		<!-- Cœur au-dessus de la porte -->
		<path class="heart" d="M320 181 C320 173 307 171 307 180 C307 188 320 196 320 196 C320 196 333 188 333 180 C333 171 320 173 320 181 Z" fill="#F4B3BD" />

		<!-- Porte -->
		<path d="M292 292 L 292 236 Q 292 208 320 208 Q 348 208 348 236 L 348 292 Z" fill="#DBA890" stroke="#C78F79" stroke-width="3" />
		<circle cx="320" cy="238" r="12" fill="#FFE8B0" stroke="#E2B48C" stroke-width="2.5" class="door-light" />
		<circle cx="339" cy="256" r="3.6" fill="#F4C878" />
		<rect x="282" y="290" width="76" height="11" rx="5" fill="#E8CBB9" />
		<rect x="298" y="296" width="44" height="6" rx="3" fill="#D9B7A4" />

		<!-- Petites lumières de jardin allumées le soir -->
		<circle class="garden-light gl1" cx="274" cy="300" r="4" fill="#FFE39A" />
		<circle class="garden-light gl2" cx="370" cy="298" r="4" fill="#FFE39A" />
	</svg>
</div>

<style>
	.scene {
		position: relative;
		width: 100%;
		height: clamp(190px, 24vh, 300px);
		overflow: hidden;
		background: linear-gradient(180deg, var(--sky-top) 0%, var(--sky-mid) 54%, var(--sky-bot) 100%);
		transition: background 3s ease-in-out;
		isolation: isolate;
	}

	@media (min-width: 860px) {
		.scene {
			height: clamp(245px, 34vh, 330px);
		}
	}

	.stars {
		position: absolute;
		inset: 0;
		opacity: var(--stars-opacity);
		transition: opacity 2.5s ease;
	}
	.star {
		position: absolute;
		border-radius: 50%;
		background: #fffaf0;
		box-shadow: 0 0 4px rgba(255, 247, 214, 0.9);
		opacity: 0.85;
		animation: twinkle 3.6s ease-in-out infinite;
	}
	@keyframes twinkle {
		0%, 100% { opacity: 0.35; transform: scale(0.9); }
		50% { opacity: 1; transform: scale(1.08); }
	}

	.sun {
		position: absolute;
		left: var(--sun-left);
		top: var(--sun-top);
		width: clamp(44px, 11vw, 64px);
		height: clamp(44px, 11vw, 64px);
		transform: translate(-50%, -50%);
		border-radius: 50%;
		background: radial-gradient(circle at 38% 34%, #FFFDF2 0%, #FFE9A8 48%, #FFD078 100%);
		box-shadow: 0 0 34px 12px rgba(255, 224, 150, 0.55);
		opacity: var(--sun-opacity);
		transition: opacity 2s ease, left 2s linear, top 2s linear;
	}

	.moon {
		position: absolute;
		left: var(--moon-left);
		top: var(--moon-top);
		width: clamp(34px, 9vw, 50px);
		height: clamp(34px, 9vw, 50px);
		transform: translate(-50%, -50%);
		border-radius: 50%;
		background:
			radial-gradient(circle at 68% 62%, rgba(207, 192, 228, 0.55) 0 16%, transparent 17%),
			radial-gradient(circle at 34% 40%, rgba(214, 201, 234, 0.5) 0 12%, transparent 13%),
			linear-gradient(135deg, #FFFDF6 0%, #F3E8FF 100%);
		box-shadow: 0 0 26px 7px rgba(232, 218, 255, 0.5);
		opacity: var(--moon-opacity);
		transition: opacity 2.5s ease, left 2s linear, top 2s linear;
	}

	.clouds {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.cloud {
		position: absolute;
		fill: #ffffff;
		opacity: 0.55;
		filter: blur(0.4px);
		animation: drift 36s ease-in-out infinite alternate;
	}
	.scene.is-lit .cloud { opacity: 0.3; }
	.cloud-1 { width: 28%; left: 4%; top: 12%; animation-duration: 42s; }
	.cloud-2 { width: 22%; left: 56%; top: 20%; opacity: 0.42; animation-duration: 52s; animation-delay: -12s; }
	.cloud-3 { width: 18%; left: 28%; top: 4%; opacity: 0.38; animation-duration: 47s; animation-delay: -20s; }
	@keyframes drift {
		from { transform: translateX(-14px); }
		to { transform: translateX(18px); }
	}

	.house {
		position: absolute;
		left: 50%;
		bottom: 0;
		transform: translateX(-50%);
		width: min(94%, 480px);
		height: auto;
		display: block;
		filter: drop-shadow(0 6px 10px rgba(90, 52, 60, 0.08));
	}

	.window-pane {
		fill: #cfe7f3;
		transition: fill 1.5s ease;
	}
	.scene.is-lit .window-pane { fill: #ffdf8f; }
	.window-glow {
		opacity: 0;
		transition: opacity 1.8s ease;
	}
	.scene.is-lit .window-glow { opacity: 0.95; }
	.ground-glow {
		opacity: 0;
		transition: opacity 1.8s ease;
	}
	.scene.is-lit .ground-glow { opacity: 1; }

	.garden-light {
		opacity: 0;
		transition: opacity 1.5s ease;
		animation: glow-pulse 3.8s ease-in-out infinite;
	}
	.garden-light.gl2 { animation-delay: -1.7s; }
	.scene.is-lit .garden-light { opacity: 0.95; }
	@keyframes glow-pulse {
		0%, 100% { filter: drop-shadow(0 0 2px rgba(255, 230, 160, 0.5)); }
		50% { filter: drop-shadow(0 0 6px rgba(255, 230, 160, 0.95)); }
	}
	.scene:not(.is-lit) .garden-light { animation: none; }

	.door-light { transition: fill 1.5s ease; }
	.scene.is-lit .door-light { fill: #ffe6a4; }

	/* Respiration douce, désynchronisée entre les deux personnages */
	.breathe {
		transform-box: fill-box;
		transform-origin: 50% 100%;
	}
	.breathe-che { animation: breathe 6.8s ease-in-out infinite; }
	.breathe-lys { animation: breathe 7.9s ease-in-out infinite; animation-delay: -1.4s; }
	@keyframes breathe {
		0%, 100% { transform: translateY(0) scale(1); }
		50% { transform: translateY(-1.2px) scale(1.025); }
	}

	/* Clignements : la frame paupières fermées se pose brièvement, rythmes différents */
	.blink { opacity: 0; }
	.blink-che { animation: blink-che 7.4s ease-in-out infinite; }
	.blink-lys { animation: blink-lys 9.1s ease-in-out infinite; animation-delay: -2.6s; }
	@keyframes blink-che {
		0%, 92%, 100% { opacity: 0; }
		93.5%, 95.5% { opacity: 1; }
	}
	@keyframes blink-lys {
		0%, 90%, 100% { opacity: 0; }
		91.5%, 93.5% { opacity: 1; }
	}

	.smoke {
		opacity: 0;
		animation: smoke 5.6s ease-out infinite;
	}
	.smoke.s2 { animation-delay: -1.9s; }
	.smoke.s3 { animation-delay: -3.7s; }
	@keyframes smoke {
		0% { opacity: 0; transform: translate(0, 6px) scale(0.7); }
		22% { opacity: 0.55; }
		100% { opacity: 0; transform: translate(16px, -34px) scale(1.35); }
	}

	@media (prefers-reduced-motion: reduce) {
		.scene,
		.stars,
		.sun,
		.moon,
		.window-pane,
		.window-glow,
		.ground-glow,
		.garden-light,
		.door-light,
		.cloud { transition: none; }
		.star,
		.cloud,
		.breathe,
		.garden-light,
		.smoke { animation: none; }
		.smoke { opacity: 0; }
		.blink {
			animation: none;
			opacity: 0;
		}
	}
</style>
