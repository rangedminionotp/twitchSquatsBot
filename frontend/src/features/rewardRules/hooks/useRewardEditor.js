import {useState} from 'react';
import copy from '../../../resourceProvider/console/ViewerRewards.js';

// Pin both the amounts on screen and their version when typing begins.
// The console continues polling live counters independently.
export function useRewardEditor(current, revision, busy, error, save) {
  const [draft,setDraft] = useState(null);
  const rewards = draft?.rewards ?? current;
  const version = draft?.version ?? revision;
  const stale = version !== revision;
  return {
    rewards, busy, stale, error:stale ? copy.conflict : error, amounts:draft?.amounts ?? {},
    setAmounts(amounts) {
      setDraft(Object.keys(amounts).length ? {amounts, rewards, version} : null);
    },
    onSave: amounts => save({amounts, rules_revision:version}),
  };
}
