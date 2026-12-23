#!/bin/bash
# Downloads the voice files into models/ and checks they are exactly the expected ones.
set -e; cd "$(dirname "$0")/.."; [ -f models/ok3 ] && exit 0; rm -rf models; mkdir -p models/tmp; B=https://github.com/k2-fsa/sherpa-onnx/releases/download
get() { curl -fsSL --retry 4 -o "models/tmp/$3" "$B/$1/$3"; echo "$2  models/tmp/$3" | sha256sum -c -; }
get asr-models 9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6 silero_vad.onnx & a=$!
get asr-models a2bc508667e1016024d4a335627c1f3d866a0b9e70a2279fed299b18e756e3d1 sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2 & b=$!
get tts-models 8c74359f63edd5045d47747f65331f0f6dbcbc91d7e898dd756d631295fe3259 sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2 & c=$!
get kws-models f170013b4716e41b62b9bfd809687c207cef798ef9bc6534d524e17af9b6561a sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01.tar.bz2 & d=$!
wait $a; wait $b; wait $c; wait $d
tar -xjf models/tmp/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01.tar.bz2 -C models/tmp; mv models/tmp/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01 models/tmp3
tar -xjf models/tmp/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2 -C models/tmp & e=$!; tar -xjf models/tmp/sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2 -C models/tmp
wait $e; mv models/tmp/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8 models/hear; mv models/tmp/sherpa-onnx-supertonic-tts-int8-2026-03-06 models/speak; mv models/tmp/silero_vad.onnx models/; rm -rf models/tmp models/hear/test_wavs; mkdir models/wake; (cd models/tmp3; mv README.md tokens.txt encoder-*.int8.onnx decoder-*.int8.onnx joiner-*.int8.onnx ../wake/); rm -rf models/tmp3; touch models/ok3
