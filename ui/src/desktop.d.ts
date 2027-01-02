// Only the desktop app has this (desktop/preload.cjs). On the website it is missing.
interface Window {
  vibeguard?: {
    pickFolder(): Promise<string>;
    guardState(): Promise<string>;
    setGuard(folder: string): Promise<string>;
    onOpenFolder(fn: (folder: string) => void): unknown; // not a way to stop listening
  };
}
