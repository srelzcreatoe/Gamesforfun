"""Assemble the preview trailer: part A (make_video.py: summoning, fight, death) + part B
(realm_video.py segments, plus titan_video.py when present), with a soundtrack built from
make_audio.py (part A) and the add-on's own sound files (part B).

  python3 make_audio.py && python3 make_video.py && python3 realm_video.py && python3 make_trailer.py
  -> preview/vorthanax_trailer.mp4
"""
import os, sys, glob, shutil, subprocess, wave, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P

FPS, SR = 30, 44100
SND = os.path.join(P.ROOT, 'assets_src', 'sounds', 'vorthanax')
A_SECONDS = 41.6
# segment -> sound events (time in segment, file, gain, optional loop-until time, optional playback rate)
B_SEGMENTS = [
    ('b1_rift', [(0.0, 'realm_ambient', 0.45, 7.0), (0.3, 'roar_void', 0.45), (0.5, 'wing_flap', 0.5), (1.7, 'wing_flap', 0.45),
                 (2.5, 'beam_charge', 0.8), (3.4, 'beam_loop', 0.65, 6.3), (3.6, 'rift_zap', 0.5), (4.7, 'rift_zap', 0.45),
                 (5.6, 'rift_lightning', 0.5)]),
    ('b2_abyss', [(0.0, 'realm_ambient', 0.35, 7.0), (0.8, 'stomp', 0.6), (2.0, 'roar_hell', 1.0), (3.0, 'quake', 0.4)]),
    ('b3_titan', [(0.0, 'realm_ambient', 0.3, 8.6), (0.1, 'quake', 0.6, None, 0.8), (1.5, 'quake', 0.55, None, 0.7),
                  (2.4, 'stomp', 0.55, None, 0.7), (3.4, 'stomp', 0.6, None, 0.65), (4.5, 'roar_alpha', 1.0, None, 0.78),
                  (4.6, 'roar_hell', 0.5, None, 0.7), (7.42, 'stomp', 1.0, None, 0.6), (7.45, 'death_blast', 0.45, None, 0.8),
                  (7.5, 'quake', 0.7, None, 0.75)]),
    ('b9_end', [(0.2, 'roar_alpha', 0.6), (0.2, 'death_blast', 0.3)]),
]


def decode(name, rate=1.0):
    """the sound as float stereo; rate < 1 plays it slower and deeper (like a pitched-down sound event)"""
    af = ['-af', f'asetrate={int(SR * rate)},aresample={SR}'] if rate != 1.0 else []
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', os.path.join(SND, name + '.ogg'), *af, '-f', 's16le', '-ac', '2',
                          '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).reshape(-1, 2).astype(np.float32) / 32768.0


def mix_segment(n_frames, events):
    out = np.zeros((int(n_frames / FPS * SR), 2), np.float32)
    for ev in events:
        t0, name, gain = ev[:3]
        until = ev[3] if len(ev) > 3 else None
        rate = ev[4] if len(ev) > 4 else 1.0
        s = decode(name, rate) * gain
        i = int(t0 * SR)
        end = int(until * SR) if until else i + len(s)
        while i < min(end, len(out)):
            n = min(len(s), end - i, len(out) - i)
            env = np.ones(n, np.float32)
            if until and i + n >= end:   # fade out a looped sound at its end
                f = min(n, int(0.25 * SR))
                env[-f:] = np.linspace(1, 0, f)
            out[i:i + n] += s[:n] * env[:, None]
            i += n
            if not until:
                break
    return out


def read_wav(path):
    with wave.open(path) as w:
        a = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels()).astype(np.float32) / 32768.0
    return a if a.shape[1] == 2 else np.repeat(a, 2, axis=1)


def main():
    tmp = os.path.join(P.PREVIEW, 'frames_all')
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(tmp)
    seq = sorted(glob.glob(os.path.join(P.PREVIEW, 'frames', 'f*.png')))[:int(A_SECONDS * FPS)]
    audio = [read_wav(os.path.join(P.PREVIEW, 'audio.wav'))[:int(len(seq) / FPS * SR)]]
    f = int(0.6 * SR)
    audio[0][-f:] *= np.linspace(1, 0.2, f)[:, None]
    for seg, events in B_SEGMENTS:
        frames = sorted(glob.glob(os.path.join(P.PREVIEW, 'frames_b', f'{seg}_*.png')))
        if not frames:
            print('skip segment (not rendered):', seg)
            continue
        seq += frames
        audio.append(mix_segment(len(frames), events))
    for i, src in enumerate(seq):
        os.symlink(src, os.path.join(tmp, f'f{i:05d}.png'))
    a = np.concatenate(audio)
    a = np.tanh(a * 1.1) * 0.95   # soft limiter
    wav = os.path.join(tmp, 'trailer.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    out = os.path.join(P.PREVIEW, 'vorthanax_trailer.mp4')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(tmp, 'f%05d.png'), '-i', wav,
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
                    '-movflags', '+faststart', '-shortest', out], check=True)
    shutil.rmtree(tmp)
    print(out, f'{len(seq) / FPS:.1f}s')


if __name__ == '__main__':
    main()
