import type { ReactNode } from 'react';
import type { MediaStatus } from '../domain/media';
import type { Activity } from '../types';

export interface LiveClassroomProps {
  url: string;
  token: string;
  activity: Activity;
  isHost: boolean;
  attendeeAvAllowed: boolean;
  micOn: boolean;
  camOn: boolean;
  onStatus: (status: MediaStatus, message?: string) => void;
  onPresence: (names: string[]) => void;
  /** Simulated classroom shown until live media connects / on failure. */
  fallback: ReactNode;
}
