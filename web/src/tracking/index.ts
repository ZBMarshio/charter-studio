import type { AvatarStageController } from '../shared/types';
import type { WebcamTracker, WebcamTrackerCallbacks } from '../shared/trackingTypes';
import { FaceTracker } from './FaceTracker.ts';

export type {
  ExternalTrackingModule,
  WebcamTracker,
  WebcamTrackerCallbacks,
  WebcamTrackerSettings,
  WebcamTrackerStatus,
  WebcamTrackerTelemetry,
} from '../shared/trackingTypes';

export function createWebcamTracker(
  controller: AvatarStageController,
  callbacks?: WebcamTrackerCallbacks,
): WebcamTracker {
  return new FaceTracker(controller, callbacks);
}
