// Cloudflare Pages Function: POST /api/testimonial
// Saves a submission from share.html as a new row in the Voices tab of Ajené's site manager Sheet,
// with Status "New". The headshot and logo go to SITE_KV; the row holds their keys.
// Emails the person a copy of what they sent, and emails Ajené a heads-up.

import { SHEET_TABS, saveRow, clean, stamp, tooMany, sheetReady } from './_sheets.js';
import { savePhoto } from './_photos.js';
import { sendThanks, sendAlert, firstName } from './_mail.js';

const USES = ["Website", "Social media", "Proposals and grant applications", "Presentations and print materials", "Email and newsletters"];
const DISPLAY = ["Full name, title, and organization", "Full name and organization", "First name, last initial, and organization", "Title and organization only", "Anonymous"];
const RELATIONSHIPS = ["Client", "Community partner", "Board or committee member", "Program participant", "Colleague", "Event host or audience member", "Other"];

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const text = (v, max = 500) => clean.text(typeof v === "string" ? v : "", max);
const url = (v) => clean.url(typeof v === "string" ? v : "");

export async function onRequestPost({ request, env, waitUntil }) {
  let form;
  try { form = await request.formData(); } catch { return json({ error: "The form couldn't be read. Please try again." }, 400); }

  if (text(form.get("website_check"))) return json({ ok: true }); // spam trap

  const name = text(form.get("full_name"), 120);
  const email = text(form.get("email"), 200);
  const testimonial = text(form.get("testimonial"), 1500);
  const signature = text(form.get("signature"), 120);
  const uses = form.getAll("uses").filter((u) => USES.includes(u));
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || testimonial.length < 20 || !signature || form.get("consent") !== "yes" || !uses.length) {
    return json({ error: "Some required details are missing. Check the highlighted fields and try again." }, 400);
  }

  const display = DISPLAY.includes(form.get("display_as")) ? form.get("display_as") : DISPLAY[0];
  const relationship = RELATIONSHIPS.includes(form.get("relationship")) ? form.get("relationship") : undefined;

  if (!sheetReady(env) && !env.SITE_KV) return json({ error: "Your testimonial couldn't be saved right now. Please try again in a few minutes." }, 503);
  if (await tooMany(env, request, "testimonial")) return json({ error: "Thank you. We've already received a few submissions from you this hour. Please try again later." }, 429);

  const headshot = await savePhoto(env, "h", form.get("headshot"));
  const logoKey = await savePhoto(env, "l", form.get("logo"));

  const fields = {
    "Submitted": stamp(),
    "Status": "New",
    "Full name": name,
    "Email": email,
    "Title or role": text(form.get("title"), 160),
    "Organization": text(form.get("organization"), 160),
    "Organization website": url(form.get("organization_website")),
    "LinkedIn": url(form.get("linkedin")),
    "How we worked together": relationship || "",
    "Project or program": text(form.get("project"), 200),
    "Year": text(form.get("year"), 20),
    "Testimonial": testimonial,
    "Display name as": display,
    "Show my photo": form.get("show_photo") === "yes",
    "Headshot": headshot,
    "Show organization logo": form.get("show_logo") === "yes",
    "Organization logo": logoKey,
    "Approved uses": uses.join(", "),
    "OK to edit for length": form.get("ok_to_edit") === "yes",
    "Permission granted": true,
    "Lead on testimonials page": false,
    "Signature": signature,
    "Consent statement": text(form.get("consent_text"), 1000) + `\n\nAgreed ${new Date().toISOString()}`,
  };

  if (!(await saveRow(env, SHEET_TABS.voices, fields))) {
    return json({ error: "Your testimonial couldn't be saved right now. Please try again in a few minutes." }, 502);
  }

  const strip = (parts) => (parts.length > 1 && /^(dr|mr|mrs|ms|mx|rev|prof)\.?$/i.test(parts[0]) ? parts.slice(1) : parts);
  const parts = strip(name.split(/\s+/));
  const short = parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : name;
  const join = (...xs) => xs.filter(Boolean).join(", ");
  const title = fields["Title or role"], org = fields["Organization"];
  const line = {
    "Full name and organization": join(name, org),
    "First name, last initial, and organization": join(short, org),
    "Title and organization only": join(title, org),
    "Anonymous": relationship || "Client",
  }[display] || join(name, title, org);
  const hasPhoto = Boolean(headshot);
  const hasLogo = Boolean(logoKey);
  const media = (sent, shown) => (sent ? (shown ? "sent, and shown with your words" : "sent, but kept private") : "none sent");

  const thanks = sendThanks(env, email, "Thank you for sharing your words", [
    `Hi ${firstName(name)},`,
    "Thank you for taking the time to share your experience. It means a great deal. Here's a copy of what you sent, for your records.",
    `"${testimonial}"\n${line}`,
    [
      `Your name: ${display}`,
      `Can be used on: ${uses.join(", ")}`,
      `Edits: ${fields["OK to edit for length"] ? "OK to shorten for length. Anything more comes back to you first." : "used exactly as written"}`,
      `Headshot: ${media(hasPhoto, fields["Show my photo"])}`,
      `Logo: ${media(hasLogo, fields["Show organization logo"])}`,
    ].join("\n"),
    "Nothing is published automatically. I read every testimonial myself, and your words appear only where you said yes, with your name shown the way you chose.",
    "Need to change something? Reply to this email with the change you'd like: new wording, a different name display, a new photo, or fewer places to use it. You can also withdraw permission at any time.",
  ]);
  const alert = sendAlert(env, {
    subject: `New testimonial from ${name}`,
    intro: `${name} shared a testimonial. It stays private until you set its Status to Published.`,
    rows: [["From", line], ["Email", email], ["Testimonial", testimonial], ["Name shown as", display], ["Can be used on", uses.join(", ")], ["Headshot", hasPhoto ? "Sent" : "None"], ["Logo", hasLogo ? "Sent" : "None"]],
    replyTo: email,
    sheetTab: SHEET_TABS.voices,
  });
  const both = Promise.all([thanks, alert]);
  if (waitUntil) waitUntil(both); else await both;

  return json({ ok: true, emailed: Boolean(env.RESEND_API_KEY) });
}
