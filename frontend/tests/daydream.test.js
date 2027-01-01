import test from 'node:test';
import assert from 'node:assert/strict';
import {alertLayout, alertMedia, drawSub, subscriptionInbox, updateAlertQueue, daydreamEnabled, subClips,
  previewClips, allGiftClips, clipDuration, tierClips} from '../src/shared/overlay/daydream.js';
import {editorTheme, startDesign, designHistory, simulatedOverlay, stretcherTrial} from '../src/shared/overlay/overlayDesign.js';

test('exact gift tiers replace one alert, preserve settlement and leave the fallback shuffle alone',()=>{
  const receive = subscriptionInbox(()=>0);
  const gifts = ['stretcher','lift-off'];
  const events = [4,5,10,20,50,100,15].map(quantity=>
    ({kind:'gift',id:String(quantity),quantity,viewer:'Anonymous',added:31}));
  const result = receive([...events,events[2]],true,null,[],gifts,true);
  assert.deepEqual(result.map(a=>a.clip),['stretcher','spinach-overdrive','night-shift','duplication-glitch','lift-off','stretcher']);
  assert.deepEqual(result.map(({clip,...item})=>item),events.slice(1));
  assert.deepEqual(receive(events,true,null,[],gifts,true),[]);
  assert.equal(updateAlertQueue(result,[],[],null,gifts,[],true),result);
  assert.deepEqual(updateAlertQueue(result,[],[],null,gifts,[],false).map(a=>a.quantity),[5,100,15]);
  assert.deepEqual(receive([{...events[2],id:'off'}],true,null,[],[],true),[]);
  assert.equal(receive([{...events[2],id:'standard'}],true,null,[],['lift-off'],false)[0].clip,'lift-off');
});

test('tier defaults respect saved preferences and tier sound follows the gift mixer',()=>{
  assert.equal(editorTheme({}).giftTiers,true);
  for (const saved of [{giftAnimations:[]},{giftAnimations:['lift-off']},{stretcherSound:'off'},{giftTiers:false}])
    assert.equal(editorTheme(saved).giftTiers,false);
  assert.deepEqual(tierClips.map(clipDuration),[9600,9600,10000]);
  const receive = subscriptionInbox();
  for (const [index,clip] of tierClips.entries()) {
    const preview = {animation:clip,id:clip,quantity:[10,20,50][index],added:7};
    assert.deepEqual(receive([],false,{...preview,quantity:5}),[]);
    const [item] = receive([],false,preview,[],[],false);
    assert.equal(item.clip,clip);
    assert.equal(item.quantity,preview.quantity);
    assert.equal(item.kind,'gift');
    assert.deepEqual(receive([],false,preview),[]);
    const theme = {stretcherVolume:33,stretcherSound:'off',subVolume:10};
    assert.deepEqual(alertMedia(clip,theme),{src:'/assets/'+clip+'.webm',volume:.33});
    assert.equal(alertMedia(clip,theme,true).volume,0);
    assert.equal(alertMedia(clip,theme,true,true,'gift').volume,.33);
    assert.equal(alertMedia(clip,{...theme,stretcherVolume:0}).volume,0);
  }
});

test('Test sub uses draft picks, retains the last successful send and skips failed draws',()=>{
  const picks = ['fry-day','lift-off'];
  const first = drawSub(picks,null,()=>0);
  assert.equal(first.last,'fry-day');
  const failed = drawSub(picks,first);
  assert.equal(failed.last,'lift-off');
  const retry = drawSub([...picks],first);
  assert.deepEqual(retry,failed);
  assert.equal(drawSub(picks,retry).last,'fry-day');
  assert.equal(drawSub(['extra-life','lift-off'],retry).last,'extra-life');
  assert.equal(drawSub(picks,{last:'fry-day'}).last,'lift-off');
  assert.equal(drawSub([],first).last,null);
  assert.equal(drawSub(['fry-day'],first).last,'fry-day');
});

test('gift selection is independent, preserves legacy off, and exhausts each of the 32 pools',()=>{
  assert.deepEqual(editorTheme({subAnimations:[]}).giftAnimations,[]);
  assert.deepEqual(editorTheme({}).giftAnimations,['stretcher']);
  const clips = allGiftClips;
  for (let mask=0; mask<32; mask++) {
    const picks = clips.filter((_,i)=>mask & (1<<i));
    const theme = editorTheme({subAnimations:[],giftAnimations:[...picks].reverse()});
    assert.deepEqual(theme.giftAnimations,picks);
    const receive = subscriptionInbox(()=>.25);
    let last;
    for (let round=0; round<3; round++) {
      const batch = Array.from({length:Math.max(1,picks.length)},(_,i)=>
        ({kind:'gift',quantity:5+i,added:3,id:round+'-'+i}));
      const result = receive(batch,true,null,[],picks);
      assert.deepEqual(result.map(x=>x.clip).sort(),[...picks].sort());
      for (const item of result) {
        if (picks.length>1) assert.notEqual(last,item.clip);
        last=item.clip;
      }
      assert.deepEqual(receive(batch,true,null,[],clips),[]);
    }
  }
});

test('identical artwork uses event volume, gift caption and separate queues',()=>{
  const picks = ['lift-off'];
  const theme = editorTheme({subVolume:19,stretcherVolume:78,giftAnimations:picks,stretcherSound:'off'});
  const receive = subscriptionInbox();
  const events = [{kind:'resub',added:3,id:'a'},{kind:'gift',quantity:6,added:12,id:'b'}];
  const preview = {animation:'lift-off',id:'c',quantity:5,added:10};
  const items = receive(events,true,preview,picks,picks);
  assert.deepEqual(items.map(e=>e.kind),['resub','gift','gift']);
  assert.deepEqual(items.map(e=>alertMedia(e.clip,theme,false,false,e.kind).volume),[.19,.78,.78]);
  assert.equal(alertMedia('lift-off',{...theme,stretcherVolume:0},false,false,'gift').volume,0);
  assert.deepEqual(updateAlertQueue(items,[],[],preview,picks),items.slice(1));
  assert.deepEqual(updateAlertQueue(items,[],picks,preview,[]),[items[0],items[2]]);
  assert.deepEqual(receive(events,true,preview,picks,picks),[]);
});

test('switching a Streamlabs trial replaces the clip but preserves real alerts and ignores duplicate snapshots',()=>{
  const receive = subscriptionInbox(()=>0);
  const picks = ['fry-day','extra-life'];
  const next = (queue,signal,events=[])=>updateAlertQueue(queue,receive(events,true,signal,picks),picks,signal);
  const one = {id:'a',animation:'lift-off',added:5};
  const two = {id:'b',animation:'stretcher',quantity:5,added:25};
  const first = next([],one);
  assert.equal(next(first,one),first);
  const second = next(first,two);
  assert.deepEqual(second.map(x=>x.clip),['stretcher']);
  const active = next(second,two,[{id:'sub',kind:'sub',added:5},{id:'gift',kind:'gift',quantity:5,added:25}]);
  const switched = next(active,{...one,id:'c'});
  assert.deepEqual(switched.map(x=>x.id),['sub','gift','preview:c']);
  assert.equal(switched[0],active[1]);
  const reaction = next(switched,{id:'d',animation:'fries'});
  assert.deepEqual(reaction.map(x=>x.id),['sub','gift']);
  assert.equal(reaction[0],switched[0]);
});

test('all 16 selections restrict both subscription types and exhaust every bag before repeating',()=>{
  const clips = Object.keys(subClips);
  for (let mask=0;mask<16;mask++) {
    const picks = clips.filter((_,i)=>mask & (1<<i));
    const receive = subscriptionInbox(()=>0.999);
    const theme = editorTheme({subAnimations:[...picks].reverse()},'off');
    assert.deepEqual(theme.subAnimations,picks);
    assert.equal(daydreamEnabled(theme,'off'),!!picks.length);
    let last;
    for (let round=0;round<10;round++) {
      const cycle = [];
      for (let i=0;i<Math.max(picks.length,1);i++) {
        const event={id:round+'-'+i,kind:(i+round)%2?'sub':'resub',added:5};
        const result = receive([event],true,null,theme.subAnimations);
        assert.deepEqual(receive([event],true,null,clips),[]);
        if (!picks.length) { assert.deepEqual(result,[]); continue; }
        assert.equal(result.length,1);
        const {clip} = result[0];
        if (picks.length>1) assert.notEqual(clip,last);
        last = clip;
        cycle.push(clip);
      }
      assert.deepEqual(cycle.sort(),[...picks].sort());
    }
  }
});

test('changing the pool drops stale choices while trials and large gifts keep their own clips',()=>{
  const receive = subscriptionInbox(()=>0);
  const sub = id=>({id,kind:'resub',added:5});
  const gift = {id:'gift',kind:'gift',quantity:5,added:25};
  const trial = {id:'local',animation:'peachy-daydream',added:5};
  assert.equal(receive([sub('1')],true,null,['lift-off'])[0].clip,'lift-off');
  assert.deepEqual(receive([sub('2'),gift],true,null,['lift-off','extra-life']).map(x=>x.clip),
    ['extra-life','stretcher']);
  assert.deepEqual(receive([sub('3'),{...gift,id:'gift2'}],true,trial,[]).map(x=>x.clip),['peachy-daydream']);
  assert.deepEqual(receive([sub('3'),{...gift,id:'gift2'}],true,null,['lift-off']),[]);
});

test('direct Streamlabs previews play once, independently of live alerts and the shuffle bag',()=>{
  const receive = subscriptionInbox(()=>0);
  const original = {kind:'sub',added:7,id:'original'};
  const clips = allGiftClips;
  assert.deepEqual(Object.keys(previewClips),[...Object.keys(subClips),'stretcher',...tierClips]);
  for (const animation of clips) {
    const gift = animation==='stretcher';
    const preview = {animation,id:animation,added:gift?28:7,quantity:gift?5:undefined};
    const [trial] = receive([original],false,preview);
    assert.equal(trial.clip,animation);
    assert.equal(trial.kind,gift?'gift':'sub');
    assert.equal(trial.viewer,'Preview');
    assert.equal(trial.added,preview.added);
    assert.deepEqual(receive(),[]);
    assert.deepEqual(receive([original],true,{...preview}),[]);
  }
  const repeat = {animation:'fry-day',id:'repeat',added:0};
  const queued = receive([{...original,id:'next'}],true,repeat);
  assert.deepEqual(queued.map(item=>item.clip),['fry-day','fry-day']);
  assert.equal(queued[1].added,0);
  for (const animation of ['surprise','fries','unknown','constructor','stretcher']) {
    assert.deepEqual(receive([],true,{...repeat,id:animation+'bad',animation}),[]);
  }
});

test('Streamlabs uses the available card height for both video and silent alerts',()=>{
  for (const height of [190,335,480]) assert.equal(alertLayout(height),'stacked');
  for (const height of [96,189]) assert.equal(alertLayout(height),'inline');
  for (const height of [76,95]) assert.equal(alertLayout(height),'compact');
});

test('each accepted alert uses its matching soundtrack only in the source or a manual trial',()=>{
  const theme = editorTheme({subVolume:34,stretcherVolume:79,stretcherSound:'arcade'});
  const muted = {src:null,volume:0};
  for (const clip of [...Object.keys(subClips),'stretcher']) {
    const gift = clip==='stretcher';
    const player = {src:'/assets/'+(gift?'stretcher-arcade':clip)+'.webm',volume:gift ? .79 : .34};
    assert.deepEqual(alertMedia(clip,theme),player);
    assert.deepEqual(alertMedia(clip,theme,true,true),player);
    assert.deepEqual(alertMedia(clip,theme,true,false),muted);
    assert.deepEqual(alertMedia(clip,{...theme,alertSounds:false}),muted);
    assert.deepEqual(alertMedia(clip,{...theme,[gift?'stretcherVolume':'subVolume']:0}),muted);
  }
  assert.deepEqual(alertMedia('stretcher'),{src:'/assets/stretcher-mochi.webm',volume:1});
  assert.equal(alertMedia('extra-life',{stretcherSound:'off'}).volume,.7);
  assert.deepEqual(alertMedia('stretcher',{stretcherSound:'off'}),muted);
  assert.deepEqual(alertMedia('stretcher',{stretcherSound:'unknown'}),muted);
  assert.deepEqual(alertMedia('../bad'),muted);
});

test('volume drag is one undo step and independent of the animation and sound switches',()=>{
  const initial = startDesign(editorTheme({}));
  const first = designHistory(initial,{type:'edit',theme:{...initial.theme,subVolume:30}});
  const end = designHistory(first,{type:'edit',theme:{...first.theme,subVolume:20},continuous:true});
  const undone = designHistory(end,{type:'undo'});
  assert.deepEqual(undone.theme,initial.theme);
  assert.deepEqual(designHistory(undone,{type:'redo'}).theme,end.theme);
  assert.equal(daydreamEnabled({...end.theme,alertSounds:false},'both'),true);
  assert.equal(alertMedia('stretcher',end.theme).volume,1);
});

test('daydream respects old muted themes, explicit choices and no companion',()=>{
  for (const preference of ['off','fries','both','surprise']) {
    const enabled = ['both','surprise'].includes(preference);
    assert.equal(daydreamEnabled({},preference),enabled);
    assert.equal(editorTheme({},preference).peachyDaydream,enabled);
    assert.equal(daydreamEnabled({peachyDaydream:!enabled},preference),!enabled);
    assert.equal(daydreamEnabled({mascot:false,peachyDaydream:true},preference),false);
  }
});

test('successive snapshots, duplicates and reconnects play each sub once in order',()=>{
  const receive = subscriptionInbox();
  const a={id:'1',kind:'sub',added:0}, b={id:'2',kind:'resub',added:7};
  const batch = receive([a,a,b,{...a,id:'3',kind:'gift'}]);
  assert.deepEqual(batch.map(({clip,...item})=>item),[a,b]);
  assert.notEqual(batch[0].clip,batch[1].clip);
  assert.deepEqual(receive(),[]);
  assert.deepEqual(receive([b,a]),[]);
  assert.deepEqual(receive([{...b,id:'4',added:-1}]),[]);
});

test('subs and resubs exhaust every clip before repeating, even across cycle boundaries',()=>{
  for (const random of [()=>0,()=>0.9999,Math.random]) {
    const receive = subscriptionInbox(random);
    const expected = ['extra-life','fry-day','lift-off','peachy-daydream'];
    let last;
    for (let i=0;i<50;i++) {
      const cycle = [];
      for (const kind of ['sub','resub','resub','sub']) {
        const id = i+'-'+cycle.length;
        const sub = {id,kind,added:7};
        const gift = {id:'gift-'+id,kind:'gift',quantity:5,added:28};
        const result = receive([sub,gift,sub,gift]);
        assert.equal(result.length,2);
        assert.equal(result[1].clip,'stretcher');
        assert.notEqual(result[0].clip,last);
        last = result[0].clip;
        cycle.push(last);
      }
      assert.deepEqual(cycle.sort(),expected);
    }
  }
});

test('threshold counts gifts, ignores small gifts and does not replay muted alerts',()=>{
  const receive = subscriptionInbox();
  const gift = {id:'one',kind:'gift',quantity:4,added:200};
  assert.deepEqual(receive([gift,{...gift,id:'two',quantity:1}]),[]);
  assert.equal(receive([{...gift,id:'three',quantity:8,added:0}])[0].clip,'stretcher');
  const muted = [{...gift,id:'four',quantity:5},{id:'five',kind:'sub',added:1}];
  assert.deepEqual(receive(muted,false),[]);
  assert.deepEqual(receive(muted),[]);
});

test('stretcher trial uses configured rates and bonus without changing the source',()=>{
  const rules = {gift_unit:1,gift_reps:5,bonuses:[{kind:'gift',unit:5,reps:3,enabled:true}]};
  const state = Object.freeze({owed:10});
  const trial = {...stretcherTrial(rules),id:'preview',clip:'stretcher',daydream:true};
  assert.deepEqual(simulatedOverlay(state,trial).preview.daydream,
    {id:'preview',kind:'gift',quantity:5,added:28,viewer:'Preview',clip:'stretcher'});
  assert.equal(stretcherTrial({...rules,gift_enabled:false}).delta,3);
  assert.equal(stretcherTrial({...rules,trigger_mode:'points'}).delta,0);
  assert.equal(state.owed,10);
});

test('daydream trial is local, reversible and works without a source',()=>{
  const state=Object.freeze({owed:14,subscriptions:[{id:'live'}]});
  const trial={id:'local',kind:'sub',delta:7,daydream:true,clip:'lift-off'};
  const snapshot=simulatedOverlay(state,trial);
  assert.deepEqual(snapshot.preview.daydream,{id:'local',kind:'sub',viewer:'Preview',added:7,clip:'lift-off'});
  assert.equal(snapshot.owed,21);
  assert.equal(simulatedOverlay(null,trial).preview.daydream.added,7);
  assert.equal(simulatedOverlay(state,null).owed,14);
  assert.equal(simulatedOverlay(state,{...trial,daydream:false}).preview.daydream,undefined);
});
