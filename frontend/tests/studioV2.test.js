import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {publicationHistory, publicationPayload, startPublication} from '../src/studio/publication/publication.js';
import {previewReward} from '../src/studio/preview/previewReward.js';
import {catalog,limits,availableTriggers,fieldsFor,presets,sources,defaults,assets,posterPath} from '../src/shared/overlay/catalog.js';
import {addRule,classicLayers,customizeEvent,duplicate,layer,metricUses,migrate,move,portable,preset,tier,without} from '../src/studio/model/document.js';
import {validateDocument,importDesign,validateProps} from '../src/shared/overlay/validation.js';
import {createPlayer,match,simulation,signalInbox} from '../src/shared/overlay/playback.js';
import {designHistory,sameDesign,startDesign} from '../src/shared/overlay/overlayDesign.js';
import {alertMedia,clipDuration,subscriptionInbox} from '../src/shared/overlay/daydream.js';

test('Golden Kitten uses the crown video and poster only for tips',()=>{
  for(const kind of ['donation','gift',undefined]) {
    const base=kind==='donation'?'golden-kitten-donation':'golden-kitten';
    assert.equal(alertMedia('golden-kitten',{},false,false,kind).src,'/assets/'+base+'.webm');
    assert.equal(posterPath('golden-kitten',kind),'/assets/'+base+'-poster.png');
  }
});

test('the navigator and importer enforce shared slot, rule and tier boundaries',()=>{
  const slots=Array.from({length:limits.slots},(_,i)=>({id:'slot'+i,label:'Test',kind:'metric'}));
  const doc={...preset('blank').template,slots};
  validateDocument(doc);
  const choices=availableTriggers(doc).map(([key])=>key);
  assert.ok(choices.includes('gift'));
  assert.ok(!choices.includes('points'));
  assert.throws(()=>validateDocument(addRule(doc,'points')));
  let full=preset('blank').template;
  for(let i=0;i<limits.rules;i++) full=addRule(full,'points');
  validateDocument(full);
  assert.deepEqual(availableTriggers(full),[]);
  assert.throws(()=>validateDocument(addRule(full,'bits')));
  const gift=addRule(doc,'gift');
  gift.rules[0].tiers=[tier(limits.tierMaximum,['choco-rush'],0)];
  validateDocument(gift);
  gift.rules[0].tiers[0].min++;
  assert.throws(()=>validateDocument(gift));
});

test('preview quantities and tip sources follow the registry without modifying saved settings',()=>{
  const registry=structuredClone(catalog);
  registry.triggers.raindrop={...registry.triggers.donation,tipProvider:'demo'};
  const doc=addRule(preset('blank').template,'raindrop',undefined,registry);
  const signal=simulation(doc.rules[0],10.75,registry);
  assert.ok(match(doc.rules,signal,registry));
  assert.equal(match(doc.rules,signal),null);
  const snapshot={rules:{trigger_mode:'both',sub_reps:5,bonuses:[{kind:'demo',enabled:true,unit:'10',reps:5}]},
    donations:{demo:{currency:'EUR',unit:'1',squats:2,per_tip_limit:24,daily_limit:23,enabled:false}}};
  const saved=structuredClone(snapshot);
  assert.deepEqual(previewReward(signal,snapshot,registry),{currency:'EUR',added:23});
  assert.deepEqual(previewReward({type:'sub',quantity:1},snapshot),{added:5});
  assert.deepEqual(previewReward({type:'set',quantity:1},snapshot),{added:0});
  assert.deepEqual(snapshot,saved);
  snapshot.rules.trigger_mode='points';
  assert.deepEqual(previewReward(signal,snapshot,registry),{currency:'EUR',added:0});
});

test('Streamlabs uses paid amounts for tiers and actual capped squats in the caption',()=>{
  const doc=addRule(preset('sunset').template,'donation');
  const inbox=signalInbox();
  const play=createPlayer();
  const cases=[[1,'keyboard-warrior'],[4.99,'keyboard-warrior'],[5,'fry-day'],[10.75,'lift-off'],
    [25,'spinach-overdrive'],[49.99,'spinach-overdrive'],[50,'golden-kitten']];
  for (const [quantity,clip] of cases) {
    const snapshot={signals:[{id:'d'+quantity,kind:'donation',quantity,currency:'USD',added:2}]};
    const [effect]=inbox(snapshot,doc,play);
    assert.equal(effect.clip,clip);
    assert.equal(effect.added,2);
    assert.equal(effect.effect.props.volume,35);
    assert.deepEqual(inbox(snapshot,doc,play),[]);
  }
  assert.equal(match(doc.rules,{type:'bits',quantity:2.5}),null);
});

test('all official templates survive untrusted import and remain independent',()=>{
  for(const key of Object.keys(presets)) {
    const theme=preset(key);
    theme.bindings={test:'secret'};
    const json=JSON.stringify(portable(theme));
    assert.ok(!json.includes('secret'));
    assert.deepEqual(importDesign(json),{...theme,bindings:{}});
    assert.notEqual(preset(key).template.id,theme.template.id);
  }
  assert.equal(assets['keyboard-warrior'].title,'Keyboard Warrior');
  assert.equal(clipDuration('keyboard-warrior'),6000);
});
test('a registry-only clip can be bound, auditioned and deduplicated on independent points readers',()=>{
  const id='test-registered-clip';
  assets[id]={title:'Test registered clip',group:'library',ms:4400,player:'video',posterOnly:true};
  try {
    assert.equal(sources([]).animations[id],assets[id].title);
    assert.deepEqual(alertMedia(id,{subVolume:65}),{src:'/assets/'+id+'.webm',volume:0.65});
    const doc=addRule(preset('blank').template,'points');
    const rule=doc.rules[0];
    rule.tiers=[tier(1,[id,'keyboard-warrior'],0)];
    rule.tiers[0].action.props.mode='order';
    const saved=validateDocument(doc);
    const play=createPlayer(),preview=createPlayer(),inbox=signalInbox();
    const signal={kind:'points',slotId:rule.trigger.slotId,id:'first',quantity:1,added:0};
    const event={signals:[signal]};
    assert.equal(preview(saved,simulation(rule,1)).clip,id);
    assert.equal(inbox(event,saved,play)[0].clip,id);
    assert.deepEqual(inbox({},saved,play),[]);
    assert.deepEqual(inbox(event,saved,play),[]);
    assert.equal(signalInbox()(event,saved,createPlayer())[0].clip,id);
    signal.id='second';
    const [next]=inbox(event,saved,play);
    assert.equal(next.clip,'keyboard-warrior');
    assert.equal(next.effect.props.volume,0);
  } finally {delete assets[id];}
});
test('classic documents are idempotent including mute, exact exceptions and false switches',()=>{
  const original={palette:'mint',font:'mono',mascot:false,subAnimations:[],giftAnimations:['stretcher'],
    setAnimations:[],giftTiers:true,stretcherVolume:0,subVolume:0,rotate:false,leaders:false,animation:'off'};
  const theme=migrate(original);
  assert.deepEqual(migrate(theme),theme);
  assert.ok(!classicLayers(theme).find(l=>l.type==='cat').visible);
  assert.equal(theme.animation,'off');
  assert.deepEqual(theme.subAnimations,[]);
  assert.equal(customizeEvent(theme,'sub').rules[0].enabled,false);
  assert.equal(customizeEvent(theme,'gift').rules[0].enabled,false);
  const {rules}=customizeEvent({...theme,mascot:true},'gift');
  const hit=n=>match(rules,{type:'gift',quantity:n})?.tier.action.props;
  assert.deepEqual(hit(20).picks,['night-shift']);
  assert.deepEqual(hit(21).picks,['stretcher']);
  assert.equal(hit(20).volume,0);
  assert.throws(()=>migrate({template:{schemaVersion:34}}));
});
test('registered temporary trigger and slider generate choices, simulated event, valid props and defaults',()=>{
  const registry=structuredClone(catalog);
  const intensity={label:'Test intensity',kind:'range',default:4,min:0,max:8,step:2};
  registry.triggers.raindrop={title:'Raindrop',unit:'drops',initial:3,fields:{testIntensity:intensity}};
  registry.actions.clip.fields.testIntensity=intensity;
  const base=preset('blank').template;
  assert.ok(availableTriggers(base,registry).some(([id])=>id==='raindrop'));
  const doc=validateDocument(addRule(base,'raindrop',undefined,registry),registry);
  const r=doc.rules[0];
  assert.equal(r.trigger.props.testIntensity,4);
  assert.equal(fieldsFor(registry.triggers.raindrop,r.trigger.props)[0][1].kind,'range');
  assert.equal(availableTriggers(doc,registry).some(([id])=>id==='raindrop'),false);
  const signal=simulation(r,4,registry);
  assert.equal(createPlayer()(doc,signal).effect.props.testIntensity,4);
  r.tiers[0].action.props.testIntensity=0;
  assert.equal(validateDocument(doc,registry).rules[0].tiers[0].action.props.testIntensity,0);
  r.tiers[0].action.props.testIntensity=3;
  assert.throws(()=>validateDocument(doc,registry));
});
test('same labels use different slots. Reject dangling references and duplicate trigger keys',()=>{
  const a=addRule(preset('blank').template,'points','Coffee');
  const b=addRule(a,'points','Coffee');
  const doc=validateDocument(b);
  for(const r of doc.rules) assert.equal(match(doc.rules,simulation(r,1)).rule,r);
  assert.throws(()=>validateDocument({...doc,slots:[]}));
  doc.rules[1].trigger.slotId=doc.slots[0].id;
  assert.throws(()=>validateDocument(doc));
});
test('tier lower bounds, deletion, strict quantities and duplicate validation',()=>{
  const doc=preset('sunset').template,r=doc.rules.find(r=>r.trigger.type==='gift');
  r.tiers.push(tier(25,['choco-rush'],65));
  const hit=quantity=>match(doc.rules,{type:'gift',quantity})?.tier.min;
  assert.deepEqual([0,1.5,4,5,19,20,24,25,49,50,99,100,131].map(hit),
    [undefined,undefined,undefined,5,10,20,20,25,25,50,50,100,100]);
  r.tiers.push(tier(25));
  assert.throws(()=>validateDocument(doc));
  r.tiers.splice(-2);
  assert.equal(hit(26),20);
  r.enabled=false;
  assert.equal(hit(30),undefined);
});
test('opacity and volume survive import, undo/redo and missing fields get defaults',()=>{
  const theme=preset('sunset'),modified=structuredClone(theme);
  const p=modified.template.rules[0].tiers[0].action.props;
  delete p.opacity;
  assert.equal(validateDocument(modified.template).rules[0].tiers[0].action.props.opacity,100);
  p.opacity=0;p.volume=0;
  const edit=designHistory(startDesign(theme),{type:'edit',theme:modified});
  const back=designHistory(edit,{type:'undo'});
  assert.ok(sameDesign(back.theme,theme));
  const redo=designHistory(back,{type:'redo'});
  assert.deepEqual(importDesign(JSON.stringify(portable(redo.theme))),modified);
  for (const bad of [101,-1,true,null]) assert.throws(()=>validateProps(catalog.actions.clip,{...p,opacity:bad},sources([])));
});
test('temporary layer, stable references, independent duplicated props, removal and reorder',()=>{
  const injected={...catalog,layers:{...catalog.layers,temperature:{fields:{hot:{kind:'toggle',default:false}}}}};
  assert.equal(layer('temperature',{},injected).props.hot,false);
  const doc=preset('blank').template;
  doc.slots=[{id:'coffee',kind:'metric',label:'Coffee'}];
  doc.layers=[layer('count',{source:'coffee'}),layer('stats',{values:['coffee']}),layer('progress',{value:'coffee'})];
  const copy=duplicate(doc.layers,doc.layers[0].id);
  copy[1].props.source='owed';copy[1].visible=false;
  doc.layers=move(copy,copy[1].id,3);
  assert.equal(metricUses(doc,'coffee').length,3);
  assert.equal(doc.layers.at(-1).visible,false);
  doc.layers=without(doc.layers,copy[1].id);
  assert.equal(validateDocument(doc).layers.length,3);
});
test('shuffle bags and order are isolated by playback context and tier',()=>{
  const doc=preset('sunset').template;
  const local=createPlayer(()=>0),live=createPlayer(()=>0);
  const sample=simulation(doc.rules[0],1);
  const clips=Array.from({length:10},()=>local(doc,sample).clip);
  assert.ok(clips.every((x,i)=>!i||x!==clips[i-1]));
  assert.equal(new Set(clips.slice(0,4)).size,4);
  assert.equal(live(doc,sample).clip,clips[0]);
  const p=doc.rules[0].tiers[0].action.props;
  p.mode='order';
  assert.deepEqual(Array.from({length:5},()=>local(doc,sample).clip),[...p.picks,p.picks[0]]);
  p.mode='single';assert.throws(()=>validateDocument(doc));
  p.picks=['lift-off'];
  assert.equal(local(doc,sample).clip,'lift-off');
});
test('reconnect and heartbeat do not redeliver the same action',()=>{
  const doc=preset('sunset').template;
  const inbox=signalInbox(),play=createPlayer(),receive=subscriptionInbox();
  const state={signals:[{id:'b',kind:'bits',quantity:500}]};
  assert.equal(inbox(state,doc,play).length,1);
  inbox({},doc,play);
  assert.equal(inbox(state,doc,play).length,0);
  const gift=[{id:'g',kind:'gift',quantity:20,added:0}];
  const recv=()=>receive(gift,true,null,[],[],false,e=>play(doc,{...e,type:e.kind}));
  assert.equal(recv()[0].clip,'night-shift');
  assert.equal(recv().length,0);
});
test('invalid imports never introduce remote assets, executable markup or private bindings',()=>{
  const good=portable(preset('sunset'));
  for(const patch of [{schemaVersion:3},{name:'<script>'},{layers:[{}]},{bindings:{key:'private'}}])
    assert.throws(()=>importDesign(JSON.stringify({...good,template:{...good.template,...patch}})));
  const p=good.template.rules[0].tiers[0].action.props;
  p.picks=['https://example.org/video'];
  assert.throws(()=>importDesign(JSON.stringify(good)));
  assert.deepEqual(defaults(catalog.actions.message,{message:''}).message,'');
});

test('temporary trigger renders a real inspector slider and a simulator button without JSX edits', async()=>{
  const {createServer}=await import('vite');
  const {createElement}=await import('react');
  const {renderToStaticMarkup}=await import('react-dom/server');
  const {fileURLToPath}=await import('node:url');
  const server=await createServer({root:fileURLToPath(new URL('..',import.meta.url)),configFile:false,
    esbuild:{jsx:'automatic'},server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}});
  try {
    const load=name=>server.ssrLoadModule('/src/'+name);
    const {catalog,availableTriggers}=await load('shared/overlay/catalog.js');
    const {RuleEditor}=await load('studio/rules/RuleEditor.jsx');
    const {Simulator}=await load('studio/preview/Simulator.jsx');
    catalog.triggers.raindrop={title:'Raindrop',unit:'drops',initial:3,
      fields:{testIntensity:{label:'Test intensity',kind:'range',default:4,min:0,max:8,step:2}}};
    const theme=preset('blank');
    assert.ok(availableTriggers(theme.template).some(([id])=>id==='raindrop'));
    const doc=theme.template=addRule(theme.template,'raindrop',undefined,catalog);
    const rule=doc.rules[0];
    const inspector=renderToStaticMarkup(createElement(RuleEditor,{theme,rule,selected:rule.tiers[0]}));
    assert.match(inspector,/type="range"[^>]+aria-label="Test intensity"[^>]+value="4"/);
    const simulator=renderToStaticMarkup(createElement(Simulator,{doc,rule,quantity:3}));
    assert.match(simulator,/Raindrop/);
    assert.match(simulator,/Run test/);
  } finally {await server.close();}
});

test('publication keeps the draft revision across refresh, undo and redo', () => {
  const base = migrate({}, 'both', {coffee:'private'});
  const start = startPublication(base, {revision:1});
  const newer = {type:'refresh', theme:base, revision:2};
  assert.equal(publicationHistory(start, newer).revision, 2);
  const edited = publicationHistory(start, {type:'edit', theme:{...base, cat:'radio'}});
  const refresh = publicationHistory(edited, newer);
  assert.equal(refresh, edited);
  const undo = publicationHistory(refresh, {type:'undo'});
  const redo = publicationHistory(undo, {type:'redo'});
  const payload = publicationPayload({...redo, trial:{kind:'sub'}, samples:{value:37}});
  assert.deepEqual(payload, {revision:1, theme:portable(edited.theme), bindings:base.bindings});
  assert.equal(payload.theme.bindings, undefined);
  assert.equal(publicationHistory(redo, {type:'saved', revision:3}).revision, 3);
  assert.throws(() => publicationPayload({...redo, theme:{...redo.theme, template:{}}}));
  const firstVisit = startPublication(base, {revision:4, theme_saved:false});
  assert.equal(publicationHistory(firstVisit, {type:'undo'}).theme, base);
});

test('only publication owns apply, and local auditions cannot dispatch live mutations', () => {
  const source = file => readFileSync(new URL('../src/'+file,import.meta.url), 'utf8');
  const editor = source('studio/editor/OverlayEditor.jsx');
  const preview = source('studio/preview/useStudioPreview.js');
  const publication = source('studio/publication/useStudioPublication.js');
  assert.doesNotMatch(editor, /\/api\/studio\/apply|createPlayer|designHistory/);
  assert.doesNotMatch(preview, /\b(fetch|request|mutate|AnimationSender)\b|\/api\//);
  assert.doesNotMatch(publication, /createPlayer|previewReward|simulation|setTrial/);
  assert.match(publication, /\/api\/studio\/apply/);
});
