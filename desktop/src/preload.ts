// One self-contained file: a sandboxed preload cannot require other local files.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('snapwrapDesktop', {
    app: { version: ipcRenderer.sendSync('app:version') as string },
    printers: { list: () => ipcRenderer.invoke('printers:list'), openPreferences: (opts?: unknown) => ipcRenderer.invoke('printers:preferences', opts),
        queue: (opts?: unknown) => ipcRenderer.invoke('printers:queue', opts) },
    print: (job: unknown) => ipcRenderer.invoke('print:run', job),
    offline: {
        prepareEvent: (slug: unknown, event: unknown) => ipcRenderer.invoke('offline:prepare', { slug, event }),
        status: (slug: unknown) => ipcRenderer.invoke('offline:status', slug),
        loadEvent: (slug: unknown) => ipcRenderer.invoke('offline:load', slug),
        savePages: (paths: unknown) => ipcRenderer.invoke('offline:savePages', paths),
    },
    photos: {
        backup: (slug: unknown, fileName: unknown, bytes: unknown) => ipcRenderer.invoke('photos:backup', { slug, fileName, bytes }),
    },
    admin: {
        unlock: (pin?: unknown) => ipcRenderer.invoke('admin:unlock', pin),
        isLocked: () => ipcRenderer.invoke('booth:locked'),
        configureBooth: (requirePin: unknown) => ipcRenderer.invoke('booth:configure', requirePin),
    },
    camera: {
        chooseFolder: (pin?: unknown) => ipcRenderer.invoke('camera:chooseFolder', pin),
        start: () => ipcRenderer.invoke('camera:start'),
        stop: () => ipcRenderer.invoke('camera:stop'),
        onPhoto: (cb: (photo: { name: string; bytes: Uint8Array }) => void) => {
            const handler = (_e: unknown, photo: { name: string; bytes: Uint8Array }) => cb(photo);
            ipcRenderer.on('camera:photo', handler);
            return () => { ipcRenderer.removeListener('camera:photo', handler); };
        },
    },
    stats: {
        record: (record: unknown) => ipcRenderer.invoke('stats:record', record),
        list: () => ipcRenderer.invoke('stats:list'),
    },
    signIn: {
        open: (url: unknown) => ipcRenderer.invoke('signin:open', url),
        take: () => ipcRenderer.invoke('signin:take'),
        onLink: (cb: () => void) => {
            const handler = () => cb();
            ipcRenderer.on('signin:link', handler);
            return () => { ipcRenderer.removeListener('signin:link', handler); };
        },
    },
    updates: {
        state: () => ipcRenderer.invoke('updates:state'),
        check: () => ipcRenderer.invoke('updates:check'),
        download: () => ipcRenderer.invoke('updates:download'),
        restart: () => ipcRenderer.invoke('updates:restart'),
        onState: (cb: (state: unknown) => void) => {
            const handler = (_e: unknown, state: unknown) => cb(state);
            ipcRenderer.on('updates:state', handler);
            return () => { ipcRenderer.removeListener('updates:state', handler); };
        },
    },
    settings: {
        get: () => ipcRenderer.invoke('settings:get'),
        set: (patch: unknown) => ipcRenderer.invoke('settings:set', patch),
    },
});
