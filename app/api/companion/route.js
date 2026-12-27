import {createClient} from '@supabase/supabase-js';
import {authenticate,claude,MODEL} from '../../../lib/server/ai';
import {parseInput,respond} from '../../../lib/server/companion.mjs';
import {visionModel,verifyVision,invalidateVision} from '../../../lib/server/photoAccess.mjs';

export const runtime='nodejs';
export const maxDuration=60;
const send=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const problem=(error,status)=>send({error},status);
export async function POST(req){
  const auth=req.headers.get('authorization')||'';
  if(!/^Bearer \S+$/.test(auth))return problem('Sign in or link your account.',401);
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return problem('Use JSON.',415);
  if(Number(req.headers.get('content-length'))>92000)return problem('Message too large.',413);
  const link_key=/^Bearer ([a-f0-9]{64})$/.exec(auth)?.[1];
  try{
    const raw=await req.text();
    if(raw.length>92000)return problem('Message too large.',413);
    let body;
    try{body=JSON.parse(raw)}catch{return problem('Invalid request.',400)}
    const input=parseInput(body,!!link_key);
    let db;
    if(link_key)db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {auth:{persistSession:false,autoRefreshToken:false}});
    else{
      const session=await authenticate(req);
      if(session.error)return problem('Sign in again.',401);
      db=session.db;
    }
    const rpc=async(op,payload={})=>{
      const {data,error}=await db.rpc('pendant_bridge',{op,payload,...(link_key?{link_key}:{})});
      if(error)throw error;
      return data;
    };
    const textModel=process.env.PENDANT_TEXT_MODEL?.trim()||MODEL;
    const verify=async photo=>{
      if(!process.env.ANTHROPIC_API_KEY?.trim())throw Error('Missing key');
      if(photo||textModel===visionModel)await verifyVision(claude(),req.signal);
    };
    const generate=async(params,photo)=>{
      const model=photo?visionModel:textModel;
      try{return await claude().messages.create({model,...params},{signal:req.signal,maxRetries:0,timeout:photo?45000:24000})}
      catch(e){if(model===visionModel&&[401,403,404].includes(e.status))invalidateVision(claude());throw e}
    };
    return send(await respond(input,{rpc,generate,verify,signal:req.signal}));
  }catch(e){
    if(e.clientStatus)return problem(e.message,e.clientStatus);
    if(e.code==='P0001')return problem('Check your link or refresh your goals.',409);
    return problem('Could not confirm this request. Check your activity.',503);
  }
}
