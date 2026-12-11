const path = require('path');
const fs = require('fs');
const express = require('express');
const { startApiServer, createApiApp, getLanAddresses } = require('./api-server.cjs');

const PORT = Number(process.env.PORT || 4570);
const app = createApiApp(PORT);

const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  const ips = getLanAddresses();
  console.log(`============================================================`);
  console.log(` FaktuFlow - Serwer Bazy Lokalnej SQLite oraz Sieci LAN`);
  console.log(` Lokalnie:   http://127.0.0.1:${PORT}`);
  ips.forEach((ip) => console.log(` Sieć LAN:   http://${ip}:${PORT}`));
  console.log(`============================================================`);
});
