import {authenticate,checkLimit,claude,reply} from '../../../../lib/server/ai';
import {photoPrompt,readInsight} from '../../../../lib/server/photoInsight.mjs';

import {photoFailure,verifyVision,visionModel} from '../../../../lib/server/photoAccess.mjs';

export const runtime='nodejs';
export const maxDuration=60;

export async function POST(req) {
  const {db,user,error}=await authenticate(req);
  if (error) return error;
  const body=await req.json().catch(()=>null);
  if (typeof body?.id!=='string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.id))
    return reply({error:'Choose a saved photo.'},400);
  const photo=await db.from('pendant_photos').select('jpeg,created_at')
    .eq('member',user.id).eq('id',body.id).maybeSingle();
  if (photo.error) return reply({error:'Could not load this photo.'},503);
  if (!photo.data) return reply({error:'Photo unavailable. Refresh the gallery.'},404);
  const {data:state,error:failed}=await db.rpc('pendant_bridge',{op:'state'});
  if (failed || !state?.goals) return reply({error:'Could not load your tree.'},503);
  if (!state.goals.some(g=>g.progress<100)) return reply({error:'Add an open goal before comparing photos.'},422);
  const details=[];
  while (details.length<state.goals.length) {
    const page=await db.from('goals').select('id,category,resources,result').eq('user_id',user.id)
      .order('id').range(details.length,details.length+199);
    if (page.error || !page.data?.length) return reply({error:'Refresh your goals and try again.'},503);
    details.push(...page.data);
  }
  const prompt=photoPrompt(photo.data,state,details);
  if (!prompt) return reply({error:'The goal context is too long. Shorten long notes or results before retrying.'},413);
  const limit=await checkLimit(db);
  if (limit.error) return limit.error;
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return reply({error:'The site owner needs to configure Claude in Vercel.'},503);
  try {
    await verifyVision(claude(),req.signal);
  } catch (err) {
    console.warn('Photo access check failed',Number(err?.status) || 'unavailable');
    return reply({error:photoFailure(err)+' No AI request was deducted.'},503);
  }
  const claim=await db.rpc('pendant_bridge',{op:'claim_ai'});
  if (claim.error) return reply({error:'Could not verify usage.'},503);
  if (!claim.data?.ok) return reply({error:'AI request limit reached. Try later.'},429);
  try {
    const message=await claude().messages.create({model:visionModel,...prompt},
      {signal:req.signal,timeout:48000,maxRetries:0});
    const insight=readInsight(message,state.goals);
    let queued=false;
    if (state.linked) {
      try {
        const alert=await db.rpc('pendant_alert',{op:'enqueue',item:body.id,
          body:insight.step ? 'Suggested next step. '+insight.step : 'Photo analyzed. No clear goal match. Check the website for details.'});
        queued=alert.data?.queued===true;
      } catch { /* Keep the result available even if the notification service is down. */ }
    }
    return Response.json({...insight,queued},{headers:{'Cache-Control':'private, no-store'}});
  } catch (err) {
    console.warn('Photo analysis failed',err?.status || 'invalid or incomplete response');
    return reply({error:photoFailure(err)},502);
  }
}
