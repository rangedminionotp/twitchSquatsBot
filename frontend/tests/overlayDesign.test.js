import test from 'node:test';
import {startDesign,designHistory,sameDesign} from '../src/shared/overlay/overlayDesign.js';
import assert from 'node:assert/strict';
import {changePalette, editorTheme, previewChoices, simulatedOverlay, canApplyTheme, freePalettes, proPalettes, palettes} from '../src/shared/overlay/overlayDesign.js';

test('sub picks survive polling, undo, redo and saved theme round trips',()=>{
  const base = editorTheme({peachyDaydream:false});
  assert.deepEqual(base.subAnimations,[]);
  assert.equal(editorTheme({peachyDaydream:true}).subAnimations.length,4);
  const next = {...base,peachyDaydream:true,subAnimations:['fry-day','extra-life']};
  const draft = designHistory(startDesign(base),{type:'edit',theme:next});
  assert.equal(designHistory(draft,{type:'refresh',theme:structuredClone(base)}),draft);
  assert.deepEqual(designHistory(draft,{type:'undo'}).theme,base);
  assert.deepEqual(designHistory(designHistory(draft,{type:'undo'}),{type:'redo'}).theme,next);
  assert.ok(sameDesign(next,editorTheme(structuredClone(next))));
  assert.ok(!sameDesign(next,{...next,subAnimations:['fry-day']}));
  assert.deepEqual(designHistory(draft,{type:'discard',theme:base}).theme,base);
});

test('a saved legacy theme keeps its density, visibility and reaction preference',()=>{
  const base=editorTheme({compact:true,mascot:false,leaders:false},'off');
  assert.equal(base.layout,'compact');
  assert.equal(base.animation,'off');
  assert.equal(base.mascot,false);
  assert.equal(base.leaders,false);
  const theme=changePalette({...base,textColor:'#ffffff',numberColor:'#ff0000',backgroundColor:'#123abc'},'sunset');
  assert.deepEqual(theme,{...base,palette:'sunset'});
});

test('local overlay previews use configured thresholds and never change data',()=>{
  const [sub,bits,feed,rep]=previewChoices({sub_reps:3,bits_unit:500,bits_reps:10,
    bonuses:[{kind:'bits',unit:500,reps:2,enabled:true}],fries_reward_id:'a',fries_reps:8});
  const state={owed:4,challenge:{done:9,target:10},completed_periods:{today:9,weekly:19,monthly:29},
    stream:{state:'live',completed:9},support:{id:'old'}};
  const initial=structuredClone(state);
  assert.equal(simulatedOverlay(state,null),state);
  assert.equal(simulatedOverlay(state,sub).owed,7);
  assert.equal(simulatedOverlay(state,bits).owed,16);
  const eaten=simulatedOverlay(state,feed);
  assert.equal(eaten.owed,0);
  assert.equal(eaten.fries.removed,4);
  assert.ok(!eaten.support);
  const done=simulatedOverlay(state,rep);
  assert.equal(done.owed,3);
  assert.equal(done.challenge.done,10);
  assert.equal(done.preview.animation,'complete');
  assert.equal(done.stream.completed,10);
  assert.deepEqual(done.completed_periods,{today:10,weekly:20,monthly:30});
  assert.deepEqual(state,initial);
});

test('no configured reward means only a reaction, and a missing snapshot stays missing',()=>{
  for (const choice of previewChoices({}).slice(0,3)) {
    assert.equal(simulatedOverlay(null,choice),null);
    assert.equal(simulatedOverlay({owed:12},choice).owed,12);
  }
});

test('every palette belongs to one plan and Pro includes all Free options',()=>{
  assert.deepEqual([...freePalettes,...proPalettes].sort(),Object.keys(palettes).sort());
  for (const palette of freePalettes) assert.ok(canApplyTheme({palette},false));
  for (const palette of proPalettes) assert.ok(!canApplyTheme({palette},false));
  for (const palette of Object.keys(palettes)) assert.ok(canApplyTheme({palette},true));
});

test('Pixel Sunset is a reversible first draft and never replaces a saved Dark theme',()=>{
  const base = editorTheme({},'off');
  const initial = startDesign(base,true);
  assert.equal(initial.theme.palette,'sunset');
  assert.equal(initial.theme.cat,'lift');
  assert.equal(initial.theme.animation,'off');
  assert.equal(base.palette,'classic');
  assert.deepEqual(designHistory(initial,{type:'undo'}).theme,base);
  assert.deepEqual(startDesign(base,false).theme,base);
  assert.deepEqual(designHistory(initial,{type:'discard',theme:base}),startDesign(base));
});

test('design history ignores polling, retains undo after save, clears redo after branching',()=>{
  const base = editorTheme();
  const next = {...base,today:false};
  const edited = designHistory(startDesign(base),{type:'edit',theme:next});
  assert.equal(designHistory(edited,{type:'edit',theme:{...next}}),edited);
  assert.equal(designHistory(edited,{type:'refresh',theme:{...base}}),edited);
  const saved = designHistory(edited,{type:'saved'});
  const undone = designHistory(saved,{type:'undo'});
  assert.ok(!sameDesign(undone.theme,saved.base));
  assert.deepEqual(designHistory(undone,{type:'redo'}),saved);
  const branch = designHistory(undone,{type:'edit',theme:{...base,leaders:false}});
  assert.deepEqual(branch.future,[]);
  assert.equal(designHistory(branch,{type:'refresh',theme:next}),branch);
  assert.deepEqual(designHistory(saved,{type:'refresh',theme:base}),startDesign(base));
});
