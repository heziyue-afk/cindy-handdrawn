// Named sandboxes use dev-<profile>- followed by the machine hash up to the 64-character limit.
const handdrawnPrefix = 'dev-peach-pencil-';
const machineHash = /^[a-f0-9]{64}$/;

export function isHanddrawnDevice(id: string | null | undefined): boolean {
  return !!id && id.length === 64 && id.startsWith(handdrawnPrefix)
    && /^[a-f0-9]+$/.test(id.slice(handdrawnPrefix.length));
}

/** Match the two installations on the same computer even if another device has the same name. */
export function isPairedEdition(self: string | null | undefined, peer: string | null | undefined): boolean {
  if (!self || !peer) return false;
  const [official, handdrawn] = isHanddrawnDevice(self) ? [peer, self] : [self, peer];
  return machineHash.test(official) && handdrawn === (handdrawnPrefix + official).slice(0, 64);
}
