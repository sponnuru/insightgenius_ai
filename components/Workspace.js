'use client';

import { useState, useEffect, useRef } from 'react';
import { todayKey } from './Panels';
import { candidates } from '../lib/guidance.mjs';

const paths = {
  today: 'M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  goals: 'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5m0 5 9-9m-5 5V4l4-2v4z',
  photos: 'M3 8a2 2 0 0 1 2-2h3l1.5-2h5L16 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  history: 'M3 12a9 9 0 1 1 2.5 6.2M3 6v6h6m3-5v5l3 2',
  link: 'M6 2l4 5h4l4-5M9 7h6a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-6a4 4 0 0 1 4-4zm3 4v6m-3-4v2m6-2v2',
  tell: 'M8 18l-5 3 1.5-6A8 8 0 0 1 12 3c5 0 9 3.6 9 8s-4 8-9 8a10 10 0 0 1-4-1zM8 11h.2m3.7 0h.2m3.7 0h.2',
  guide: 'M3 12a9 9 0 1 1 18 0 9 9 0 0 1-18 0zm5 4 2.5-5.5L16 8l-2.5 5.5z',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  arrowUp: 'M12 20V4m-7 7 7-7 7 7',
  refresh: 'M3 11A9 9 0 0 1 19 6l2 3m0-5v5h-5m5 4a9 9 0 0 1-16 5l-2-3m0 5v-5h5',
  check: 'm4 12 5 5L20 6',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zm7 4v3',
  x: 'M6 6l12 12m0-12L6 18',
  mark: 'M3 11v3m4-6v8m5-13v18m5-14v10m4-7v4',
};

export function Icon({ name, size=20 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name==='mark'?2.35:1.7} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
export function Brand(){
  return <span className="wordmark"><span className="logo"><Icon name="mark" size={23}/></span>InsightGenius</span>;
}

// A miniature landscape drawn entirely on the device. Scales without loading any images.
export function Landscape(){
  return <svg className="landscape" aria-hidden="true" viewBox="0 0 500 300" preserveAspectRatio="xMaxYMax slice" fill="none">
    <defs>
      <linearGradient id="fog"><stop stopColor="#0B302B"/><stop offset=".52" stopColor="#0B302B" stopOpacity="0"/></linearGradient>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#0b302b"/><stop offset="1" stopColor="#579981"/></linearGradient>
    </defs>
    <path fill="url(#sky)" d="M0 0h500v300H0z"/>
    {[59,84,109,134,159].map(r=><circle key={r} cx="352" cy="119" r={r} stroke="#ccfceb" strokeOpacity=".13"/>)}
    <circle cx="352" cy="119" r="37" fill="#E0F8CD"/>
    <path fill="#60B698" d="M0 215Q120 120 230 179L313 132Q359 110 419 168L500 100V300H0Z"/>
    <path fill="#3B937B" d="M0 190Q90 80 212 140T410 177L500 120V300H0Z"/>
    <path fill="#176658" d="M0 243Q86 143 201 165T383 204Q457 188 500 168V300H0Z"/>
    <path fill="#0E5046" d="M0 253Q120 229 230 214Q357 194 500 252V300H0Z"/>
    <path fill="#0A3D36" d="M0 263Q110 212 287 259T500 227V300H0Z"/>
    <path d="M176 300C163 232 397 229 334 205S232 172 320 149" stroke="#C3F7C6" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 7"/>
    <circle cx="320" cy="149" r="7" fill="#0B302B" stroke="#D1FFE4" strokeWidth="3"/>
    <path fill="url(#fog)" d="M0 0h500v300H0z"/>
  </svg>;
}

const pages = {today:'Today',goals:'Goals',photos:'Photos',history:'History',link:'Pendant'};
export function useDestination(){
  const [view, setView]=useState('today');
  useEffect(()=>{
    function read(){
      const url=new URL(location.href);
      const hash=url.hash.slice(1);
      const target=Object.hasOwn(pages,hash)?hash:url.searchParams.has('photos')?'photos':null;
      const requested=target || (url.hash ? null : readDestination());
      if(requested==='photos'||requested==='link'){
        try {sessionStorage.setItem('ig-destination',requested)} catch {}
      }
      setView(requested || 'today');
    }
    read();
    window.addEventListener('hashchange',read);
    return ()=>window.removeEventListener('hashchange',read);
  },[]);
  return view;
}

function readDestination(){
  try {
    const value=sessionStorage.getItem('ig-destination');
    if(value==='photos'||value==='link') return value;
  }catch{}
  return null;
}

export function Navigation({view, email, pending, status, theme, onTheme, onSignOut}){
  const [open,setOpen]=useState(false);
  const account=useRef(null);
  useEffect(()=>{
    try {sessionStorage.removeItem('ig-destination')} catch {}
    if (view==='photos' || view==='link') {
      const url=new URL(location.href);
      if(!url.hash || url.searchParams.has('photos')){
        url.searchParams.delete('photos');
        url.hash=view;
        window.history.replaceState(window.history.state,'',url);
      }
    }
    setOpen(false);
    window.scrollTo({top:0,behavior:'instant'});
  },[view]);
  useEffect(()=>{
    if(!open)return;
    const dismiss=(e)=>{if(!account.current?.contains(e.target))setOpen(false)};
    const escape=(e)=>{if(e.key==='Escape'){setOpen(false);account.current?.querySelector('button')?.focus()}};
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',escape)};
  },[open]);
  return <header className="masthead">
    <div className="bar-inner">
      <a href="#today" aria-label="InsightGenius home"><Brand/></a>
      <nav className="tabs" aria-label="Main">
        {Object.entries(pages).map(([id,title])=><a key={id} href={'#'+id} aria-current={id===view?'page':undefined}>
          <Icon name={id} size={18}/>{title}
          {id==='history' && pending>0 && <span className="count" aria-label={pending+' pending'}>{pending}</span>}
        </a>)}
      </nav>
      <div className="account" ref={account}>
        <button aria-expanded={open} aria-label="Account settings" className="user-button" onClick={()=>setOpen(!open)}>{email?.[0]?.toUpperCase() || 'Me'}</button>
        {open && <div className="user-menu">
          <b>{email}</b><p className="small muted">{status}</p>
          <button onClick={onTheme}>{theme==='dark'?'Use light mode':'Use dark mode'}</button>
          <button onClick={onSignOut}>Sign out</button>
        </div>}
      </div>
    </div>
  </header>;
}

// Limit suggestions to open steps within the current focus. Never infer a completed task.
export function nextStep(goals,plan,focusId){
  const scope=candidates({goals,plan,focus_id:focusId},{date:todayKey()});
  const item=scope.plan[0];
  return {
    goal:item?scope.open.find(g=>g.id===item.goalId):scope.leaves.find(g=>g.parent_id)||scope.leaves[0],
    item,
    focus:scope.focus
  };
}

export function Today({goals,plan,state,send,reply,work,review,onReveal,onPlan,draft,setDraft,clearReply,error,clearError}){
  const [editing,setEditing]=useState(false);
  const input=useRef(null);
  const {item,goal,focus}=nextStep(goals,plan,state?.focus_id);
  const pending=state?.events.filter(e=>e.status==='pending') || [];
  const parent=goals.find(g=>g.id===goal?.parent_id);
  const nextTitle=item?.title || goal?.title || (focus?'Choose a new focus':goals.length?'Your next step is open':'What would you like to do?');
  const subtitle=item ? [goal.title,item.minutes?item.minutes+' min':null].filter(Boolean).join(' · ') :
    parent?.title || (goal?'Open this goal to add a step or record progress.':focus?'Pick an open goal to continue.':'Try “I want to spend more time outdoors.”');
  const currentDay=new Intl.DateTimeFormat(undefined,{weekday:'long',month:'long',day:'numeric'}).format(new Date());
  const response=state?.events.find(e=>e.id===reply?.id) || reply;
  const actions=useRef(null);
  useEffect(()=>{
    if(editing) input.current?.focus({preventScroll:true});
    if(editing || response || error) actions.current?.scrollIntoView({block:'nearest'});
  },[editing,response?.id,error]);
  function startTell(){
    setEditing(true);
    clearReply();
    input.current?.focus();
  }
  async function ask(kind){
    if(await send(kind)){
      setEditing(false);
    }
  }
  const cards=[
    ['tell','Tell me','Share a thought',startTell],
    ['photos','Look at this','See your photos',()=>{location.hash='photos'}],
    ['guide','Guide me','Get a next step',()=>{setEditing(false);ask('guide')}],
  ];
  return <section className="today">
    <div className="page-heading">
      <h1>Today</h1>
      <span className="muted date">{currentDay}</span>
    </div>
    <div className="feature">
      <Landscape/>
      <div className="feature-copy">
        <div className="kicker">{item?'Today’s plan':goal?'Next up':'Your focus'}</div>
        <h2>{nextTitle}</h2>
        <p>{subtitle}</p>
        {goal?<button className="launch" onClick={()=>onReveal(goal.id)}>Open goal <Icon name="arrow" size={17}/></button>:
          focus?<a href="#link" className="launch">Change focus <Icon name="arrow" size={17}/></a>:
          <button className="launch" onClick={startTell}>Get started <Icon name="arrow" size={17}/></button>}
      </div>
    </div>
    <div className="trio">
      {cards.map(([id,name,hint,start])=><button key={id} onClick={start}
        className={'choice '+(id==='tell'&&editing?'active':'')} disabled={!!work}>
        <span className="icon-round">{work===id?<span className="spin"/>:<Icon name={id} size={23}/>}</span>
        <span><strong>{name}</strong><small>{hint}</small></span>
        <Icon name="arrow" size={17}/>
      </button>)}
    </div>
    <div ref={actions} className="responses">
      {error && <p className="note err" role="alert">{error} <button className="btn ghost sm" onClick={clearError}>Dismiss</button></p>}
      {editing && <form className="card composer" onSubmit={e=>{e.preventDefault();ask('tell')}}>
        <div className="row"><label htmlFor="thought">What’s on your mind?</label><span className="spacer"/>
          <button className="btn ghost" type="button" aria-label="Close editor" disabled={!!work} onClick={()=>setEditing(false)}><Icon name="x"/></button>
        </div>
        <textarea ref={input} value={draft} onChange={e=>setDraft(e.target.value)} id="thought" maxLength={500}
          placeholder="I have 15 minutes before dinner. What could I do?" disabled={!!work}/>
        <div className="row"><span className="small muted">Review any proposed changes before they’re applied.</span><span className="spacer"/>
          <button className="btn primary" type="submit" disabled={!draft.trim()||!!work}>Send <Icon name="arrowUp" size={17}/></button>
        </div>
      </form>}
      {work==='guide' && <p className="note teal" role="status">Finding a next step…</p>}
      {response && !editing && <article className="card answer" aria-live="polite">
        <div className="row"><strong>{response.goal_title || 'For you'}</strong><span className="spacer"/>
          <button className="btn ghost" onClick={clearReply} aria-label="Close reply"><Icon name="x"/></button>
        </div>
        <p>{response.status==='approved'&&response.change?.kind==='goal'?'Your goal is saved. Tap Guide me to find your first step.':
          response.status==='dismissed'?'No changes made.':response.reply}</p>
        <Decision event={response} review={review} disabled={!!work}/>
      </article>}
    </div>
    <p className="disclosure">Tell me and Guide me may share your message, relevant goals, notes and recent activity with Claude. Replies appear in History.</p>
    {pending.length>0 && <a className="waiting-line" href="#history"><Icon name="history" size={19}/>{pending.length} {pending.length===1?'change awaits':'changes await'} your review <Icon name="arrow" size={17}/></a>}
    {goals.length>0 && <button className="linkbtn plan-link" onClick={onPlan}>{plan?.date===todayKey()?'View today’s plan':'Plan my day'} <Icon name="arrow" size={16}/></button>}
  </section>;
}

export function Decision({event,review,disabled}){
  const c=event.change;
  if(!c)return null;
  if(event.status!=='pending')return <div className="small muted">{event.status==='approved'?'Applied':'Dismissed'}</div>;
  const label=c.kind==='progress'?'Progress '+c.before+'% → '+c.value+'%':'Add '+c.kind+' · '+c.value;
  return <div className="decision">
    <p><strong>{label}</strong></p>
    <div className="row">
      <button className="btn primary" disabled={disabled} onClick={()=>review(event.id,true)}>Apply</button>
      <button className="btn" disabled={disabled} onClick={()=>review(event.id,false)}>Dismiss</button>
    </div>
  </div>;
}
