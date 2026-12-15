// One self-contained file: a sandboxed preload cannot require other local files.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('snapwrapDesktop', {
    app: { version: ipcRenderer.sendSync('app:version') as string },
    printers: { list: () => ipcRenderer.invoke('printers:list') },
    print: (job: unknown) => ipcRenderer.invoke('print:run', job),
    settings: {
        get: () => ipcRenderer.invoke('settings:get'),
        set: (patch: unknown) => ipcRenderer.invoke('settings:set', patch),
    },
});
