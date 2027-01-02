import { render } from "@react-email/components";
import { expect, it } from "vitest";
import {
  InvitationDeclinedEmail,
  InviteUserEmail,
  PasswordResetEmail,
  VerificationEmail,
} from "./index";

const url = "https://example.test/action?token=a%2Bb&lang=vi";
const name = "Shop & Cửa hàng";

it.each([
  [
    "invite",
    () => (
      <InviteUserEmail
        inviterName="An"
        inviteUrl={url}
        organizationName={name}
      />
    ),
  ],
  ["reset", () => <PasswordResetEmail appName={name} resetUrl={url} />],
  ["verify", () => <VerificationEmail appName={name} verifyUrl={url} />],
] as const)(
  "preserves the %s link in HTML and plain text",
  async (_, template) => {
    const email = template();
    expect(await render(email)).toContain(
      `href="${url.replace("&", "&amp;")}"`
    );
    expect(await render(email, { plainText: true })).toContain(url);
  }
);

it("decodes the organization name in the plain text decline notice", async () => {
  const notice = (
    <InvitationDeclinedEmail
      email="member@example.test"
      organizationName={name}
    />
  );
  expect(await render(notice)).toContain("Shop &amp; Cửa hàng");
  expect(await render(notice, { plainText: true })).toContain(name);
});
