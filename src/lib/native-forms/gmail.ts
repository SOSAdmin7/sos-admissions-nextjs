import { OAuth2Client } from "google-auth-library";
import nodemailer from "nodemailer";

const senderAddress = "ai@sosadmissions.com";
const staffRecipients = new Set([senderAddress, "joseph.ingam@sosadmissions.com"]);
const sendEndpoint = `https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(senderAddress)}/messages/send`;
const requestTimeout = 8_000;

export function createGmailSender(config: { clientId: string; clientSecret: string; refreshToken: string }) {
  const oauth = new OAuth2Client({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    transporterOptions: { timeout: requestTimeout, retry: false, redirect: "error" },
  });
  oauth.setCredentials({ refresh_token: config.refreshToken });
  const mime = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: "windows",
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  return async (to: string, subject: string, text: string) => {
    if (!staffRecipients.has(to)) return false;
    const { token } = await oauth.getAccessToken();
    if (!token) return false;
    const { message } = await mime.sendMail({ from: senderAddress, to, subject, text });
    if (!Buffer.isBuffer(message)) return false;
    // Keep the credential refresh separate from the send. The outbox owns retries.
    const response = await fetch(sendEndpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: message.toString("base64url") }),
      signal: AbortSignal.timeout(requestTimeout),
      redirect: "error",
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      return false;
    }
    const result: unknown = await response.json().catch(() => undefined);
    return Boolean(result && typeof result === "object" && "id" in result &&
      typeof result.id === "string" && result.id.trim());
  };
}
