<script lang="ts">
	import { Smile, Camera, Mic, Send } from 'lucide-svelte';
	import EmojiPanel from './EmojiPanel.svelte';
	interface Props {
		inputText: string;
		sending: boolean;
		recording: boolean;
		showEmojis: boolean;
		placeholder: string;
		userLang: 'fr' | 'kh';
		onInput: () => void;
		onKeydown: (e: KeyboardEvent) => void;
		onSend: () => void;
		onToggleEmojis: () => void;
		onInsertEmoji: (emoji: string) => void;
		onPickImage: () => void;
		onToggleRecording: () => void;
	}

	let {
		inputText = $bindable(), sending, recording,
		showEmojis, placeholder, userLang,
		onInput, onKeydown, onSend, onToggleEmojis, onInsertEmoji, onPickImage, onToggleRecording
	}: Props = $props();

	let textarea: HTMLTextAreaElement | undefined = $state();
	function pickEmoji(emoji: string) {
		onInsertEmoji(emoji);
		// Sur ordinateur on rend la main au champ pour continuer à écrire ; pas sur mobile, où le
		// focus rouvrirait le clavier alors qu'on voulait peut-être juste envoyer l'emoji.
		if (window.matchMedia('(pointer: fine)').matches) textarea?.focus();
	}
</script>

{#if showEmojis}
	<EmojiPanel {userLang} onPick={pickEmoji} onClose={onToggleEmojis} />
{/if}

<div class="input-bar">
	<div class="composer-pill">
		<button class="action-btn emoji-toggle" class:active={showEmojis} onclick={onToggleEmojis} aria-label="Emojis"><Smile size={20} /></button>
		<button class="action-btn" onclick={onPickImage} disabled={sending || recording} aria-label="Image"><Camera size={20} /></button>
		<button
			class="action-btn"
			class:recording={recording}
			onclick={onToggleRecording}
			disabled={sending}
			aria-label={recording ? 'Arrêter' : 'Vocal'}
		>
			{#if recording}
				<span class="wav-bars wav-active"><span></span><span></span><span></span><span></span><span></span></span>
			{:else}
				<Mic size={20} />
			{/if}
		</button>
		<textarea
			bind:this={textarea}
			class="input"
			bind:value={inputText}
			oninput={onInput}
			onkeydown={onKeydown}
			{placeholder}
			rows="1"
			disabled={sending}
		></textarea>
		<button
			class="send-btn"
			class:is-sending={sending}
			onclick={onSend}
			disabled={!inputText.trim() || sending}
			aria-label="Envoyer"
		>
			{#if sending}
				<span class="send-spinner" aria-hidden="true"></span>
			{:else}
				<span class="send-arrow"><Send size={18} /></span>
			{/if}
		</button>
	</div>
</div>

<style>
	.input-bar {
		padding: 8px 12px 10px;
		background: linear-gradient(180deg, transparent, var(--bg) 45%);
		flex-shrink: 0;
	}

	.composer-pill {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		width: 100%;
		max-width: 720px;
		margin: 0 auto;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: 28px;
		padding: 4px 5px;
		box-shadow: 0 16px 30px -24px rgba(34, 53, 43, 0.55);
		transition: border-color 0.18s ease, box-shadow 0.18s ease;
	}
	.composer-pill:focus-within {
		border-color: var(--leaf);
		box-shadow: 0 0 0 4px var(--leaf-wash);
	}

	.action-btn {
		width: 44px;
		height: 44px;
		border-radius: 50%;
		background: transparent;
		border: none;
		color: var(--ink-soft);
		font-size: 1.15rem;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		transition: background-color 0.16s ease, transform 0.14s cubic-bezier(0.34, 1.4, 0.64, 1), color 0.16s ease;
	}
	.action-btn:hover { color: var(--leaf-deep); background: var(--bg-2); }
	.action-btn:active { transform: scale(0.92); background: var(--leaf-wash); }
	.action-btn:disabled { opacity: 0.4; cursor: default; }
	.action-btn.active { color: var(--leaf-deep); background: var(--leaf-wash); }

	.action-btn.recording {
		background: var(--terra);
		color: #fff;
		animation: pulse-rec 1.2s ease-in-out infinite;
	}
	@keyframes pulse-rec {
		0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--terra) 40%, transparent); }
		50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--terra) 0%, transparent); }
	}

	.wav-bars { display: inline-flex; align-items: center; gap: 2px; height: 20px; }
	.wav-bars span { display: block; width: 3px; height: 3px; border-radius: 2px; background: #fff; animation: wav 1.4s ease-in-out infinite; }
	.wav-bars span:nth-child(1) { animation-delay: 0ms; }
	.wav-bars span:nth-child(2) { animation-delay: 160ms; }
	.wav-bars span:nth-child(3) { animation-delay: 80ms; }
	.wav-bars span:nth-child(4) { animation-delay: 220ms; }
	.wav-bars span:nth-child(5) { animation-delay: 40ms; }
	.wav-bars.wav-active span { animation-duration: 0.4s; }
	@keyframes wav { 0%, 100% { height: 3px; } 50% { height: 18px; } }

	.input {
		flex: 1;
		min-width: 0;
		background: transparent;
		border: none;
		padding: 10px 6px;
		font-size: 16px;
		color: var(--ink);
		font-family: inherit;
		resize: none;
		min-height: 44px;
		max-height: 8rem;
		overflow-y: auto;
		line-height: 1.45;
	}
	.input::placeholder { color: var(--ink-soft); opacity: 1; }
	.input:focus { outline: none; }

	.send-btn {
		width: 44px;
		height: 44px;
		border-radius: 50%;
		background: var(--leaf);
		color: #fff;
		font-size: var(--fs-lg);
		display: flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		transition: background-color 0.16s ease, transform 0.14s cubic-bezier(0.34, 1.4, 0.64, 1), box-shadow 0.16s ease;
	}
	.send-btn:not(:disabled):hover { background: var(--leaf-deep); box-shadow: 0 0 0 4px var(--sun-wash); }
	.send-btn:not(:disabled):active { transform: scale(0.9); background: var(--leaf-deep); }
	.send-btn:disabled { background: var(--bg-2); color: #9aaea0; cursor: default; }
	.send-btn.is-sending { opacity: 1; }
	.send-spinner {
		display: inline-block;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 2px solid rgba(255, 255, 255, 0.45);
		border-top-color: #fff;
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin { to { transform: rotate(360deg); } }
	.send-arrow { display: inline-block; transition: transform 0.15s ease; }
	.send-btn:not(:disabled):hover .send-arrow { transform: translateX(2px); }

	@media (prefers-reduced-motion: reduce) {
		.action-btn,
		.send-btn,
		.composer-pill {
			transition-duration: 0.01ms;
		}
		.action-btn:active,
		.send-btn:not(:disabled):active {
			transform: none;
		}
		.action-btn.recording,
		.wav-bars span,
		.send-spinner {
			animation: none;
		}
	}
</style>
