import { Transform } from 'node:stream';

import { NotImplementedPhaseError } from './errors.js';
import { loadNativeBinding } from './native.js';
import { getTransportInfo } from './transport.js';

import type { CompressOptions, DecompressOptions } from './types.js';
import type {
  NativeBrotliCompressor,
  NativeBrotliDecompressor,
  NativeBrotliPreparedDictionary,
  NativeZstdCompressor,
  NativeZstdDecompressor,
  NativeZstdPreparedDictionary,
} from './native.js';

class NativeCompressorTransform extends Transform {
  #headerSent = false;

  constructor(
    private readonly nativeStream: NativeBrotliCompressor | NativeZstdCompressor,
    private readonly header?: Buffer,
  ) {
    super();
  }

  override _transform(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null, data?: Buffer) => void,
  ): void {
    // Push the transport header out before awaiting the native compressor so the
    // client can begin decoding immediately — keeping it behind the first
    // pushAsync() job stalls TTFB by a full worker-thread round-trip.
    this.#emitHeader();
    void this.#handleOutput(this.nativeStream.pushAsync(chunk), callback);
  }

  override _flush(callback: (error?: Error | null, data?: Buffer) => void): void {
    // Covers empty bodies, where _transform never ran: the header must still go
    // out, and it must precede the final frame in stream order.
    this.#emitHeader();
    void this.#handleOutput(this.nativeStream.endAsync(), callback);
  }

  override _destroy(error: Error | null, callback: (error?: Error | null) => void): void {
    // The native encoder holds megabytes V8 cannot see, so waiting for this
    // wrapper to be collected lets finished and aborted encoders pile up between
    // GCs. Free it now; if a push is still running on a worker thread, the
    // native side defers the free until that job completes.
    this.nativeStream.close();
    callback(error);
  }

  #emitHeader(): void {
    if (this.#headerSent || !this.header) {
      return;
    }
    this.#headerSent = true;
    this.push(this.header);
  }

  async #handleOutput(
    outputPromise: Promise<Buffer>,
    callback: (error?: Error | null, data?: Buffer) => void,
  ): Promise<void> {
    try {
      const output = await outputPromise;
      callback(null, output.length > 0 ? output : undefined);
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

class NativeDecompressorTransform extends Transform {
  #headerBuffer = Buffer.alloc(0);
  #validated = false;

  constructor(
    private readonly nativeStream: NativeBrotliDecompressor | NativeZstdDecompressor,
    private readonly header?: Buffer,
    private readonly contentEncoding?: 'dcb' | 'dcz',
  ) {
    super();
  }

  override _transform(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null, data?: Buffer) => void,
  ): void {
    try {
      let payload = chunk;

      if (this.header && !this.#validated) {
        this.#headerBuffer = Buffer.concat([this.#headerBuffer, chunk]);
        if (this.#headerBuffer.length < this.header.length) {
          callback(null);
          return;
        }

        const receivedHeader = this.#headerBuffer.subarray(0, this.header.length);
        if (!receivedHeader.equals(this.header)) {
          throw new Error(`Invalid ${this.contentEncoding} transport header.`);
        }

        this.#validated = true;
        payload = this.#headerBuffer.subarray(this.header.length);
        this.#headerBuffer = Buffer.alloc(0);
      }

      const output = this.nativeStream.push(payload);
      callback(null, output.length > 0 ? output : undefined);
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }

  override _flush(callback: (error?: Error | null) => void): void {
    try {
      if (this.header && !this.#validated) {
        callback(
          new Error(`Incomplete ${this.contentEncoding} payload: missing transport header bytes.`),
        );
        return;
      }

      this.nativeStream.end();
      callback(null);
    } catch (error) {
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

export function createCompressStream(
  nativeDictionary: NativeBrotliPreparedDictionary | NativeZstdPreparedDictionary,
  algorithm: 'brotli' | 'zstd',
  options: CompressOptions = {},
): Transform {
  return createNativeCompressStream(nativeDictionary, algorithm, options);
}

export function createTransportCompressStream(
  nativeDictionary: NativeBrotliPreparedDictionary | NativeZstdPreparedDictionary,
  hash: string,
  algorithm: 'brotli' | 'zstd',
  options: CompressOptions = {},
): Transform {
  return createNativeCompressStream(
    nativeDictionary,
    algorithm,
    options,
    getTransportInfo(algorithm, hash).headerBytes,
  );
}

function createNativeCompressStream(
  nativeDictionary: NativeBrotliPreparedDictionary | NativeZstdPreparedDictionary,
  algorithm: 'brotli' | 'zstd',
  options: CompressOptions,
  header?: Buffer,
): Transform {
  const binding = loadNativeBinding();
  if (algorithm === 'zstd') {
    return new NativeCompressorTransform(
      new binding.ZstdCompressor(nativeDictionary as NativeZstdPreparedDictionary, options),
      header,
    );
  }

  if (algorithm === 'brotli') {
    return new NativeCompressorTransform(
      new binding.BrotliCompressor(nativeDictionary as NativeBrotliPreparedDictionary, options),
      header,
    );
  }

  throw new NotImplementedPhaseError(
    `Streaming compression for ${algorithm} is not implemented yet.`,
  );
}

export function createDecompressStream(
  nativeDictionary: NativeBrotliPreparedDictionary | NativeZstdPreparedDictionary,
  hash: string,
  algorithm: 'brotli' | 'zstd',
  options: DecompressOptions = {},
): Transform {
  const binding = loadNativeBinding();
  const transport =
    options.transport === 'transport' ? getTransportInfo(algorithm, hash) : undefined;
  const nativeStream =
    algorithm === 'brotli'
      ? new binding.BrotliDecompressor(nativeDictionary as NativeBrotliPreparedDictionary)
      : new binding.ZstdDecompressor(nativeDictionary as NativeZstdPreparedDictionary);
  return new NativeDecompressorTransform(
    nativeStream,
    transport?.headerBytes,
    transport?.contentEncoding,
  );
}
