import assert from 'node:assert/strict';
import {photoPrompt,readInsight} from '../lib/server/photoInsight.mjs';
const goals=Array.from({length:225},(_,i)=>({id:'g'+i,title:'Goal '+i,parent_id:i?'g0':null,progress:i?0:100,notes:'Test'}));
const state={goals,focus_id:'g1',events:[{reply:'private conversation'}],plan:{focus:'Walk'}};
const photo={jpeg:'test-image',created_at:'2026-12-25'};
const prompt=photoPrompt(photo,state,[{id:'g224',resources:[{name:'Guide',url:'private-url'}],result:{summary:'Done'}}]);
const [text,time,image]=prompt.messages[0].content;
assert.equal(JSON.parse(time.text).uploaded,photo.created_at);
assert.equal(image.cache_control,undefined);
assert.equal(time.cache_control,undefined);
const repeated=photoPrompt({...photo,created_at:'later',jpeg:'other'},state,[{id:'g224',resources:[{name:'Guide',url:'private-url'}],result:{summary:'Done'}}]);
assert.deepEqual(repeated.messages[0].content[0],text);
assert.equal(text.cache_control.type,'ephemeral');
assert.equal(photoPrompt(photo,{goals:goals.slice(0,1)},[]).messages[0].content[0].cache_control,undefined);
assert.equal(image.source.data,photo.jpeg);
const context=JSON.parse(text.text);
assert.equal(context.goals.length,225);
assert.equal(context.goals[224].parent,1);
assert.equal(context.goals[224].priorWork,'Done');
assert.equal(context.focus,2);
assert.doesNotMatch(text.text,/private-url|private conversation/);
assert.equal(photoPrompt(photo,{...state,plan:'z'.repeat(120001)},[]),null);
const match={goal:225,evidence:'Trail sign'};
const message=matches=>({stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify({
  observation:'A trail sign',uncertainty:'Distance unclear',reason:'Near the trail',matches,
  step:'Check the route map',success:'Route confirmed'})}]});
assert.equal(readInsight(message([match]),goals).matches[0].id,'g224');
assert.equal(readInsight(message([]),goals).step,'');
for(const bad of [[match,match],[{...match,goal:1}],[{...match,goal:226}],[{...match,goal:0}]])
  assert.throws(()=>readInsight(message(bad),goals));
assert.throws(()=>readInsight({...message([match]),stop_reason:'max_tokens'},goals));
console.log('PASS full tree, context boundaries, no match, invalid IDs, completed goals, duplicates and truncation');
