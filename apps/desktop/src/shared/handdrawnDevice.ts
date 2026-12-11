// Named sandboxes use dev-<profile>- followed by the machine hash up to the 64-character limit.
const handdrawnPrefixes = ['dev-peach-pencil-', 'dev-peach-release-'];
const machineHash = /^[a-f0-9]{64}$/;

export function isHanddrawnDevice(id: string | null | undefined): boolean {
  return !!id && id.length === 64 && handdrawnPrefixes.some(prefix =>
    id.startsWith(prefix) && /^[a-f0-9]+$/.test(id.slice(prefix.length)));
}

/** Match the two installations on the same computer even if another device has the same name. */
export function isPairedEdition(self: string | null | undefined, peer: string | null | undefined): boolean {
  if (!self || !peer) return false;
  const [official, handdrawn] = isHanddrawnDevice(self) ? [peer, self] : [self, peer];
  return machineHash.test(official) && handdrawnPrefixes.some(prefix => handdrawn === (prefix + official).slice(0, 64));
}

/** Translate a sidebar device only when the edition is known for this computer. */
export function sidebarEditionLabelKey(self: string | null, device: string | null, paired: boolean) {
  if (device ? !isPairedEdition(self, device) : !paired && !isHanddrawnDevice(self)) return null;
  return isHanddrawnDevice(device ?? self) ? 'newChat.deviceSwitcher.handdrawn' : 'newChat.deviceSwitcher.officialLocal';
}
