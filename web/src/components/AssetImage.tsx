import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import type { SxProps, Theme } from "@mui/material/styles";
import { useAssetUrl } from "../api/useAssetUrl";

interface AssetImageProps {
	url: string | null | undefined;
	alt: string;
	sx?: SxProps<Theme>;
}

/** An <img> for a stored file reference; loads own uploads with the login token. Renders nothing on error. */
export function AssetImage({ url, alt, sx }: AssetImageProps) {
	const { src, error } = useAssetUrl(url);
	if (!src || error) return null;
	return <Box component="img" src={src} alt={alt} sx={sx} />;
}

/** The same for a person's photo; shows the default avatar until it loads and when there is none. */
export function AssetAvatar({ url, sx }: Pick<AssetImageProps, "url" | "sx">) {
	const { src } = useAssetUrl(url);
	return <Avatar src={src} sx={sx} />;
}
