import {Trophy, Gift, Star} from 'lucide-react';
import {mascot} from '../../../../static/cloud/mascot.js';
import {allSubClips, allGiftClips, previewClips} from '../../shared/overlay/daydream.js';
import {allSetClips, setClips} from '../../shared/overlay/setFX.js';
import copy from '../../resourceProvider/console/CloudConsole.js';

export const titles = {...previewClips,...setClips};

export const poster = id=>Object.hasOwn(setClips,id) ? '/assets/'+id+'-poster.png' : mascot.poster(id);

export const groups = [
  {id:'sub',label:copy.subscriptions,Icon:Star,field:'subAnimations',volume:'subVolume',clips:allSubClips},
  {id:'gift',label:copy.giftGroup,Icon:Gift,field:'giftAnimations',volume:'stretcherVolume',clips:allGiftClips},
  {id:'set',label:copy.setGroup,Icon:Trophy,field:'setAnimations',volume:'setVolume',clips:allSetClips},
];
