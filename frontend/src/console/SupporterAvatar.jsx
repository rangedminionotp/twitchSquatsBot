import {ViewerAvatar} from '../ViewerAvatar.jsx';

export function SupporterAvatar({person:p}) {
  return <span className="wrapped-avatar">
    <ViewerAvatar avatar={p.avatar} viewerRef={p.viewer_ref ?? p.key} anonymous={p.anonymous}/>
    {p.twitch && <svg className="wrapped-twitch" viewBox="0 0 24 24" role="img" aria-label="Twitch">
      <path fill="white" d="M4 3h17v11l-5 5h-4l-4 4v-4H4z"/>
      <path fill="#762ee5" d="M7 5h12v8l-4 4h-4l-2 2v-2H7z"/>
      <path stroke="white" strokeWidth="2" d="M11 8v5m5-5v5"/>
    </svg>}
  </span>;
}
