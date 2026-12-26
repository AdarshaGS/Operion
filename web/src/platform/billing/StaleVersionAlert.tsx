import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";

export function StaleVersionAlert({ onReload }: { onReload: () => void }) {
	return (
		<Alert
			severity="warning"
			action={
				<Button color="inherit" size="small" onClick={onReload}>
					Reload
				</Button>
			}
		>
			Someone else changed this - reload to see the latest.
		</Alert>
	);
}
