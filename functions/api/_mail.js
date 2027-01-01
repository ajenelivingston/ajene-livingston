// Emails from the site, sent through Resend from hello@ajenelivingston.com.
// Needs RESEND_API_KEY. Without it, forms still save and no email goes out.
// ALERT_TO (optional) is where new-message alerts go. It defaults to ajene@ajenelivingston.com.

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function firstName(full) {
  const parts = String(full || '').trim().split(/\s+/);
  if (parts.length > 1 && /^(dr|mr|mrs|ms|mx|rev|prof)\.?$/i.test(parts[0])) return parts[1];
  return parts[0] || 'there';
}

async function send(env, msg) {
  if (!env.RESEND_API_KEY || !msg.to) return;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: 'Ajené Livingston <hello@ajenelivingston.com>', ...msg, to: [msg.to] })
  });
  if (!res.ok) console.log('email failed', res.status, (await res.text()).slice(0, 200));
}

// A thank-you to the person who filled in a form, signed by Ajené.
export function sendThanks(env, to, subject, paragraphs) {
  const sig = ['Ajené Livingston', 'ajenelivingston.com'];
  const text = paragraphs.join('\n\n') + '\n\n' + sig.join('\n');
  const html = `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.6;color:#3B2418;max-width:560px">${paragraphs.map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}<p>${sig.map(esc).join('<br>')}</p></div>`;
  return send(env, { to, reply_to: 'hello@ajenelivingston.com', subject, text, html });
}

// A heads-up to Ajené. Replying goes straight to the person who wrote in.
export function sendAlert(env, { subject, intro, rows, replyTo, sheetTab }) {
  const to = env.ALERT_TO || 'ajene@ajenelivingston.com';
  const sheet = env.SHEET_ID ? `https://docs.google.com/spreadsheets/d/${env.SHEET_ID}/edit` : '';
  const lines = rows.filter(([, v]) => String(v ?? '').trim()).map(([k, v]) => `${k}: ${v}`);
  const text = [intro, lines.join('\n'), sheet ? `It's in the ${sheetTab} tab of your site manager: ${sheet}` : ''].filter(Boolean).join('\n\n');
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#3B2418;max-width:600px">
<p>${esc(intro)}</p>
<table style="border-collapse:collapse;width:100%">${rows.filter(([, v]) => String(v ?? '').trim()).map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;vertical-align:top;color:#6B4A36;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>
${sheet ? `<p style="margin-top:18px"><a href="${esc(sheet)}" style="color:#9A5230">Open the ${esc(sheetTab)} tab</a></p>` : ''}</div>`;
  return send(env, { to, reply_to: replyTo || undefined, subject, text, html });
}
