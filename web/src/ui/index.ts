import type { AvatarStageController } from '../shared/types';
import { StudioPanel } from './StudioPanel';
import './studio-panel.css';

export interface StudioUIHandle {
  destroy(): void;
}

export function mountStudioUI(
  container: HTMLElement,
  controller: AvatarStageController
): StudioUIHandle {
  return new StudioPanel(container, controller);
}
