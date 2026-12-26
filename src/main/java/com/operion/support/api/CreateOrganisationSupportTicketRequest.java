package com.operion.support.api;

/** Org-side ticket body. The organisation and requester are never accepted here - they come from the caller's session. */
public record CreateOrganisationSupportTicketRequest(String subject, String description, String priority, String module) {
}
