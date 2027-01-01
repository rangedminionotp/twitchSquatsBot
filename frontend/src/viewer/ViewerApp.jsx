import {ViewerView} from './ViewerView.jsx';
import {useViewer} from './useViewer.js';

export default function ViewerApp() { return <ViewerView {...useViewer()}/>; }
