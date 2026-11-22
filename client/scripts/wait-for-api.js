const apiHealthUrl = 'http://127.0.0.1:5000/api/health';
const startupTimeoutMs = 60000;
const retryIntervalMs = 250;
const deadline = Date.now() + startupTimeoutMs;
let backendReady = false;

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

console.log(`Waiting for the backend at ${apiHealthUrl} before starting Vite...`);

while (Date.now() < deadline) {
  try {
    const response = await fetch(apiHealthUrl, { signal: AbortSignal.timeout(1000) });
    if (response.ok) {
      const health = await response.json();
      if (health.status === 'ok' && health.message === 'Party Vello API is running') {
        console.log('Backend is ready. Starting Vite.');
        backendReady = true;
        break;
      }
    }
  } catch {
    // The backend is expected to refuse connections until it finishes starting.
  }

  await delay(retryIntervalMs);
}

if (!backendReady) {
  console.error(`Backend did not become ready within ${startupTimeoutMs / 1000} seconds. Vite was not started.`);
  process.exitCode = 1;
}
