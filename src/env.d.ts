/// <reference types="vite/client" />
import type { PixelStudioAPI } from './core/types';
import type { Studio } from './core/studio';

declare global {
  interface Window {
    __PS__: PixelStudioAPI;
    __STUDIO__: Studio;
    __LAST_CHECK__?: unknown;
  }
}
