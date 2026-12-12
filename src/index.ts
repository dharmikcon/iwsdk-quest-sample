import './voice.js';

const status = document.getElementById('status')!;
const slowScene = window.setTimeout(() => {
  status.textContent = 'The VR scene is still loading. You can use voice chat now.';
}, 12000);

import('./scene.js')
  .then(({ startScene }) => startScene())
  .catch((error: unknown) => {
    console.error('Unable to initialize Quest Playground', error);
    status.textContent = 'The VR scene could not load. Voice chat is still available. Reload to retry VR.';
  })
  .finally(() => clearTimeout(slowScene));
