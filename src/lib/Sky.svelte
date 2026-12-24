<script lang="ts">
	// Direction « Jardin de lumière » : le fond reste clair et lumineux à toute heure.
	// Plus de ciel nocturne sombre, plus d'étoiles ni d'animations en boucle.
	// Le composant n'est plus monté dans le layout (le fond est porté par app.css),
	// mais reste disponible et sans assombrissement si un écran veut le réutiliser.
</script>

<div class="sky" aria-hidden="true">
	<div class="sun"></div>
	<div class="hill hill-1"></div>
	<div class="hill hill-2"></div>
</div>

<style>
	.sky {
		position: fixed;
		inset: 0;
		z-index: 0;
		overflow: hidden;
		pointer-events: none;
		background:
			radial-gradient(ellipse 70% 45% at 88% -6%, rgba(255, 224, 138, 0.4), transparent 70%),
			linear-gradient(180deg, #f4f8ef 0%, #f4f8ef 60%, #e7f1e9 100%);
	}
	.sun {
		position: absolute;
		top: -70px;
		right: -60px;
		width: 260px;
		height: 260px;
		border-radius: 50%;
		background: radial-gradient(circle at 40% 40%, rgba(255, 243, 214, 0.9), rgba(255, 224, 138, 0.25) 55%, transparent 72%);
	}
	.hill {
		position: absolute;
		left: -10%;
		right: -10%;
		border-radius: 50% 50% 0 0;
	}
	.hill-1 {
		bottom: -22%;
		height: 32%;
		background: #e7f1e9;
	}
	.hill-2 {
		bottom: -28%;
		height: 28%;
		background: #dcefe2;
	}
</style>
