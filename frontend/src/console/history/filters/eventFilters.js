export const eventGroups = [
  {label:'Event type', options:[
    ['sets','Your squat sets','sets'],
    ['subs','Subs & resubs','star'], ['gifts','Gift subs','gift'], ['bits','Bits','bits'],
    ['points','Channel Points','ticket'], ['tips','Tips','tip'], ['manual','Manual entries','manual'],
  ]},
  {label:'Result', options:[
    ['added','Added','added'], ['forgiven','Forgiven','forgiven'], ['skipped','No change','skipped'],
  ]},
];

export const eventOptions = eventGroups.flatMap(group=>group.options);
