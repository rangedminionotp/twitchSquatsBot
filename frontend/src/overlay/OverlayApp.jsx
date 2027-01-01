import {BroadcastApp} from './broadcast/BroadcastApp.jsx';
import {CounterApp} from './CounterApp.jsx';

export default function OverlayApp({route}) {
  return route.view === 'overlay' ? <BroadcastApp route={route}/> : <CounterApp route={route}/>;
}
