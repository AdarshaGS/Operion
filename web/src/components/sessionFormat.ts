import type { LoginOutcome } from "../api/sessions";

/** Tiny, dependency-free "Chrome on macOS" summary of a User-Agent string. The full string
 * is always shown in a tooltip, so this only has to be good enough to recognise a device. */
export function describeUserAgent(userAgent: string | null | undefined): string {
	if (!userAgent) return "Unknown device";
	const ua = userAgent;
	const browser = /Edg(?:e|A|iOS)?\//.test(ua)
		? "Edge"
		: /OPR\/|Opera/.test(ua)
			? "Opera"
			: /Firefox\/|FxiOS\//.test(ua)
				? "Firefox"
				: /Chrome\/|CriOS\//.test(ua)
					? "Chrome"
					: /Safari\//.test(ua)
						? "Safari"
						: /curl\//i.test(ua)
							? "curl"
							: null;
	const os = /Windows/.test(ua)
		? "Windows"
		: /Android/.test(ua)
			? "Android"
			: /iPhone|iPad|iPod/.test(ua)
				? "iOS"
				: /Mac OS X|Macintosh/.test(ua)
					? "macOS"
					: /Linux|X11/.test(ua)
						? "Linux"
						: null;
	if (browser && os) return `${browser} on ${os}`;
	return browser ?? os ?? "Unknown device";
}

export function formatDateTime(iso: string | null | undefined): string {
	return iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
}

const OUTCOME_LABEL: Record<LoginOutcome, string> = {
	SUCCESS: "Success",
	BAD_CREDENTIALS: "Wrong password",
	LOCKED_OUT: "Locked out",
	INACTIVE_USER: "Inactive user",
	NO_ACTIVE_MEMBERSHIP: "No active access",
	ORGANISATION_CLOSED: "Organisation closed",
};

export function outcomeLabel(outcome: LoginOutcome): string {
	return OUTCOME_LABEL[outcome] ?? outcome;
}
