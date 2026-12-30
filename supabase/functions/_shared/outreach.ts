// The 1 place an outreach email is put together. Every email gets the same footer from here, so a new
// draft can not be missing it, and nothing else in the repo writes footer text.
export const sha256 = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");

export const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** 256 random bits. It says nothing about the person it was made for. */
export const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/.{76}/g, "$&\r\n");
const word = (s: string) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(s)))}?=`;
const oneLine = (s: string) => { if (/[\r\n]/.test(s)) throw new Error("header has a line break"); return s; };
const https = (s: string) => { const u = new URL(s); if (u.protocol !== "https:") throw new Error("link is not https"); return u; };

export type Mail = { from: string; to: string; subject: string; body: string; postal: string; pageUrl: string; oneClickUrl: string; token: string };

/** The finished message as it goes on the wire, or an error. It never returns an email without its footer. */
export function buildMime(m: Mail): string {
  if (!TOKEN.test(m.token)) throw new Error("bad token");
  if (!/300 Enclave Drive, Suite 2410\s+Conroe, TX 77384/.test(m.postal)) throw new Error("postal address missing");
  const page = https(m.pageUrl); page.hash = "t=" + m.token; // after the #, so it is never sent to a web server or written in its logs
  const one = https(m.oneClickUrl); one.searchParams.set("t", m.token);
  const lines = m.postal.split("\n"), B = "gcss" + m.token.slice(0, 20).replace(/[^A-Za-z0-9]/g, "x");
  const text = `${m.body.trim()}\n\n${m.postal}\nUnsubscribe: ${page.href}\n`;
  const html = `<div style="font:16px/1.5 Arial,sans-serif;color:#1b2230">${esc(m.body.trim()).replace(/\n/g, "<br>")}</div>` +
    `<div style="margin-top:28px;padding-top:12px;border-top:1px solid #d9dde3;font:12px/1.6 Arial,sans-serif;color:#5a6475">${lines.map(esc).join("<br>")}<br>` +
    `<a href="${esc(page.href)}" style="color:#5a6475;text-decoration:underline">Unsubscribe</a></div>`;
  return [
    `From: Gulf Coast Safety Solutions <${oneLine(m.from)}>`, `To: ${oneLine(m.to)}`, `Subject: ${word(oneLine(m.subject))}`,
    `List-Unsubscribe: <${one.href}>`, "List-Unsubscribe-Post: List-Unsubscribe=One-Click",
    "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${B}"`, "",
    `--${B}`, "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", b64(text),
    `--${B}`, "Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: base64", "", b64(html), `--${B}--`, "",
  ].join("\r\n");
}
