#!/bin/bash
# Downloads the voice files into models/ and checks they are exactly the expected ones.
set -e; cd "$(dirname "$0")/.."; [ -f models/ok2 ] && exit 0; rm -rf models; mkdir -p models/tmp; B=https://github.com/k2-fsa/sherpa-onnx/releases/download
get() { curl -fsSL --retry 4 -o "models/tmp/$3" "$B/$1/$3"; echo "$2  models/tmp/$3" | sha256sum -c -; }
get asr-models 9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6 silero_vad.onnx & a=$!
get asr-models 21870cecaa2e44e4e2bf63e02d1072bed183ccd10284871353bd9d24dad14e5e sherpa-onnx-moonshine-base-en-int8.tar.bz2 & b=$!
get tts-models 8c74359f63edd5045d47747f65331f0f6dbcbc91d7e898dd756d631295fe3259 sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2 & c=$!
wait $a; wait $b; wait $c
tar -xjf models/tmp/sherpa-onnx-moonshine-base-en-int8.tar.bz2 -C models/tmp; tar -xjf models/tmp/sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2 -C models/tmp
mv models/tmp/sherpa-onnx-moonshine-base-en-int8 models/hear; mv models/tmp/sherpa-onnx-supertonic-tts-int8-2026-03-06 models/speak; mv models/tmp/silero_vad.onnx models/; rm -rf models/tmp models/hear/test_wavs; touch models/ok2
