import React, { useEffect } from 'react';
import type { LiveClassroomProps } from './types';

/**
 * Web fallback: live media runs in the native dev-client / standalone
 * build (LiveKit WebRTC). On web the simulated classroom preview shows;
 * chat/pictures/voice notes still work via room messages.
 */
export function LiveClassroom(p: LiveClassroomProps) {
  useEffect(() => { p.onStatus('preview', 'Live media needs the mobile app build'); }, []); // eslint-disable-line
  return <>{p.fallback}</>;
}
