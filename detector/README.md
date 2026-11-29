# X-ray detector

Marks areas worth a closer look on a panoramic dental X-ray: possible caries, possible periapical lesions and impacted teeth. It runs on this machine with ONNX Runtime, with no PyTorch and no server: the API starts `detect.py` for each image (about 0.2 seconds) and reads the boxes it prints.

## Set up

```sh
cd detector
python3.13 -m venv .venv
.venv/bin/pip install -r requirements.txt
curl -L -o model.onnx https://huggingface.co/liodon-ai/dental-panoramic-detector/resolve/main/best.onnx
```

The API looks for this folder at `../detector` from `api/`; set `DETECTOR_DIR` in `api/.env` to move it.

Try it on its own:

```sh
.venv/bin/python detect.py < ../db/sample-xrays/panoramic-1.jpg
```

## What it is and is not

- The model is [liodon-ai/dental-panoramic-detector](https://huggingface.co/liodon-ai/dental-panoramic-detector), a YOLO11n detector, licensed CC BY-NC 4.0 (non-commercial).
- It reads panoramic X-rays only. The API refuses other kinds.
- It does not say which tooth a box is on.
- Measured here on the 50 labelled DENTEX validation images, at the thresholds in `detect.py`: 84 of the 182 labelled findings were marked (recall 0.46), and 84 of the 121 boxes it drew matched a label (precision 0.69). A box counted as a match when it overlapped a label of the same kind by at least 0.3 IoU, with caries and deep caries treated as one kind.
- So it misses about half of what is there. The page presents its boxes as a prompt to compare against the student's own reading, never as a diagnosis.
