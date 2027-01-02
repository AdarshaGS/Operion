import { createContext } from "react";

/** The element at the right end of the Learning tab row. Null until it has mounted; undefined when a panel is shown outside that page. */
export const TabActionsSlot = createContext<HTMLElement | null | undefined>(undefined);
