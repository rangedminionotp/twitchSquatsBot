import {TextField} from './TextField.jsx';

export function TextInput({field,value,change}) {
  return <TextField {...field} value={value} onChange={change}/>;
}
