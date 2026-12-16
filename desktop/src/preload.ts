// One self-contained file: a sandboxed preload cannot require other local files.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('snapwrapDesktop', {
    app: { version: ipcRenderer.sendSync('app:version') as string },
    printers: { list: () => ipcRenderer.invoke('printers:list') },
    print: (job: unknown) => ipcRenderer.invoke('print:run', job),
    offline: {
        prepareEvent: (slug: unknown, event: unknown) => ipcRenderer.invoke('offline:prepare', { slug, event }),
        status: (slug: unknown) => ipcRenderer.invoke('offline:status', slug),
        loadEvent: (slug: unknown) => ipcRenderer.invoke('offline:load', slug),
    },
    photos: {
        backup: (slug: unknown, fileName: unknown, bytes: unknown) => ipcRenderer.invoke('photos:backup', { slug, fileName, bytes }),
    },
    admin: {
        unlock: (pin?: unknown) => ipcRenderer.invoke('admin:unlock', pin),
        configureBooth: (requirePin: unknown) => ipcRenderer.invoke('booth:configure', requirePin),
    },
    settings: {
        get: () => ipcRenderer.invoke('settings:get'),
        set: (patch: unknown) => ipcRenderer.invoke('settings:set', patch),
    },
});
