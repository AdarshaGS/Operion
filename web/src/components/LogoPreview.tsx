import { useState } from "react";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { resolveAssetTarget } from "../api/assets";
import { AssetImage } from "./AssetImage";
import { AssetLink } from "./AssetLink";

/** Read-only logo preview. When the URL doesn't load as an image (e.g. a search-results page
 * instead of a direct .png/.jpg/.svg link), say so instead of showing a broken image icon. */
export function LogoPreview({ url }: { url: string }) {
	const [failed, setFailed] = useState(false);
	// A logo uploaded to Operion itself needs the login token to load.
	if (resolveAssetTarget(url).kind === "own") {
		return (
			<AssetLink url={url}>
				<AssetImage url={url} alt="Organisation logo" sx={{ maxHeight: 48, maxWidth: 160, display: "block" }} />
			</AssetLink>
		);
	}
	// Only https images are loaded; anything else (http, javascript:, data:, ...) is never fetched or linked as an image.
	const isHttps = /^https:\/\//i.test(url.trim());
	const isHttp = /^https?:\/\//i.test(url.trim());
	if (failed || !isHttps) {
		return (
			<Typography variant="body2" sx={{ color: "warning.main" }}>
				This logo URL doesn't open as an image. Use a direct https link to an image file (ending in .png, .jpg or .svg).{" "}
				{isHttp && (
					<Link href={url} target="_blank" rel="noreferrer">
						Open link
					</Link>
				)}
			</Typography>
		);
	}
	return (
		<Link href={url} target="_blank" rel="noreferrer">
			<Box component="img" src={url} alt="Organisation logo" onError={() => setFailed(true)} sx={{ maxHeight: 48, maxWidth: 160, display: "block" }} />
		</Link>
	);
}
