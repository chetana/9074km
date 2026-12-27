// Musique douce du diaporama, synthétisée en WebAudio (nappe + arpège lent) : aucun fichier, aucune licence.
const CHORDS = [
	[220.0, 261.63, 329.63], // La mineur
	[174.61, 220.0, 261.63], // Fa
	[261.63, 329.63, 392.0], // Do
	[196.0, 246.94, 293.66] // Sol
];
const BAR_S = 6;
const LEVEL = 0.07;

export function createMusic(
	factory: () => AudioContext = () => new AudioContext(),
	tap?: (ctx: AudioContext, master: AudioNode) => void // vidéo souvenir : capture du son
) {
	let ctx: AudioContext | null = null;
	let timer: ReturnType<typeof setInterval> | null = null;

	function note(out: AudioNode, freq: number, at: number, length: number, peak: number, type: OscillatorType) {
		const c = ctx!;
		const osc = c.createOscillator();
		const env = c.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(freq, at);
		env.gain.setValueAtTime(0, at);
		env.gain.linearRampToValueAtTime(peak, at + length * 0.3);
		env.gain.linearRampToValueAtTime(0, at + length);
		osc.connect(env);
		env.connect(out);
		osc.start(at);
		osc.stop(at + length + 0.1);
	}

	return {
		/** À appeler depuis un geste utilisateur (exigence iOS). false = audio indisponible. */
		start(): boolean {
			if (ctx) return true;
			try {
				ctx = factory();
				void ctx.resume();
				const master = ctx.createGain();
				master.gain.setValueAtTime(0, ctx.currentTime);
				master.gain.linearRampToValueAtTime(LEVEL, ctx.currentTime + 2);
				const filter = ctx.createBiquadFilter();
				filter.type = 'lowpass';
				filter.frequency.value = 1400;
				filter.connect(master);
				master.connect(ctx.destination);
				tap?.(ctx, master);

				let bar = 0;
				let nextAt = ctx.currentTime + 0.05;
				const schedule = () => {
					while (ctx && nextAt < ctx.currentTime + 1.5) {
						const chord = CHORDS[bar % CHORDS.length];
						for (const f of chord) note(filter, f, nextAt, BAR_S + 1, 0.18, 'sine');
						[0, 1, 2, 1].forEach((n, i) => note(filter, chord[n] * 2, nextAt + i * (BAR_S / 4), 1.8, 0.12, 'triangle'));
						nextAt += BAR_S;
						bar++;
					}
				};
				schedule();
				timer = setInterval(schedule, 500);
				return true;
			} catch {
				ctx = null;
				return false;
			}
		},
		stop() {
			if (timer !== null) clearInterval(timer);
			timer = null;
			const c = ctx;
			ctx = null;
			if (c) void c.close().catch(() => {});
		}
	};
}
