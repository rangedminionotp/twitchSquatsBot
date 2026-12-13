import {exchange, localDescription} from './feed-peer.js';

export function publishCamera(token, output, signal = exchange, onRevoked = () => {}) {
  const peers = new Map();
  const answered = new Set();
  let timer, closed = false;

  async function poll() {
    try {
      const rows = await signal(token);
      if (closed) return;
      const activeIds = new Set(rows.map(row => row.id));
      for (const id of answered) if (!activeIds.has(id)) answered.delete(id);
      for (const [id, {peer, sender}] of peers) {
        if (['closed', 'failed', 'disconnected'].includes(peer.iceConnectionState) ||
            (!activeIds.has(id) && !['connected', 'completed'].includes(peer.iceConnectionState))) {
          peer.close();
          peers.delete(id);
        } else {
          const track = output();
          if (sender.track !== track) await sender.replaceTrack(track);
        }
      }
      for (const {id, offer, answer} of rows) {
        if (closed) return;
        if (!offer || answer || answered.has(id) || peers.has(id)) continue;
        const peer = new RTCPeerConnection({iceServers:[]});
        const sender = peer.addTrack(output());
        peers.set(id, {peer, sender});
        try {
          await peer.setRemoteDescription(offer);
          const description = await localDescription(peer, await peer.createAnswer());
          if (!closed) {
            await signal(token, {id, ...description});
            answered.add(id);
          }
        } catch {
          peer.close();
          peers.delete(id);
        }
      }
    } catch (error) { if (error.status === 403) onRevoked(); }
    finally { if (!closed) timer = setTimeout(poll, 600); }
  }
  void poll();
  return () => {
    closed = true;
    clearTimeout(timer);
    for (const {peer} of peers.values()) peer.close();
  };
}
