/** slotProps for a `TextField select` whose first option has value "" (e.g. "All campuses").
 * MUI leaves the box blank for an empty value unless `displayEmpty` is set, and the label must be
 * shrunk so it doesn't sit on top of the shown option. */
export const SHOW_EMPTY_OPTION = { select: { displayEmpty: true }, inputLabel: { shrink: true } } as const;
