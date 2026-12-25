import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export async function POST(req) {
  const reply = status => new Response(null, {status, headers:{'Cache-Control':'no-store'}});
  const key = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization') || '')?.[1];
  if (!key) return reply(401);
  if (req.headers.get('content-type') !== 'image/jpeg') return reply(415);
  const length = Number(req.headers.get('content-length'));
  if (!Number.isInteger(length) || length < 128 || length > 65536) return reply(413);
  try {
    const buf = Buffer.from(await req.arrayBuffer());
    if (buf.length !== length || buf.readUIntBE(0,3) !== 0xffd8ff || buf.readUInt16BE(length-2) !== 0xffd9) return reply(400);
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error} = await db.rpc('save_pendant_photo',{link_key:key,photo:buf.toString('base64')});
    return reply(error ? 503 : ({saved:201,full:409,invalid:400,unauthorized:401}[data] || 503));
  } catch { return reply(503); }
}
