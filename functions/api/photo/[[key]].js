// GET /api/photo/h/<id>.jpg serves a headshot or logo saved by the share form.
// Keys never change once written, so browsers and Cloudflare can keep each photo for a year.

export async function onRequestGet({ params, env }) {
  const key = (Array.isArray(params.key) ? params.key : [params.key]).join('/');
  if (!/^[hl]\/[a-z0-9-]+\.(jpg|png|webp|svg)$/.test(key) || !env.SITE_KV) return new Response('Not found', { status: 404 });
  const { value, metadata } = await env.SITE_KV.getWithMetadata('photo:' + key, 'arrayBuffer');
  if (!value) return new Response('Not found', { status: 404 });
  return new Response(value, {
    headers: {
      'content-type': (metadata && metadata.type) || 'application/octet-stream',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      // An uploaded SVG can carry script. This keeps it a picture even if someone opens it directly.
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    }
  });
}
