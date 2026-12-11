const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('faktuflowDesktop', {
  isDesktop: true,
  platform: process.platform,
  defaultApiUrl: 'http://127.0.0.1:4570',
  version: '1.0.0',
});
