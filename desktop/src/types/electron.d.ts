export interface BackendEvent {
  type: string;
  [key: string]: unknown;
}

export interface BackendRequestOptions {
  method?: 'GET' | 'POST';
  body?: Record<string, unknown>;
  signal?: AbortSignal;
  onProgress?: (event: BackendEvent) => void;
}

export interface VibeGuardBridge {
  pickFolder(): Promise<string | null>;
  openExternal(url: string): Promise<void>;
  backend: {
    request<T = unknown>(path: string, options?: BackendRequestOptions): Promise<T>;
  };
}

declare global {
  interface Window {
    vibeguard?: VibeGuardBridge;
  }
}
