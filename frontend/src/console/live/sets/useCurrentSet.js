import {useEffect, useRef, useState} from 'react';

export function useCurrentSet({data, busy, cloud, change}) {
  const {current, active, stats} = data;
  const queue = (action, fields) => change('queue', {action, ...fields});
  const setGoal = data.setGoal ?? {default:10, min:1, max:500};
  const [nextTarget, setNextTarget] = useState(null);
  const readyTarget = nextTarget ?? setGoal.default;
  const [autoContinue, setAutoContinue] = useState(false);
  const [editingTarget, setEditingTarget] = useState(false);
  const targetButton = useRef(null);
  useEffect(() => setEditingTarget(false), [current?.id, current?.target]);
  const canEdit = cloud && (!current || (data.canEditSetTarget && current.mode));
  const waitingForCamera = cloud && active && !current.camera_connected;
  const remaining = stats?.daily_reps?.remaining;
  const autoStart = remaining != null && (current ? Boolean(current.auto_target) : autoContinue);
  async function toggleAutoStart(event) {
    const enabled = event.target.checked;
    if (!current || await queue('auto', {autoContinue:enabled})) setAutoContinue(enabled);
  }
  let setsLeft = null;
  if (remaining != null) {
    if (current?.target) {
      const rest = Math.max(0, remaining - (current.target - current.done));
      setsLeft = remaining > 0 ? 1 + Math.ceil(rest / (current.auto_target || current.target)) : 0;
    } else if (!current && readyTarget) {
      setsLeft = Math.ceil(remaining / readyTarget);
    }
  }
  const scoreTarget = autoStart && remaining > 0 && readyTarget ? Math.min(remaining, readyTarget) : readyTarget;
  const score = current || (cloud ? {done:0, target:scoreTarget} : null);
  function closeEditor() {
    setEditingTarget(false);
    targetButton.current?.focus({preventScroll:true});
  }
  async function saveTarget(event) {
    event.preventDefault();
    if (busy) return;
    const target = event.currentTarget.elements.target.valueAsNumber;
    if (!current) setNextTarget(target);
    else if (!(await queue('target', {target}))) return;
    closeEditor();
  }
  return {
    score, setGoal, readyTarget, setsLeft, remaining, autoStart, toggleAutoStart,
    canEdit, editingTarget, setEditingTarget, targetButton, saveTarget, closeEditor,
    waitingForCamera, queue,
  };
}
