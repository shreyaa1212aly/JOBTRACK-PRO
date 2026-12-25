export const MAX_VOICE_SECONDS = 30;
export const TARGET_WAV_SAMPLE_RATE = 16_000;

export function isVoiceRecordingSupported() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return false;
  }
  const hasMedia = typeof navigator.mediaDevices?.getUserMedia === 'function';
  const hasAudioCtx = Boolean(window.AudioContext || window.webkitAudioContext);
  return hasMedia && hasAudioCtx;
}

export async function checkMicrophonePermission() {
  if (!isVoiceRecordingSupported()) {
    return 'unsupported';
  }
  try {
    if (typeof navigator.permissions?.query === 'function') {
      const status = await navigator.permissions.query({ name: 'microphone' });
      if (status?.state === 'granted' || status?.state === 'denied' || status?.state === 'prompt') {
        return status.state;
      }
    }
  } catch {
    // Permissions API for microphone is not supported in all browsers
  }
  return 'prompt';
}

export function formatRecordingTime(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function mapMicrophoneError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Microphone permission was denied. Allow microphone access in your browser settings or type your question instead.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was detected on this device. Connect a microphone or type your question.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your microphone is currently busy in another app. Close other audio apps and try again.';
  }
  return err?.message || 'Unable to start voice recording right now. You can continue typing normally.';
}

function downsampleMonoSamples(samples, inputRate, targetRate = TARGET_WAV_SAMPLE_RATE) {
  if (!samples || samples.length === 0) {
    return new Float32Array(0);
  }
  if (!inputRate || inputRate === targetRate || inputRate <= 0) {
    return samples;
  }
  const ratio = inputRate / targetRate;
  const outputLength = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    if (end <= start) {
      result[i] = samples[Math.min(start, samples.length - 1)] || 0;
    } else {
      let sum = 0;
      for (let j = start; j < end; j += 1) {
        sum += samples[j];
      }
      result[i] = sum / (end - start);
    }
  }
  return result;
}

export function encodeMonoWav(chunks, inputSampleRate, targetSampleRate = TARGET_WAV_SAMPLE_RATE) {
  const totalSamples = chunks.reduce((acc, chunk) => acc + chunk.length, 0);
  const merged = new Float32Array(totalSamples);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  const effectiveRate =
    Number.isFinite(inputSampleRate) && inputSampleRate > 0 ? inputSampleRate : targetSampleRate;
  const resampled = downsampleMonoSamples(merged, effectiveRate, targetSampleRate);
  const outRate = effectiveRate === targetSampleRate ? effectiveRate : targetSampleRate;

  const dataByteLength = resampled.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (pos, str) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, outRate, true);
  view.setUint32(28, outRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let writePos = 44;
  for (let i = 0; i < resampled.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, resampled[i]));
    view.setInt16(writePos, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    writePos += 2;
  }

  return {
    blob: new Blob([buffer], { type: 'audio/wav' }),
    durationSeconds: Math.round((resampled.length / outRate) * 100) / 100,
  };
}

/**
 * Creates a click-triggered browser voice recorder producing 16 kHz mono PCM WAV audio.
 * Supports start, pause, resume, stop, and cancel while always cleaning up media tracks and AudioContext.
 */
export function createVoiceRecorder({
  maxDurationSeconds = MAX_VOICE_SECONDS,
  onTick,
  onMaxDuration,
  onStateChange,
} = {}) {
  let stream = null;
  let audioCtx = null;
  let sourceNode = null;
  let processorNode = null;
  let muteGainNode = null;
  let timerId = null;
  let segmentStartedAt = 0;
  let accumulatedMs = 0;
  let paused = false;
  let stopped = false;
  let sampleRate = TARGET_WAV_SAMPLE_RATE;
  const chunks = [];

  const getElapsedMs = () => {
    if (stopped) return accumulatedMs;
    if (paused || !segmentStartedAt) return accumulatedMs;
    return accumulatedMs + (Date.now() - segmentStartedAt);
  };

  const cleanup = () => {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    try {
      if (processorNode) {
        processorNode.onaudioprocess = null;
        processorNode.disconnect();
      }
    } catch {
      // Ignore disconnect failures
    }
    try {
      sourceNode?.disconnect();
    } catch {
      // Ignore disconnect failures
    }
    try {
      muteGainNode?.disconnect();
    } catch {
      // Ignore disconnect failures
    }
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
    }
    if (audioCtx && typeof audioCtx.close === 'function' && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
    processorNode = null;
    sourceNode = null;
    muteGainNode = null;
    stream = null;
    audioCtx = null;
  };

  const buildResult = () => {
    const elapsedSeconds = getElapsedMs() / 1000;
    const { blob, durationSeconds: wavSeconds } = encodeMonoWav(chunks, sampleRate);
    const measuredSeconds = wavSeconds > 0 ? wavSeconds : Math.round(elapsedSeconds * 100) / 100;
    return {
      blob,
      filename: 'voice-query.wav',
      mimeType: 'audio/wav',
      durationSeconds: measuredSeconds,
    };
  };

  return {
    async start() {
      if (!isVoiceRecordingSupported()) {
        throw new Error(
          'Voice recording is not supported in this browser. Please type your answer or try Chrome/Edge/Firefox.'
        );
      }
      stopped = false;
      paused = false;
      accumulatedMs = 0;
      segmentStartedAt = 0;
      chunks.length = 0;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
      } catch (err) {
        cleanup();
        throw new Error(mapMicrophoneError(err));
      }

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
          await audioCtx.resume();
        }
        sampleRate = audioCtx.sampleRate || TARGET_WAV_SAMPLE_RATE;

        sourceNode = audioCtx.createMediaStreamSource(stream);
        processorNode = audioCtx.createScriptProcessor(4096, 1, 1);
        muteGainNode = audioCtx.createGain();
        muteGainNode.gain.value = 0;

        processorNode.onaudioprocess = (event) => {
          if (stopped || paused) return;
          const channel = event?.inputBuffer?.getChannelData?.(0);
          if (channel && channel.length > 0) {
            chunks.push(new Float32Array(channel));
          }
        };

        sourceNode.connect(processorNode);
        processorNode.connect(muteGainNode);
        muteGainNode.connect(audioCtx.destination);

        segmentStartedAt = Date.now();
        onStateChange?.('recording');
        onTick?.(0);

        timerId = setInterval(() => {
          if (stopped || paused) return;
          const elapsed = Math.floor(getElapsedMs() / 1000);
          onTick?.(Math.min(maxDurationSeconds, elapsed));
          if (elapsed >= maxDurationSeconds) {
            accumulatedMs = getElapsedMs();
            stopped = true;
            onStateChange?.('processing');
            cleanup();
            onMaxDuration?.(buildResult());
          }
        }, 250);
      } catch (err) {
        cleanup();
        throw new Error(mapMicrophoneError(err));
      }
    },

    async pause() {
      if (stopped || paused) return;
      accumulatedMs = getElapsedMs();
      segmentStartedAt = 0;
      paused = true;
      if (audioCtx && typeof audioCtx.suspend === 'function' && audioCtx.state === 'running') {
        await audioCtx.suspend().catch(() => {});
      }
      onStateChange?.('paused');
    },

    async resume() {
      if (stopped || !paused) return;
      if (audioCtx && typeof audioCtx.resume === 'function' && audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      segmentStartedAt = Date.now();
      paused = false;
      onStateChange?.('recording');
    },

    stop() {
      if (stopped) {
        cleanup();
        return null;
      }
      accumulatedMs = getElapsedMs();
      stopped = true;
      paused = false;
      onStateChange?.('processing');
      cleanup();
      return buildResult();
    },

    cancel() {
      stopped = true;
      paused = false;
      accumulatedMs = 0;
      chunks.length = 0;
      onStateChange?.('cancelled');
      cleanup();
    },
  };
}
