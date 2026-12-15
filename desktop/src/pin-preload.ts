// Preload for the small "exit PIN" window only. One self-contained file (sandboxed).
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('snapwrapPin', {
    submit: (pin: string): Promise<{ ok: boolean; message: string }> => ipcRenderer.invoke('pin:submit', pin),
    cancel: (): void => ipcRenderer.send('pin:cancel'),
});
