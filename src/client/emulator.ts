import { DevUI } from '@iwer/devui';
import { metaQuest3, XRDevice } from 'iwer';

/** Development only: a pretend headset with on-screen controls. The built app leaves this out. */
export function startEmulator(): XRDevice {
  const device = new XRDevice(metaQuest3, { stereoEnabled: false });
  // Desktop Chrome has WebXR but no headset, so replace it.
  device.installRuntime({ forceInstall: true });
  // The on-screen controls hold the hands in place, so tests that move them turn the controls off.
  if (new URLSearchParams(location.search).get('controls') !== 'off') device.installDevUI(DevUI);
  return device;
}
