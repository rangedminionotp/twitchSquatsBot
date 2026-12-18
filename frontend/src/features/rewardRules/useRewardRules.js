import {useEffect, useMemo, useState} from 'react';
import {readSettings} from '../../../../static/cloud/api.js';
import {accessFor, bindings, buildDraft, same, savePayload} from './data.js';
import {copy, showDonations} from './resources.js';

export function useTwitchRewards(snapshot, panel) {
  const [visible, setVisible] = useState(!panel.hidden);
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState({rewards:[], status:''});
  const access = accessFor(snapshot);
  useEffect(() => {
    const update = () => setVisible(!panel.hidden);
    const observer = new MutationObserver(update);
    observer.observe(panel, {attributes:true, attributeFilter:['hidden']});
    update();
    return () => observer.disconnect();
  }, [panel]);
  useEffect(() => {
    if (access !== 'granted') {
      setResult({rewards:[], status:access});
      return;
    }
    if (!visible) return;
    const controller = new AbortController();
    const {signal} = controller;
    setResult({rewards:[], status:'loading'});
    readSettings('/api/rewards', {signal}).then(({rewards}) => {
      if (!signal.aborted) setResult({rewards, status:rewards.length ? '' : 'empty'});
    }).catch(error => {
      if (!signal.aborted) setResult({rewards:[], status:error.status === 401 ? 'reconnect' : error.code || 'unavailable'});
    });
    return () => controller.abort();
  }, [visible,access,attempt]);
  return {...result, retry:() => retry(n => n+1)};
}

export function useRewardRules({snapshot, mutate, busy, error}) {
  const current = useMemo(() => buildDraft(snapshot, showDonations), [snapshot]);
  const [edit, setEdit] = useState(null);
  const [message, setMessage] = useState('');
  const [links, setLinks] = useState(false);
  const [focus, setFocus] = useState(null);
  const base = edit?.base ?? current;
  const draft = edit?.draft ?? base;
  const stale = base.rules_revision !== current.rules_revision;
  function change(rules, tips=draft.tips) {
    const next = {...draft, rules:{...draft.rules,...rules}, tips};
    setEdit(same(next.rules,base.rules) && same(tips,base.tips) ? null : {base,draft:next});
    setMessage('');
  }
  function openLink(kind) {
    setLinks(true);
    setFocus(kind);
  }
  function reset(text='') {
    setEdit(null);
    setMessage(text);
    setLinks(false);
  }
  async function save(event) {
    event.preventDefault();
    if (busy || stale || (!edit && event.nativeEvent.submitter?.id !== 'migrateRules')) return;
    const values = savePayload(base,draft);
    if (values.trigger_mode !== 'points' && values.bits_enabled && values.bits_bundle_enabled &&
        values.bits_bundle_reps && (values.bits_bundle_unit <= values.bits_unit || values.bits_bundle_unit % values.bits_unit)) {
      setMessage(copy.bundleError);
      return;
    }
    for (const [kind,key] of Object.entries(bindings)) {
      if (kind === 'reward' && values.trigger_mode === 'paid') continue;
      if (values[kind+'_enabled'] && !values[key]) {
        openLink(kind);
        setMessage(kind === 'reward' ? copy.missingPointsLabel : copy.missingFriesLabel);
        return;
      }
    }
    setMessage('');
    const result = await mutate('/api/rules', values);
    if (result) reset(copy.rulesSavedLabel);
  }
  return {base,draft,dirty:!!edit,stale,change,save,reset,links,setLinks,openLink,focus,setFocus,
    message:stale ? copy.conflict : message || error};
}
