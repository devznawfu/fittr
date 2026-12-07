"""Zero-shot garment classification (CLAUDE.md sections 7.3 and 10.1).

The model is pretrained OpenFashionCLIP; we do not train it. We compare the
image with text prompts and take the best match. This module holds the label
table and the pure decision rules, so they are testable without the model and
reusable by /api/capture/check (Phase 4b)."""
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence

import numpy as np

REVIEW_THRESHOLD = 0.55
LOGIT_SCALE = 100.0
PROMPT_TEMPLATES = ("a photo of a {}", "a product photo of a {}, laid flat")


@dataclass(frozen=True)
class Label:
    category: str
    subcategory: str
    text: str


LABELS: Sequence[Label] = (
    Label("upperwear", "t-shirt", "t-shirt"),
    Label("upperwear", "shirt", "button-up shirt"),
    Label("upperwear", "polo shirt", "polo shirt"),
    Label("upperwear", "tank top", "tank top"),
    Label("upperwear", "sweater", "knit sweater"),
    Label("upperwear", "hoodie", "hoodie"),
    Label("upperwear", "sweatshirt", "crewneck sweatshirt"),
    Label("lowerwear", "jeans", "pair of jeans"),
    Label("lowerwear", "pants", "pair of trousers"),
    Label("lowerwear", "shorts", "pair of shorts"),
    Label("lowerwear", "skirt", "skirt"),
    Label("footwear", "sneakers", "pair of sneakers"),
    Label("footwear", "boots", "pair of boots"),
    Label("footwear", "sandals", "pair of sandals"),
    Label("footwear", "dress shoes", "pair of leather dress shoes"),
    Label("footwear", "socks", "pair of socks"),
    Label("outerwear", "jacket", "jacket"),
    Label("outerwear", "coat", "long coat"),
    Label("outerwear", "denim jacket", "denim jacket"),
    Label("outerwear", "blazer", "blazer"),
    Label("outerwear", "raincoat", "raincoat"),
    Label("accessories", "cap", "baseball cap"),
    Label("accessories", "beanie", "beanie hat"),
    Label("accessories", "scarf", "scarf"),
    Label("accessories", "bag", "bag"),
    Label("accessories", "belt", "belt"),
)

# The onboarding styles (frontend onboarding.js), so the engine's style
# tiebreak has real tags to match.
STYLES: Dict[str, str] = {
    "minimalist": "minimalist clothing with clean lines",
    "casual": "casual everyday clothing",
    "smart-casual": "smart casual clothing",
    "streetwear": "streetwear clothing",
    "classic": "classic tailored clothing",
    "vintage": "vintage retro clothing",
}


@dataclass
class Classification:
    category: str
    subcategory: str
    confidence: float
    style_tags: List[str] = field(default_factory=list)

    @property
    def needs_review(self) -> bool:
        return self.confidence < REVIEW_THRESHOLD


def softmax(similarities: np.ndarray) -> np.ndarray:
    logits = LOGIT_SCALE * np.asarray(similarities, dtype=np.float64)
    logits -= logits.max()
    exp = np.exp(logits)
    return exp / exp.sum()


def select_label(probabilities: Sequence[float], hint: Optional[str] = None,
                 subcategories: Optional[Sequence[str]] = None) -> Classification:
    """Category = the one with the most probability mass (similar labels like
    t-shirt and polo shirt don't split the vote); confidence = that mass.
    With a valid category hint, the hint is the category, the subcategory is
    the best label inside it, and the confidence is the hint's mass.
    `subcategories` (a guided-capture family, e.g. Socks -> socks only) further
    limits the subcategory; members outside the category are ignored."""
    probs = np.asarray(probabilities, dtype=np.float64)
    mass: Dict[str, float] = {}
    for label, p in zip(LABELS, probs):
        mass[label.category] = mass.get(label.category, 0.0) + float(p)
    category = hint if hint in mass else max(mass, key=mass.get)
    candidates = [i for i, label in enumerate(LABELS) if label.category == category]
    if subcategories:
        in_family = [i for i in candidates if LABELS[i].subcategory in subcategories]
        candidates = in_family or candidates
    best = max(candidates, key=lambda i: probs[i])
    return Classification(category, LABELS[best].subcategory, round(mass[category], 4))


def top_styles(probabilities: Sequence[float], n: int = 2) -> List[str]:
    names = list(STYLES)
    order = np.argsort(-np.asarray(probabilities, dtype=np.float64))
    return [names[i] for i in order[:n]]
