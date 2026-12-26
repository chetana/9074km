// Seule fonction de sélection utile avant de sélectionner ; le reste est dans selection-bulk (chargé à la demande).
export function toggleIn(set: ReadonlySet<string>, path: string): Set<string> {
	const next = new Set(set);
	if (!next.delete(path)) next.add(path);
	return next;
}
