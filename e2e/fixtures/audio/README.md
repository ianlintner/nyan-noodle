# Audio Probe Fixtures

Complete, valid, locally authored **silent** audio containers used solely by the
boot-gated test manifest (`apps/game/src/audio/testManifest.ts`) and browser
codec checks (`NN-S1.5`). These are synthetic test-probe fixtures, not
production music or commissioned audio assets.

## Fixtures

| File         | Container                                                     | Codec              | Sample Rate | Channels | Duration |  Size | SHA-256                                                            |
| ------------ | ------------------------------------------------------------- | ------------------ | ----------: | -------: | -------: | ----: | ------------------------------------------------------------------ |
| `probe.webm` | `matroska,webm`                                               | `opus` (`libopus`) |    48000 Hz | 1 (mono) |  0.208 s | 635 B | `67fe76415b30112eae4423047e8ccce58e97279d86a3b84ac80d0d8701521178` |
| `probe.m4a`  | `ipod` (`major_brand=M4A `, `compatible_brands=M4A isomiso2`) | `aac` (LC, native) |    48000 Hz | 1 (mono) |  0.200 s | 911 B | `4bb45c67e9be72804c3e300f5b44bbdb427d4c8ebbdbb43f6d6e5509a3adfb9e` |

## Generation Commands

Encoded off-box on `lane-box` inside `skavenblight/hermes-sandbox:playwright`
(note: `skavenblight/build-runner:latest` does not ship `ffmpeg`).

```sh
docker run --rm -v "$PWD/e2e/fixtures/audio:/out" --entrypoint sh skavenblight/hermes-sandbox:playwright -c '
  set -eu
  ffmpeg -hide_banner -y -f lavfi -i anullsrc=r=48000:cl=mono -t 0.2 -c:a libopus -b:a 32k -application audio -f webm /out/probe.webm
  ffmpeg -hide_banner -y -f lavfi -i anullsrc=r=48000:cl=mono -t 0.2 -c:a aac -b:a 32k -movflags +faststart -f ipod /out/probe.m4a
  ffmpeg -v error -i /out/probe.webm -f null -
  ffmpeg -v error -i /out/probe.m4a -f null -
  sha256sum /out/probe.webm /out/probe.m4a
'
```

To verify and retrieve the directory through `skrun --pull` after copying into
the synced remote checkout:

```sh
skrun --no-fallback --no-sync-back --pull e2e/fixtures/audio -- 'ls -la e2e/fixtures/audio'
```

## Tool & Codec Versions

- Image: `skavenblight/hermes-sandbox:playwright` (`amd64`, Debian 13)
- `ffmpeg`: `7:7.1.5-0+deb13u1` (`libavutil 59.39.100`, `libavcodec 61.19.101`, `libavformat 61.7.103`)
- `libavcodec61:amd64`: `7:7.1.5-0+deb13u1` (provides native `aac` LC encoder)
- `libopus0:amd64`: `1.5.2-2` (provides `libopus` encoder)
- Muxer tag: `Lavf61.7.103`
- Both fixtures pass `ffmpeg -v error -i <file> -f null -` with exit code `0`.

## Notes

- Real browser decoding across Chromium and WebKit is verified in `NN-S1.5`, not
  in `NN-S1.4`.
- Normal production builds (`VITE_AUDIO_TEST !== '1'`) return an empty manifest
  and never fetch or bundle these files.
