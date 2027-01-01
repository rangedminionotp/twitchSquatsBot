import {useLayoutEffect, useRef} from 'react';
import {alertLayout, giftClips, selectedClips, previewClips} from '../../shared/overlay/daydream.js';
import {setClips, setPicks} from '../../shared/overlay/setFX.js';
import {useDaydream} from './useDaydream.js';
import {useLiftEvent} from '../cloud/useLiftEvent.js';

export function useOverlayEvents({state, theme, draft, editor, error}) {
  const {animation = 'both'} = state ?? {};
  const reactions = theme.animation ?? animation;
  const {fries, support, preview:signal} = error ? {} : state ?? {};
  const preview = signal && (signal.rule || Object.hasOwn(previewClips,signal.animation) || Object.hasOwn(setClips,signal.animation)) ? null : signal;
  const enabled = state && theme.mascot!==false;
  const subs = enabled ? selectedClips(theme,reactions) : [];
  const sets = enabled ? setPicks(theme) : [];
  const [queued,finish] = useDaydream(editor?.liveState ?? state,subs,signal,enabled ? giftClips(theme,subs) : [],sets,theme);
  const dream = state?.preview?.daydream ?? (draft && preview ? null : queued);
  // Keep the card stable through a queue, including when the next set starts.
  const counter = useRef(null);
  const dreaming = !!dream && dream.effect?.type!=='pulse';
  useLayoutEffect(()=>{
    if (!dreaming) return;
    const node = counter.current;
    node.style.height = getComputedStyle(node).height;
    node.dataset.alertLayout = alertLayout(node.clientHeight);
    return ()=>{
      node.style.height = '';
      delete node.dataset.alertLayout;
    };
  },[dreaming]);
  const latestIsFries = fries && (!support || fries.created >= support.created);
  const lifting=theme.template && !theme.template.classic
    ? theme.template.layers.some(l=>l.visible && l.type==='cat' && l.props.cat==='lift')
    : theme.mascot!==false && theme.cat==='lift';
  const lift = useLiftEvent(state,lifting && !error,Array.isArray(theme.setAnimations));
  const latestKind = latestIsFries ? 'fries' : 'surprise';
  const event = latestIsFries ? fries : support;
  const active = preview ?? lift;
  const kind = active?.animation ?? latestKind;
  const allow = (active && !active.viewerEvent) || reactions==='both' || reactions===kind;
  return {
    counter, dream, queued, finish, dreaming, event, latestIsFries,
    cat: {animation:allow ? kind : null, eventId:active ? 'preview-'+active.id : event?.id,
      paused:state?.challenge?.status==='paused'},
  };
}
