import { useEffect, useState } from "react";
import { fetchAssetBlob, resolveAssetTarget } from "./assets";

export interface AssetUrlState {
	src: string | undefined;
	loading: boolean;
	error: boolean;
}

const IDLE: AssetUrlState = { src: undefined, loading: false, error: false };

/**
 * Turns a stored file reference into something an <img src> can load. Own uploads are fetched with the login token
 * and exposed as an object URL (revoked on change/unmount); external URLs pass through. Late answers for a previous
 * url are ignored.
 */
export function useAssetUrl(url: string | null | undefined): AssetUrlState {
	const [state, setState] = useState<{ for: string | null | undefined; value: AssetUrlState }>({
		for: undefined,
		value: IDLE,
	});

	useEffect(() => {
		if (!url) {
			setState({ for: url, value: IDLE });
			return;
		}
		const target = resolveAssetTarget(url);
		if (target.kind === "external") {
			setState({
				for: url,
				value: target.href ? { src: target.href, loading: false, error: false } : { ...IDLE, error: true },
			});
			return;
		}
		let cancelled = false;
		let objectUrl: string | undefined;
		setState({ for: url, value: { src: undefined, loading: true, error: false } });
		fetchAssetBlob(url).then(
			(blob) => {
				if (cancelled) return;
				objectUrl = URL.createObjectURL(blob);
				setState({ for: url, value: { src: objectUrl, loading: false, error: false } });
			},
			() => {
				if (cancelled) return;
				setState({ for: url, value: { src: undefined, loading: false, error: true } });
			},
		);
		return () => {
			cancelled = true;
			if (objectUrl) URL.revokeObjectURL(objectUrl);
		};
	}, [url]);

	// Until the effect has caught up with a new url, don't hand out the previous url's result.
	if (!url) return IDLE;
	if (state.for !== url) return { src: undefined, loading: true, error: false };
	return state.value;
}
