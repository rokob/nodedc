# nodedc

Native shared-dictionary compression for Node.js web servers.

## Baseline

- Node `22.23.4+` (22.x), `24.22.1+` (24.x), or `26.12.1+`
- ESM only
- C++ addon using N-API

The native addon bundles Brotli `1.2.1`, which fixes
[CVE-2026-111497](https://github.com/google/brotli/releases/tag/v1.2.1).
Loading Brotli-compressed dictionary files with `fromFile()` or `fromFileSync()`
uses Node's built-in decoder, so the Node runtime must also include the fix.
The supported versions above include the
[Node security update](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases).

## What it does

- prepares Brotli and Zstandard shared dictionaries once and reuses them across many operations
- supports one-shot and streaming compression
- supports multiple dictionaries in memory at once
- supports RFC 9842 transport encodings (`dcb` and `dcz`)
- exposes offline dictionary training tools for Brotli and Zstandard

## Install

```bash
npm install @rokob/nodedc
```

### Bundlers

This package loads a native addon (`.node`) at runtime from its own `build/` or
`prebuilds/` directory. It locates that directory by resolving its installed
`package.json`, so it keeps working when a consumer bundles their app with
rollup, esbuild, webpack, etc. The package is ESM, but its exports also expose a
`require` condition so bundlers that resolve under CommonJS can locate it
(avoiding `ERR_PACKAGE_PATH_NOT_EXPORTED`).

If automatic resolution fails for an unusual layout (hoisted or symlinked
monorepos, custom bundler output paths, pnpm's nested `node_modules`), set the
`NODEDC_PACKAGE_ROOT` environment variable to the package root — the directory
that contains `build/` and/or `prebuilds/`:

```bash
NODEDC_PACKAGE_ROOT=/path/to/node_modules/@rokob/nodedc node ./dist/server.js
```

## Quick start

```js
import { readFile } from 'node:fs/promises';
import { PreparedDictionary } from '@rokob/nodedc';

const bytes = await readFile('./dicts/app.zdict');

const dictionary = new PreparedDictionary({
  algorithm: 'zstd',
  bytes,
});

const compressed = await dictionary.compress(Buffer.from('hello world'), {
  quality: 6,
});

const plain = await dictionary.decompress(compressed);
console.log(plain.toString());
```

## Training dictionaries

The package ships CLIs for offline dictionary generation.

Zstandard:

```bash
npx nodedc-train-zstd \
  --output ./dicts/app.zdict \
  --dict-size 8192 \
  ./samples
```

Brotli:

```bash
npx nodedc-train-brotli \
  --output ./dicts/app.dict \
  --engine dsh \
  --target-dict-len 12288 \
  ./samples
```

Each command writes:

- the dictionary file
- a metadata JSON file next to it by default

The metadata includes the SHA-256 dictionary hash. That hash is the important
identity to use in HTTP negotiation and transport framing.

### Raw vs trained dictionaries

There are two distinct dictionary shapes in practice:

- raw dictionaries: arbitrary bytes, usually a representative HTML, JSON, or text payload
- trained dictionaries: codec-specific training output

For browser Compression Dictionary Transport:

- use raw dictionaries for `dcb` and `dcz`
- do not use trained Zstandard `.zdict` files for browser `dcz`

Why:

- browsers store the dictionary resource as a normal downloaded file
- `Available-Dictionary` is keyed to the SHA-256 of those raw file bytes
- Zstandard training output includes its own binary dictionary header, so it is
  a different artifact than the raw file bytes the browser cached

For non-browser/server-controlled use:

- trained Zstandard dictionaries are valid and often useful
- trained Brotli dictionaries are also valid

Advanced note:

- a trained Zstandard dictionary can be converted into a raw browser dictionary
  if you strip the Zstandard dictionary header and use only the raw content
  bytes
- that conversion is not automated by `@rokob/nodedc` today
- if you do this yourself, the browser-facing dictionary hash must be computed
  from the stripped raw bytes, not from the original `.zdict` file

### Training from JavaScript

```js
import { readFile } from 'node:fs/promises';
import { trainBrotliDictionary, trainZstdDictionary } from '@rokob/nodedc';

const samples = [
  await readFile('./samples/a.html'),
  await readFile('./samples/b.html'),
  await readFile('./samples/c.html'),
];

const zstd = trainZstdDictionary(samples, {
  dictSize: 8192,
  compressionLevel: 6,
});

const brotli = trainBrotliDictionary(samples, {
  engine: 'dsh',
  targetDictLen: 12288,
});

console.log(zstd.sha256, zstd.dictionaryId);
console.log(brotli.sha256);
```

Useful training options:

- Zstandard: `dictSize`, `compressionLevel`, `dictId`, `k`, `d`, `steps`, `accel`
- Brotli: `engine`, `targetDictLen`, `blockLen`, `sliceLen`, `minSlicePop`, `chunkLen`, `overlapLen`

## Loading and storing dictionaries

Use `PreparedDictionary` for one dictionary, or `DictionaryStore` if you need
to keep several dictionaries resident and look them up by hash at request time.

```js
import { readFile } from 'node:fs/promises';
import { DictionaryStore, PreparedDictionary } from '@rokob/nodedc';

const store = new DictionaryStore();

for (const [algorithm, file] of [
  ['zstd', './dicts/app.zdict'],
  ['brotli', './dicts/app.dict'],
]) {
  const dictionary = new PreparedDictionary({
    algorithm,
    bytes: await readFile(file),
  });
  store.add(dictionary);
}

const zstdDictionary = store.get('<sha256 hex>', 'zstd');
```

For browser CDT, construct the dictionary from the exact raw bytes you intend to
serve as the dictionary resource:

```js
const browserDictionary = new PreparedDictionary({
  algorithm: 'zstd',
  bytes: await readFile('./dicts/browser-dictionary.txt'),
});
```

For non-browser Zstandard use, loading a trained `.zdict` file is fine:

```js
const trainedDictionary = new PreparedDictionary({
  algorithm: 'zstd',
  bytes: await readFile('./dicts/app.zdict'),
});
```

If your deployed dictionary file is stored compressed on disk, load and
decompress it in one step:

```js
import { PreparedDictionary } from '@rokob/nodedc';

const dictionary = await PreparedDictionary.fromFile('/app/dicts/app.zdict.br', {
  algorithm: 'zstd',
  compression: 'brotli',
});
```

There is also a synchronous form:

```js
const dictionary = PreparedDictionary.fromFileSync('/app/dicts/app.dict.br', {
  algorithm: 'brotli',
  compression: 'brotli',
});
```

`PreparedDictionary` is immutable. Each stream created from it holds a strong
reference to the underlying native prepared dictionary, so it stays alive until
the stream closes.

## Compressing responses

`compress()` and `createCompressStream()` produce raw dictionary-compressed
payloads without the RFC 9842 transport header. That can be useful for private
protocols or non-HTTP uses. For HTTP transport framing, use
`compressTransport()` or `createTransportCompressStream()`.

One-shot compression:

```js
const body = Buffer.from(JSON.stringify({ ok: true }));

const compressed = await dictionary.compress(body, {
  quality: 6,
});
```

Streaming compression:

```js
import { pipeline } from 'node:stream/promises';

await pipeline(
  sourceStream,
  dictionary.createCompressStream({
    quality: 6,
  }),
  response,
);
```

Streaming compressors execute compression work asynchronously in the native
addon so multiple concurrent response streams can make progress without
blocking the main event loop on compression.

Each stream's native encoder holds several megabytes that V8 does not see, so
it is freed as soon as the stream finishes or is destroyed rather than when the
stream object is garbage collected. `pipeline()` destroys streams on error or
client disconnect for you; if you manage a stream by hand, call `destroy()` on
one you abandon before ending it. To watch for leaked encoders,
`loadNativeBinding().getLiveCompressorStates()` reports how many are currently
allocated.

Supported tuning options today:

- Zstandard: `quality`, `checksum`
- Brotli: `quality`, `windowBits`

## HTTP request flow

The usual flow is:

1. Train and deploy dictionaries ahead of time.
2. Load them at process start into a `DictionaryStore`.
3. On each request, inspect `Accept-Encoding` and `Available-Dictionary`.
4. Choose the best dictionary and encoding.
5. Set `Content-Encoding`.
6. Compress the response with the selected dictionary.

### Parsing an available dictionary

```js
import { parseAvailableDictionaryHeader } from '@rokob/nodedc';

const hash = parseAvailableDictionaryHeader(req.headers['available-dictionary']);
// hash is a single SHA-256 hex string or null.
```

### Negotiating a response

```js
import { DictionaryStore, negotiateCompressionFromStore } from '@rokob/nodedc';

function selectCompression(req, store) {
  return negotiateCompressionFromStore(
    {
      acceptEncoding: req.headers['accept-encoding'],
      availableDictionary: req.headers['available-dictionary'],
    },
    store,
    { algorithm: 'zstd' },
  );
}
```

`negotiateCompressionFromStore()` prefers transport encoding when:

- the client advertises the dictionary hash in `Available-Dictionary`
- and the client accepts `dcb` or `dcz`

Otherwise it returns `null`.

Pass `{ algorithm: 'brotli' }` to restrict negotiation to `dcb`,
`{ algorithm: 'zstd' }` to restrict negotiation to `dcz`, or omit the option
to let the helper consider either transport encoding.

When both families are allowed, negotiation prefers Zstandard first by default.
Pass `{ preferredAlgorithm: 'brotli' }` if you want Brotli first instead.

Unlike the generic iterable helper, the store-based helper does direct hash
lookups for the transport path, which is the better fit for the normal web
server hot path.

The HTTP helpers are transport-only. They never return `br` or `zstd` for a
prepared dictionary, because ordinary HTTP `br` / `zstd` content codings do not
carry shared-dictionary identity.

`Available-Dictionary` is interpreted as a single dictionary hash, matching RFC 9842. If the header is missing or contains multiple values, negotiation returns
`null`.

### End-to-end server sketch

```js
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { DictionaryStore, PreparedDictionary, negotiateCompressionFromStore } from '@rokob/nodedc';

const store = new DictionaryStore();

store.add(
  new PreparedDictionary({
    algorithm: 'zstd',
    bytes: await readFile('./dicts/app.zdict'),
  }),
);

store.add(
  new PreparedDictionary({
    algorithm: 'brotli',
    bytes: await readFile('./dicts/app.dict'),
  }),
);

http
  .createServer(async (req, res) => {
    const match = negotiateCompressionFromStore(
      {
        acceptEncoding: req.headers['accept-encoding'],
        availableDictionary: req.headers['available-dictionary'],
      },
      store,
    );

    if (!match) {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      createReadStream('./samples/index.html').pipe(res);
      return;
    }

    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.setHeader('content-encoding', match.contentEncoding);

    createReadStream('./samples/index.html')
      .pipe(
        match.dictionary.createTransportCompressStream({
          quality: 6,
        }),
      )
      .pipe(res);
  })
  .listen(3000);
```

## Transport mode

Use `compressTransport()` or `createTransportCompressStream()` to emit RFC 9842
framed payloads:

- Brotli uses `dcb`
- Zstandard uses `dcz`

For browser transport:

- the dictionary resource should be a raw dictionary file
- the response serving that dictionary file may itself use normal HTTP content
  encoding such as Brotli
- for `dcz`, the dictionary bytes used by `PreparedDictionary` should match the
  raw bytes of the served dictionary resource exactly

In other words:

- browser `dcb` and browser `dcz` should be built from raw dictionary bytes
- trained Zstandard `.zdict` files are for non-browser use cases

`PreparedDictionary.getTransportInfo()` returns the fixed transport header bytes
and content encoding for a dictionary. Most callers should not need it because
`compressTransport()` and `createTransportCompressStream()` already prepend the
required header.

## Development

Initialize the pinned submodules and build the addon before running tests.
After updating Brotli, rebuild native binaries and any prebuilts so they include
the patched decoder:

```bash
git submodule update --init --recursive
npm run build
npm test
```

CI enforces formatting for both JavaScript/TypeScript (Prettier) and C++
(clang-format). Both formatters are pinned dev dependencies; clang-format is a
WebAssembly build, so no system install is needed and results match CI on every
platform:

```bash
npm run format:check
npm run format
```

Offline dictionary training is exposed as package CLIs:

```bash
npm run train:zstd -- --output tmp/app.zdict samples/
npm run train:brotli -- --output tmp/app.dict samples/
```

Those commands are backed by a separate native training addon target so the
public CLI does not depend on ad hoc compile-on-first-use scripts.

Prebuild packaging for both native targets can be verified locally with:

```bash
npm run build:prebuilts
npm run verify:prebuilts
```

Run the Zstd same-family one-shot benchmark with:

```bash
npm run build
npm run bench:zstd-family
```

Other useful benchmark commands:

```bash
npm run bench:zstd-stream-layers
npm run bench:zstd-stream-reuse
BENCH_TARGET_PAYLOAD_BYTES=200000 BENCH_STREAM_COUNTS=1000 BENCH_CONCURRENCY=32 npm run bench:zstd-stream-reuse
BENCH_TARGET_PAYLOAD_BYTES=200000 BENCH_STREAM_COUNT=1000 npm run bench:zstd-stream-layers
```

Example result on an Apple `M1 Max` (`arm64`), macOS `26.1`, Node `v22.20.0`,
with an `8192` byte trained dictionary and `100000` responses from the same
payload family:

| implementation          | duration (ms) | ops/sec | input MB/sec | compressed/input ratio |
| ----------------------- | ------------: | ------: | -----------: | ---------------------: |
| built-in one-shot async |       7171.85 |   13943 |        14.25 |                  0.057 |
| nodedc public api       |       1459.19 |   68531 |        70.06 |                  0.058 |
| nodedc prepared native  |       1420.61 |   70392 |        71.96 |                  0.058 |

Interpretation:

- `built-in one-shot async` is Node's built-in `zstdCompress()` with a dictionary passed on every call
- `nodedc public api` is `PreparedDictionary.compress()`
- `nodedc prepared native` is the same prepared dictionary path with the JS wrapper overhead removed

The important comparison is `built-in one-shot async` vs `nodedc public api`:
both rows are using async one-shot compression, and the prepared-dictionary
reuse path is substantially faster on this payload family.

Expect absolute numbers to vary with CPU, Node version, payload shape, and
dictionary size and quality. The benchmark is most useful as a relative
comparison between built-in async one-shot dictionary compression and prepared
dictionary reuse.

## Release automation

This repo is wired for:

- `release-please` release PRs and versioning
- matrix prebuild generation for macOS and Linux
- aggregated npm publishing with bundled prebuilts
- Dependabot updates for npm, GitHub Actions, and git submodules

Use Conventional Commits on `main`-bound changes (`feat:`, `fix:`, `chore:`).
`release-please` uses those commit messages to decide whether to cut a release
and what semver bump to make.
