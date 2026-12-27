package com.operion.payroll.api;

/** How many raises a bulk request saved; it only ever saves all of them. */
public record RaiseAppliedResponse(int applied) {
}
