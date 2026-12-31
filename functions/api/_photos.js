// Headshots and logos live in the SITE_KV namespace in Ajené's Cloudflare, not in the Sheet.
// The Sheet holds each photo's key, like h/2f9c....jpg, and shows a preview from /api/photo/<key>.

export const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/svg+xml': 'svg' };

export const photoUrl = (key) => (key && /^[hl]\/[a-z0-9-]+\.(jpg|png|webp|svg)$/.test(key) ? `/api/photo/${key}` : '');

// Saves an uploaded file. kind is 'h' for a headshot or 'l' for a logo. Returns the key, or ''.
export async function savePhoto(env, kind, file) {
  if (!env.SITE_KV || !file || typeof file === 'string' || !file.size) return '';
  const ext = TYPES[file.type];
  if (!ext || file.size > MAX_BYTES) return '';
  const key = `${kind}/${crypto.randomUUID()}.${ext}`;
  await env.SITE_KV.put('photo:' + key, await file.arrayBuffer(), { metadata: { type: file.type } });
  return key;
}

// Same, from bytes fetched elsewhere (the one-time copy from Airtable).
export async function saveBytes(env, kind, bytes, type) {
  const ext = TYPES[type];
  if (!env.SITE_KV || !ext || !bytes || bytes.byteLength > MAX_BYTES) return '';
  const key = `${kind}/${crypto.randomUUID()}.${ext}`;
  await env.SITE_KV.put('photo:' + key, bytes, { metadata: { type } });
  return key;
}
