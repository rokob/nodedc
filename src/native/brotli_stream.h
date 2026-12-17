#ifndef NODEDC_BROTLI_STREAM_H_
#define NODEDC_BROTLI_STREAM_H_

#include <napi.h>

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <mutex>
#include <vector>

struct BrotliEncoderStateStruct;
struct BrotliDecoderStateStruct;

namespace nodedc {

class BrotliPreparedDictionary;

class BrotliCompressor : public Napi::ObjectWrap<BrotliCompressor> {
 public:
  static Napi::Function Init(Napi::Env env);
  // Number of encoder states currently allocated across the process.
  static std::int64_t LiveStateCount();
  BrotliCompressor(const Napi::CallbackInfo& info);
  ~BrotliCompressor() override;
  std::vector<std::uint8_t> Process(const std::uint8_t* data, std::size_t size, bool finish);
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
  Napi::Promise QueueWork(Napi::Env env, std::vector<std::uint8_t>&& input, bool finish);
  void RequestRelease();
  void ReleaseState();

  Napi::ObjectReference dictionary_ref_;
  BrotliPreparedDictionary* dictionary_;
  BrotliEncoderStateStruct* state_;
  std::mutex mutex_;
  // The encoder holds megabytes V8 cannot see, so it is freed as soon as the
  // stream finishes or is closed instead of waiting for the wrapper to be
  // collected. Lifetime is managed only on the JS thread: worker threads use
  // state_ only while pending_async_work_ > 0, so a requested release happens
  // once that count drops to zero.
  std::size_t pending_async_work_;
  bool release_requested_;
  bool closed_;
  bool ended_;
};

class BrotliDecompressor : public Napi::ObjectWrap<BrotliDecompressor> {
 public:
  static Napi::Function Init(Napi::Env env);
  BrotliDecompressor(const Napi::CallbackInfo& info);
  ~BrotliDecompressor() override;
  std::vector<std::uint8_t> Process(const std::uint8_t* data, std::size_t size);

 private:
  static Napi::FunctionReference constructor_;

  Napi::Value Push(const Napi::CallbackInfo& info);
  Napi::Value End(const Napi::CallbackInfo& info);

  Napi::ObjectReference dictionary_ref_;
  BrotliPreparedDictionary* dictionary_;
  BrotliDecoderStateStruct* state_;
  std::size_t pending_input_hint_;
  bool ended_;
};

}  // namespace nodedc

#endif  // NODEDC_BROTLI_STREAM_H_
