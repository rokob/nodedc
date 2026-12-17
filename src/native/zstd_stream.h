#ifndef NODEDC_ZSTD_STREAM_H_
#define NODEDC_ZSTD_STREAM_H_

#include <napi.h>

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <mutex>
#include <vector>

struct ZSTD_CCtx_s;
struct ZSTD_DCtx_s;

namespace nodedc {

class PreparedDictionary;

class ZstdCompressor : public Napi::ObjectWrap<ZstdCompressor> {
 public:
  static Napi::Function Init(Napi::Env env);
  // Number of compression contexts currently allocated across the process.
  static std::int64_t LiveStateCount();
  ZstdCompressor(const Napi::CallbackInfo& info);
  ~ZstdCompressor() override;
  std::vector<std::uint8_t> Process(const std::uint8_t* data, std::size_t size, bool end_frame);
  // Called on the JS thread when a queued compression job has completed.
  void OnAsyncWorkComplete();

 private:
  static Napi::FunctionReference constructor_;
  static std::atomic<std::int64_t> live_states_;

  Napi::Value Push(const Napi::CallbackInfo& info);
  Napi::Value PushAsync(const Napi::CallbackInfo& info);
  Napi::Value End(const Napi::CallbackInfo& info);
  Napi::Value EndAsync(const Napi::CallbackInfo& info);
  Napi::Value Close(const Napi::CallbackInfo& info);

  void ThrowIfUnusable(Napi::Env env) const;
  Napi::Promise QueueWork(Napi::Env env, std::vector<std::uint8_t>&& input, bool end_frame);
  void RequestRelease();
  void ReleaseState();

  Napi::ObjectReference dictionary_ref_;
  PreparedDictionary* dictionary_;
  ZSTD_CCtx_s* cctx_;
  std::mutex mutex_;
  // The context holds megabytes V8 cannot see, so it is freed as soon as the
  // stream finishes or is closed instead of waiting for the wrapper to be
  // collected. Lifetime is managed only on the JS thread: worker threads use
  // cctx_ only while pending_async_work_ > 0, so a requested release happens
  // once that count drops to zero.
  std::size_t pending_async_work_;
  bool release_requested_;
  bool closed_;
  bool ended_;
};

class ZstdDecompressor : public Napi::ObjectWrap<ZstdDecompressor> {
 public:
  static Napi::Function Init(Napi::Env env);
  ZstdDecompressor(const Napi::CallbackInfo& info);
  ~ZstdDecompressor() override;

 private:
  static Napi::FunctionReference constructor_;

  Napi::Value Push(const Napi::CallbackInfo& info);
  Napi::Value End(const Napi::CallbackInfo& info);

  Napi::Buffer<std::uint8_t> Process(Napi::Env env, const std::uint8_t* data, std::size_t size);

  Napi::ObjectReference dictionary_ref_;
  PreparedDictionary* dictionary_;
  ZSTD_DCtx_s* dctx_;
  std::size_t pending_hint_;
  bool ended_;
};

}  // namespace nodedc

#endif  // NODEDC_ZSTD_STREAM_H_
