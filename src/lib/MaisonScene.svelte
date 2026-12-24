<script lang="ts">
	import type { SkyPhase } from './maison';

	interface Props {
		hour: number;
		phase: SkyPhase;
		colors: { top: string; mid: string; bot: string };
		lit: boolean;
		starsOpacity: number;
	}
	// Direction « Jardin de lumière » : la scène reste claire et ensoleillée à toute heure.
	// La phase et la lumière des fenêtres restent des états (libellé + fenêtres allumées),
	// sans ciel sombre ni animation en boucle.
	let { hour, phase, lit }: Props = $props();

	const sunX = $derived(500 + Math.sin(((hour - 6) / 12) * Math.PI) * 18);
	const sunY = $derived(78 - Math.sin(((hour - 6) / 12) * Math.PI) * 14);
	const phaseClass = $derived(`phase-${phase}`);
</script>

<div
	class="scene {phaseClass}"
	class:is-lit={lit}
	style:--sun-x={`${sunX.toFixed(1)}`}
	style:--sun-y={`${sunY.toFixed(1)}`}
	aria-hidden="true"
>
	<svg class="garden" viewBox="0 0 640 320" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
		<defs>
			<linearGradient id="m-sky" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color="#E3F2EC" />
				<stop offset="60%" stop-color="#F3F7E4" />
				<stop offset="100%" stop-color="#FFF4D6" />
			</linearGradient>
			<linearGradient id="m-hill" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color="#CBE4D0" />
				<stop offset="100%" stop-color="#AFD2B8" />
			</linearGradient>
			<radialGradient id="m-glow" cx="50%" cy="50%" r="50%">
				<stop offset="0%" stop-color="#FFE39A" stop-opacity="0.95" />
				<stop offset="55%" stop-color="#FFD27A" stop-opacity="0.45" />
				<stop offset="100%" stop-color="#FFD27A" stop-opacity="0" />
			</radialGradient>
			<clipPath id="m-clip-che">
				<circle cx="236" cy="185" r="35" />
			</clipPath>
			<clipPath id="m-clip-lys">
				<circle cx="404" cy="185" r="35" />
			</clipPath>
		</defs>

		<rect width="640" height="320" fill="url(#m-sky)" />

		<!-- Soleil et nuages doux -->
		<circle cx={sunX} cy={sunY} r="72" fill="#FFF3D6" />
		<circle cx={sunX} cy={sunY} r="46" fill="#FFE08A" />
		<circle cx={sunX} cy={sunY} r="58" fill="none" stroke="#F2C96B" stroke-width="2" stroke-dasharray="2 8" opacity="0.8" />
		<g fill="#FFFFFF" opacity="0.9">
			<circle cx="116" cy="66" r="22" />
			<circle cx="142" cy="58" r="28" />
			<circle cx="170" cy="68" r="20" />
			<rect x="114" y="66" width="58" height="22" rx="11" />
		</g>
		<g fill="#FFFFFF" opacity="0.7">
			<circle cx="380" cy="46" r="14" />
			<circle cx="398" cy="40" r="18" />
			<circle cx="416" cy="48" r="13" />
			<rect x="380" y="46" width="38" height="15" rx="7" />
		</g>

		<!-- Collines et pelouse -->
		<path d="M0 244 Q150 202 320 230 T640 212 V320 H0Z" fill="#D8ECDA" />
		<path d="M0 266 Q180 230 390 256 T640 242 V320 H0Z" fill="url(#m-hill)" />
		<path d="M0 302 Q160 278 340 298 T640 286 V320 H0Z" fill="#9CC6A8" />

		<!-- Arbre à gauche -->
		<path d="M102 300c2-34 0-58 10-84h16c-6 28-4 52-2 84Z" fill="#9C6B4F" />
		<circle cx="84" cy="200" r="34" fill="#8FBF9B" />
		<circle cx="124" cy="192" r="30" fill="#A6CFAF" />
		<circle cx="104" cy="164" r="34" fill="#7CAE8B" />
		<circle cx="98" cy="188" r="13" fill="#FFE08A" opacity="0.85" />
		<circle cx="124" cy="212" r="8" fill="#FFE08A" opacity="0.8" />

		<!-- Cheminée -->
		<rect x="398" y="62" width="26" height="64" rx="3" fill="#C96B4C" />
		<rect x="392" y="54" width="38" height="12" rx="4" fill="#B96143" />

		<!-- Maison -->
		<rect x="182" y="126" width="276" height="160" rx="8" fill="#FFFBF2" />
		<path d="M320 40 152 124q-6 4 0 10h336q6-6 0-10Z" fill="#D47A5A" />
		<path d="M240 134 320 86l80 48" fill="none" stroke="#B96143" stroke-width="2" opacity="0.55" />
		<path d="M320 181c-5-7-15-3-12 5 1 3 7 7 12 11 5-4 11-8 12-11 3-8-7-12-12-5Z" fill="#D45B6E" />

		<!-- Fenêtres rondes avec avatars -->
		<g class="window window-che">
			<circle class="window-glow" cx="236" cy="185" r="74" fill="url(#m-glow)" />
			<circle cx="236" cy="185" r="41" fill="#FFF9F0" stroke="#E6C3B2" stroke-width="4" />
			<circle class="window-pane" cx="236" cy="185" r="35" />
			<g clip-path="url(#m-clip-che)">
				<image class="avatar-img" href="/maison/avatar-chetana.webp?v=2" x="202" y="151" width="68" height="68" preserveAspectRatio="xMidYMid slice" />
			</g>
			<circle cx="236" cy="185" r="35" fill="none" stroke="#EAC7B7" stroke-width="2" opacity="0.85" />
			<rect x="210" y="219" width="52" height="11" rx="5.5" fill="#A54323" />
			<circle cx="222" cy="216" r="4" fill="#FFE08A" />
			<circle cx="236" cy="214" r="4.5" fill="#F7A6B4" />
			<circle cx="250" cy="216" r="4" fill="#FFE08A" />
		</g>

		<g class="window window-lys">
			<circle class="window-glow" cx="404" cy="185" r="74" fill="url(#m-glow)" />
			<circle cx="404" cy="185" r="41" fill="#FFF9F0" stroke="#E6C3B2" stroke-width="4" />
			<circle class="window-pane" cx="404" cy="185" r="35" />
			<g clip-path="url(#m-clip-lys)">
				<image class="avatar-img" href="/maison/avatar-lys.webp?v=2" x="370" y="151" width="68" height="68" preserveAspectRatio="xMidYMid slice" />
			</g>
			<circle cx="404" cy="185" r="35" fill="none" stroke="#EAC7B7" stroke-width="2" opacity="0.85" />
			<rect x="378" y="219" width="52" height="11" rx="5.5" fill="#A54323" />
			<circle cx="390" cy="216" r="4" fill="#F7A6B4" />
			<circle cx="404" cy="214" r="4.5" fill="#FFE08A" />
			<circle cx="418" cy="216" r="4" fill="#F7A6B4" />
		</g>

		<!-- Porte -->
		<path d="M292 292 L 292 236 Q 292 208 320 208 Q 348 208 348 236 L 348 292 Z" fill="#C9875E" />
		<circle class="door-light" cx="320" cy="238" r="12" fill="#FFE8B0" stroke="#E2B48C" stroke-width="2.5" />
		<circle cx="339" cy="256" r="3.6" fill="#F4C878" />
		<rect x="282" y="290" width="76" height="11" rx="5" fill="#E8CBB9" />

		<!-- Buissons et fleurs -->
		<path d="M446 300q6-34 38-34 22 0 30 22 20-8 34 12v20H446Z" fill="#86B791" />
		<circle cx="476" cy="276" r="7" fill="#FFE08A" />
		<circle cx="500" cy="284" r="6" fill="#F7A6B4" />
		<circle cx="520" cy="276" r="5" fill="#FFE08A" />
		<circle cx="164" cy="308" r="6" fill="#F7A6B4" />
		<circle cx="140" cy="292" r="5" fill="#FFE08A" />
		<circle cx="580" cy="318" r="7" fill="#F7A6B4" />
		<circle cx="56" cy="322" r="6" fill="#FFE08A" />

		<!-- Pas vers la porte -->
		<ellipse cx="302" cy="306" rx="20" ry="7" fill="#F1E7D2" />
		<ellipse cx="294" cy="316" rx="26" ry="8" fill="#EAE0C8" />

		<!-- Petites lumières de jardin (état soir, sans animation) -->
		<circle class="garden-light gl1" cx="274" cy="300" r="4" fill="#FFE39A" />
		<circle class="garden-light gl2" cx="370" cy="298" r="4" fill="#FFE39A" />
	</svg>
</div>

<style>
	.scene {
		position: relative;
		width: 100%;
		height: clamp(200px, 26vh, 300px);
		overflow: hidden;
		background: linear-gradient(180deg, #e3f2ec 0%, #f3f7e4 60%, #fff4d6 100%);
		isolation: isolate;
	}

	.garden {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		display: block;
	}

	@media (min-width: 860px) {
		.scene {
			height: clamp(245px, 34vh, 330px);
		}
	}

	.window-pane {
		fill: #cfe7f3;
		transition: fill 1.2s ease;
	}
	.scene.is-lit .window-pane {
		fill: #ffdf8f;
	}
	.window-glow {
		opacity: 0;
		transition: opacity 1.2s ease;
	}
	.scene.is-lit .window-glow {
		opacity: 0.95;
	}
	.door-light {
		transition: fill 1.2s ease;
	}
	.scene.is-lit .door-light {
		fill: #ffe6a4;
	}
	.garden-light {
		opacity: 0;
		transition: opacity 1.2s ease;
	}
	.scene.is-lit .garden-light {
		opacity: 0.95;
	}

	@media (prefers-reduced-motion: reduce) {
		.window-pane,
		.window-glow,
		.door-light,
		.garden-light {
			transition: none;
		}
	}
</style>
