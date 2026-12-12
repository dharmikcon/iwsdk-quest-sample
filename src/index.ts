/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { World } from '@iwsdk/core';
import projectOptions from 'virtual:iwsdk-project';
import { PanelSystem } from './panel.js';
import { RobotSystem } from './robot.js';
import { LauncherSystem } from './launcher.js';
import { VoiceSystem } from './voice.js';

World.create(
  document.getElementById('scene-container') as HTMLDivElement,
  projectOptions,
).then((world) => {
  world.registerSystem(RobotSystem);
  world.registerSystem(PanelSystem);
  world.registerSystem(LauncherSystem);
  world.registerSystem(VoiceSystem);
}).catch((error: unknown) => {
  console.error('Unable to initialize Quest Playground', error);
  const status = document.getElementById('status');
  if (status) {
    status.textContent = 'The scene could not load. Check the server is running, then reload this page.';
  }
});
