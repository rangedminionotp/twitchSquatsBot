import {ViewerView} from './viewer/ViewerView.jsx';
import {useViewer} from './viewer/useViewer.js';

export default function ViewerApp() { return <ViewerView {...useViewer()}/>; }
