// Cloudflare Pages Function: POST /api/contact
// Saves a "Start a conversation" message as a new row in the Messages tab of Ajené's site manager Sheet,
// with Status "New". Emails the person a thank-you, and emails Ajené the message so he can reply from his inbox.

import { SHEET_TABS, saveRow, clean, stamp, tooMany, sheetReady } from './_sheets.js';
import { sendThanks, sendAlert, firstName } from './_mail.js';

const INTERESTS = ["Partnerships and resource development", "Board and leadership support", "Community engagement and facilitation", "Speaking or emceeing", "Arts and cultural programming", "Small-business mentorship"];
const TIMELINES = ["As soon as possible", "In the next three months", "Later this year", "Just exploring"];

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const text = (v, max = 500) => clean.text(typeof v === "string" ? v : "", max);

export async function onRequestPost({ request, env, waitUntil }) {
  let form;
  try { form = await request.formData(); } catch { return json({ error: "The form couldn't be read. Please try again." }, 400); }

  if (text(form.get("website_check"))) return json({ ok: true }); // spam trap

  const name = text(form.get("name"), 120);
  const email = text(form.get("email"), 200);
  const message = text(form.get("message"), 5000);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 10) {
    return json({ error: "Some required details are missing. Check the highlighted fields and try again." }, 400);
  }

  const interests = form.getAll("interest").filter((i) => INTERESTS.includes(i));
  const timeline = TIMELINES.includes(form.get("timeline")) ? form.get("timeline") : undefined;

  if (!sheetReady(env) && !env.SITE_KV) return json({ error: "send failed" }, 503);
  if (await tooMany(env, request, "contact")) return json({ error: "Thank you. We've already received a few messages from you this hour. Please try again later." }, 429);

  const fields = {
    "Submitted": stamp(),
    "Status": "New",
    "Name": name,
    "Email": email,
    "Organization": text(form.get("organization"), 160),
    "Role": text(form.get("role"), 160),
    "Interested in": interests.join(", "),
    "Timeline": timeline || "",
    "Message": message,
  };

  if (!(await saveRow(env, SHEET_TABS.messages, fields))) {
    return json({ error: "send failed" }, 502);
  }
  const thanks = sendThanks(env, email, "Thank you for reaching out", [
    `Hi ${firstName(name)},`,
    "Thank you for reaching out. Your message came through, and I read every one myself.",
    "I'll reply within two business days to set up a short call. We'll talk through what you're working on, who's involved, and what's getting in the way. From there, I'll send a proposed scope, timeline, and fee.",
    "If anything changes before then, reply to this email.",
  ]);
  const alert = sendAlert(env, {
    subject: `New message from ${name}${fields.Organization ? ", " + fields.Organization : ""}`,
    intro: `${name} wrote in through your contact page. Reply to this email to answer them directly.`,
    rows: [["Name", name], ["Email", email], ["Organization", fields.Organization], ["Role", fields.Role], ["Interested in", fields["Interested in"]], ["Timeline", fields.Timeline], ["Message", message]],
    replyTo: email,
    sheetTab: SHEET_TABS.messages,
  });
  const both = Promise.all([thanks, alert]);
  if (waitUntil) waitUntil(both); else await both;

  return json({ ok: true });
}
