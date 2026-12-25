'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

export default function PendantPanel({ selected, onClose, onReveal, syncGoals, flush }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  async function rpc(op, payload = {}) {
    const { data, error } = await supabase.rpc('pendant_bridge', { op, payload });
    if (error) throw new Error(error.code === 'PGRST202' ? 'Install the pendant database migration (004) to connect your device.' : error.message);
    return data;
  }

  async function refresh(op = 'state', payload = {}, silent = false) {
    if (inFlight.current) return;
    inFlight.current = true;
    if (!silent) setBusy(true);
    try {
      if (!silent) await flush();
      if (op !== 'state') {
        const result = await rpc(op, payload);
        if (op === 'issue' || op === 'revoke') setSecret(result.key || '');
      }
      const fresh = await rpc('state');
      setState(fresh);
      syncGoals(fresh.goals);
      if (!silent) setError('');
    } catch (e) { setError(e.message); }
    finally { inFlight.current = false; setBusy(false); }
  }

  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    latest.current();
    const timer = setInterval(() => { if (!document.hidden) latest.current('state', {}, true); }, 12000);
    return () => clearInterval(timer);
  }, []);

  const focus = state?.goals.find((g) => g.id === state.focus_id);
  function confirmLink(issue) {
    if (state?.linked && !window.confirm('The current device link will stop working immediately. Continue?')) return;
    refresh(issue ? 'issue' : 'revoke');
  }

  return (
    <section aria-label="AI Pendant" className="card pendant-panel">
      <div className="row">
        <h2>AI Pendant</h2><span className="spacer" />
        <button className="btn sm" disabled={busy} onClick={() => refresh()}>Refresh</button>
        <button className="btn ghost sm" onClick={onClose}>Close</button>
      </div>
      {error && <p className="note err" role="alert">{error}</p>}
      {state && <>
        <p className="small muted">Voice focus</p>
        <h3>{focus?.title || 'All open goals'} {focus ? ' · ' + focus.progress + '%' : ''}</h3>
        <div className="row">
          {selected && selected.id !== focus?.id && <button className="btn teal sm" disabled={busy}
            onClick={() => refresh('focus', { id: selected.id })}>Focus on {selected.title}</button>}
          {focus && <button className="btn sm" onClick={() => onReveal(focus.id)}>Show in tree</button>}
          {focus && <button className="btn sm" disabled={busy} onClick={() => refresh('focus', { id: null })}>Clear focus</button>}
        </div>
        {!selected && <p className="muted small">Select a node in the tree to set your voice focus.</p>}
        <details open={!state.linked || !!secret}>
          <summary>{state.linked ? 'Device linked · Manage access' : 'Link your iPhone'}</summary>
          <p className="small">A linked iPhone can read goals, notes, today’s plan and pendant conversations. It can add goals and apply reviews. It can upload photos. Voice transcripts and replies are saved in this account.</p>
          <div className="row">
            <button className="btn sm" disabled={busy} onClick={() => confirmLink(true)}>{state.linked ? 'Replace link' : 'Create private link'}</button>
            {state.linked && <button className="btn sm" disabled={busy} onClick={() => confirmLink(false)}>Revoke</button>}
          </div>
          {secret && <>
            <p className="small">Open AI Pendant on your iPhone. In Setup enter {window.location.origin}, paste the private code and tap Link InsightGenius. Keep the code private. Creating a new code disconnects the previous device.</p>
            <input aria-label="Private device link" type="password" value={secret} readOnly onFocus={(e) => e.target.select()} />
            <button className="btn sm" onClick={async () => {
              try { await navigator.clipboard.writeText(secret); setSecret(''); }
              catch { setError('Select the private link field and copy it manually.'); }
            }}>Copy and hide</button>
          </>}
        </details>
        <PhotoGallery />
        <div className="pendant-inbox">
          {!state.events.length && <p className="muted">Tap the CoreS3 and say “What’s next?” to start.</p>}
          {state.events.map((e) => <article key={e.id}>
            <div className="small muted">{e.source === 'cores3' ? 'CoreS3' : 'Text'} · {e.goal_title || 'General'} · {e.status}</div>
            <strong>{e.transcript}</strong><p>{e.reply}</p>
            {e.status === 'pending' && e.change && <>
              <p><b>{e.change.kind === 'progress' ? 'Progress ' + e.change.before + '% → ' + e.change.value + '%' : 'Add ' + e.change.kind + ' · ' + e.change.value}</b></p>
              <button className="btn sm teal" disabled={busy} onClick={() => refresh('review', { id: e.id, approve: true })}>Apply</button>{' '}
              <button className="btn sm" disabled={busy} onClick={() => refresh('review', { id: e.id, approve: false })}>Dismiss</button>
            </>}
            {e.goal_id && <button className="btn sm ghost" onClick={() => onReveal(e.goal_id)}>View goal</button>}
            <button className="btn sm ghost" disabled={busy} onClick={() => {
              if (window.confirm('Remove this conversation? Applied changes stay in the tree.')) refresh('delete', { id: e.id });
            }}>Remove</button>
          </article>)}
        </div>
      </>}
    </section>
  );
}

function PhotoGallery() {
  const [page,setPage] = useState(0);
  const [photos,setPhotos] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function load(n, remove) {
    if (busy || (remove && !window.confirm('Permanently delete this photo?'))) return;
    setBusy(true);
    setError('');
    try {
      if (remove) {
        const result = await supabase.from('pendant_photos').delete().eq('id',remove);
        if (result.error) throw result.error;
        setPhotos(null);
      }
      const {data,error} = await supabase.from('pendant_photos').select('id,created_at,jpeg')
        .order('created_at',{ascending:false}).order('id').range(n*6,n*6+6);
      if (error) throw error;
      setPage(n);
      setPhotos(data);
    } catch { setError('Could not refresh photos. Check your connection and try again.'); }
    finally { setBusy(false); }
  }
  return <section aria-label="Private photos">
    <div className="row">
      <h3>Private photos</h3><span className="spacer" />
      <button className="btn sm" disabled={busy} onClick={()=>load(0)}>{busy?'Loading…':photos?'Refresh photos':'View photos'}</button>
      {photos && <button className="btn sm ghost" disabled={busy} onClick={()=>setPhotos(null)}>Hide</button>}
    </div>
    <p className="small muted">Tap Photo on your linked CoreS3 to save a picture here. Keep up to 100 photos.</p>
    {error && <p role="alert">{error}</p>}
    {photos?.length===0 && <p>No photos here yet.</p>}
    {photos?.slice(0,6).map(p=><figure key={p.id} style={{margin:'12px 0'}}>
      <img width="320" height="240" style={{maxWidth:'100%',height:'auto',borderRadius:12}} src={'data:image/jpeg;base64,'+p.jpeg} alt="CoreS3 capture" />
      <figcaption className="row small">{new Date(p.created_at).toLocaleString()}
        <button className="btn sm ghost" disabled={busy} onClick={()=>load(photos.length===1?Math.max(0,page-1):page,p.id)}>Delete photo</button>
      </figcaption>
    </figure>)}
    {photos && page>0 && <button className="btn sm" disabled={busy} onClick={()=>load(page-1)}>Newer</button>}
    {photos?.length>6 && <button className="btn sm" disabled={busy} onClick={()=>load(page+1)}>Older</button>}
  </section>;
}
