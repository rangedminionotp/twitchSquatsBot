import profile from './profile.json' with {type:'json'}

// This economy belongs exclusively to the single-channel, single-viewer sandbox.
export const rules = { setSize:10, repSteps:[1,5,15], daily:30, limit:20, cost:25, target:5, inviteMs:120000, cooldownMs:15000 }
export const moves = {
  squats:{detector:'squats',landscape:'meadow', name:'Squats', rate:1, frame:'Full body', hint:'Keep your feet in view. Squat down, then stand tall.'},
  arms:{detector:'arms',landscape:'lake', pose:'arms', name:'Arm raises', rate:3, frame:'Upper body', hint:'Raise both hands above your head, then lower them below your shoulders.'},
  march:{detector:'march',landscape:'hill', pose:'march', name:'Seated marches', rate:3, frame:'Seated', hint:'Keep your knees in view. Lift one knee, lower it, then alternate sides.'},
}
export const shop = {
  add:{icon:'/art/add.svg',name:'Add a squat', price:5, change:1, hint:'Add 1 squat'},
  feed:{icon:'/art/feed.svg',name:'Feed the cat', price:3, change:-1, hint:'Forgive 1 squat'},
  keys:{icon:'/assets/keyboard-warrior-poster.png',clip:'/assets/keyboard-warrior.webm',name:'Keyboard Warrior', price:10, change:0, hint:'Play an animation'},
}
export const preview = {
  ...profile,
  cloud:typeof __DUO_CLOUD__==='string'?__DUO_CLOUD__:'http://127.0.0.1:18090',
  features:{wallet:true, revenge:true, support:true},
}
