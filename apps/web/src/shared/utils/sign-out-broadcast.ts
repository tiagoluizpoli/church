interface SubscribeToSignOutInput {
  onSignedOut: () => void;
}

// The session cookie is shared by every tab: once one tab signs out (or
// deletes the account), the others must leave the person's pages too. Like
// the Active Church switch, without BroadcastChannel nothing is sent.
export const SIGN_OUT_BROADCAST_CHANNEL_NAME = 'signed-out';

let tabChannel: BroadcastChannel | undefined;

// One channel for the whole tab: a channel never receives its own posts, so
// the tab that signs out keeps going where it goes.
function getTabChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  tabChannel ??= new BroadcastChannel(SIGN_OUT_BROADCAST_CHANNEL_NAME);
  return tabChannel;
}

export function postSignedOut(): void {
  getTabChannel()?.postMessage(null);
}

export function subscribeToSignOut({
  onSignedOut,
}: SubscribeToSignOutInput): () => void {
  const channel = getTabChannel();
  if (!channel) return () => {};
  const listener = () => onSignedOut();
  channel.addEventListener('message', listener);
  return () => channel.removeEventListener('message', listener);
}
