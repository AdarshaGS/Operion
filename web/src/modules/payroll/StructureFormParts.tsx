import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { SalaryComponentResponse } from "../../api/payroll";

export function componentKindText(component: Pick<SalaryComponentResponse, "type" | "calculationBasis">): string {
	return `${component.type === "EARNING" ? "Earning" : "Deduction"}, ${
		component.calculationBasis === "FLAT" ? "fixed monthly amount" : "% of basic"
	}`;
}

/**
 * One row per active component: the full name beside the field (never a cut-off floating label), the type and
 * calculation as helper text. A blank value means the component is left out of the structure.
 */
export function ComponentValueFields({
	components,
	values,
	onChange,
}: {
	components: SalaryComponentResponse[];
	values: Record<number, string>;
	onChange: (componentId: number, value: string) => void;
}) {
	if (components.length === 0) return null;
	return (
		<Stack spacing={1.5}>
			{components.map((component) => (
				<Stack key={component.id} direction="row" spacing={2} sx={{ alignItems: "flex-start", flexWrap: "wrap", gap: 1 }}>
					<Typography variant="body2" sx={{ fontWeight: 500, minWidth: 220, pt: 1.25 }}>
						{component.name}
					</Typography>
					<TextField
						type="number"
						size="small"
						value={values[component.id] ?? ""}
						onChange={(e) => onChange(component.id, e.target.value)}
						helperText={`${componentKindText(component)}. Leave blank to skip`}
						slotProps={{ htmlInput: { min: 0, step: "0.01", "aria-label": component.name } }}
						sx={{ minWidth: 280 }}
					/>
				</Stack>
			))}
		</Stack>
	);
}

/** The lines the user filled in, as the request shape. */
export function filledLines(components: SalaryComponentResponse[], values: Record<number, string>) {
	return components
		.filter((c) => (values[c.id] ?? "").trim() !== "")
		.map((c) => ({ componentId: c.id, value: Number(values[c.id]) }));
}
