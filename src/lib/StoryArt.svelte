<script lang="ts">
	import { ART_ALT, type ArtId } from './story-art';

	// Illustrations 100 % locales (SVG à plat, palette eau/pastel de l'app) — aucun service d'image.
	let { art }: { art: ArtId } = $props();
</script>

<svg
	class="story-art"
	viewBox="0 0 320 180"
	preserveAspectRatio="xMidYMid slice"
	role="img"
	aria-label={ART_ALT[art]}
>
	{#if art === 'paris-matin'}
		<rect width="320" height="180" fill="#FFE3D1" />
		<circle cx="252" cy="42" r="22" fill="#FFE7A8" />
		<ellipse cx="75" cy="38" rx="32" ry="11" fill="#FFF8F0" opacity="0.9" />
		<ellipse cx="110" cy="44" rx="22" ry="8" fill="#FFF8F0" opacity="0.75" />
		<rect y="150" width="320" height="30" fill="#CDEBD6" />
		<!-- Immeubles haussmanniens -->
		<rect x="8" y="92" width="58" height="70" fill="#FFF8F0" />
		<polygon points="8,92 37,62 66,92" fill="#C9BFD6" />
		<rect x="22" y="58" width="7" height="22" fill="#E4DAF8" />
		<rect x="52" y="66" width="7" height="18" fill="#E4DAF8" />
		<rect x="70" y="83" width="62" height="79" fill="#FFF3EA" />
		<polygon points="70,83 101,58 132,83" fill="#B7C7D9" />
		<rect x="104" y="54" width="7" height="18" fill="#E4DAF8" />
		<rect x="136" y="78" width="64" height="84" fill="#FFF8F0" />
		<polygon points="136,78 168,50 200,78" fill="#C9BFD6" />
		<rect x="171" y="47" width="7" height="16" fill="#E4DAF8" />
		<rect x="204" y="88" width="52" height="74" fill="#FFEDE0" />
		<polygon points="204,88 230,63 256,88" fill="#B7C7D9" />
		<rect x="260" y="96" width="54" height="66" fill="#FFF8F0" />
		<polygon points="260,96 287,70 314,96" fill="#C9BFD6" />
		<g fill="#FFC978">
			<rect x="18" y="102" width="9" height="13" rx="2" /><rect x="38" y="102" width="9" height="13" rx="2" />
			<rect x="82" y="94" width="9" height="13" rx="2" /><rect x="108" y="94" width="9" height="13" rx="2" />
			<rect x="150" y="90" width="9" height="13" rx="2" /><rect x="176" y="90" width="9" height="13" rx="2" />
			<rect x="216" y="100" width="9" height="13" rx="2" /><rect x="238" y="100" width="9" height="13" rx="2" />
			<rect x="272" y="108" width="9" height="13" rx="2" /><rect x="296" y="108" width="9" height="13" rx="2" />
		</g>
		<g fill="#FF9EB3">
			<rect x="18" y="126" width="9" height="13" rx="2" /><rect x="38" y="126" width="9" height="13" rx="2" />
			<rect x="82" y="120" width="9" height="13" rx="2" /><rect x="108" y="120" width="9" height="13" rx="2" />
			<rect x="150" y="118" width="9" height="13" rx="2" /><rect x="176" y="118" width="9" height="13" rx="2" />
		</g>
		<circle cx="290" cy="142" r="18" fill="#FFB7CC" />
		<rect x="287" y="150" width="6" height="26" fill="#8A6A5A" />
		<path d="M40 34 q6 -6 12 0 M60 28 q5 -5 10 0" stroke="#7A6064" stroke-width="2" fill="none" stroke-linecap="round" />
	{:else if art === 'boulangerie'}
		<rect width="320" height="180" fill="#FFF3EA" />
		<rect y="150" width="320" height="30" fill="#F5DFCF" />
		<rect x="26" y="30" width="268" height="128" rx="10" fill="#FFF8F0" />
		<rect x="26" y="30" width="268" height="18" rx="9" fill="#E4DAF8" />
		<!-- Auvent rayé -->
		<path d="M38 74 H282 L294 98 H26 Z" fill="#FF9EB3" />
		<g fill="#FFF8F0">
			<polygon points="58,74 82,74 76,98 48,98" /><polygon points="106,74 130,74 128,98 100,98" />
			<polygon points="154,74 178,74 180,98 152,98" /><polygon points="202,74 226,74 232,98 204,98" />
			<polygon points="250,74 274,74 286,98 258,98" />
		</g>
		<!-- Vitrine et pains -->
		<rect x="48" y="108" width="132" height="46" rx="6" fill="#FFEADB" stroke="#FFC978" stroke-width="3" />
		<ellipse cx="78" cy="136" rx="26" ry="10" transform="rotate(-24 78 136)" fill="#E8A65C" />
		<ellipse cx="88" cy="136" rx="26" ry="10" transform="rotate(-24 88 136)" fill="#F2B872" />
		<path d="M126 142 q4 -22 18 -18 q14 4 10 20 q-4 10 -14 8" fill="#F2B872" />
		<path d="M156 144 q-2 -18 10 -20 q12 -2 12 14 q0 10 -10 10" fill="#E8A65C" />
		<!-- Porte -->
		<rect x="210" y="108" width="56" height="46" rx="6" fill="#CDEBD6" />
		<rect x="216" y="114" width="44" height="24" rx="4" fill="#FFF8F0" opacity="0.7" />
		<circle cx="256" cy="138" r="3" fill="#7A6064" />
		<!-- Enseigne -->
		<circle cx="160" cy="50" r="11" fill="#FFC978" />
		<path d="M154 52 q6 -10 12 0" stroke="#7A6064" stroke-width="2" fill="none" stroke-linecap="round" />
		<path d="M108 54 q8 -7 16 0 M124 50 q8 -7 16 0 M176 54 q8 -7 16 0 M192 50 q8 -7 16 0" stroke="#B7A3E8" stroke-width="2.5" fill="none" stroke-linecap="round" />
		<circle cx="282" cy="138" r="12" fill="#FFB7CC" />
		<rect x="279" y="146" width="6" height="18" fill="#8A6A5A" />
	{:else if art === 'quai'}
		<rect width="320" height="180" fill="#DCEBF7" />
		<circle cx="262" cy="38" r="20" fill="#FFE7A8" />
		<ellipse cx="80" cy="36" rx="34" ry="10" fill="#FFF8F0" opacity="0.9" />
		<!-- Pont et immeubles lointains -->
		<rect x="0" y="64" width="320" height="24" fill="#EADFD5" />
		<rect x="10" y="46" width="30" height="24" fill="#FFF8F0" />
		<rect x="48" y="52" width="24" height="18" fill="#FFEDE0" />
		<rect x="238" y="48" width="28" height="22" fill="#FFF8F0" />
		<rect x="274" y="54" width="26" height="16" fill="#FFEDE0" />
		<path d="M20 88 Q160 34 300 88" stroke="#FFF8F0" stroke-width="8" fill="none" />
		<rect x="0" y="88" width="320" height="16" fill="#F5E6D8" />
		<!-- Eau -->
		<rect y="104" width="320" height="76" fill="#A9D8F0" />
		<path d="M14 124 q16 -6 32 0 M110 134 q16 -6 32 0 M226 122 q16 -6 32 0 M62 152 q16 -6 32 0 M180 158 q16 -6 32 0" stroke="#FFFFFF" stroke-width="2.5" fill="none" stroke-linecap="round" opacity="0.7" />
		<!-- Quai et boîtes vertes -->
		<rect x="0" y="104" width="320" height="14" fill="#EADFD5" />
		<rect x="18" y="112" width="66" height="24" rx="4" fill="#6FB58C" />
		<rect x="24" y="116" width="22" height="16" rx="2" fill="#9AD9B9" />
		<rect x="50" y="118" width="16" height="12" rx="2" fill="#FFEADB" />
		<rect x="236" y="112" width="66" height="24" rx="4" fill="#6FB58C" />
		<rect x="242" y="118" width="20" height="12" rx="2" fill="#FFEADB" />
		<rect x="268" y="116" width="22" height="16" rx="2" fill="#9AD9B9" />
		<!-- Peintre et chevalet -->
		<rect x="168" y="108" width="4" height="44" fill="#B58B6A" />
		<rect x="198" y="108" width="4" height="44" fill="#B58B6A" />
		<rect x="160" y="110" width="48" height="34" rx="3" fill="#FFF8F0" stroke="#FFC978" stroke-width="3" />
		<circle cx="184" cy="124" r="7" fill="#FF9EB3" />
		<path d="M173 140 q11 -14 22 0" fill="#B7A3E8" />
		<circle cx="216" cy="112" r="9" fill="#F2C9A5" />
		<path d="M204 148 q12 -28 24 0 Z" fill="#FF9EB3" />
		<path d="M226 128 l14 -10" stroke="#7A6064" stroke-width="2.5" stroke-linecap="round" />
		<circle cx="241" cy="117" r="2.5" fill="#FFC978" />
		<circle cx="40" cy="148" r="4" fill="#FFB7CC" />
		<rect x="38" y="152" width="4" height="14" fill="#8A6A5A" />
	{:else if art === 'jardin'}
		<rect width="320" height="180" fill="#FFF0DC" />
		<circle cx="268" cy="38" r="21" fill="#FFE7A8" />
		<ellipse cx="86" cy="36" rx="30" ry="10" fill="#FFF8F0" opacity="0.9" />
		<path d="M0 128 Q80 108 160 128 T320 122 V180 H0 Z" fill="#CDEBD6" />
		<rect x="26" y="86" width="10" height="72" rx="4" fill="#A47A5E" />
		<circle cx="31" cy="70" r="38" fill="#9AD9B9" />
		<circle cx="8" cy="86" r="22" fill="#7FBF8F" />
		<circle cx="54" cy="86" r="22" fill="#7FBF8F" />
		<rect x="274" y="98" width="8" height="58" rx="4" fill="#A47A5E" />
		<circle cx="278" cy="88" r="28" fill="#B7D9A8" />
		<!-- Bassin -->
		<ellipse cx="196" cy="140" rx="52" ry="16" fill="#A9D8F0" />
		<ellipse cx="196" cy="136" rx="38" ry="10" fill="#D6EEFA" />
		<path d="M196 116 v14" stroke="#8AC5E3" stroke-width="5" stroke-linecap="round" />
		<circle cx="196" cy="112" r="6" fill="#D6EEFA" />
		<!-- Banc -->
		<rect x="82" y="126" width="66" height="8" rx="3" fill="#E8A65C" />
		<rect x="82" y="112" width="66" height="6" rx="3" fill="#F2B872" />
		<rect x="88" y="134" width="6" height="18" fill="#8A6A5A" />
		<rect x="136" y="134" width="6" height="18" fill="#8A6A5A" />
		<!-- Ballon rouge -->
		<circle cx="264" cy="56" r="12" fill="#FF7A93" />
		<path d="M264 68 q-6 18 -20 30" stroke="#7A6064" stroke-width="1.8" fill="none" />
		<!-- Notes de musique -->
		<g fill="#B7A3E8">
			<circle cx="150" cy="66" r="5" /><rect x="153" y="46" width="3" height="22" />
			<circle cx="172" cy="52" r="4.5" /><rect x="175" y="34" width="3" height="20" />
			<path d="M153 48 q14 2 25 -4" stroke="#B7A3E8" stroke-width="3" fill="none" />
		</g>
		<g fill="#FFC978">
			<circle cx="112" cy="158" r="4" /><circle cx="142" cy="162" r="4" /><circle cx="236" cy="160" r="4" /><circle cx="58" cy="158" r="4" />
		</g>
	{:else if art === 'fin-jardin'}
		<rect width="320" height="180" fill="#FFD2C2" />
		<circle cx="160" cy="122" r="46" fill="#FFE7A8" />
		<rect y="122" width="320" height="58" fill="#F7C7B5" />
		<path d="M0 128 Q70 112 140 128 T320 124 V180 H0 Z" fill="#CDEBD6" />
		<rect x="38" y="72" width="9" height="86" rx="4" fill="#A47A5E" />
		<circle cx="43" cy="64" r="36" fill="#7FBF8F" />
		<circle cx="20" cy="80" r="20" fill="#6BAE7C" />
		<circle cx="66" cy="80" r="20" fill="#6BAE7C" />
		<!-- Banc -->
		<rect x="160" y="132" width="86" height="9" rx="4" fill="#E8A65C" />
		<rect x="160" y="114" width="86" height="7" rx="3" fill="#F2B872" />
		<rect x="168" y="140" width="7" height="24" fill="#8A6A5A" />
		<rect x="232" y="140" width="7" height="24" fill="#8A6A5A" />
		<!-- Silhouette assise -->
		<circle cx="200" cy="102" r="10" fill="#FF9EB3" />
		<path d="M184 132 q0 -22 16 -22 q16 0 16 22 Z" fill="#B7A3E8" />
		<path d="M200 106 q4 12 4 26" stroke="#FF9EB3" stroke-width="5" stroke-linecap="round" />
		<path d="M246 72 q8 -8 16 0 M262 80 q6 -6 12 0" stroke="#7A6064" stroke-width="2" fill="none" stroke-linecap="round" />
		<g fill="#FF9EB3"><circle cx="88" cy="158" r="4" /><circle cx="110" cy="164" r="3.5" /><circle cx="282" cy="154" r="4" /></g>
	{:else if art === 'fin-glace'}
		<rect width="320" height="180" fill="#E8F6EE" />
		<circle cx="258" cy="42" r="20" fill="#FFE7A8" />
		<ellipse cx="76" cy="40" rx="30" ry="10" fill="#FFFFFF" opacity="0.85" />
		<path d="M0 130 Q90 112 180 130 T320 126 V180 H0 Z" fill="#CDEBD6" />
		<circle cx="58" cy="94" r="30" fill="#9AD9B9" />
		<rect x="54" y="116" width="8" height="48" fill="#A47A5E" />
		<!-- Cornet et boules -->
		<polygon points="142,98 198,98 170,170" fill="#F2B872" />
		<path d="M150 112 l26 16 M190 112 l-26 16 M160 132 l14 10 M180 132 l-14 10" stroke="#E8A65C" stroke-width="3" stroke-linecap="round" />
		<circle cx="154" cy="88" r="22" fill="#FFB7CC" />
		<circle cx="186" cy="88" r="22" fill="#FFEADB" />
		<circle cx="170" cy="70" r="22" fill="#C7B6EE" />
		<circle cx="170" cy="48" r="8" fill="#FF7A93" />
		<path d="M170 40 q4 -12 12 -10" stroke="#5FB58E" stroke-width="3" fill="none" stroke-linecap="round" />
		<g fill="#FFC978"><circle cx="158" cy="78" r="2.5" /><circle cx="178" cy="82" r="2.5" /><circle cx="186" cy="96" r="2.5" /></g>
		<g fill="#FFF8F0"><circle cx="162" cy="94" r="2.5" /><circle cx="176" cy="96" r="2.5" /></g>
		<g fill="#FF9EB3"><circle cx="106" cy="158" r="4" /><circle cx="242" cy="160" r="4" /><circle cx="268" cy="150" r="3.5" /></g>
	{:else if art === 'fin-quai'}
		<rect width="320" height="180" fill="#FFE8D6" />
		<circle cx="68" cy="40" r="22" fill="#FFE7A8" />
		<path d="M0 54 Q160 18 320 54 L320 72 Q160 38 0 72 Z" fill="#FFF8F0" />
		<rect x="0" y="70" width="320" height="16" fill="#F0E2D2" />
		<rect y="86" width="320" height="94" fill="#A9D8F0" />
		<path d="M20 110 q18 -7 36 0 M84 132 q18 -7 36 0 M210 118 q18 -7 36 0 M246 154 q18 -7 36 0 M92 164 q18 -7 36 0" stroke="#FFFFFF" stroke-width="2.5" fill="none" stroke-linecap="round" opacity="0.75" />
		<!-- Bateau-mouche -->
		<path d="M110 134 H214 L200 154 H124 Z" fill="#FFF8F0" />
		<rect x="126" y="114" width="72" height="22" rx="4" fill="#E4DAF8" />
		<g fill="#FFC978"><rect x="134" y="120" width="9" height="10" rx="2" /><rect x="150" y="120" width="9" height="10" rx="2" /><rect x="166" y="120" width="9" height="10" rx="2" /><rect x="182" y="120" width="9" height="10" rx="2" /></g>
		<rect x="158" y="104" width="6" height="12" fill="#FF9EB3" />
		<circle cx="161" cy="102" r="4" fill="#FFC978" />
		<path d="M112 134 q48 10 100 0" stroke="#FF9EB3" stroke-width="4" fill="none" />
		<path d="M236 42 q6 -6 12 0 M254 34 q5 -5 10 0" stroke="#7A6064" stroke-width="2" fill="none" stroke-linecap="round" />
		<circle cx="280" cy="140" r="10" fill="#FFB7CC" />
		<rect x="277" y="148" width="6" height="20" fill="#8A6A5A" />
	{:else if art === 'fin-portrait'}
		<rect width="320" height="180" fill="#F4ECFF" />
		<rect y="148" width="320" height="32" fill="#E4DAF8" />
		<!-- Chevalet -->
		<path d="M96 168 L150 44 L204 168" stroke="#B58B6A" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round" />
		<rect x="92" y="58" width="116" height="84" rx="6" fill="#FFF8F0" stroke="#FFC978" stroke-width="5" />
		<!-- Portrait stylisé -->
		<circle cx="150" cy="94" r="20" fill="#F2C9A5" />
		<path d="M128 98 q22 -36 44 0 q-8 -18 -22 -18 q-14 0 -22 18 Z" fill="#7A5A50" />
		<path d="M118 138 q6 -26 32 -26 q26 0 32 26 Z" fill="#FF9EB3" />
		<path d="M140 108 q10 8 20 0" stroke="#C43A5A" stroke-width="2.5" fill="none" stroke-linecap="round" />
		<!-- Palette et pinceau -->
		<ellipse cx="248" cy="122" rx="34" ry="24" fill="#FFF3EA" stroke="#E8C9B8" stroke-width="3" />
		<g><circle cx="234" cy="112" r="6" fill="#FF9EB3" /><circle cx="252" cy="108" r="6" fill="#FFC978" /><circle cx="264" cy="120" r="6" fill="#9AD9B9" /><circle cx="246" cy="130" r="6" fill="#B7A3E8" /><circle cx="228" cy="128" r="4" fill="#FFF8F0" /></g>
		<path d="M236 150 l44 -42" stroke="#7A6064" stroke-width="4" stroke-linecap="round" />
		<path d="M278 108 l8 -10 l4 8 Z" fill="#FF7A93" />
		<!-- Étoiles -->
		<g fill="#FFC978"><circle cx="48" cy="48" r="5" /><circle cx="276" cy="44" r="6" /><circle cx="42" cy="106" r="4" /></g>
	{:else if art === 'noel-arrivee'}
		<rect width="320" height="180" fill="#DCD6F7" />
		<g fill="#FFFFFF" opacity="0.75"><circle cx="40" cy="26" r="2.5" /><circle cx="96" cy="48" r="2" /><circle cx="132" cy="22" r="2.5" /><circle cx="238" cy="30" r="2.5" /><circle cx="292" cy="56" r="2" /><circle cx="176" cy="44" r="2" /></g>
		<rect y="138" width="320" height="42" fill="#F3EEFF" />
		<!-- Maisons alsaciennes -->
		<rect x="6" y="86" width="52" height="56" fill="#FFF8F0" />
		<polygon points="2,86 32,60 62,86" fill="#FFB7CC" />
		<rect x="18" y="98" width="10" height="12" rx="2" fill="#FFC978" /><rect x="38" y="98" width="10" height="12" rx="2" fill="#FFC978" />
		<rect x="66" y="94" width="48" height="48" fill="#FFF3EA" />
		<polygon points="62,94 90,72 118,94" fill="#B7A3E8" />
		<rect x="78" y="106" width="9" height="10" rx="2" fill="#FFC978" /><rect x="94" y="106" width="9" height="10" rx="2" fill="#FFC978" />
		<rect x="244" y="90" width="52" height="52" fill="#FFF8F0" />
		<polygon points="240,90 270,66 300,90" fill="#FFB7CC" />
		<rect x="256" y="102" width="10" height="12" rx="2" fill="#FFC978" /><rect x="276" y="102" width="10" height="12" rx="2" fill="#FFC978" />
		<!-- Chalets -->
		<rect x="118" y="116" width="44" height="28" fill="#E8C9A8" />
		<polygon points="112,116 140,96 168,116" fill="#FF9EB3" />
		<rect x="130" y="126" width="20" height="12" rx="2" fill="#FFF8F0" />
		<rect x="182" y="122" width="40" height="24" fill="#E8C9A8" />
		<polygon points="176,122 202,104 228,122" fill="#9AD9B9" />
		<!-- Grand sapin -->
		<rect x="220" y="142" width="8" height="14" fill="#A47A5E" />
		<polygon points="224,58 250,104 198,104" fill="#6FB58C" />
		<polygon points="224,84 256,126 192,126" fill="#5FAE83" />
		<polygon points="224,108 262,146 186,146" fill="#4F9E76" />
		<circle cx="224" cy="52" r="8" fill="#FFC978" />
		<g fill="#FFE7A8"><circle cx="216" cy="106" r="3" /><circle cx="232" cy="116" r="3" /><circle cx="206" cy="132" r="3" /><circle cx="240" cy="136" r="3" /></g>
		<!-- Guirlandes -->
		<path d="M0 70 Q80 92 160 70 T320 70" stroke="#FFC978" stroke-width="2" fill="none" />
		<g fill="#FFE7A8"><circle cx="30" cy="78" r="4" /><circle cx="70" cy="84" r="4" /><circle cx="110" cy="84" r="4" /><circle cx="150" cy="78" r="4" /><circle cx="190" cy="74" r="4" /><circle cx="230" cy="76" r="4" /><circle cx="270" cy="80" r="4" /><circle cx="306" cy="76" r="4" /></g>
		<g fill="#FFFFFF" opacity="0.8"><circle cx="54" cy="118" r="2.5" /><circle cx="170" cy="140" r="2.5" /><circle cx="288" cy="124" r="2.5" /><circle cx="104" cy="146" r="2" /></g>
	{:else if art === 'noel-chalet'}
		<rect width="320" height="180" fill="#FFF3EA" />
		<rect y="146" width="320" height="34" fill="#F3E3D3" />
		<!-- Chalet en bois -->
		<rect x="46" y="62" width="176" height="88" rx="6" fill="#D8A87E" />
		<rect x="46" y="96" width="176" height="6" fill="#C4906A" />
		<rect x="46" y="124" width="176" height="6" fill="#C4906A" />
		<polygon points="34,64 134,26 234,64" fill="#FF9EB3" />
		<path d="M34 64 H234" stroke="#FFF8F0" stroke-width="5" stroke-linecap="round" />
		<!-- Comptoir et fenêtre chaude -->
		<rect x="62" y="78" width="142" height="34" rx="6" fill="#FFF8F0" />
		<rect x="70" y="84" width="126" height="22" rx="4" fill="#FFE7A8" />
		<!-- Tasses fumantes -->
		<rect x="100" y="126" width="30" height="24" rx="5" fill="#FF9EB3" />
		<path d="M130 132 q12 2 0 12" stroke="#FF9EB3" stroke-width="4" fill="none" />
		<path d="M108 120 q4 -8 0 -14 M118 120 q4 -8 0 -14" stroke="#FFF8F0" stroke-width="3" fill="none" stroke-linecap="round" />
		<rect x="156" y="126" width="30" height="24" rx="5" fill="#B7A3E8" />
		<path d="M186 132 q12 2 0 12" stroke="#B7A3E8" stroke-width="4" fill="none" />
		<path d="M164 120 q4 -8 0 -14 M174 120 q4 -8 0 -14" stroke="#FFF8F0" stroke-width="3" fill="none" stroke-linecap="round" />
		<!-- Guirlande lumineuse -->
		<path d="M10 30 Q70 62 140 30 T300 34" stroke="#B7A3E8" stroke-width="2" fill="none" />
		<g fill="#FFC978"><circle cx="36" cy="46" r="5" /><circle cx="78" cy="50" r="5" /><circle cx="118" cy="44" r="5" /><circle cx="168" cy="40" r="5" /><circle cx="214" cy="44" r="5" /><circle cx="262" cy="40" r="5" /></g>
		<g fill="#FFFFFF"><circle cx="266" cy="96" r="3" /><circle cx="290" cy="120" r="3.5" /><circle cx="252" cy="142" r="3" /><circle cx="20" cy="116" r="3" /></g>
		<path d="M268 156 q10 10 20 0" stroke="#FF9EB3" stroke-width="3" fill="none" stroke-linecap="round" />
	{:else if art === 'noel-artisan'}
		<rect width="320" height="180" fill="#F0E9FF" />
		<rect y="146" width="320" height="34" fill="#E0D4F5" />
		<!-- Fils et boules suspendues -->
		<path d="M36 0 V34 M84 0 V26 M132 0 V38 M180 0 V24 M228 0 V36 M276 0 V28" stroke="#B7A3E8" stroke-width="2" />
		<circle cx="36" cy="48" r="14" fill="#FF9EB3" /><circle cx="84" cy="38" r="11" fill="#9AD9B9" /><circle cx="132" cy="52" r="15" fill="#FFC978" />
		<circle cx="180" cy="36" r="10" fill="#B7A3E8" /><circle cx="228" cy="50" r="14" fill="#FFB7CC" /><circle cx="276" cy="40" r="11" fill="#C7B6EE" />
		<g fill="#FFF8F0"><circle cx="31" cy="43" r="2.5" /><circle cx="129" cy="46" r="2.5" /><circle cx="226" cy="44" r="2.5" /></g>
		<!-- Établi et boule en cours de peinture -->
		<rect x="64" y="130" width="192" height="12" rx="4" fill="#D8A87E" />
		<rect x="84" y="142" width="10" height="28" fill="#B58B6A" />
		<rect x="226" y="142" width="10" height="28" fill="#B58B6A" />
		<circle cx="146" cy="112" r="18" fill="#FFF8F0" stroke="#C7B6EE" stroke-width="4" />
		<polygon points="146,100 150,108 158,109 152,114 154,122 146,118 138,122 140,114 134,109 142,108" fill="#FFC978" />
		<path d="M168 128 l34 -30" stroke="#7A6064" stroke-width="4" stroke-linecap="round" />
		<path d="M200 100 l10 -12 l6 8 Z" fill="#FF9EB3" />
		<rect x="208" y="118" width="26" height="12" rx="4" fill="#9AD9B9" />
		<g fill="#FFC978"><circle cx="60" cy="84" r="3.5" /><circle cx="206" cy="80" r="3.5" /><circle cx="246" cy="92" r="3" /></g>
	{:else if art === 'noel-sapin'}
		<rect width="320" height="180" fill="#DCD6F7" />
		<g fill="#FFFFFF" opacity="0.8"><circle cx="34" cy="34" r="2.5" /><circle cx="86" cy="22" r="2" /><circle cx="250" cy="30" r="2.5" /><circle cx="292" cy="62" r="2" /><circle cx="52" cy="70" r="2" /></g>
		<rect y="140" width="320" height="40" fill="#F3EEFF" />
		<!-- Grand sapin -->
		<rect x="152" y="140" width="16" height="22" rx="3" fill="#A47A5E" />
		<polygon points="160,24 208,92 112,92" fill="#6FB58C" />
		<polygon points="160,62 220,124 100,124" fill="#5FAE83" />
		<polygon points="160,98 232,148 88,148" fill="#4F9E76" />
		<polygon points="160,14 168,28 152,28" fill="#FFC978" />
		<circle cx="160" cy="22" r="7" fill="#FFC978" />
		<g fill="#FFE7A8"><circle cx="150" cy="58" r="4" /><circle cx="172" cy="66" r="4" /><circle cx="136" cy="88" r="4" /><circle cx="184" cy="94" r="4" /><circle cx="122" cy="120" r="4" /><circle cx="198" cy="124" r="4" /><circle cx="160" cy="112" r="4" /></g>
		<g fill="#FF9EB3"><circle cx="160" cy="52" r="4" /><circle cx="148" cy="108" r="4" /><circle cx="180" cy="138" r="4" /></g>
		<g fill="#B7A3E8"><circle cx="144" cy="76" r="4" /><circle cx="174" cy="116" r="4" /><circle cx="136" cy="140" r="4" /></g>
		<!-- Petites silhouettes et flocons -->
		<g fill="#7A6064"><circle cx="68" cy="130" r="6" /><path d="M58 160 q0 -24 10 -24 q10 0 10 24 Z" /><circle cx="252" cy="132" r="6" /><path d="M242 160 q0 -24 10 -24 q10 0 10 24 Z" /></g>
		<g fill="#FFC978"><circle cx="44" cy="112" r="5" /><circle cx="284" cy="116" r="5" /><circle cx="270" cy="90" r="4" /></g>
		<g fill="#FFFFFF"><circle cx="98" cy="48" r="3" /><circle cx="220" cy="58" r="3" /><circle cx="78" cy="96" r="2.5" /><circle cx="244" cy="78" r="2.5" /></g>
	{:else if art === 'noel-concert'}
		<rect width="320" height="180" fill="#D6DCF7" />
		<g fill="#FFFFFF" opacity="0.8"><circle cx="46" cy="28" r="2.5" /><circle cx="112" cy="24" r="2" /><circle cx="198" cy="32" r="2.5" /><circle cx="286" cy="26" r="2" /></g>
		<rect y="138" width="320" height="42" fill="#EEF0FC" />
		<!-- Sapin à droite -->
		<polygon points="278,44 312,108 244,108" fill="#6FB58C" />
		<polygon points="278,84 314,140 242,140" fill="#5FAE83" />
		<circle cx="278" cy="42" r="7" fill="#FFC978" />
		<g fill="#FFE7A8"><circle cx="268" cy="92" r="4" /><circle cx="292" cy="104" r="4" /><circle cx="262" cy="124" r="4" /></g>
		<!-- Chœur -->
		<g>
			<circle cx="76" cy="84" r="14" fill="#F2C9A5" /><path d="M52 158 q0 -44 24 -44 q24 0 24 44 Z" fill="#FF9EB3" /><path d="M68 94 q8 6 16 0" stroke="#C43A5A" stroke-width="3" fill="none" stroke-linecap="round" />
			<circle cx="132" cy="80" r="15" fill="#F2C9A5" /><path d="M106 158 q0 -46 26 -46 q26 0 26 46 Z" fill="#B7A3E8" /><path d="M123 91 q9 7 18 0" stroke="#5B4A8A" stroke-width="3" fill="none" stroke-linecap="round" />
			<circle cx="188" cy="88" r="13" fill="#F2C9A5" /><path d="M166 158 q0 -40 22 -40 q22 0 22 40 Z" fill="#9AD9B9" /><path d="M180 98 q8 6 16 0" stroke="#2F6B52" stroke-width="3" fill="none" stroke-linecap="round" />
		</g>
		<!-- Notes de musique -->
		<g fill="#FFC978"><circle cx="102" cy="112" r="5" /><rect x="105" y="90" width="3" height="24" /><circle cx="156" cy="106" r="5" /><rect x="159" y="84" width="3" height="24" /><circle cx="218" cy="118" r="5" /><rect x="221" y="96" width="3" height="24" /></g>
		<path d="M108 94 q24 2 54 -8 M162 88 q28 4 62 -2" stroke="#FFC978" stroke-width="3" fill="none" />
		<g fill="#FFE7A8"><circle cx="28" cy="70" r="3.5" /><circle cx="234" cy="56" r="3.5" /></g>
	{:else}
		<!-- noel-bredele -->
		<rect width="320" height="180" fill="#FFF3EA" />
		<!-- Fenêtre avec neige -->
		<rect x="198" y="18" width="92" height="82" rx="10" fill="#DCEBF7" stroke="#FFF8F0" stroke-width="6" />
		<rect x="242" y="18" width="4" height="82" fill="#FFF8F0" />
		<rect x="198" y="57" width="92" height="4" fill="#FFF8F0" />
		<g fill="#FFFFFF"><circle cx="220" cy="36" r="3" /><circle cx="264" cy="40" r="3.5" /><circle cx="278" cy="74" r="3" /><circle cx="222" cy="74" r="2.5" /></g>
		<path d="M0 146 H320 V180 H0 Z" fill="#F3E3D3" />
		<!-- Table et paquet de bredele -->
		<rect x="20" y="124" width="180" height="12" rx="4" fill="#D8A87E" />
		<rect x="34" y="136" width="10" height="34" fill="#B58B6A" />
		<rect x="176" y="136" width="10" height="34" fill="#B58B6A" />
		<path d="M52 124 L60 80 H132 L140 124 Z" fill="#FFEADB" stroke="#FFC978" stroke-width="3" />
		<path d="M64 86 H128" stroke="#FF9EB3" stroke-width="5" stroke-linecap="round" />
		<circle cx="84" cy="106" r="9" fill="#E8A65C" /><circle cx="110" cy="108" r="8" fill="#F2B872" />
		<g fill="#FF9EB3"><circle cx="84" cy="106" r="2" /><circle cx="110" cy="108" r="2" /></g>
		<!-- Assiette de biscuits étoiles et cœurs -->
		<ellipse cx="186" cy="120" rx="40" ry="10" fill="#FFF8F0" stroke="#FFC978" stroke-width="2" />
		<polygon points="164,104 168,112 176,113 170,118 172,126 164,122 156,126 158,118 152,113 160,112" fill="#E8A65C" />
		<path d="M188 100 q6 -8 12 0 q6 8 -12 18 q-18 -10 -12 -18 q6 -8 12 0 Z" fill="#F2B872" />
		<polygon points="206,108 209,114 216,115 211,119 212,126 206,122 200,126 201,119 196,115 203,114" fill="#E8A65C" />
		<!-- Mug chocolat chaud -->
		<rect x="156" y="64" width="30" height="32" rx="6" fill="#FF9EB3" />
		<path d="M186 72 q12 2 0 14" stroke="#FF9EB3" stroke-width="4" fill="none" />
		<path d="M164 56 q4 -8 0 -14 M174 56 q4 -8 0 -14" stroke="#B7A3E8" stroke-width="3" fill="none" stroke-linecap="round" />
		<!-- Guirlande -->
		<path d="M0 20 Q70 44 140 20" stroke="#B7A3E8" stroke-width="2" fill="none" />
		<g fill="#FFC978"><circle cx="20" cy="30" r="5" /><circle cx="58" cy="36" r="5" /><circle cx="96" cy="34" r="5" /><circle cx="132" cy="26" r="5" /></g>
	{/if}
</svg>

<style>
	.story-art {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
