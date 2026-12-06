"""Optional prompt enhancement powered by the configured Prompt Assist LLM.

Replaces or complements the remote ComfyUI QwenVL-Mod enhancer by running
prompt rewriting in ForgeHub before a job is queued on RunPod (setting
enhance=False on the remote job so the worker skips QwenVL inference).
"""

from dataclasses import dataclass
import re
from typing import Any

from forgehub_backend.chat_proxy import CHAT_PROXY
from forgehub_backend.config import SETTINGS
from forgehub_backend.models import WorkflowMeta


@dataclass
class EnhanceResult:
    prompt: str
    used_vision: bool = False
    warning: str | None = None


_THINK_BLOCK_RE = re.compile(r"<think>[\s\S]*?</think>", re.IGNORECASE)
_FENCE_RE = re.compile(r"^```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)\n```$")
_LEADING_LABEL_RE = re.compile(r"^\*{0,2}\s*(?:enhanced\s+)?prompt\s*\*{0,2}\s*:\s*\*{0,2}\s*", re.IGNORECASE)


def clean_enhanced_prompt(raw: str) -> str:
    """Strip reasoning tags, code fences, labels, and outer quotes from an LLM reply."""
    text = _THINK_BLOCK_RE.sub("", raw or "").strip()
    fence = _FENCE_RE.match(text)
    if fence:
        text = fence.group(1).strip()
    text = _LEADING_LABEL_RE.sub("", text).strip()
    if len(text) >= 2 and text[0] == text[-1] and text[0] in ('"', "'", "“", "”"):
        text = text[1:-1].strip()
    return text


def _is_director(meta: WorkflowMeta) -> bool:
    return "director" in meta.id.lower()


def _is_image_workflow(meta: WorkflowMeta) -> bool:
    outs = {o.lower() for o in (meta.outputs or [])}
    return "image" in outs and "video" not in outs


def _is_tts_workflow(meta: WorkflowMeta) -> bool:
    outs = {o.lower() for o in (meta.outputs or [])}
    return "audio" in outs and "video" not in outs and "image" not in outs


def _is_edit_workflow(meta: WorkflowMeta, vl_preset: str) -> bool:
    wid = meta.id.lower()
    preset = vl_preset.lower()
    return (
        "edit" in wid
        or "turbo" in wid and "qwen21" in wid
        or "edit" in preset
        or "storyboard" in preset
    )


def build_enhancer_system_prompt(
    meta: WorkflowMeta,
    *,
    vl_preset: str = "",
    seconds: str | int | None = None,
    camera_tag: str = "",
    style_tag: str = "",
    style: str = "",
    has_images: bool = False,
) -> str:
    """Build a workflow-aware system prompt for automatic prompt enhancement."""
    wid = meta.id.lower()
    preset_low = (vl_preset or "").lower()
    dur = f"{seconds}s" if seconds not in (None, "") else ""

    if _is_tts_workflow(meta):
        return (
            "You are a script enhancer for text-to-speech generation. Polish the user's text "
            "into natural, well-paced spoken dialogue without visual descriptions or stage directions. "
            "Match the language of the input. Output ONLY the final spoken text — no explanations or quotes."
        )

    if _is_director(meta):
        return (
            "You are a multi-scene video director prompt enhancer. The user's prompt contains one scene idea "
            "per line. Enhance each line with vivid action, camera movement, lighting, and diegetic sound, "
            "while STRICTLY preserving the exact same number of lines (one enhanced scene per line, separated "
            "by a single newline). Keep character identity consistent across lines. Write in English. "
            "Output ONLY the enhanced lines — no numbering, no markdown, no commentary."
        )

    if wid.startswith("mmh3") and not _is_image_workflow(meta):
        mode_hint = "text-to-video"
        if "fl2va" in wid or "fl2va" in preset_low:
            mode_hint = "first-to-last frame video transition (smoothly bridge the first and last reference images)"
        elif "r2va" in wid or "r2va" in preset_low:
            mode_hint = "reference-to-video (preserve the identity/look of the subjects in the reference images)"
        elif "i2va" in wid or "i2va" in preset_low or has_images:
            mode_hint = "image-to-video (animate naturally from the attached reference image)"
        if "loop" in preset_low:
            mode_hint += ", designed as a seamless loop"

        dur_line = f"Target total duration: {dur}. Timestamps must fit within 00:00.000 to {dur}.\n" if dur else ""
        return (
            f"You are a prompt enhancer for MiniMax H3 ({mode_hint}) video+audio generation.\n"
            "Rewrite the user's idea into the structured MiniMax H3 specification verbatim:\n"
            "subject_definitions:\n"
            "<Subject N> for people/characters (use 'the person in <Picture N>' for reference images, "
            "preserving face/hair/outfit), <Picture N> for objects/artworks preserved exactly, "
            "<Environment N> for locations.\n\n"
            "summary: one concise paragraph describing the whole sequence.\n\n"
            "retention_analysis: one line per subject/picture/environment stating which shot it appears in "
            "and 'fully_preserved' or the allowed change.\n\n"
            "detailed_description: [Shot N] blocks with precise motion, camera movement, lighting, and "
            "timestamps (00:00.000). Put any spoken dialogue in [D]\"...\"[/D] tags, kept short for clean lip sync.\n\n"
            "overall_soundscape: diegetic sounds only (no music).\n\n"
            "non_diegetic_music: score description or N/A.\n\n"
            f"{dur_line}"
            "Write in English. Preserve the user's core intent faithfully. "
            "Output ONLY the final structured prompt — no preamble, no markdown fences, no commentary."
        )

    if wid.startswith("ltx"):
        mode_hint = "image-to-video" if has_images or "i2v" in preset_low or "fl2va" in wid else "text-to-video"
        if "loop" in wid or "loop" in preset_low:
            mode_hint = "seamless looping video across keyframes"
        elif "fl2va" in wid or "fl2va" in preset_low:
            mode_hint = "first-to-last frame video transition"
        dur_hint = f" lasting about {dur}" if dur else ""
        return (
            f"You are a cinematic prompt enhancer for LTX 2.5 ({mode_hint}) video+audio generation.\n"
            f"Expand the user's idea into a single rich, cohesive paragraph describing a continuous shot{dur_hint}: "
            "subject appearance, fluid physical motion, camera movement and lens feel, lighting, atmosphere, "
            "and natural diegetic sound (plus brief spoken dialogue in quotes if implied). "
            "Stay strictly faithful to the user's intent and any attached reference image(s). "
            "Write in English. Output ONLY the enhanced prompt paragraph — no headers, no quotes, no commentary."
        )

    if _is_image_workflow(meta):
        if _is_edit_workflow(meta, vl_preset) or has_images:
            return (
                "You are a prompt enhancer for AI image editing and reference-guided generation.\n"
                "Rewrite the user's request into clear, precise, vivid visual edit instructions: "
                "specify what changes (pose, outfit, lighting, environment, style) and what stays preserved "
                "(identity, face, composition). Refer to input images in plain words ('the first image', "
                "'the subject in the photo') rather than synthetic tags. "
                "Write in English. Output ONLY the final prompt — no preamble, no markdown, no commentary."
            )
        return (
            "You are a prompt enhancer for high-detail AI text-to-image generation.\n"
            "Expand the user's prompt into a vivid, natural-language visual description covering subject, "
            "pose/expression, clothing/details, environment, composition/framing, lighting, color palette, "
            "and photographic or artistic style. Preserve the user's exact intent. "
            "Write in English. Output ONLY the final prompt — no preamble, no markdown, no commentary."
        )

    return (
        "You are a prompt enhancer for AI media generation. Rewrite the user's prompt into a concise, "
        "vivid, detailed English prompt covering subject, action, framing, lighting, and mood. "
        "Output ONLY the final prompt — no preamble, no quotes, no commentary."
    )


def _build_user_message(
    prompt: str,
    *,
    vl_preset: str = "",
    seconds: str | int | None = None,
    camera_tag: str = "",
    style_tag: str = "",
    style: str = "",
    has_images: bool = False,
) -> str:
    hints: list[str] = []
    if vl_preset:
        hints.append(f"Preset: {vl_preset}")
    if seconds not in (None, ""):
        hints.append(f"Duration: {seconds}s")
    if camera_tag and camera_tag.lower() != "none":
        hints.append(f"Camera: {camera_tag}")
    if style_tag and style_tag.lower() != "none":
        hints.append(f"Style tag: {style_tag}")
    if style and style.lower() != "none":
        hints.append(f"Style: {style}")
    if has_images:
        hints.append("Reference image(s) attached — ground visual details in them.")

    header = ("\n".join(hints) + "\n\n") if hints else ""
    return f"{header}User prompt:\n{prompt.strip()}"


async def enhance_prompt(
    prompt: str,
    meta: WorkflowMeta,
    *,
    vl_preset: str = "",
    seconds: str | int | None = None,
    camera_tag: str = "",
    style_tag: str = "",
    style: str = "",
    images: list[str] | None = None,
    use_vision: bool | None = None,
    model: str = "",
) -> EnhanceResult:
    """Enhance a prompt via the configured Prompt Assist LLM."""
    raw_prompt = (prompt or "").strip()
    if not raw_prompt:
        return EnhanceResult(prompt="", used_vision=False, warning=None)

    send_images = SETTINGS.enhancer_send_images if use_vision is None else bool(use_vision)
    active_images = list(images or []) if send_images else []
    has_images = bool(active_images)

    system_prompt = build_enhancer_system_prompt(
        meta,
        vl_preset=vl_preset,
        seconds=seconds,
        camera_tag=camera_tag,
        style_tag=style_tag,
        style=style,
        has_images=has_images,
    )
    user_message = _build_user_message(
        raw_prompt,
        vl_preset=vl_preset,
        seconds=seconds,
        camera_tag=camera_tag,
        style_tag=style_tag,
        style=style,
        has_images=has_images,
    )
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_message},
    ]

    content, used_vision, warning = await CHAT_PROXY.complete_llm(
        messages=messages,
        images=active_images,
        model=model,
        temperature=0.7,
    )
    cleaned = clean_enhanced_prompt(content)
    if not cleaned:
        raise RuntimeError("Prompt Assist returned an empty enhanced prompt.")
    return EnhanceResult(prompt=cleaned, used_vision=used_vision, warning=warning)
