#!/usr/bin/env bash
# Called only for a missing transcript without usable public captions.
set -euo pipefail
dir=$1
media=$2
title=$3
cache=${RUNNER_TEMP:-"$dir"}/infinity-whisper
mkdir -p "$cache"
if [ -n "${WHISPER_CLI:-}" ] && [ -n "${WHISPER_MODEL:-}" ]; then
  cli=$WHISPER_CLI
  model=$WHISPER_MODEL
else
  cli="$cache/build/bin/whisper-cli"
  model="$cache/small.en-q5_1.bin"
  if [ ! -x "$cli" ]; then
    curl --proto '=https' -fsS --retry 2 --max-time 120 -o "$cache/source.tgz" \
      'https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v1.9.6'
    echo "7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445  $cache/source.tgz" | sha256sum -c -
    mkdir -p "$cache/source"
    tar -xzf "$cache/source.tgz" -C "$cache/source" --strip-components=1
    cmake -S "$cache/source" -B "$cache/build" -DCMAKE_BUILD_TYPE=Release \
      -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF -DBUILD_SHARED_LIBS=OFF
    cmake --build "$cache/build" --target whisper-cli -j 3
  fi
  if [ ! -f "$model" ]; then
    curl --proto '=https' -fsSL --retry 2 --max-time 300 -o "$model" \
      'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en-q5_1.bin'
  fi
fi
echo "bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30  $model" | sha256sum -c -
if ! command -v ffmpeg >/dev/null && [ "${RUNNER_OS:-}" = Linux ]; then
  sudo -n apt-get update -qq
  sudo -n apt-get install -y --no-install-recommends ffmpeg
fi
curl --proto '=https' -fsS --retry 2 --max-time 300 --max-filesize 350000000 -o "$dir/input" -- "$media"
ffmpeg -nostdin -loglevel error -protocol_whitelist file -i "$dir/input" -ar 16000 -ac 1 -t 14410 -acodec pcm_s16le "$dir/audio.wav"
"$cli" -m "$model" -f "$dir/audio.wav" -t 3 -l en -bs 1 -bo 1 -oj -mc 64 \
  --prompt "Approaching Infinity. Justin Roopnarine. $title." -of "$dir/recording" -np
