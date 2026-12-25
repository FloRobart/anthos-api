import os from 'node:os';
import path from 'node:path';



/* Read by AppConfig when a test file loads it: the server never starts without a stream signing key */
process.env.STREAM_SIGNING_KEY = 'test-only-stream-signing-key-of-at-least-32-characters';

/* Each test file gets its own storage of music files, in the temporary folder of the system */
process.env.STORAGE_PATH = path.join(os.tmpdir(), `anthos-api-tests-${process.pid}-${Math.random().toString(36).slice(2)}`);
