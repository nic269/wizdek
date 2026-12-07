import { createElement } from "react";
import { type SendMailInput, sendMail } from "./send";
import { InvitationDeclinedEmail, InviteUserEmail } from "./templates";

const HEADER_LINE_BREAK_PATTERN = /[\r\n]+/g;

const sanitizeMailSubjectValue = (value: string) =>
  value.replace(HEADER_LINE_BREAK_PATTERN, " ").trim();

export interface InvitationMailInput {
  inviterName: string;
  inviteUrl: string;
  organizationName: string;
  to: string;
}

export const createInvitationMail = (
  input: InvitationMailInput
): SendMailInput => ({
  react: createElement(InviteUserEmail, {
    inviterName: input.inviterName,
    inviteUrl: input.inviteUrl,
    organizationName: input.organizationName,
  }),
  subject: `Join ${sanitizeMailSubjectValue(input.organizationName)}`,
  text: `${input.inviterName} invited you to join ${input.organizationName}. Accept your invitation: ${input.inviteUrl}`,
  to: input.to,
});

export const sendInvitationMail = (input: InvitationMailInput) =>
  sendMail(createInvitationMail(input));

export interface InvitationDeclinedMailInput {
  email: string;
  organizationName: string;
  to: string;
}

export const createInvitationDeclinedMail = (
  input: InvitationDeclinedMailInput
): SendMailInput => ({
  react: createElement(InvitationDeclinedEmail, {
    email: input.email,
    organizationName: input.organizationName,
  }),
  subject: `${sanitizeMailSubjectValue(input.email)} declined your invitation to ${sanitizeMailSubjectValue(input.organizationName)}`,
  text: `${input.email} declined your invitation to join ${input.organizationName}. If they still need access, send a new invitation from the Members page.`,
  to: input.to,
});

export const sendInvitationDeclinedMail = (
  input: InvitationDeclinedMailInput
) => sendMail(createInvitationDeclinedMail(input));
