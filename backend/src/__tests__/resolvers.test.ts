import { jest, describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import http from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';

jest.unstable_mockModule('../lib/mongo.js', () => ({
  connectMongo: async () => {},
  UpdateModel: {
    create: async (doc: { userId: string; text: string; summary: string }) => ({
      _id: 'update-1',
      ...doc,
      createdAt: new Date('2025-01-01T00:00:00Z'),
    }),
  },
}));

const PROTO_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../proto/summarizer.proto');

// Stand-ins for the HTTP and gRPC summarizers, so each test shows which transport a resolver used
const httpServer = http.createServer((req, res) => {
  req.resume();
  res.setHeader('content-type', 'application/json');
  if (req.url === '/summarize') {
    res.end(JSON.stringify({ summary: 'summary over http' }));
  } else if (req.url === '/heavy-payload') {
    res.end(JSON.stringify({
      message: 'heavy', timestamp: 't', actual_size_bytes: 2048,
      users: [{}], transactions: [{}, {}], logs: [{}, {}, {}],
    }));
  } else {
    res.statusCode = 404;
    res.end('{}');
  }
});

const grpcServer = new grpc.Server();
const summarize: grpc.handleUnaryCall<unknown, unknown> = (_call, callback) => {
  callback(null, { summary: 'summary over grpc' });
};
const ping: grpc.handleUnaryCall<{ message: string }, unknown> = (call, callback) => {
  callback(null, { message: call.request.message, timestamp: 't' });
};
const heavyPayload: grpc.handleUnaryCall<unknown, unknown> = (_call, callback) => {
  callback(null, { message: 'heavy', timestamp: 't', actual_size_bytes: 4096, users: [{}], transactions: [{}], logs: [] });
};

type Resolvers = typeof import('../lib/resolvers.js')['root'];
let root: Resolvers;

beforeAll(async () => {
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const proto = grpc.loadPackageDefinition(protoLoader.loadSync(PROTO_PATH, { keepCase: true, defaults: true })) as any;
  grpcServer.addService(proto.summarizer.SummarizerService.service, { Summarize: summarize, Ping: ping, HeavyPayload: heavyPayload });
  const grpcPort = await new Promise<number>((resolve, reject) => {
    grpcServer.bindAsync('localhost:0', grpc.ServerCredentials.createInsecure(), (err, port) => (err ? reject(err) : resolve(port)));
  });

  process.env.SUMMARIZER_BASE_URL = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
  process.env.GRPC_PORT = String(grpcPort);
  ({ root } = await import('../lib/resolvers.js'));
});

afterAll(async () => {
  grpcServer.forceShutdown();
  await new Promise((resolve) => httpServer.close(resolve));
});

describe('createUpdate', () => {
  it('summarizes over gRPC when the input asks for grpc', async () => {
    const input = { userId: 'u1', text: 'Yesterday: fixed a bug', protocol: 'grpc' };
    const update = await root.createUpdate({ input });
    expect(update.summary).toBe('summary over grpc');
  });

  it('summarizes over HTTP when the input asks for http', async () => {
    const input = { userId: 'u1', text: 'Yesterday: fixed a bug', protocol: 'http' };
    const update = await root.createUpdate({ input });
    expect(update.summary).toBe('summary over http');
  });

  it('uses HTTP when the input names no protocol', async () => {
    const update = await root.createUpdate({ input: { userId: 'u1', text: 'Yesterday: fixed a bug' } });
    expect(update).toMatchObject({ id: 'update-1', userId: 'u1', summary: 'summary over http' });
  });
});

describe('testHeavyPayload', () => {
  it('reports the size and record count of an HTTP payload', async () => {
    const result = await root.testHeavyPayload({ size_kb: 1, protocol: 'http' });
    expect(result).toMatchObject({ success: true, total_size_bytes: 2048, chunk_count: 6 });
  });

  it('reports the size and record count of a gRPC payload', async () => {
    const result = await root.testHeavyPayload({ size_kb: 1, protocol: 'grpc' });
    expect(result).toMatchObject({ success: true, total_size_bytes: 4096, chunk_count: 2 });
  });
});
