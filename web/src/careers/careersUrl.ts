/** In-app path of the public careers page; carries the organisation slug as ?org= so the form is pre-filled. */
export function careersPath(slug?: string | null): string {
	const trimmed = (slug ?? "").trim();
	return trimmed ? `/careers?org=${encodeURIComponent(trimmed)}` : "/careers";
}

/** Absolute, shareable careers URL for an organisation. */
export function careersUrl(slug?: string | null): string {
	return `${window.location.origin}${careersPath(slug)}`;
}
