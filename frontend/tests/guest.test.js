import test from 'node:test';
import assert from 'node:assert/strict';
import {loginLink, viewerEntry, reviewStatus, playSquats, pawCoins, shortfall, earningBlock, matchesEarningSession} from '../src/viewer/entry.js';

test('Only a completed, channel-specific login offers review',()=>{
  const query=loginLink('room','play','arms',{kind:'redeem',item:{id:'gift',price:3}},2).split('?')[1];
  assert.equal(viewerEntry('?'+query+'&login=cancelled').review,null);
  const result = viewerEntry('?'+query+'&login=ok');
  assert.equal(result.move,'arms');
  assert.deepEqual(result.review,{kind:'redeem',id:'gift',price:3,round:2});
  assert.equal(viewerEntry('?login=ok&review=join').review,null);
});
test('Review blocks expired, disabled, repriced, unaffordable or removed options',()=>{
  const reward={id:'gift',price:3};
  const review={...reward,kind:'redeem',round:2};
  const game={round:2,coins:3,rewards:[reward]};
  assert.equal(reviewStatus(review,game),'');
  for(const patch of [{round:3},{paused:true},{coins:2},{rewards:[]},{rewards:[{...reward,price:4}]},
      {rewards:[{...reward,reason:'Limit reached'}]}]) assert.ok(reviewStatus(review,{...game,...patch}));
  assert.ok(reviewStatus({kind:'join',round:2},{...game,joined:true}));
});

test('Play amounts distinguish a single rep, help, zero and multiples',()=>{
  assert.equal(playSquats(1,true),'+1 Play squat');
  assert.equal(playSquats(-1,true),'−1 Play squat');
  assert.equal(playSquats(0,true),'0 Play squats');
  assert.equal(playSquats(-2,true),'−2 Play squats');
  assert.equal(pawCoins(1),'1 Paw Coin');
  assert.equal(pawCoins(0),'0 Paw Coins');
});

test('An earning shortcut cannot bypass a policy block',()=>{
  const reward={price:5,reason:'Need 1 more'};
  const game={coins:4,role:'viewer',earned:2,daily:10};
  const viewer={playCsrf:'session'};
  assert.equal(shortfall(reward,game),1);
  assert.equal(shortfall({...reward,reason:'Round limit reached'},game),0);
  assert.equal(shortfall(reward,{...game,paused:true}),0);
  assert.equal(earningBlock(game,viewer,true),'');
  assert.match(earningBlock(game,viewer,false),/Camera/);
  for(const patch of [{role:'host'},{paused:true},{daily:2}]) assert.ok(earningBlock({...game,...patch},viewer,true));
  for(const patch of [{playCsrf:null},{pending:true},{cameraUnavailable:'Denied'},{cap:true}])
    assert.ok(earningBlock(game,{...viewer,...patch},true));
});

test('Returning to a saved reward requires the original session, channel, and Play access',()=>{
  const state={play:true,role:'viewer',csrf:'session',community:{channel:'one'}};
  assert.equal(matchesEarningSession(state,'session','one'),true);
  for(const change of [{csrf:'new'},{role:'admin'},{play:false},{community:{channel:'two'}}])
    assert.equal(matchesEarningSession({...state,...change},'session','one'),false);
});
