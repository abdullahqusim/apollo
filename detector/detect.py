"""Finds caries, periapical lesions and impacted teeth on a panoramic dental X-ray.

Reads one image (PNG, JPEG or WebP) from standard input and prints JSON:

    {"findings": [{"label": "caries", "confidence": 0.69, "x": 0.41, "y": 0.52, "w": 0.05, "h": 0.14}]}

`x`, `y`, `w` and `h` are the box's top-left corner and size as fractions of the
image's width and height, so the page can draw them at any display size.

The model is a small YOLO detector run with ONNX Runtime; nothing leaves this
machine. Its output is a prompt to look closer, not a diagnosis.
"""

import io
import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

MODEL = Path(__file__).with_name("model.onnx")
LABELS = ["caries", "periapical_lesion", "impacted_tooth"]
SIZE = 640
# The thresholds the model's authors recommend; lower ones over-report caries.
MIN_CONFIDENCE = 0.45
MAX_OVERLAP = 0.35


def overlap(box, others):
    """Intersection over union of one box with each of the others."""
    x1, y1 = np.maximum(box[0], others[:, 0]), np.maximum(box[1], others[:, 1])
    x2, y2 = np.minimum(box[2], others[:, 2]), np.minimum(box[3], others[:, 3])
    shared = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
    area = (box[2] - box[0]) * (box[3] - box[1])
    areas = (others[:, 2] - others[:, 0]) * (others[:, 3] - others[:, 1])
    return shared / (area + areas - shared + 1e-9)


def detect(image):
    width, height = image.size
    # Fit the image inside a grey square, as the model was trained.
    scale = min(SIZE / width, SIZE / height)
    fitted = image.resize((round(width * scale), round(height * scale)), Image.BILINEAR)
    left, top = (SIZE - fitted.width) // 2, (SIZE - fitted.height) // 2
    square = Image.new("RGB", (SIZE, SIZE), (114, 114, 114))
    square.paste(fitted, (left, top))
    pixels = np.asarray(square, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0

    session = ort.InferenceSession(str(MODEL), providers=["CPUExecutionProvider"])
    output = session.run(None, {session.get_inputs()[0].name: pixels})[0]
    rows = output[0].T  # one row per candidate: centre x, centre y, width, height, a score per label
    labels, scores = rows[:, 4:].argmax(1), rows[:, 4:].max(1)
    confident = scores >= MIN_CONFIDENCE
    rows, labels, scores = rows[confident], labels[confident], scores[confident]
    boxes = np.stack(
        [
            rows[:, 0] - rows[:, 2] / 2,
            rows[:, 1] - rows[:, 3] / 2,
            rows[:, 0] + rows[:, 2] / 2,
            rows[:, 1] + rows[:, 3] / 2,
        ],
        axis=1,
    )

    # Keep the most confident box and drop others of the same label that overlap it.
    remaining, kept = scores.argsort()[::-1], []
    while remaining.size:
        best, rest = remaining[0], remaining[1:]
        kept.append(best)
        if not rest.size:
            break
        duplicate = (labels[rest] == labels[best]) & (overlap(boxes[best], boxes[rest]) > MAX_OVERLAP)
        remaining = rest[~duplicate]

    findings = []
    for index in kept:
        # Back from the square to the original image, then to fractions of it.
        x1, y1, x2, y2 = (boxes[index] - [left, top, left, top]) / scale
        x1, x2 = max(0.0, x1) / width, min(float(width), x2) / width
        y1, y2 = max(0.0, y1) / height, min(float(height), y2) / height
        findings.append(
            {
                "label": LABELS[labels[index]],
                "confidence": round(float(scores[index]), 2),
                "x": round(float(x1), 4),
                "y": round(float(y1), 4),
                "w": round(float(x2 - x1), 4),
                "h": round(float(y2 - y1), 4),
            }
        )
    return findings


if __name__ == "__main__":
    picture = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGB")
    json.dump({"findings": detect(picture)}, sys.stdout)
