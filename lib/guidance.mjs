// Restrict advice to live branches. A completed focus can climb to its open parent.
export function candidates(state,input){
  const byId=new Map(state.goals.map(g=>[g.id,g]));
  const children=new Map();
  for(const g of state.goals){
    if(g.progress>=100)continue;
    if(!children.has(g.parent_id))children.set(g.parent_id,[]);
    children.get(g.parent_id).push(g);
  }
  let focus=byId.get(state.focus_id);
  const path=new Set();
  while(focus?.progress>=100){
    if(path.has(focus.id))return {open:[],leaves:[],plan:[]};
    path.add(focus.id); focus=byId.get(focus.parent_id);
  }
  const queue=focus?[focus]:[...(children.get(null)||[])], seen=new Set(), open=[], leaves=[];
  for(const g of queue){
    if(seen.has(g.id))continue;
    seen.add(g.id); open.push(g);
    const kids=children.get(g.id);
    if(kids)queue.push(...kids); else leaves.push(g);
  }
  const today=state.plan?.date===input.date && Array.isArray(state.plan.items)?
    state.plan.items.filter(t=>t && seen.has(t.goalId) && typeof t.title==='string' && t.title.trim()):[];
  const plan=today.filter(t=>!t.done);
  const done=new Set(today.filter(t=>t.done).map(t=>t.goalId));
  return {open,leaves:leaves.filter(g=>!done.has(g.id)),plan,focus};
}
