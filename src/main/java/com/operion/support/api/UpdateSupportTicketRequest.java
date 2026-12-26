package com.operion.support.api;

public record UpdateSupportTicketRequest(String subject, String description, String priority, String module) {
}
