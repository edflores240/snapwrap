// One self-contained file: a sandboxed preload cannot require other local files.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('snapwrapDesktop', {
    app: { version: ipcRenderer.sendSync('app:version') as string },
});
