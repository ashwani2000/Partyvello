import { get } from 'node:http';
import app from './app.js';
import { connectDB } from './config/db.js';
import { ensureDefaultAdmin } from './utils/seedAdmin.js';
import { ensureDemoProducts } from './utils/seedDemoProducts.js';

const port = Number(process.env.PORT) || 5000;

const isPartyVelloRunning = () =>
  new Promise((resolve) => {
    const request = get(`http://127.0.0.1:${port}/api/health`, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
        if (body.length > 1024) request.destroy();
      });
      response.on('aborted', () => resolve(false));
      response.on('error', () => resolve(false));
      response.on('end', () => {
        try {
          const health = JSON.parse(body);
          resolve(
            response.statusCode === 200
              && health.status === 'ok'
              && health.message === 'Party Vello API is running',
          );
        } catch {
          resolve(false);
        }
      });
    });

    request.setTimeout(1000, () => request.destroy());
    request.on('error', () => resolve(false));
  });

const startServer = async () => {
  if (await isPartyVelloRunning()) {
    console.log(`Party Vello API is already running on http://localhost:${port}; skipping duplicate startup.`);
    return;
  }

  await connectDB();
  await ensureDefaultAdmin();
  await ensureDemoProducts();

  const server = app.listen(port);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  console.log(`Server running on http://localhost:${port}`);
};

startServer().catch(async (error) => {
  if (error.code === 'EADDRINUSE') {
    if (await isPartyVelloRunning()) {
      console.log(`Party Vello API is already running on http://localhost:${port}; skipping duplicate startup.`);
      return;
    }

    console.error(`Port ${port} is already in use. Stop the existing server or set PORT to a different port.`);
  } else {
    console.error('Server failed to start:', error);
  }
  process.exitCode = 1;
});
