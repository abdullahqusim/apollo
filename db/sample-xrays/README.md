# Sample panoramic X-rays

Eight images from the validation set of [DENTEX](https://huggingface.co/datasets/ibrahimhamamci/DENTEX) (Hamamci et al., 2023, [arXiv:2305.19112](https://arxiv.org/abs/2305.19112)), licensed CC BY-NC-SA 4.0. They are converted from PNG to JPEG and otherwise unchanged. They are open research data, not records of anyone in this system.

`db/seed_xrays.py` files them under demo appointments. The readings it types in for the past visits are DENTEX's own labels for each image.

| File | DENTEX file | Chosen because |
|---|---|---|
| `panoramic-1.jpg` | `val_32.png` | The detector's 4 boxes match all 4 labels |
| `panoramic-2.jpg` | `val_38.png` | 4 of 5 labels marked, nothing wrong |
| `panoramic-3.jpg` | `val_6.png` | 3 of 4 labels marked, nothing wrong |
| `panoramic-4.jpg` | `val_3.png` | 1 of 1 |
| `panoramic-5.jpg` | `val_18.png` | 2 of 3 |
| `panoramic-6.jpg` | `val_19.png` | 1 of 2 |
| `panoramic-7.jpg` | `val_5.png` | 1 of 2 |
| `panoramic-8.jpg` | `val_17.png` | Nothing labelled and nothing marked |

These were picked for a clean demo. The detector's results over all 50 validation images are in `detector/README.md`.
