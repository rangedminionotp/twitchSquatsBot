export function NumberField({value,onValue,decimal=false,...props}) {
  return <input type="number" min={decimal?0.01:1} max={decimal?1000000:100000} step={decimal?'any':1}
    required value={value} onChange={e=>onValue(decimal || !e.target.value ? e.target.value : e.target.valueAsNumber)} {...props}/>;
}
