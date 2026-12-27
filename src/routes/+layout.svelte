<script lang="ts">
	import '../app.css';
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { onMount, onDestroy } from 'svelte';
	import { fade } from 'svelte/transition';
	import { auth } from '$lib/auth';
	import { checkCacheIntegrity } from '$lib/localCache';
	import { APP_VERSION } from '$lib/version';
	import { unreadCount } from '$lib/unreadStore';
	import { Clock, MessageCircle, Vault, BookOpen, Gamepad2 } from 'lucide-svelte';

	let { data, children } = $props();

	// Hauteur réelle du dock mobile publiée en --dock-h (le FAB du coffre se pose au-dessus).
	// Sur desktop la navigation est une barre haute : --dock-h vaut 0.
	let dockEl = $state<HTMLElement | null>(null);
	$effect(() => {
		if (!dockEl) return;
		const el = dockEl;
		const desktop = window.matchMedia('(min-width: 900px)');
		const publish = () => {
			const h = desktop.matches ? 0 : el.offsetHeight;
			document.documentElement.style.setProperty('--dock-h', `${h}px`);
		};
		publish();
		const ro = new ResizeObserver(publish);
		ro.observe(el);
		desktop.addEventListener('change', publish);
		return () => {
			ro.disconnect();
			desktop.removeEventListener('change', publish);
			document.documentElement.style.removeProperty('--dock-h');
		};
	});

	onMount(() => {
		checkCacheIntegrity();
		auth.init(data.user);
		// AI-DEV: Auto-redirect silencieux si pas de session (directSignIn Google → 0 clic).
		// EXCEPTION : liens partagés coffre (?y=&m=&d=&f=) — la page gère elle-même l'affichage
		// sans connexion (preview publique). Ne pas rediriger dans ce cas.
		if (!data.user) {
			const p = new URLSearchParams(window.location.search);
			const isCoffreShare = window.location.pathname === '/coffre' && p.has('f');
			const isPublicGallery = window.location.pathname.startsWith('/fiancailles') || window.location.pathname.startsWith('/partage/');
			if (!isCoffreShare && !isPublicGallery) {
				window.location.href = '/api/auth/sign-in';
				return;
			}
		}
		clockInterval = setInterval(() => (now = new Date()), 1000);

		// Vérification de version au lancement + toutes les 5 min + au retour au premier plan.
		void checkVersion();
		versionInterval = setInterval(() => { if (!document.hidden) void checkVersion(); }, 5 * 60_000);
		const onVisible = () => { if (!document.hidden) void checkVersion(); };
		document.addEventListener('visibilitychange', onVisible);
		cleanupVersionCheck = () => document.removeEventListener('visibilitychange', onVisible);
	});
	onDestroy(() => {
		clearInterval(clockInterval);
		clearInterval(versionInterval);
		cleanupVersionCheck?.();
	});

	let now = $state(new Date());
	let clockInterval: ReturnType<typeof setInterval>;
	let versionInterval: ReturnType<typeof setInterval>;
	let cleanupVersionCheck: (() => void) | undefined;

	async function checkVersion() {
		try {
			const res = await fetch('/api/version', { cache: 'no-store' });
			if (!res.ok) return;
			const { version } = await res.json() as { version?: string };
			if (!version || version === APP_VERSION) return;

			// Garde-fou anti-boucle : ne recharger qu'une fois par version serveur détectée.
			if (sessionStorage.getItem('updatedTo') === version) return;
			sessionStorage.setItem('updatedTo', version);

			// Met à jour le service worker (récupère le nouveau bundle) avant de recharger.
			try {
				const reg = await navigator.serviceWorker?.getRegistration();
				if (reg) {
					await reg.update();
					if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
				}
			} catch { /* ignore */ }

			window.location.reload();
		} catch { /* hors-ligne ou erreur réseau → on ignore */ }
	}

	type Tab = { path: string; Icon: typeof Clock; label: string; kh: string; match?: string[] };
	const tabs: Tab[] = [
		{ path: '/horloge',   Icon: Clock,         label: 'Horloge',   kh: 'នាឡិកា' },
		{ path: '/chat',      Icon: MessageCircle, label: 'Chat',      kh: 'ជជែក'   },
		{ path: '/coffre',    Icon: Vault,         label: 'Coffre',    kh: 'ប្រអប់'  },
		{ path: '/apprendre', Icon: BookOpen,      label: 'Apprendre', kh: 'រៀន'    },
		// Un seul onglet discret pour les deux espaces « fun » (Scénarios + Histoires), chacun sur sa route.
		{ path: '/scenarios', Icon: Gamepad2,      label: 'Jouer',     kh: 'លេង', match: ['/scenarios', '/histoires'] },
	];

	function onTab(path: string, active: boolean) {
		if (active && path === '/coffre') window.dispatchEvent(new CustomEvent('coffre:home'));
		else goto(path);
	}

	const currentPath = $derived($page.url.pathname);
	const isGallery = $derived(/^\/(fiancailles|partage\/)/.test($page.url.pathname));
</script>

<div class="app">
	<main>
		{#key currentPath}
			<div
				class="page-wrapper"
				in:fade={{ duration: 180, delay: 40 }}
				out:fade={{ duration: 120 }}
			>
				{@render children()}
			</div>
		{/key}
	</main>

	{#if !isGallery}
	<div class="nav-dock" bind:this={dockEl}>
		<span class="dock-brand" aria-hidden="true">Chet &amp; Lys</span>
		<nav class="dock-bar" aria-label="Navigation principale">
			{#each tabs as tab}
				{@const active = (tab.match ?? [tab.path]).some(p => $page.url.pathname.startsWith(p))}
				<button
					class="dock-tab"
					class:active
					aria-current={active ? 'page' : undefined}
					onclick={() => onTab(tab.path, active)}
				>
					<span class="dock-icon">
						<tab.Icon size={22} strokeWidth={1.9} />
						{#if tab.path === '/chat' && !active && $unreadCount > 0}
							<span class="unread-badge">{$unreadCount > 9 ? '9+' : $unreadCount}</span>
						{/if}
					</span>
					<span class="dock-label">
						{tab.label}
						<span class="dock-label-kh" lang="km">{tab.kh}</span>
					</span>
				</button>
			{/each}
		</nav>
		<span class="dock-version">v{APP_VERSION}</span>
	</div>
	{/if}
</div>

<style>
	.app {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		overflow: hidden;
		background: transparent;
		position: relative;
		z-index: 1;
	}

	main {
		flex: 1;
		overflow: hidden;
		min-height: 0;
		display: flex;
		flex-direction: column;
		position: relative;
		z-index: 2;
	}

	.page-wrapper {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		background: transparent;
	}

	/* ── Navigation mobile : pilule flottante en bas ── */
	.nav-dock {
		position: relative;
		z-index: 1;
		flex-shrink: 0;
		order: 2;
		margin: 0 10px calc(8px + env(safe-area-inset-bottom, 0px));
		display: grid;
		grid-template-columns: 1fr;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 26px;
		padding: 5px;
		box-shadow: 0 14px 30px -18px rgba(34, 53, 43, 0.45);
	}

	.dock-brand,
	.dock-version {
		display: none;
	}

	.dock-bar {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		width: 100%;
	}

	.dock-tab {
		min-height: 58px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		border-radius: 20px;
		color: var(--ink-soft);
		transition: background-color 180ms ease, color 180ms ease, transform 140ms cubic-bezier(0.34, 1.4, 0.64, 1);
	}

	.dock-tab:hover {
		background: var(--bg-2);
		color: var(--leaf-deep);
	}

	.dock-tab:active {
		transform: scale(0.94);
		background: var(--bg-2);
	}

	.dock-tab.active {
		background: var(--leaf-wash);
		color: var(--leaf-deep);
	}

	.dock-icon {
		display: flex;
		align-items: center;
		justify-content: center;
		position: relative;
		line-height: 1;
	}

	.dock-label {
		display: flex;
		flex-direction: column;
		align-items: center;
		line-height: 1.1;
		font-family: var(--font-display);
		font-size: 12.5px;
		font-weight: 700;
		letter-spacing: -0.01em;
		color: inherit;
	}

	.dock-label-kh {
		font-family: var(--font-body);
		font-size: 13.5px;
		font-weight: 400;
		margin-top: 1px;
		color: inherit;
	}

	.unread-badge {
		position: absolute;
		top: -5px;
		right: -9px;
		min-width: 17px;
		height: 17px;
		padding: 0 4px;
		border-radius: 999px;
		background: var(--terra);
		color: #fff;
		font-size: 10.5px;
		font-weight: 700;
		line-height: 17px;
		text-align: center;
		pointer-events: none;
	}

	/* ── Desktop ≥ 900 px : barre haute, marque à gauche, onglets en pilules, version à droite ── */
	@media (min-width: 900px) {
		.nav-dock {
			order: -1;
			margin: 0;
			display: grid;
			grid-template-columns: 1fr auto 1fr;
			align-items: center;
			gap: 12px;
			padding: 10px 28px;
			border: 0;
			border-bottom: 1px solid var(--line);
			border-radius: 0;
			box-shadow: none;
			background: var(--surface);
		}

		.dock-brand {
			display: block;
			justify-self: start;
			font-family: var(--font-display);
			font-size: 22px;
			font-weight: 700;
			letter-spacing: -0.02em;
			color: var(--leaf-deep);
			white-space: nowrap;
		}

		.dock-bar {
			display: flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
			width: auto;
		}

		.dock-tab {
			flex-direction: row;
			gap: 8px;
			min-height: 46px;
			padding: 0 14px;
			border-radius: 999px;
		}

		.dock-label {
			align-items: flex-start;
			font-size: 14px;
		}

		.dock-label-kh {
			font-size: 12.5px;
			margin-top: -1px;
			line-height: 1.35;
		}

		.dock-version {
			display: block;
			justify-self: end;
			font-size: 12px;
			font-weight: 500;
			color: var(--ink-soft);
			white-space: nowrap;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.dock-tab {
			transition-duration: 0.01ms;
		}
		.dock-tab:active {
			transform: none;
		}
	}
</style>
