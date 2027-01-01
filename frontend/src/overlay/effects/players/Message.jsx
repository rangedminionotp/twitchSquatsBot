export function Message({props}) {
  return <div className="cloud-daydream studio-message" style={{color:props.color}} role="status">{props.message}</div>;
}
