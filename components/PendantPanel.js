'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { todayKey } from './Panels';
import { Decision, Icon } from './Workspace';

async function rpc(op,payload={}){
  const {data,error}=await supabase.rpc('pendant_bridge',{op,payload});
  if(error)throw new Error(error.code==='PGRST202'?'Account sync is unavailable. Please try again later.':error.message);
  return data;
}

export function useCompanion({active,view,flush,syncGoals}){
  const [state,setState]=useState(null);
  const [error,setError]=useState('');
  const [reply,setReply]=useState(null);
  const [draft,setDraft]=useState('');
  const [work,setWork]=useState('');
  const activeOperation=useRef(false);
  const sequence=useRef(0);
  const latestSync=useRef(syncGoals);
  latestSync.current=syncGoals;

  async function fetchState(){
    const number=++sequence.current;
    const data=await rpc('state');
    if(number!==sequence.current)return;
    setState(data);
    latestSync.current(data.goals);
  }
  const latestFetch=useRef(fetchState);
  latestFetch.current=fetchState;
  useEffect(()=>{
    if(!active)return;
    let alive=true;
    async function sync(){
      if(!alive || document.hidden || activeOperation.current)return;
      try {await flush();if(alive && !activeOperation.current)await latestFetch.current()}
      catch(e){if(alive)setError(e.message)}
    }
    sync();
    if(view==='goals')return ()=>{alive=false;sequence.current++};
    const timer=view==='history'?setInterval(sync,30000):null;
    document.addEventListener('visibilitychange',sync);
    return ()=>{alive=false;sequence.current++;clearInterval(timer);document.removeEventListener('visibilitychange',sync)};
  },[active,view,flush]);

  async function perform(op,fn){
    if(activeOperation.current)return false;
    activeOperation.current=true;
    sequence.current++;
    setWork(op);setError('');
    try{
      await flush();
      await fn();
      try {await fetchState()}
      catch {setError(op==='state'?'Could not refresh. Check your connection and try again.':'Saved. Refresh to see the latest changes.')}
      return true;
    }catch(e){setError(e.message);return false}
    finally{setWork('');activeOperation.current=false}
  }
  async function send(kind){
    const text=kind==='tell'?draft.trim():'';
    if(kind==='tell'&&!text)return false;
    setReply(null);
    return perform(kind,async()=>{
      const { data:{session} }=await supabase.auth.getSession();
      if(!session)throw new Error('Please sign in again.');
      const res=await fetch('/api/companion',{method:'POST',headers:{
        'Content-Type':'application/json',Authorization:'Bearer '+session.access_token
      },body:JSON.stringify({kind,text,date:todayKey()})});
      const value=await res.json().catch(()=>null);
      if(!res.ok||!value?.id||!value.reply)throw new Error(value?.error || 'Check History before trying again.');
      setReply(value);
      if(kind==='tell')setDraft('');
    });
  }
  function refresh(op='state',payload={},after){
    return perform(op,async()=>{
      if(op==='state')return;
      const result=await rpc(op,payload);
      if(op==='review'||op==='delete'){
        const update=e=>e?.id!==payload.id?e:op==='delete'?null:{...e,status:payload.approve?'approved':'dismissed'};
        setReply(update);
        setState(s=>s?{...s,events:s.events.map(update).filter(Boolean)}:s);
      }
      if(after)after(result);
    });
  }
  return {state,work,send,reply,draft,setDraft,refresh,error,clearError:()=>setError(''),clearReply:()=>setReply(null),
    review:(id,approve)=>refresh('review',{id,approve})};
}

export default function PendantPanel({view,onReveal,flush,state,work,review,refresh}){
  const [secret,setSecret]=useState('');
  const [message,setMessage]=useState('');
  const [visible,setVisible]=useState(false);
  const [testing,setTesting]=useState(false);
  const busy=!!work||testing;
  function confirmLink(issue) {
    if (state?.linked && !window.confirm('The current device link will stop working immediately. Continue?')) return;
    setMessage('');setVisible(false);
    refresh(issue?'issue':'revoke',{},result=>setSecret(result.key||''));
  }
  async function testSpeaker() {
    setTesting(true); setMessage('Sending test…');
    try {
      const {data}=await supabase.rpc('pendant_alert',{op:'test'});
      setMessage(data?.queued?'Test queued. Keep AI Pendant open and connected to CoreS3.':'Check your device link and try again.');
    } catch {setMessage('Could not send the test.')}
    finally {setTesting(false)}
  }

  if(view==='photos')return <PhotoGallery linked={state?.linked} flush={flush} onReveal={onReveal} refresh={refresh}/>;
  const pending=state?.events.filter(e=>e.status==='pending') || [];
  const previous=state?.events.filter(e=>e.status!=='pending') || [];
  function conversation(e){
    return <article key={e.id}>
      <div className="small muted">{e.source==='photo'?'Photo':e.source==='cores3'?'CoreS3':'Text'} · {e.goal_title || 'General'} · {new Date(e.created_at).toLocaleDateString()}</div>
      <h3>{e.transcript}</h3><p>{e.reply}</p>
      <Decision event={e} disabled={busy} review={review}/>
      <div className="row">
        {e.goal_id && state.goals.some(g=>g.id===e.goal_id) && <button className="linkbtn small" onClick={()=>onReveal(e.goal_id)}>View goal</button>}
        <span className="spacer"/>
        <button className="btn sm ghost" disabled={busy} onClick={()=>{
          if(window.confirm('Remove this conversation? Applied changes stay in the tree.'))refresh('delete',{id:e.id});
        }}>Remove</button>
      </div>
    </article>;
  }
  return <section className="pendant-panel">
    <div className="page-heading">
      <h1>{view==='history'?'History':'AI Pendant'}</h1>
      <button className="btn" disabled={busy} onClick={()=>refresh()}><Icon name="refresh" size={16}/> Refresh</button>
    </div>
    {!state && <span className="spin" aria-label="Loading"/>}
    {state && view==='history' && <>
      {pending.length>0 && <section className="card inbox">
        <h2>Review · {pending.length}</h2>
        {pending.map(conversation)}
      </section>}
      <section className="card inbox">
        <h2>Recent activity</h2>
        {!previous.length && <p className="muted">Your conversations and reviewed changes will appear here.</p>}
        {previous.map(conversation)}
      </section>
    </>}
    {state && view==='link' && <>
      <section className="card connection">
        <div className="row"><span className="icon-round"><Icon name="link"/></span>
          <h2>{state.linked?'Private link active':'Link your iPhone'}</h2>
        </div>
        <p className="muted">{state.linked?'Keep AI Pendant open and connect your CoreS3 over Bluetooth to hear suggestions.':'Create your private code here. In AI Pendant on your iPhone, open Settings to link your account.'}</p>
        {state.linked && <button className="btn primary" disabled={busy} onClick={testSpeaker}>Test pendant speaker</button>}
        <p className="small" role="status">{message}</p>
        <details open={!state.linked||!!secret}>
          <summary>{state.linked?'Manage access':'Private link'}</summary>
          <p className="small">Linked devices can access goals, notes, your plan and conversations, upload photos and apply changes. Transcripts and replies are saved to your account.</p>
          <div className="row">
            <button className="btn sm" disabled={busy} onClick={()=>confirmLink(true)}>{state.linked?'Replace link':'Create private link'}</button>
            {state.linked && <button className="btn sm danger" disabled={busy} onClick={()=>confirmLink(false)}>Revoke</button>}
          </div>
          {secret && <>
            <p className="small">Enter {window.location.origin} in Settings, paste the code and tap Link InsightGenius. Keep the code private.</p>
            <input type={visible?"text":"password"} readOnly autoComplete="off" aria-label="Private device link" value={secret} onFocus={e=>e.target.select()}/>
            <div className="row">
            <button className="btn" onClick={async()=>{
              try {await navigator.clipboard.writeText(secret);setSecret('');setMessage('Code copied. Paste it into AI Pendant on your iPhone.')}
              catch {setMessage('Select the private code and copy it manually.')}
            }}>Copy and hide</button>
            <button className="btn ghost" onClick={()=>setVisible(!visible)}>{visible?'Hide':'Show code'}</button>
            </div>
          </>}
        </details>
      </section>
      <section className="card connection">
        <h2>Current focus</h2>
        <p className="muted">Choose a goal to guide your next suggestion.</p>
        <select aria-label="Current focus" value={state.focus_id||''} disabled={busy}
          onChange={e=>refresh('focus',{id:e.target.value||null})}>
          <option value="">All open goals</option>
          {state.goals.map(g=><option key={g.id} value={g.id}>{g.parent_id?'↳ ':''}{g.title} · {g.progress}%</option>)}
        </select>
      </section>
    </>}
  </section>;
}

function PhotoGallery({linked,flush,onReveal,refresh}) {
  const [result,setResult] = useState(null);
  const [analyzing,setAnalyzing] = useState(null);
  const [errorPhoto,setErrorPhoto] = useState(null);
  const notice = useRef(null);
  useEffect(()=>{
    notice.current?.scrollIntoView({block:'nearest',behavior:'smooth'});
  },[analyzing,result,errorPhoto]);
  async function analyze(id) {
    if (busy) return;
    setBusy(true);
    setAnalyzing(id);
    setErrorPhoto(null);
    setError('');
    setResult(null);
    try {
      const start=performance.now();
      const [,{data:{session}}]=await Promise.all([flush(),supabase.auth.getSession()]);
      if (!session) throw new Error('Please sign in again.');
      const response = await fetch('/api/photos/analyze',{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
        body:JSON.stringify({id})
      });
      const data=await response.json().catch(()=>{throw new Error("The server did not respond normally. Your photo is still saved.");});
      if (!response.ok) throw new Error(data.error || 'Comparison unavailable.');
      setResult({...data,id,eventId:crypto.randomUUID(),elapsed:((performance.now()-start)/1000).toFixed(1)});
    } catch (e) { setErrorPhoto(id); setError(e.message || "Analysis failed. Check your connection."); }
    finally { setBusy(false); setAnalyzing(null); }
  }
  async function propose() {
    if (busy || !result?.step || result.sent) return;
    const goal=result.matches[0];
    setBusy(true);
    setError('');
    try {
      const {error}=await supabase.rpc('pendant_bridge',{op:'event',payload:{
        id:result.eventId,source:'photo',goal_id:goal.id,goal_title:goal.title,
        created_at:new Date().toISOString(),status:'pending',transcript:'Photo insight · '+result.observation,
        reply:[result.uncertainty,result.reason,result.success].filter(Boolean).join(' '),
        change:{kind:'step',value:result.step}
      }});
      if (error) throw error;
      setResult({...result,sent:true});
      await refresh();
    } catch { setError('Check the review list in History before retrying. Your goal may have changed.'); }
    finally { setBusy(false); }
  }
  const [hasOlder,setHasOlder]=useState(false);
  const [page,setPage] = useState(0);
  const [photos,setPhotos] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function load(n, remove) {
    if (busy || (remove && !window.confirm('Permanently delete this photo?'))) return;
    setBusy(true);
    setError('');
    try {
      setErrorPhoto(null);
      if (remove) {
        const result = await supabase.from('pendant_photos').delete().eq('id',remove);
        if (result.error) throw result.error;
        setPhotos(null);
      }
      const {data,error,count} = await supabase.from('pendant_photos').select('id,created_at,jpeg',{count:'exact'})
        .order('created_at',{ascending:false}).order('id').range(n*6,n*6+5);
      if (error) throw error;
      setResult(null);
      setPage(n);
      setPhotos(data);
      setHasOlder((n+1)*6<count);
    } catch { setError('Could not refresh photos. Check your connection and try again.'); }
    finally { setBusy(false); }
  }
  const opened=useRef(false);
  useEffect(()=>{
    if(!opened.current){opened.current=true;load(0)}
  },[]);
  return <section aria-label="Private photos" className="pendant-panel">
    <div className="page-heading">
      <h1>Photos</h1>
      <button className="btn" disabled={busy} onClick={()=>load(0)}><Icon name="refresh" size={16}/>Refresh</button>
    </div>
    <div className="photo-info"><Icon name="lock" size={18}/>
      <span>{photos?.length?'Analyze sends the selected photo and goal context to Claude. Each comparison uses one AI request.':'Your private gallery holds up to 100 photos.'}</span></div>
    {photos?.length>0 && <details>
      <summary>What gets shared?</summary>
      <p className="small">Your goal tree, notes, progress, resource names, prior summaries, focus and day plan accompany the photo. Approve any changes in History. A linked pendant can speak suggestions aloud when AI Pendant is open. Mute alerts in the app’s Settings.</p>
    </details>}
    {error && !errorPhoto && <p className="note err" role="alert">{error}</p>}
    {busy && !photos && <p role="status">Loading photos…</p>}
    {photos?.length===0 && <div className="card no-photos">
      <span className="icon-round"><Icon name="photos" size={25}/></span>
      <h2>No photos yet</h2>
      <p className="muted">Tap Look at this on your connected CoreS3, then refresh this page.</p>
      {!linked && <a className="link" href="#link">Link your iPhone</a>}
    </div>}
    <div className="gallery">
    {photos?.slice(0,6).map(p=><figure key={p.id} className={"card "+(result?.id===p.id?"has-insight":"")}>
      <img width="320" height="240" loading="lazy" src={'data:image/jpeg;base64,'+p.jpeg} alt="CoreS3 capture" />
      <figcaption className="row small"><time>{new Date(p.created_at).toLocaleString()}</time>
        <button className="btn sm teal" disabled={busy} onClick={()=>analyze(p.id)}>{analyzing===p.id?'Comparing goals…':'Analyze with Claude'}</button>
        <button className="btn sm ghost" disabled={busy} onClick={()=>load(photos.length===1?Math.max(0,page-1):page,p.id)}>Delete photo</button>
      </figcaption>
      {analyzing===p.id && <p ref={notice} className="note" role="status">Checking Claude access and comparing this photo with your goals…</p>}
      {errorPhoto===p.id && error && <p ref={notice} role="alert" className="note err">{error}</p>}
      {result?.id===p.id && <article ref={notice} aria-live="polite" style={{padding:'12px 0',overflowWrap:'anywhere'}}>
        <p className="small">{result.queued?'Voice alert queued for your pendant. Open AI Pendant within 30 minutes.':'Voice alert unavailable. Check your device link.'}</p>
        <div className="small muted">Compared {result.count} goals in {result.elapsed} seconds</div>
        <p><strong>What’s visible</strong> · {result.observation}</p>
        {result.uncertainty && <p className="small muted">{result.uncertainty}</p>}
        <h3>{result.matches.length?'Best match':'No clear match'}</h3>
        {result.matches.map((g,i)=><div key={g.id}>
          <button className="btn sm" onClick={()=>onReveal(g.id)}>{i+1}. {g.title} · {g.progress}%</button>
          <p>{g.evidence}</p>
        </div>)}
        <p>{result.reason}</p>
        {result.step && <>
          <h3>Next step for {result.matches[0].title}</h3>
          <p>{result.step}</p><p className="small"><strong>Done when</strong> · {result.success}</p>
          {result.sent ? <p>Saved. <a className="link" href="#history">Review the step in History</a></p> :
            <><button className="btn sm teal" disabled={busy} onClick={propose}>Save for review</button>
            <p className="small muted">Saves the insight as text in your pendant history. Applying it adds a step and moves focus to it.</p></>}
        </>}
        <button className="btn sm ghost" disabled={busy} onClick={()=>setResult(null)}>Close insight</button>
      </article>}
    </figure>)}
    </div>
    <div className="row pagination">
    {photos && page>0 && <button className="btn sm" disabled={busy} onClick={()=>load(page-1)}>Newer</button>}
    {photos && hasOlder && <button className="btn sm" disabled={busy} onClick={()=>load(page+1)}>Older</button>}
    </div>
  </section>;
}
