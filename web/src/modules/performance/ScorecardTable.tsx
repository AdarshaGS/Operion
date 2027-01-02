import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import type { Scorecard, ScorecardTeacher } from "../../api/performance";
import { formatScore, formatValue, targetLabel } from "./kpiFormat";

/** One table per group, because each group is scored on its own metrics. Staff are shown in the order the server gave. */
export function ScorecardTable({ scorecard, onSelect }: { scorecard: Scorecard; onSelect?: (teacher: ScorecardTeacher) => void }) {
	if (scorecard.teachers.length === 0) {
		return <Paper variant="outlined" sx={{ p: 2 }}><Typography variant="body2">No staff to show for this period.</Typography></Paper>;
	}
	return (
		<Stack spacing={2.5}>
			{scorecard.groups.map((group) => {
				const people = scorecard.teachers.filter((t) => t.groupId === group.groupId);
				return (
					<Stack key={group.groupId ?? "default"} spacing={1}>
						<Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>{group.groupName}</Typography>
						<Paper variant="outlined" sx={{ overflowX: "auto" }}>
							<Table size="small" aria-label={`${group.groupName} scores`}>
								<TableHead>
									<TableRow>
										<TableCell>Staff</TableCell>
										{group.metrics.map((m) => (
											<TableCell key={m.metric} align="right" title={m.description}>
												{m.label}{" "}
												<Typography component="span" variant="caption" color="text.secondary">({targetLabel(m)})</Typography>
											</TableCell>
										))}
										<TableCell align="right">Overall score</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{people.map((teacher) => (
										<TableRow key={teacher.personId} hover={!!onSelect} onClick={onSelect ? () => onSelect(teacher) : undefined}
											sx={{ cursor: onSelect ? "pointer" : "default" }}>
											<TableCell>
												{onSelect ? (
													<Link component="button" type="button" variant="body2" color="inherit" underline="hover" onClick={(e) => { e.stopPropagation(); onSelect(teacher); }}>{teacher.name}</Link>
												) : teacher.name}
											</TableCell>
											{teacher.cells.map((cell, i) => {
												const metric = group.metrics[i];
												return (
													<TableCell key={cell.metric} align="right" title={cell.sample ? `${cell.sample} records` : "No records in this period"}>
														{formatValue(cell.value, metric.unit)}
														{cell.previous !== null && (
															<Typography component="div" variant="caption" color="text.secondary">
																was {formatValue(cell.previous, metric.unit)}
															</Typography>
														)}
													</TableCell>
												);
											})}
											<TableCell align="right">{formatScore(teacher.overallScore)}</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</Paper>
					</Stack>
				);
			})}
		</Stack>
	);
}
