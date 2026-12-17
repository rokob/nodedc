import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';
import type { Transform } from 'node:stream';

import { PreparedDictionary, loadNativeBinding } from '../../src/js/index.js';

// A compressor's native encoder state is megabytes of memory that V8 cannot
// see. If it is only freed when V8 eventually collects the JS wrapper, finished
// encoders pile up between collections (thousands, under load) and the process
// RSS balloons. These tests pin that the state is released as soon as the
// stream is done with it, with no garbage collection involved.

type Algorithm = 'zstd' | 'brotli';

const algorithms: readonly Algorithm[] = ['zstd', 'brotli'];

const payload = Buffer.from(
  Array.from({ length: 2000 }, (_, i) => `export const value${i} = compute(${i});\n`).join(''),
);

function makeDictionary(algorithm: Algorithm): PreparedDictionary {
  return new PreparedDictionary({ algorithm, bytes: payload.subarray(0, 4096) });
}

function liveStates(algorithm: Algorithm): number {
  return loadNativeBinding().getLiveCompressorStates()[algorithm];
}

function nextData(stream: Transform): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    stream.once('data', resolve);
    stream.once('error', reject);
  });
}

function makeNativeCompressor(algorithm: Algorithm) {
  const binding = loadNativeBinding();
  const bytes = payload.subarray(0, 4096);
  return algorithm === 'brotli'
    ? new binding.BrotliCompressor(new binding.BrotliPreparedDictionary(bytes))
    : new binding.ZstdCompressor(new binding.ZstdPreparedDictionary(bytes));
}

for (const algorithm of algorithms) {
  test(`${algorithm} compress stream releases native state when it finishes`, async () => {
    const dictionary = makeDictionary(algorithm);
    const before = liveStates(algorithm);

    const stream = dictionary.createTransportCompressStream({ quality: 5 });
    assert.equal(liveStates(algorithm), before + 1);

    stream.resume();
    stream.end(payload);
    await finished(stream);

    assert.equal(liveStates(algorithm), before);
  });

  test(`${algorithm} concurrent compress streams do not accumulate native state`, async () => {
    const dictionary = makeDictionary(algorithm);
    const before = liveStates(algorithm);

    await Promise.all(
      Array.from({ length: 20 }, async () => {
        const stream = dictionary.createTransportCompressStream({ quality: 5 });
        stream.resume();
        stream.end(payload);
        await finished(stream);
      }),
    );

    assert.equal(liveStates(algorithm), before);
  });

  test(`${algorithm} compress stream releases native state when destroyed mid-stream`, async () => {
    const dictionary = makeDictionary(algorithm);
    const before = liveStates(algorithm);

    const stream = dictionary.createCompressStream({ quality: 5 });
    // The first compressed chunk arriving means the native push has completed,
    // so this models a client that disconnects partway through a response.
    const firstChunk = nextData(stream);
    stream.write(payload);
    await firstChunk;
    assert.equal(liveStates(algorithm), before + 1);

    stream.destroy();
    await once(stream, 'close');

    assert.equal(liveStates(algorithm), before);
  });

  test(`${algorithm} native close defers release until in-flight work completes`, async () => {
    const before = liveStates(algorithm);
    const compressor = makeNativeCompressor(algorithm);

    // close() runs synchronously while the pushAsync job still owns the encoder
    // on a worker thread; freeing it now would be a use-after-free.
    const pending = compressor.pushAsync(payload);
    compressor.close();
    assert.equal(liveStates(algorithm), before + 1);

    const output = await pending;
    assert.ok(output.length > 0);
    assert.equal(liveStates(algorithm), before);
  });

  test(`${algorithm} native compressor rejects use after close`, async () => {
    const compressor = makeNativeCompressor(algorithm);
    compressor.close();
    compressor.close();

    assert.throws(() => compressor.push(payload), /closed/);
    assert.throws(() => compressor.pushAsync(payload), /closed/);
    assert.throws(() => compressor.end(), /closed/);
    assert.throws(() => compressor.endAsync(), /closed/);
  });

  test(`${algorithm} native endAsync releases state once the final flush lands`, async () => {
    const before = liveStates(algorithm);
    const compressor = makeNativeCompressor(algorithm);

    // Await each job before queueing the next, as the Transform does: queued
    // jobs may run on different worker threads in either order.
    await compressor.pushAsync(payload);
    const ended = compressor.endAsync();
    // The final flush still needs the encoder, so nothing may be freed yet.
    assert.equal(liveStates(algorithm), before + 1);

    assert.ok((await ended).length > 0);
    assert.equal(liveStates(algorithm), before);
  });

  test(`${algorithm} native end releases state synchronously`, () => {
    const before = liveStates(algorithm);
    const compressor = makeNativeCompressor(algorithm);

    compressor.push(payload);
    assert.ok(compressor.end().length > 0);
    assert.equal(liveStates(algorithm), before);
    // A second end() stays a no-op rather than touching the released encoder.
    assert.equal(compressor.end().length, 0);
  });
}
