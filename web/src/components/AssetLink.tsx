import Link from "@mui/material/Link";
import type { ReactNode } from "react";
import { useState } from "react";
import { fetchAssetBlob, resolveAssetTarget } from "../api/assets";

const REVOKE_DELAY_MS = 60_000;

interface AssetLinkProps {
	url: string;
	children: ReactNode;
	variant?: "body1" | "body2" | "caption";
	sx?: object;
	onError?: (message: string) => void;
}

/**
 * Opens a stored file in a new tab. Own uploads are fetched with the login token: the tab is opened synchronously
 * on click (so popup blockers allow it), then pointed at an object URL; on failure the tab is closed and the error
 * shown. External links are opened as plain http(s) links without the token.
 */
export function AssetLink({ url, children, variant, sx, onError }: AssetLinkProps) {
	const [error, setError] = useState<string | null>(null);
	const target = resolveAssetTarget(url);

	if (target.kind === "external") {
		return target.href ? (
			<Link href={target.href} target="_blank" rel="noreferrer" variant={variant} sx={sx}>
				{children}
			</Link>
		) : (
			<span>{children}</span>
		);
	}

	async function open() {
		setError(null);
		const win = window.open("", "_blank");
		if (win) win.opener = null;
		try {
			const blob = await fetchAssetBlob(url);
			const objectUrl = URL.createObjectURL(blob);
			if (win) win.location.href = objectUrl;
			else window.open(objectUrl, "_blank", "noopener");
			setTimeout(() => URL.revokeObjectURL(objectUrl), REVOKE_DELAY_MS);
		} catch (e) {
			win?.close();
			const message = e instanceof Error ? e.message : "Could not open file";
			setError(message);
			onError?.(message);
		}
	}

	return (
		<>
			<Link
				component="button"
				type="button"
				variant={variant}
				sx={{ verticalAlign: "baseline", ...sx }}
				onClick={(e: React.MouseEvent) => {
					e.preventDefault();
					void open();
				}}
			>
				{children}
			</Link>
			{error ? (
				<Link component="span" color="error" variant="caption" role="alert" sx={{ ml: 1 }} underline="none">
					{error}
				</Link>
			) : null}
		</>
	);
}
