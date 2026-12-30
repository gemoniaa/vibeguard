const { contextBridge, ipcRenderer } = require('electron');

let sequence = 0;

function request(path, options = {}) {
  const requestId = `${Date.now()}-${++sequence}`;
  const signal = options.signal;
  if (signal && signal.aborted) return Promise.reject(new DOMException('The backend request was cancelled.', 'AbortError'));

  const onProgress = options.onProgress;
  const handleProgress = (_event, message) => {
    if (message.requestId === requestId && typeof onProgress === 'function') onProgress(message.event);
  };
  const cancel = () => ipcRenderer.send('backend:cancel', requestId);
  ipcRenderer.on('backend:progress', handleProgress);
  signal?.addEventListener('abort', cancel, { once: true });

  return ipcRenderer.invoke('backend:request', {
    id: requestId,
    path,
    method: options.method,
    body: options.body,
  }).catch((error) => {
    if (signal?.aborted) throw new DOMException('The backend request was cancelled.', 'AbortError');
    throw error;
  }).finally(() => {
    ipcRenderer.removeListener('backend:progress', handleProgress);
    signal?.removeEventListener('abort', cancel);
  });
}

contextBridge.exposeInMainWorld('vibeguard', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  backend: { request },
});
