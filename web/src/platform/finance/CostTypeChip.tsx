import Chip from "@mui/material/Chip";
import Tooltip from "@mui/material/Tooltip";
import type { CostType } from "../api/finance";
import { COST_TYPE_HINT, COST_TYPE_LABEL } from "./financeUtils";

export function CostTypeChip({ costType }: { costType: CostType }) {
	return (
		<Tooltip title={COST_TYPE_HINT[costType]}>
			<Chip size="small" variant="outlined" label={COST_TYPE_LABEL[costType]} />
		</Tooltip>
	);
}
