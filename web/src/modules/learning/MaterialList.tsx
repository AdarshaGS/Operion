import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { MaterialKind, MaterialResponse } from "../../api/learning";
import { AssetLink } from "../../components/AssetLink";
import { safeHref } from "../../utils/safeUrl";

const KIND_LABEL: Record<MaterialKind, string> = { FILE: "File", LINK: "Link", NOTE: "Note" };

/** The open/download affordance for one material, shared by the teacher table and the guardian list. */
export function MaterialAction({ material }: { material: MaterialResponse }) {
	if (material.kind === "FILE" && material.fileUrl) {
		return (
			<AssetLink url={material.fileUrl}>Download</AssetLink>
		);
	}
	if (material.kind === "LINK" && material.url) {
		// The URL is free text a teacher typed - only http(s) becomes a clickable link; anything else
		// (javascript:, data:, ...) is shown as plain text so it can never execute on click.
		const href = safeHref(material.url);
		if (!href) {
			return (
				<Typography variant="body2" color="text.secondary" sx={{ wordBreak: "break-all" }}>
					{material.url}
				</Typography>
			);
		}
		return (
			<Link href={href} target="_blank" rel="noreferrer">
				Open link
			</Link>
		);
	}
	return null;
}

export function MaterialSummary({ material }: { material: MaterialResponse }) {
	return (
		<Stack spacing={0.5}>
			<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
				<Typography variant="subtitle2">{material.title}</Typography>
				<Chip size="small" label={KIND_LABEL[material.kind]} variant="outlined" />
				{material.subjectName && <Chip size="small" label={material.subjectName} />}
			</Stack>
			{material.syllabusTopicTitle && (
				<Typography variant="caption" color="text.secondary">Topic: {material.syllabusTopicTitle}</Typography>
			)}
			{material.description && (
				<Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "pre-wrap" }}>
					{material.description}
				</Typography>
			)}
		</Stack>
	);
}
