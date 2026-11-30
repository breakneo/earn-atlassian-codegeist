#!/usr/bin/env python3
"""
RecallDispatch (Atlassian Codegeist 2026) 1080p 实机演示视频合成器：
1) --prepare-audio: 使用 macOS `say -v Daniel -r 148` 生成纯英文旁白音轨，导出 SRT 字幕与每场景精确时长 timeline.json。
2) --compose:       对 5 段实时录制的 Orca-Agent 窗口录像（s1.mov..s5.mov）动态去阴影与顶部浏览器栏裁剪，
                    合成 1920x1080 专业演示画框（顶部场景标签 + 中央无遮挡实机操作 + 底部高对比双行英文字幕），
                    输出 out/devpost-media/recalldispatch-codegeist-demo.mp4。
"""

import argparse
import json
import os
import subprocess
import sys
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT_DIR / "out" / "devpost-media"
WORK_DIR = Path("/tmp/recalldispatch-demo-rec")
DEFAULT_MP4 = OUT_DIR / "recalldispatch-codegeist-demo.mp4"
DEFAULT_SRT = OUT_DIR / "recalldispatch-codegeist-demo.srt"
TIMELINE_JSON = WORK_DIR / "timeline.json"
MERGED_WAV = WORK_DIR / "narration.wav"

WIDTH, HEIGHT = 1920, 1080
FPS = 30
VOICE = "Daniel"
VOICE_RATE_WPM = 152
SENTENCE_GAP_SEC = 0.30
SCENE_TAIL_SEC = 0.50
CLOSING_SEC = 4.5

# 每条短句控制在 <= 118 字符内，保证 30px 字体在 1680px 底部安全区稳稳 <= 2 行
SCENES = [
    {
        "id": "s1",
        "badge": "LIVE JIRA CLOUD  |  1/5 Fleet & Equipment Command Center",
        "sentences": [
            "Every week, NHTSA and CPSC issue urgent recalls, including mandatory Do-Not-Drive and Park-Outside warnings.",
            "Yet fleet and industrial maintenance teams operate inside Jira, completely disconnected from federal recall feeds.",
            "Meet RecallDispatch: real-time safety recall intelligence and an assignable A2A 1.0 agent built on Atlassian Forge.",
            "One click loads our asset ledger and syncs live zero-key NHTSA and CPSC feeds, scoring every match from 0 to 100.",
            "Our deterministic engine filters consumer toy noise so industrial teams see real lithium and vehicle hazards first.",
        ],
    },
    {
        "id": "s2",
        "badge": "LIVE JIRA CLOUD  |  2/5 Real-Time VIN Decode & Ticket Dispatch",
        "sentences": [
            "Next, watch RecallDispatch decode any real seventeen-character VIN live through the federal NHTSA vPIC API.",
            "Entering a Honda Accord VIN identifies the exact model year and immediately checks open manufacturer recalls.",
            "With a single click on Create Jira Ticket, RecallDispatch dynamically resolves localized project issue types.",
            "It dispatches a prioritized Jira work item complete with SLA directives, remedies, and a SHA-256 evidence digest.",
        ],
    },
    {
        "id": "s3",
        "badge": "LIVE JIRA ISSUE PANEL  |  3/5 Risk Playbook & Teamwork Graph",
        "sentences": [
            "Opening the dispatched Jira ticket launches our RecallDispatch Risk and Playbook panel directly inside the issue.",
            "The panel scores severity deterministically, assigns an immediate lockdown SLA, and displays official remedies.",
            "On the Forge backend, it queries Teamwork Graph via asUser to enrich linked context with graceful fallback.",
            "Every assessment carries a canonical SHA-256 tamper-evident hash for regulatory compliance and safety audits.",
        ],
    },
    {
        "id": "s4",
        "badge": "LIVE ROVO CHAT  |  4/5 Assignable A2A 1.0 Streaming Agent",
        "sentences": [
            "Now for our assignable remote Rovo Agent, powered by Atlassian's A2A 1.0 JSON-RPC and SSE streaming protocol.",
            "When an engineer mentions RecallDispatch Agent in Rovo Chat, Jira sends a signed Forge Invocation Token.",
            "Our stateless Cloudflare Worker verifies the token against Atlassian JWKS using ES256 and RS256 cryptography.",
            "It streams live lookup traces in collapsed details blocks, a field checklist, an OEM warranty draft, and a SHA-256 hash.",
            "All real-time triage and playbook synthesis runs deterministically with zero external LLM API cost.",
        ],
    },
    {
        "id": "s5",
        "badge": "LIVE VERIFICATION  |  5/5 A2A Healthz & Open-Source Repo",
        "sentences": [
            "Here is our live Cloudflare Worker health endpoint confirming A2A 1.0 streaming readiness in production.",
            "Everything is open-sourced under MIT, backed by thirteen unit and wire tests plus live NHTSA and CPSC smoke tests.",
            "RecallDispatch turns federal safety bulletins into immediate, auditable Jira action. Thank you for watching.",
        ],
    },
]


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = (
        [
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
            "/System/Library/Fonts/SFNS.ttf",
            "/System/Library/Fonts/Helvetica.ttc",
        ]
        if bold
        else [
            "/System/Library/Fonts/Supplemental/Arial.ttf",
            "/System/Library/Fonts/SFNS.ttf",
            "/System/Library/Fonts/Helvetica.ttc",
        ]
    )
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def format_srt_ts(sec: float) -> str:
    ms_total = max(0, int(round(sec * 1000)))
    h = ms_total // 3_600_000
    m = (ms_total % 3_600_000) // 60_000
    s = (ms_total % 60_000) // 1000
    ms = ms_total % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


def ffprobe_video_dims(path: Path) -> tuple[int, int, float]:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            str(path),
        ],
        text=True,
    )
    data = json.loads(out)
    stream = data["streams"][0]
    dur = float(data["format"]["duration"])
    return int(stream["width"]), int(stream["height"]), dur


def make_silence_wav(path: Path, duration: float) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=48000:cl=stereo",
            "-t",
            f"{duration:.4f}",
            "-c:a",
            "pcm_s16le",
            str(path),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def prepare_audio() -> None:
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    audio_dir = WORK_DIR / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)

    gap_wav = audio_dir / "gap.wav"
    tail_wav = audio_dir / "tail.wav"
    closing_wav = audio_dir / "closing_silence.wav"
    make_silence_wav(gap_wav, SENTENCE_GAP_SEC)
    make_silence_wav(tail_wav, SCENE_TAIL_SEC)
    make_silence_wav(closing_wav, CLOSING_SEC)

    concat_parts: list[Path] = []
    timeline_scenes = []
    srt_lines = []
    srt_idx = 1
    cursor = 0.0

    for scene in SCENES:
        sid = scene["id"]
        scene_start = cursor
        sent_entries = []
        for idx, text in enumerate(scene["sentences"]):
            aiff_path = audio_dir / f"{sid}_{idx:02d}.aiff"
            wav_path = audio_dir / f"{sid}_{idx:02d}.wav"
            subprocess.run(
                ["say", "-v", VOICE, "-r", str(VOICE_RATE_WPM), "-o", str(aiff_path), text],
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-i",
                    str(aiff_path),
                    "-ar",
                    "48000",
                    "-ac",
                    "2",
                    "-c:a",
                    "pcm_s16le",
                    str(wav_path),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            dur = ffprobe_duration(wav_path)
            s_start = cursor
            s_end = cursor + dur
            sent_entries.append(
                {
                    "text": text,
                    "start": round(s_start, 3),
                    "end": round(s_end, 3),
                    "rel_start": round(s_start - scene_start, 3),
                    "rel_end": round(s_end - scene_start, 3),
                }
            )
            srt_lines.append(f"{srt_idx}\n{format_srt_ts(s_start)} --> {format_srt_ts(s_end)}\n{text}\n")
            srt_idx += 1
            concat_parts.append(wav_path)
            cursor = s_end
            if idx < len(scene["sentences"]) - 1:
                concat_parts.append(gap_wav)
                cursor += SENTENCE_GAP_SEC

        concat_parts.append(tail_wav)
        cursor += SCENE_TAIL_SEC
        timeline_scenes.append(
            {
                "id": sid,
                "badge": scene["badge"],
                "start": round(scene_start, 3),
                "end": round(cursor, 3),
                "duration": round(cursor - scene_start, 3),
                "sentences": sent_entries,
            }
        )

    concat_parts.append(closing_wav)
    total_dur = cursor + CLOSING_SEC

    concat_list = audio_dir / "concat.txt"
    concat_list.write_text("\n".join(f"file '{p.as_posix()}'" for p in concat_parts) + "\n", encoding="utf-8")

    raw_merged = audio_dir / "narration_raw.wav"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c:a",
            "pcm_s16le",
            str(raw_merged),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(raw_merged),
            "-af",
            "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            str(MERGED_WAV),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    DEFAULT_SRT.write_text("\n".join(srt_lines), encoding="utf-8")
    timeline = {
        "voice": VOICE,
        "rate_wpm": VOICE_RATE_WPM,
        "closing_sec": CLOSING_SEC,
        "total_duration": round(total_dur, 3),
        "scenes": timeline_scenes,
    }
    TIMELINE_JSON.write_text(json.dumps(timeline, indent=2), encoding="utf-8")
    print(f"[OK] Narration ready: {MERGED_WAV} ({total_dur:.2f}s)")
    print(f"[OK] SRT written: {DEFAULT_SRT}")
    for sc in timeline_scenes:
        print(f"  - {sc['id']}: {sc['duration']:.2f}s ({sc['badge']})")


def render_header_overlay(path: Path, badge_text: str) -> None:
    """绘制顶部 56px 专业品牌栏与当前实机场景标签（透明背景 PNG）"""
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 顶部深蓝条
    draw.rectangle([0, 0, WIDTH, 56], fill=(11, 19, 36, 255))
    draw.line([(0, 56), (WIDTH, 56)], fill=(36, 56, 92, 255), width=2)

    # 左侧品牌标识
    draw.rounded_rectangle([32, 12, 64, 44], radius=7, fill=(0, 82, 204, 255))
    f_logo = load_font(19, bold=True)
    draw.text((40, 17), "RD", font=f_logo, fill=(255, 255, 255, 255))
    f_brand = load_font(22, bold=True)
    draw.text((78, 15), "RecallDispatch", font=f_brand, fill=(244, 247, 252, 255))
    f_sub = load_font(17, bold=False)
    draw.text((254, 19), "Atlassian Codegeist 2026  ·  Forge + Rovo A2A 1.0", font=f_sub, fill=(148, 169, 204, 255))

    # 右侧 LIVE 场景胶囊
    f_badge = load_font(17, bold=True)
    bbox = draw.textbbox((0, 0), badge_text, font=f_badge)
    tw = bbox[2] - bbox[0]
    pill_w = tw + 48
    pill_x2 = WIDTH - 32
    pill_x1 = pill_x2 - pill_w
    draw.rounded_rectangle([pill_x1, 11, pill_x2, 45], radius=17, fill=(20, 42, 78, 255), outline=(56, 139, 253, 220), width=1)
    draw.ellipse([pill_x1 + 14, 23, pill_x1 + 24, 33], fill=(46, 213, 115, 255))
    draw.text((pill_x1 + 32, 18), badge_text, font=f_badge, fill=(235, 245, 255, 255))

    img.save(path)


def render_subtitle_overlay(path: Path, text: str) -> None:
    """绘制底部安全区 (y=962..1068) 高对比英文字幕（透明 PNG）"""
    img = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    font = load_font(29, bold=True)

    lines = textwrap.wrap(text, width=82)[:2]
    line_heights = []
    line_widths = []
    for ln in lines:
        bb = draw.textbbox((0, 0), ln, font=font)
        line_widths.append(bb[2] - bb[0])
        line_heights.append(bb[3] - bb[1])

    pad_x, pad_y = 28, 14
    gap_y = 8
    total_h = sum(line_heights) + gap_y * (len(lines) - 1)
    box_w = min(WIDTH - 120, max(line_widths) + pad_x * 2)
    box_h = total_h + pad_y * 2
    box_x1 = (WIDTH - box_w) // 2
    box_y1 = 964 + max(0, (108 - box_h) // 2)
    draw.rounded_rectangle(
        [box_x1, box_y1, box_x1 + box_w, box_y1 + box_h],
        radius=12,
        fill=(8, 15, 30, 238),
        outline=(59, 130, 246, 160),
        width=1,
    )

    cy = box_y1 + pad_y
    for ln, lw, lh in zip(lines, line_widths, line_heights):
        lx = (WIDTH - lw) // 2
        draw.text((lx, cy), ln, font=font, fill=(248, 250, 252, 255))
        cy += lh + gap_y

    img.save(path)


def render_closing_card(path: Path) -> None:
    """生成 1920x1080 结尾技术卡片"""
    img = Image.new("RGB", (WIDTH, HEIGHT), (11, 19, 36))
    draw = ImageDraw.Draw(img)

    # 顶部蓝色强调线与装饰卡片
    draw.rectangle([0, 0, WIDTH, 8], fill=(0, 82, 204))
    draw.rounded_rectangle([180, 170, WIDTH - 180, HEIGHT - 170], radius=24, fill=(17, 29, 53), outline=(45, 76, 128), width=2)

    f_tag = load_font(22, bold=True)
    f_title = load_font(74, bold=True)
    f_sub = load_font(30, bold=False)
    f_mono = load_font(25, bold=True)
    f_foot = load_font(22, bold=False)

    def center_text(y: int, txt: str, font: ImageFont.FreeTypeFont, color: tuple[int, int, int]) -> None:
        bb = draw.textbbox((0, 0), txt, font=font)
        draw.text(((WIDTH - (bb[2] - bb[0])) // 2, y), txt, font=font, fill=color)

    center_text(240, "ATLASSIAN CODEGEIST 2026  ·  APPS FOR SPECIALIZED INDUSTRIES  ·  BEST AGENTS", f_tag, (96, 165, 250))
    center_text(315, "RecallDispatch", f_title, (255, 255, 255))
    center_text(420, "Real-Time NHTSA & CPSC Recall Intelligence + Assignable A2A 1.0 Rovo Agent", f_sub, (203, 213, 225))

    # 信息条
    pills = [
        "13/13 Unit & FIT/A2A Tests",
        "Live NHTSA & CPSC APIs",
        "Zero External LLM Cost",
        "SHA-256 Audit Trails",
    ]
    f_pill = load_font(21, bold=True)
    pill_widths = [draw.textbbox((0, 0), p, font=f_pill)[2] + 36 for p in pills]
    gap = 20
    row_w = sum(pill_widths) + gap * (len(pills) - 1)
    px = (WIDTH - row_w) // 2
    for p, pw in zip(pills, pill_widths):
        draw.rounded_rectangle([px, 505, px + pw, 555], radius=25, fill=(22, 46, 86), outline=(59, 130, 246), width=1)
        bb = draw.textbbox((0, 0), p, font=f_pill)
        draw.text((px + (pw - (bb[2] - bb[0])) // 2, 518), p, font=f_pill, fill=(226, 238, 255))
        px += pw + gap

    center_text(630, "GitHub (MIT):  https://github.com/breakneo/earn-atlassian-codegeist", f_mono, (147, 197, 253))
    center_text(685, "A2A 1.0 Health:  https://recalldispatch-a2a.breakneo.workers.dev/healthz", f_mono, (147, 197, 253))
    center_text(740, "Forge App ID:  540cbb63-6feb-4985-b94c-245c73c0af39", f_mono, (186, 230, 253))
    center_text(825, "Build with context. Ship with confidence.", f_foot, (148, 163, 184))

    img.save(path)


def compose_video() -> None:
    if not TIMELINE_JSON.exists() or not MERGED_WAV.exists():
        raise SystemExit("Run --prepare-audio first.")
    timeline = json.loads(TIMELINE_JSON.read_text(encoding="utf-8"))
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    ov_dir = WORK_DIR / "overlays"
    seg_dir = WORK_DIR / "segments"
    ov_dir.mkdir(parents=True, exist_ok=True)
    seg_dir.mkdir(parents=True, exist_ok=True)

    rendered_segments: list[Path] = []

    for sc in timeline["scenes"]:
        sid = sc["id"]
        raw_mov = WORK_DIR / f"{sid}.mov"
        if not raw_mov.exists():
            raise SystemExit(f"Missing live recording: {raw_mov}")

        w, h, raw_dur = ffprobe_video_dims(raw_mov)
        # Orca-Agent 窗口实测为 1670x1050；动态扣除 macOS 窗口阴影并裁去顶部 121px Chrome 标签/书签栏
        pad_x = max(0, (w - 1670) // 2)
        pad_y = max(0, (h - 1050) // 2)
        crop_w = min(1670, w - pad_x * 2)
        top_chrome = 121
        bottom_trim = 6
        crop_h = min(1050 - top_chrome - bottom_trim, h - pad_y * 2 - top_chrome - bottom_trim)
        crop_x = pad_x
        crop_y = pad_y + top_chrome

        target_dur = float(sc["duration"])
        header_png = ov_dir / f"{sid}_header.png"
        render_header_overlay(header_png, sc["badge"])

        sub_pngs = []
        for idx, sent in enumerate(sc["sentences"]):
            sp = ov_dir / f"{sid}_sub_{idx:02d}.png"
            render_subtitle_overlay(sp, sent["text"])
            sub_pngs.append((sp, sent["rel_start"], sent["rel_end"]))

        # 构建 ffmpeg 滤镜图：裁剪 -> 缩放至 1634x892 居中放置于 1920x1080 深蓝画布 (x=143, y=62) -> 叠加顶栏与分句字幕
        inputs = ["-i", str(raw_mov), "-i", str(header_png)]
        for sp, _, _ in sub_pngs:
            inputs.extend(["-i", str(sp)])

        tpad_filter = ""
        if raw_dur < target_dur:
            extra = (target_dur - raw_dur) + 0.5
            tpad_filter = f",tpad=stop_mode=clone:stop_duration={extra:.3f}"

        fc_parts = [
            f"color=c=#0B1324:s={WIDTH}x{HEIGHT}:r={FPS}:d={target_dur:.3f}[bg]",
            (
                f"[0:v]fps={FPS},crop={crop_w}:{crop_h}:{crop_x}:{crop_y},"
                f"scale=1634:892:force_original_aspect_ratio=decrease:flags=lanczos"
                f"{tpad_filter},trim=0:{target_dur:.3f},setpts=PTS-STARTPTS[vid]"
            ),
            "[bg][vid]overlay=(W-w)/2:62:shortest=1[v0]",
            "[v0][1:v]overlay=0:0[vh]",
        ]
        prev = "vh"
        for idx, (_, r_start, r_end) in enumerate(sub_pngs):
            in_idx = idx + 2
            nxt = f"vs{idx}"
            fc_parts.append(
                f"[{prev}][{in_idx}:v]overlay=0:0:enable='between(t,{r_start:.3f},{r_end:.3f})'[{nxt}]"
            )
            prev = nxt

        seg_mp4 = seg_dir / f"{sid}.mp4"
        cmd = [
            "ffmpeg",
            "-y",
            *inputs,
            "-filter_complex",
            ";".join(fc_parts),
            "-map",
            f"[{prev}]",
            "-t",
            f"{target_dur:.3f}",
            "-r",
            str(FPS),
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            str(seg_mp4),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        rendered_segments.append(seg_mp4)
        print(f"[OK] Rendered {sid}: raw={raw_dur:.2f}s ({w}x{h}) -> target={target_dur:.2f}s")

    # 结尾卡片段
    closing_png = ov_dir / "closing_card.png"
    closing_mp4 = seg_dir / "closing.mp4"
    render_closing_card(closing_png)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loop",
            "1",
            "-i",
            str(closing_png),
            "-t",
            f"{CLOSING_SEC:.3f}",
            "-vf",
            f"fps={FPS},fade=t=in:st=0:d=0.35,fade=t=out:st={CLOSING_SEC - 0.55:.3f}:d=0.55",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            str(closing_mp4),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    rendered_segments.append(closing_mp4)

    seg_list = seg_dir / "segments.txt"
    seg_list.write_text("\n".join(f"file '{p.as_posix()}'" for p in rendered_segments) + "\n", encoding="utf-8")

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(seg_list),
            "-i",
            str(MERGED_WAV),
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "19",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            "-movflags",
            "+faststart",
            "-shortest",
            str(DEFAULT_MP4),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    final_dur = ffprobe_duration(DEFAULT_MP4)
    size_mb = DEFAULT_MP4.stat().st_size / (1024 * 1024)
    print(f"[OK] Composed final 1080p MP4: {DEFAULT_MP4} ({final_dur:.2f}s, {size_mb:.2f} MB)")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--prepare-audio", action="store_true")
    parser.add_argument("--compose", action="store_true")
    args = parser.parse_args()
    if args.prepare_audio:
        prepare_audio()
    if args.compose:
        compose_video()
    if not args.prepare_audio and not args.compose:
        parser.print_help()
        sys.exit(1)


if __name__ == "__main__":
    main()
