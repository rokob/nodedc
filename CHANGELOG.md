# Changelog

## [0.6.6](https://github.com/rokob/nodedc/compare/nodedc-v0.6.5...nodedc-v0.6.6) (2026-12-17)


### Bug Fixes

* **stream:** free native compressor state when streams finish or close ([#92](https://github.com/rokob/nodedc/issues/92)) ([399bacb](https://github.com/rokob/nodedc/commit/399bacb36d2b2722e4125fdd5c3ef9d04f6ef52e))

## [0.6.5](https://github.com/rokob/nodedc/compare/nodedc-v0.6.4...nodedc-v0.6.5) (2026-11-11)


### Bug Fixes

* **cli:** preserve training command bins ([#76](https://github.com/rokob/nodedc/issues/76)) ([2506740](https://github.com/rokob/nodedc/commit/2506740425d89643d3179ce6a13069702e2ca211))
* **release:** recover release after macOS runner retirement ([#74](https://github.com/rokob/nodedc/issues/74)) ([0525d12](https://github.com/rokob/nodedc/commit/0525d122ab9db0aae0042d84af3c472d01ca799e))

## [0.6.4](https://github.com/rokob/nodedc/compare/nodedc-v0.6.3...nodedc-v0.6.4) (2026-11-10)


### Bug Fixes

* **brotli:** update decoder for CVE-2026-111497 ([5ad5b30](https://github.com/rokob/nodedc/commit/5ad5b303b4825a8425838c6109ff84604c30ec86))

## [0.6.3](https://github.com/rokob/nodedc/compare/nodedc-v0.6.2...nodedc-v0.6.3) (2026-06-16)


### Bug Fixes

* **stream:** emit transport header eagerly and flush encoders per chunk ([0431a1d](https://github.com/rokob/nodedc/commit/0431a1d46c4c60fdc7c45e508772709b01af2488))

## [0.6.2](https://github.com/rokob/nodedc/compare/nodedc-v0.6.1...nodedc-v0.6.2) (2026-06-11)


### Bug Fixes

* add require export condition for CJS resolution ([00daa62](https://github.com/rokob/nodedc/commit/00daa62c6474bc8f9b689485650f1fa397d8d814))

## [0.6.1](https://github.com/rokob/nodedc/compare/nodedc-v0.6.0...nodedc-v0.6.1) (2026-06-11)


### Bug Fixes

* **native:** resolve addon under bundlers and add package-root override ([2384be3](https://github.com/rokob/nodedc/commit/2384be3cce1fb0f12be2a29d24bbaac0c7b15b90))

## [0.6.0](https://github.com/rokob/nodedc/compare/nodedc-v0.5.0...nodedc-v0.6.0) (2026-03-31)


### Features

* clean up transport api and make dictionary operations async ([f534b66](https://github.com/rokob/nodedc/commit/f534b66533f516a6f36da0b4472901f5b4d475ce))
* make dictionary compression async and complete brotli stream support ([1d333a1](https://github.com/rokob/nodedc/commit/1d333a19b9f07ad70c00a38bc31bfa2a5dfc07f8))

## [0.5.0](https://github.com/rokob/nodedc/compare/nodedc-v0.4.0...nodedc-v0.5.0) (2026-03-25)


### Features

* **stream:** move dictionary compression onto async worker threads ([bb8cd57](https://github.com/rokob/nodedc/commit/bb8cd574c64ddccef0693c14fa6ec43164bd9b24))

## [0.4.0](https://github.com/rokob/nodedc/compare/nodedc-v0.3.0...nodedc-v0.4.0) (2026-03-24)

### Features

- **http:** make compression negotiation algorithm preference configurable ([b707627](https://github.com/rokob/nodedc/commit/b707627477c03d0e18cff7464b8e9f4005d1768a))

### Bug Fixes

- **http:** align dictionary negotiation with RFC 9842 ([8da6ccb](https://github.com/rokob/nodedc/commit/8da6ccbd898788d975bb41889ea09b6e00793dba))

## [0.3.0](https://github.com/rokob/nodedc/compare/nodedc-v0.2.1...nodedc-v0.3.0) (2026-03-23)

### Features

- add dictionary file loading and zstd reuse benchmark ([60680ce](https://github.com/rokob/nodedc/commit/60680ced265a9a9bf81ad3b72a3f12e01ab52976))
- add store-optimized compression negotiation ([bf0c2fa](https://github.com/rokob/nodedc/commit/bf0c2fa5be7f11a3371cfbeef8d09dbed5950958))

## [0.2.1](https://github.com/rokob/nodedc/compare/nodedc-v0.2.0...nodedc-v0.2.1) (2026-03-23)

### Bug Fixes

- use node 24 for trusted publishing ([f3450a8](https://github.com/rokob/nodedc/commit/f3450a8fac15bd9ce8637ca289eabc0af9614fa7))

## [0.2.0](https://github.com/rokob/nodedc/compare/nodedc-v0.1.0...nodedc-v0.2.0) (2026-03-23)

### Features

- automate releases and scoped npm publishing ([d1f0c31](https://github.com/rokob/nodedc/commit/d1f0c313629cc1cf2149e7aaa15d4a69ab94f21c))
- prepare automated release pipeline ([329a5f9](https://github.com/rokob/nodedc/commit/329a5f9651cc174cda29a59550a387be3fe08bcc))

### Bug Fixes

- enable c++ exceptions for linux builds ([37dd51e](https://github.com/rokob/nodedc/commit/37dd51ea935a45ddd2ed481a5330e8fe03a82e26))
