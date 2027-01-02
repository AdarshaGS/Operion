import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";

export const GROUND = "Ground";
const FLOORS = [GROUND, ...Array.from({ length: 10 }, (_, i) => String(i + 1))];

/** Empty means no floor is set. A floor saved before this list existed stays selectable. */
export function FloorSelect({ value, onChange, size }: { value: string; onChange: (floor: string) => void; size?: "small" }) {
	return (
		<TextField select size={size} label="Floor" value={value} onChange={(e) => onChange(e.target.value)} fullWidth>
			{(value === "" || FLOORS.includes(value) ? FLOORS : [...FLOORS, value]).map((name) => (
				<MenuItem key={name} value={name}>
					{name}
				</MenuItem>
			))}
		</TextField>
	);
}
