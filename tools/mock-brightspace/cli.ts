import { startMock } from './server.ts';

const mock = await startMock({ port: Number(process.env.PORT ?? 4599) });
console.log(`Mock Brightspace: http://127.0.0.1:${mock.port}/d2l/home`);
console.log(`End its session:  http://127.0.0.1:${mock.port}/mock/expire`);
