import { createSystem, VisibilityState } from '@iwsdk/core';

/** Flat-page entry point; the authored spatial panel remains available in VR. */
export class LauncherSystem extends createSystem({}) {
  init(): void {
    const launcher = document.getElementById('launcher')!;
    const button = document.getElementById('enter-vr') as HTMLButtonElement;
    const status = document.getElementById('status')!;

    if (!window.isSecureContext) {
      status.textContent = 'WebXR needs HTTPS. Reopen the HTTPS network URL printed by the server.';
      return;
    }
    if (!navigator.xr) {
      status.textContent = '3D preview ready. Open this HTTPS URL in Quest Browser to enter VR.';
      return;
    }

    button.disabled = false;
    status.textContent = 'Scene ready. Select Enter VR and allow the browser’s immersive-session request.';
    const enter = () => this.world.launchXR();
    button.addEventListener('click', enter);
    this.cleanupFuncs.push(
      () => button.removeEventListener('click', enter),
      this.world.visibilityState.subscribe((state) => {
        launcher.hidden = state !== VisibilityState.NonImmersive;
      }),
    );
  }
}
