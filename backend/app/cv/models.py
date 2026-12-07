"""SAM2 + OpenFashionCLIP, loaded once per process.

Heavy imports (torch, transformers, open_clip) happen only inside this module's
functions, so the API and the tests start without them. Weights are read with
local_files_only: nothing downloads during a request or a demo. Download them
once with `flask cv-download`."""
import logging
import threading
from pathlib import Path
from typing import Optional, Sequence, Tuple

import numpy as np
from PIL import Image

from app.cv.capture import CAPTURE_PROMPTS
from app.cv.classify import LABELS, PROMPT_TEMPLATES, STYLES, Classification, select_label, softmax, top_styles

logger = logging.getLogger("fittr.cv.models")

SAM2_REPO = "facebook/sam2.1-hiera-tiny"
OPENFASHIONCLIP_URL = (
    "https://github.com/aimagelab/open-fashion-clip/releases/download/open-fashion-clip/finetuned_clip.pt"
)
OPENFASHIONCLIP_FILE = "openfashionclip.pt"
CLIP_ARCH = "ViT-B-32"
REQUIRED_PACKAGES = ("torch", "transformers", "open_clip")


def hf_cache_dir(model_dir: Path) -> Path:
    return Path(model_dir) / "hf"


def openfashionclip_path(model_dir: Path) -> Path:
    return Path(model_dir) / OPENFASHIONCLIP_FILE


def sam2_is_cached(model_dir: Path) -> bool:
    repo_dir = hf_cache_dir(model_dir) / ("models--" + SAM2_REPO.replace("/", "--"))
    return any(repo_dir.glob("snapshots/*/config.json"))


class FashionModels:
    """The real CV models. One instance per process; calls are serialized
    (the local thread pool has 3 threads and there is one GPU)."""

    def __init__(self, model_dir: Path, device: Optional[str] = None):
        import open_clip
        import torch
        from transformers import Sam2Model, Sam2Processor

        self._torch = torch
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        self._lock = threading.Lock()
        cache = str(hf_cache_dir(model_dir))

        self._sam_processor = Sam2Processor.from_pretrained(SAM2_REPO, cache_dir=cache, local_files_only=True)
        self._sam = Sam2Model.from_pretrained(SAM2_REPO, cache_dir=cache, local_files_only=True).to(self.device).eval()

        clip, _, preprocess = open_clip.create_model_and_transforms(CLIP_ARCH)
        checkpoint = torch.load(openfashionclip_path(model_dir), map_location="cpu", weights_only=True)
        clip.load_state_dict(checkpoint["CLIP"])
        self._clip = clip.eval().requires_grad_(False).to(self.device)
        self._preprocess = preprocess
        self._tokenizer = open_clip.get_tokenizer(CLIP_ARCH)

        self._label_features = self._text_features([label.text for label in LABELS], PROMPT_TEMPLATES)
        self._style_features = self._text_features(list(STYLES.values()), ("a photo of {}",))
        # Guided capture check 6: the section 10.1 prompts, used as written.
        self._capture_features = self._text_features(list(CAPTURE_PROMPTS), ("{}",))
        # One throwaway image pass at load: the first real one would otherwise
        # pay CUDA's kernel set-up (~0.7 s) and miss the capture check's 500 ms.
        self.embed(Image.new("RGB", (224, 224), (200, 200, 200)))
        logger.info(f"CV models loaded on {self.device}: {SAM2_REPO} + OpenFashionCLIP ({CLIP_ARCH})")

    def _text_features(self, texts: Sequence[str], templates: Sequence[str]) -> np.ndarray:
        """One normalized text vector per label: the mean over prompt templates."""
        torch = self._torch
        rows = []
        with torch.inference_mode():
            for text in texts:
                tokens = self._tokenizer([t.format(text) for t in templates]).to(self.device)
                feats = self._clip.encode_text(tokens).float()
                feats = feats / feats.norm(dim=-1, keepdim=True)
                mean = feats.mean(dim=0)
                rows.append((mean / mean.norm()).cpu().numpy())
        return np.stack(rows)

    def segment(self, rgb: np.ndarray, box: Tuple[int, int, int, int]) -> np.ndarray:
        """SAM2 with a box prompt; of its 3 masks, the one with the highest
        predicted IoU. Returns an (h, w) bool mask at the image's size."""
        torch = self._torch
        with self._lock, torch.inference_mode():
            inputs = self._sam_processor(
                images=Image.fromarray(rgb), input_boxes=[[list(box)]], return_tensors="pt"
            ).to(self.device)
            outputs = self._sam(**inputs, multimask_output=True)
            masks = self._sam_processor.post_process_masks(outputs.pred_masks.cpu(), inputs["original_sizes"])[0]
            scores = outputs.iou_scores.float().cpu()[0, 0]
            return masks[0, int(scores.argmax())].numpy().astype(bool)

    def embed(self, image: Image.Image) -> np.ndarray:
        """OpenFashionCLIP image embedding, L2-normalized, 512-d."""
        torch = self._torch
        with self._lock, torch.inference_mode():
            pixels = self._preprocess(image.convert("RGB")).unsqueeze(0).to(self.device)
            feats = self._clip.encode_image(pixels).float()[0]
            return (feats / feats.norm()).cpu().numpy()

    def classify(self, embedding: np.ndarray, hint: Optional[str] = None,
                 subcategories: Optional[Sequence[str]] = None) -> Classification:
        result = select_label(softmax(self._label_features @ embedding), hint, subcategories)
        result.style_tags = top_styles(softmax(self._style_features @ embedding))
        return result

    def capture_probabilities(self, image: Image.Image) -> np.ndarray:
        """Check 6: probability per capture type (CAPTURE_TYPES order) for a
        whole camera frame. One forward pass, no segmentation (< 500 ms)."""
        return softmax(self._capture_features @ self.embed(image))


def download_weights(model_dir: Path, log=print) -> None:
    """`flask cv-download`: SAM2 into the Hugging Face cache under model_dir,
    OpenFashionCLIP from the authors' GitHub release."""
    import requests
    from huggingface_hub import snapshot_download

    model_dir = Path(model_dir)
    model_dir.mkdir(parents=True, exist_ok=True)

    log(f"SAM2: {SAM2_REPO} -> {hf_cache_dir(model_dir)}")
    snapshot_download(SAM2_REPO, cache_dir=str(hf_cache_dir(model_dir)))

    target = openfashionclip_path(model_dir)
    if target.exists():
        log(f"OpenFashionCLIP: already at {target}")
        return
    log(f"OpenFashionCLIP: {OPENFASHIONCLIP_URL} -> {target}")
    partial = target.with_suffix(".part")
    with requests.get(OPENFASHIONCLIP_URL, stream=True, timeout=30) as resp:
        resp.raise_for_status()
        with open(partial, "wb") as fh:
            for chunk in resp.iter_content(chunk_size=1 << 20):
                fh.write(chunk)
    partial.replace(target)
    log("Done.")
