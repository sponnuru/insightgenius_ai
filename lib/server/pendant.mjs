// HTTPS API for the iPhone. No audio uploads, member IDs or arbitrary database calls.
const operations = {
  watch: [], nextAlert: [], ackAlert: ['id'], state: [], focus: ['id'], create: ['title','parent_id'], review: ['id','approve'],
  delete: ['id'], ask: ['text'],
  event: ['id','created_at','goal_id','goal_title','transcript','reply','change','status','source'],
};
const uuid = v => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const words = (s,n) => typeof s === 'string' && !!s.trim() && s.length <= n;
const shape = (p,fields) => p && typeof p === 'object' && !Array.isArray(p) && Object.keys(p).every(k => fields.includes(k));
function valid(op,p) {
  if (!Object.hasOwn(operations,op) || !shape(p,operations[op])) return false;
  switch (op) {
    case 'ackAlert': return uuid(p.id);
    case 'watch': case 'nextAlert':
    case 'state': return true;
    case 'focus': return p.id === null || uuid(p.id);
    case 'create': return words(p.title,200) && (p.parent_id == null || uuid(p.parent_id));
    case 'delete': return uuid(p.id);
    case 'review': return uuid(p.id) && typeof p.approve === 'boolean';
    case 'ask': return words(p.text,500);
    case 'event': {
      if (!uuid(p.id) || !words(p.transcript,500) || !words(p.reply,1200) ||
          !['cores3','text'].includes(p.source) || !words(p.created_at,48) ||
          (p.goal_id != null && !uuid(p.goal_id)) || (p.goal_title != null && !words(p.goal_title,200))) return false;
      if (p.status === 'answered') return p.change == null;
      const c = p.change;
      if (p.status !== 'pending' || !shape(c,['kind','value','before'])) return false;
      if (c.kind !== 'goal' && !uuid(p.goal_id)) return false;
      if (c.kind === 'progress') return Number.isInteger(c.before) && c.before >= 0 && c.before <= 100 &&
        typeof c.value === 'string' && /^(?:[0-9]{1,2}|100)$/.test(c.value);
      return ['note','goal','step'].includes(c.kind) && words(c.value,c.kind === 'note' ? 500 : 200) && c.before == null;
    }
  }
  return false;
}
const reply = (json,status=200) => Response.json(json,{status,headers:{'Cache-Control':'no-store'}});
export async function handlePhone(req,rpc,ask) {
  const link = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization') || '')?.[1];
  if (!link) return reply({error:'Link your iPhone again.'},401);
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({error:'Text JSON only.'},415);
  if (Number(req.headers.get('content-length')) > 12000) return reply({error:'Request too large.'},413);
  let body;
  try {
    const raw = await req.text();
    if (raw.length > 12000) return reply({error:'Request too large.'},413);
    body = JSON.parse(raw);
  } catch { return reply({error:'Invalid JSON.'},400); }
  if (!shape(body,['op','payload']) || typeof body.op !== 'string' || !valid(body.op,body.payload)) {
    return reply({error:'Invalid pendant request.'},400);
  }
  const {op,payload} = body;
  try {
    if (op !== 'ask') return reply(await rpc(link,op,payload));
    const state = await rpc(link,'state',{});
    const focus = state.goals.find(g => g.id === state.focus_id);
    const allowed = await rpc(link,'claim_ai',{});
    if (!allowed.ok) return reply({error:'AI limit reached. Goal commands still work.'},429);
    const context = focus ? {title:focus.title,progress:focus.progress,notes:focus.notes.slice(0,1000),
      steps:state.goals.filter(g=>g.parent_id===focus.id && g.progress<100).slice(0,6).map(g=>g.title)} :
      {goals:state.goals.filter(g=>!g.parent_id && g.progress<100).slice(0,6).map(g=>g.title)};
    if(req.headers.get('accept')==='application/x-ndjson')
      return spokenStream(onText=>ask(payload.text,context,req.signal,onText));
    const answer = await ask(payload.text,context,req.signal);
    if (!answer?.trim()) throw new Error('Empty answer');
    return reply({reply:answer.trim().slice(0,350)});
  } catch (err) {
    if (err.code === 'P0001') return reply({error:'The link or goal changed. Refresh and check the pending change.'},409);
    return reply({error:'InsightGenius could not finish this request. Check your connection and setup.'},503);
  }
}

// A first sentence is provisional. Only a completed response can enter history.
function spokenStream(generate) {
  const encoder=new TextEncoder();
  return new Response(new ReadableStream({
    async start(controller) {
      const send=value=>controller.enqueue(encoder.encode(JSON.stringify(value)+'\n'));
      let buffer='', sent=false;
      try {
        const answer=await generate(delta=>{
          if(sent) return;
          buffer=(buffer+delta).slice(0,350);
          const match=/^(.{12,220}?[.!?])\s+[A-Z]/s.exec(buffer.trimStart());
          if(match) { sent=true; send({first:match[1]}); }
        });
        if(!answer?.trim()) throw Error('Empty answer');
        send({reply:answer.trim().slice(0,350)});
      } catch { send({error:'The reply was interrupted. Please try again.'}); }
      finally { controller.close(); }
    }
  }),{headers:{'Content-Type':'application/x-ndjson','Cache-Control':'no-store, no-transform'}});
}
