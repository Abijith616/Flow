#!/usr/bin/env python3
"""Render the edit described in edl.json.

Stages:
  1. conform each shot (trim on exact frames, upscale to 1080p, grade, ambience gain)
  2. compute the timeline (cuts / dissolves / fade-through-black)
  3. compose the score to that timeline (scripts/compose_music.py -> MIDI -> fluidsynth)
  4. assemble picture + ambience, add grain/vignette/titles, mix score, loudness-normalise

Usage: python scripts/build.py [--dry-run]
"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, "work")
OUT = os.path.join(ROOT, "out")
DRY = "--dry-run" in sys.argv

LOOKS = {
    # subtle, unified grade per time-of-day
    "day":    "eq=contrast=1.04:saturation=1.06,colorbalance=bs=0.015",
    "golden": "eq=contrast=1.04:saturation=1.08,colorbalance=rs=0.03:rm=0.02:bh=-0.02",
    "night":  "eq=contrast=1.06:saturation=1.04:gamma=0.97,colorbalance=bs=0.04:bm=0.02:rh=0.015",
    "dusk":   "eq=contrast=1.05:saturation=1.07,colorbalance=rs=0.02:bs=0.03",
    "warm":   "eq=contrast=1.03:saturation=1.08,colorbalance=rs=0.035:rm=0.03:bh=-0.03",
}


def run(cmd):
    print("+", " ".join(cmd) if len(" ".join(cmd)) < 400 else " ".join(cmd)[:400] + " …", flush=True)
    if not DRY:
        subprocess.run(cmd, check=True)


def font(name):
    if DRY:
        return f"/fonts/{name.replace(' ', '')}.ttc"
    return subprocess.check_output(["fc-match", "-f", "%{file}", name]).decode().strip()


def main():
    edl = json.load(open(os.path.join(ROOT, "edl.json"), encoding="utf-8"))
    fps, W, H = edl["fps"], edl["width"], edl["height"]
    shots = edl["shots"]
    os.makedirs(WORK, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)

    # ---------- 1. conform shots ----------
    for i, s in enumerate(shots):
        n = s["out"] - s["in"]
        hold = s.get("hold", 0)
        s["len"] = n + hold
        a0, a1 = s["in"] / fps, s["out"] / fps
        d = n / fps
        vf = (f"[0:v]trim=start_frame={s['in']}:end_frame={s['out']},setpts=PTS-STARTPTS,"
              f"fps={fps},scale={W}:{H}:flags=lanczos,setsar=1,{LOOKS[s['look']]}")
        if hold:
            vf += f",tpad=stop_mode=clone:stop={hold}"
        vf += ",format=yuv420p[v]"
        af = (f"[0:a]atrim=start={a0:.6f}:end={a1:.6f},asetpts=PTS-STARTPTS,aresample=48000,"
              f"volume={s['gain']}dB,afade=t=in:d=0.04,afade=t=out:st={d - 0.06:.4f}:d=0.06")
        if hold:
            af += f",apad=pad_dur={hold / fps:.4f}"
        af += f",atrim=end={(n + hold) / fps:.6f}[a]"
        run(["ffmpeg", "-y", "-v", "error", "-i", os.path.join(ROOT, "clips", s["src"] + ".mp4"),
             "-filter_complex", vf + ";" + af, "-map", "[v]", "-map", "[a]",
             "-c:v", "libx264", "-crf", "12", "-preset", "medium", "-c:a", "pcm_s24le",
             os.path.join(WORK, f"{i:02d}_{s['id']}.mkv")])

    # ---------- 2. timeline ----------
    t = 0  # running length in frames
    for i, s in enumerate(shots):
        kind, d = s["trans"]
        if i == 0:
            kind, d = "cut", 0
        s["start"] = t - d
        t = s["start"] + s["len"]
    total = t
    tail = 30  # black after the final fade
    sections = []
    for s in shots:
        if not sections or sections[-1]["name"] != s["section"]:
            d = s["trans"][1]
            sections.append({"name": s["section"], "start": (s["start"] + d / 2) / fps})
    timeline = {"duration": (total + tail) / fps, "picture_end": total / fps, "sections": sections,
                "shots": [{"id": s["id"], "start": s["start"] / fps, "len": s["len"] / fps} for s in shots]}
    json.dump(timeline, open(os.path.join(OUT, "timeline.json"), "w"), indent=2, ensure_ascii=False)
    print(json.dumps(timeline, indent=2, ensure_ascii=False))

    # ---------- 3. score ----------
    run([sys.executable, os.path.join(ROOT, "scripts", "compose_music.py"),
         os.path.join(OUT, "timeline.json"), os.path.join(WORK, "score.mid")])
    sf2 = "/usr/share/sounds/sf2/FluidR3_GM.sf2"
    run(["fluidsynth", "-ni", "-q", "-g", "0.5", "-r", "48000",
         "-o", "synth.reverb.room-size=0.75", "-o", "synth.reverb.level=0.6", "-o", "synth.reverb.width=0.9",
         "-F", os.path.join(WORK, "score_raw.wav"), sf2, os.path.join(WORK, "score.mid")])

    # ---------- 4. assemble ----------
    inputs = []
    for i, s in enumerate(shots):
        inputs += ["-i", os.path.join(WORK, f"{i:02d}_{s['id']}.mkv")]
    score_idx = len(shots)
    inputs += ["-i", os.path.join(WORK, "score_raw.wav")]

    norm = "fps=%d,settb=AVTB" % fps
    g = [f"[{i}:v]{norm}[v{i}];[{i}:a]anull[a{i}]" for i in range(len(shots))]
    cv, ca, clen = "v0", "a0", shots[0]["len"]
    for i in range(1, len(shots)):
        kind, d = shots[i]["trans"]
        if kind == "cut":
            g.append(f"[{cv}][v{i}]concat=n=2:v=1:a=0,{norm}[cv{i}]")
            g.append(f"[{ca}][a{i}]concat=n=2:v=0:a=1[ca{i}]")
            clen += shots[i]["len"]
        else:
            tr = "fadeblack" if kind == "fadeblack" else "fade"
            g.append(f"[{cv}][v{i}]xfade=transition={tr}:duration={d / fps:.5f}:offset={(clen - d) / fps:.5f},{norm}[cv{i}]")
            g.append(f"[{ca}][a{i}]acrossfade=d={d / fps:.5f}:c1=qsin:c2=qsin[ca{i}]")
            clen += shots[i]["len"] - d
        cv, ca = f"cv{i}", f"ca{i}"
    assert clen == total, (clen, total)

    # finishing: vignette, fine luma grain, text, fades
    serif, sans = font("Noto Serif CJK JP:style=Bold"), font("Noto Sans CJK JP")
    tdir = os.path.join(WORK, "text")
    os.makedirs(tdir, exist_ok=True)
    draws = []

    def alpha(a, b, f=0.5):
        return (f"if(lt(t,{a:.3f}),0,if(lt(t,{a + f:.3f}),(t-{a:.3f})/{f},"
                f"if(lt(t,{b - f:.3f}),1,if(lt(t,{b:.3f}),({b:.3f}-t)/{f},0))))")

    for s in shots:
        for k, tx in enumerate(s.get("texts", [])):
            a = s["start"] / fps + tx["t0"]
            b = s["start"] / fps + tx["t1"]
            jp, en = (os.path.join(tdir, f"{s['id']}_{k}_{x}.txt") for x in ("jp", "en"))
            if not DRY:
                open(jp, "w", encoding="utf-8").write(tx["jp"])
                open(en, "w", encoding="utf-8").write(tx["en"])
            if tx["kind"] == "sub":
                draws.append(f"drawtext=fontfile='{sans}':textfile='{jp}':fontsize=46:fontcolor=white:"
                              f"shadowcolor=black@0.7:shadowx=2:shadowy=2:x=(w-tw)/2:y=h-190:alpha='{alpha(a, b, 0.25)}'")
                draws.append(f"drawtext=fontfile='{sans}':textfile='{en}':fontsize=34:fontcolor=white@0.92:"
                              f"shadowcolor=black@0.7:shadowx=2:shadowy=2:x=(w-tw)/2:y=h-122:alpha='{alpha(a, b, 0.25)}'")
            else:  # title card over the stars
                b = total / fps + 1  # let the master fade take it out
                draws.append(f"drawtext=fontfile='{serif}':textfile='{jp}':fontsize=150:fontcolor=white:"
                              f"shadowcolor=0x0a1030@0.8:shadowx=0:shadowy=4:x=(w-tw)/2:y=h*0.36:alpha='{alpha(a, b, 1.0)}'")
                draws.append(f"drawtext=fontfile='{sans}':textfile='{en}':fontsize=30:fontcolor=white@0.85:"
                              f"x=(w-tw)/2:y=h*0.36+200:alpha='{alpha(a + 0.6, b, 1.0)}'")

    T = total / fps
    fin = [f"vignette=angle=0.42", "noise=c0s=4:c0f=t+u", *draws,
           f"fade=t=in:st=0:d=0.6", f"fade=t=out:st={T - 2.0:.3f}:d=2.0",
           f"tpad=stop={tail}:color=black", "format=yuv420p"]
    g.append(f"[{cv}]" + ",".join(fin) + "[vout]")

    # ambience bed + score
    D = (total + tail) / fps
    g.append(f"[{ca}]apad,atrim=end={D:.4f},afade=t=in:d=0.6,afade=t=out:st={T - 2.0:.3f}:d=2.0[amb]")
    g.append(f"[{score_idx}:a]aresample=48000,highpass=f=40,apad,atrim=end={D:.4f},"
             f"afade=t=out:st={D - 4.5:.3f}:d=4.5,volume=1.0[mus]")
    g.append("[amb][mus]amix=inputs=2:normalize=0,"
             "loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[aout]")

    graph = ";\n".join(g)
    gpath = os.path.join(WORK, "graph.txt")
    open(gpath, "w", encoding="utf-8").write(graph)
    if DRY:
        print(graph)
    run(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex_script", gpath,
         "-map", "[vout]", "-map", "[aout]",
         "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-tune", "animation",
         "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
         "-c:a", "aac", "-b:a", "256k", os.path.join(OUT, "kaerimichi_the_way_home_1080p.mp4")])
    print(f"done: {D:.2f}s")


if __name__ == "__main__":
    main()
