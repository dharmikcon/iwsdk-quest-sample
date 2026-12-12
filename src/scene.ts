/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { World } from '@iwsdk/core';
import projectOptions from 'virtual:iwsdk-project';
import { PanelSystem } from './panel.js';
import { GuideSystem } from './guide.js';
import { LauncherSystem } from './launcher.js';
import { VoiceSystem } from './voice-system.js';

export async function startScene(): Promise<void> {
  const world = await World.create(
    document.getElementById('scene-container') as HTMLDivElement,
    projectOptions,
  );
  world.registerSystem(GuideSystem);
  world.registerSystem(PanelSystem);
  world.registerSystem(LauncherSystem);
  world.registerSystem(VoiceSystem);
}
