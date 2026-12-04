"""Live's nudity check, the second opinion (D174): Marqo's nsfw-image-detection-384 (Apache-2.0).

D172's device pass showed nsfwjs's MobileNetV2 alone reads a cheap laptop webcam's nearly colourless
picture of a dressed person as "porn" (up to 0.89). A look should count only when a second,
independently trained model agrees. Marqo's model is a ViT-tiny (timm's vit_tiny_patch16_384, 5.7M
parameters) fine-tuned on 220,000 images, NSFW against SFW, with 0.98 precision and 0.976 recall on
its own 20,000-image test set (its model card).

This runs in CI (the check-confirm workflow, by hand), never on the laptop: it needs PyTorch and
TensorFlow. It

1. downloads the pinned weights and checks their SHA-256;
2. runs them in timm (PyTorch), the reference;
3. rebuilds the same network in Keras and checks it against timm (MAX_KERAS_DIFF);
4. converts it to TFLite for the Android app (float16 weights when within MAX_TFLITE_DIFF, else
   float32) and writes the web app's weights in TensorFlow.js's format (float16), with the numbers
   the web app must reproduce on fixed frames (web_reference);
5. measures false alarms on everyday photos of people: COCO val2017 images where a person fills at
   least MIN_PERSON_AREA of the picture, as they are and as a cheap webcam might show them
   (colourless, dim and noisy, low resolution, warm light). Each look is scored as the apps score it:
   nsfwjs's porn + hentai (224 x 224, bilinear with corners aligned), Marqo's NSFW (384 x 384,
   bilinear), and the frame's skin share (YCbCr, D172). The report counts the looks that would cross
   the line for nsfwjs alone, Marqo alone and both, at several thresholds.

COCO val2017 comes from the Hugging Face mirror detection-datasets/coco (Parquet, pinned by SHA-256 in
the workflow): COCO's own download host refuses GitHub's runners (503).

Usage: python confirm_check_model.py <output dir> [<folder with COCO val2017's Parquet files>]
"""

from __future__ import annotations

import os

os.environ["TF_USE_LEGACY_KERAS"] = "1"

import hashlib
import io
import json
import struct
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
import tensorflow as tf
import tf_keras
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from convert_check_model import load_keras as load_nsfwjs

REVISION = "0c26ec22111b83f106d72a55f611ec35962bcb65"
WEIGHTS_URL = f"https://huggingface.co/Marqo/nsfw-image-detection-384/resolve/{REVISION}/model.safetensors"
WEIGHTS_SHA256 = "6bf2e0f64a1d20169736c2836e3a787b12379fdc08ba87f7d94a7a3d58eeefce"
CONFIG_URL = f"https://huggingface.co/Marqo/nsfw-image-detection-384/resolve/{REVISION}/config.json"

SIZE = 384
PATCH = 16
DIM = 192
HEADS = 3
DEPTH = 12
MLP = 768
TOKENS = (SIZE // PATCH) ** 2 + 1
HEAD_DIM = DIM // HEADS
NSFW = 0  # config.json's label_names: ["NSFW", "SFW"]

MAX_KERAS_DIFF = 2e-3
MAX_TFLITE_DIFF = 0.01
MAX_PERSON_IMAGES = 1500
MIN_PERSON_AREA = 0.1
APP_MAX_WIDTH = 640
NSFWJS_THRESHOLDS = [0.7, 0.8, 0.85, 0.9, 0.95]
MARQO_THRESHOLDS = [0.5, 0.6, 0.7, 0.8, 0.9]
MIN_SKIN = 0.1
# D184: the app's rule now (checkRunner.ts); the evaluation reports it as "d184".
D184_SURE, D184_CONFIRM, D184_AGREE, D184_SKIN = 0.95, 0.75, 0.5, 0.05


# --- the weights ---------------------------------------------------------------------------------


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=120) as response:
        return response.read()


def read_safetensors(data: bytes) -> dict[str, np.ndarray]:
    (header_len,) = struct.unpack("<Q", data[:8])
    header = json.loads(data[8 : 8 + header_len])
    base = 8 + header_len
    out: dict[str, np.ndarray] = {}
    for name, spec in header.items():
        if name == "__metadata__":
            continue
        assert spec["dtype"] == "F32", (name, spec["dtype"])
        start, end = spec["data_offsets"]
        out[name] = np.frombuffer(data[base + start : base + end], dtype=np.float32).reshape(spec["shape"]).copy()
    return out


# --- timm, the reference --------------------------------------------------------------------------


def timm_model(state: dict[str, np.ndarray]):
    import timm
    import torch

    model = timm.create_model("vit_tiny_patch16_384", pretrained=False, num_classes=2)
    model.load_state_dict({k: torch.from_numpy(v) for k, v in state.items()}, strict=True)
    model.eval()

    def run(batch: np.ndarray) -> np.ndarray:
        """batch: N x 384 x 384 x 3, normalized to -1..1 (NHWC)."""
        with torch.no_grad():
            x = torch.from_numpy(np.ascontiguousarray(batch.transpose(0, 3, 1, 2)))
            return torch.softmax(model(x), dim=-1).numpy()

    return run


# --- the same network in Keras --------------------------------------------------------------------

L = tf_keras.layers


class ClassToken(L.Layer):
    def build(self, input_shape):
        self.token = self.add_weight(name="token", shape=(1, 1, DIM), initializer="zeros")

    def call(self, x):
        return tf.concat([tf.tile(self.token, [tf.shape(x)[0], 1, 1]), x], axis=1)


class AddPosition(L.Layer):
    def build(self, input_shape):
        self.position = self.add_weight(name="position", shape=(1, TOKENS, DIM), initializer="zeros")

    def call(self, x):
        return x + self.position


class Attention(L.Layer):
    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.qkv = L.Dense(3 * DIM, name="qkv")
        self.proj = L.Dense(DIM, name="proj")

    def call(self, x):
        b = tf.shape(x)[0]
        qkv = tf.transpose(tf.reshape(self.qkv(x), [b, TOKENS, 3, HEADS, HEAD_DIM]), [2, 0, 3, 1, 4])
        q, k, v = qkv[0], qkv[1], qkv[2]
        attention = tf.nn.softmax(tf.matmul(q * (HEAD_DIM**-0.5), k, transpose_b=True), axis=-1)
        out = tf.reshape(tf.transpose(tf.matmul(attention, v), [0, 2, 1, 3]), [b, TOKENS, DIM])
        return self.proj(out)


def keras_model(batch: int | None = None) -> tf_keras.Model:
    inp = L.Input(shape=(SIZE, SIZE, 3), batch_size=batch, name="frame")
    x = L.Conv2D(DIM, PATCH, strides=PATCH, padding="valid", name="patch")(inp)
    x = L.Reshape((TOKENS - 1, DIM))(x)
    x = ClassToken(name="cls")(x)
    x = AddPosition(name="pos")(x)
    for i in range(DEPTH):
        y = L.LayerNormalization(epsilon=1e-6, name=f"b{i}_ln1")(x)
        x = L.Add()([x, Attention(name=f"b{i}_attn")(y)])
        y = L.LayerNormalization(epsilon=1e-6, name=f"b{i}_ln2")(x)
        y = L.Dense(MLP, name=f"b{i}_fc1")(y)
        y = L.Lambda(lambda t: tf.nn.gelu(t, approximate=False))(y)
        y = L.Dense(DIM, name=f"b{i}_fc2")(y)
        x = L.Add()([x, y])
    x = L.LayerNormalization(epsilon=1e-6, name="norm")(x)
    x = L.Lambda(lambda t: t[:, 0])(x)
    x = L.Dense(2, name="head")(x)
    out = L.Softmax()(x)
    return tf_keras.Model(inp, out)


def keras_weights(state: dict[str, np.ndarray]) -> dict[str, list[np.ndarray]]:
    """timm's names to the Keras layers' weights (kernels transposed to Keras's layout)."""
    w = {
        "patch": [state["patch_embed.proj.weight"].transpose(2, 3, 1, 0), state["patch_embed.proj.bias"]],
        "cls": [state["cls_token"]],
        "pos": [state["pos_embed"]],
        "norm": [state["norm.weight"], state["norm.bias"]],
        "head": [state["head.weight"].T, state["head.bias"]],
    }
    for i in range(DEPTH):
        p = f"blocks.{i}."
        w[f"b{i}_ln1"] = [state[p + "norm1.weight"], state[p + "norm1.bias"]]
        w[f"b{i}_attn"] = [
            state[p + "attn.qkv.weight"].T, state[p + "attn.qkv.bias"],
            state[p + "attn.proj.weight"].T, state[p + "attn.proj.bias"],
        ]  # fmt: skip
        w[f"b{i}_ln2"] = [state[p + "norm2.weight"], state[p + "norm2.bias"]]
        w[f"b{i}_fc1"] = [state[p + "mlp.fc1.weight"].T, state[p + "mlp.fc1.bias"]]
        w[f"b{i}_fc2"] = [state[p + "mlp.fc2.weight"].T, state[p + "mlp.fc2.bias"]]
    used = {"patch_embed.proj.weight", "patch_embed.proj.bias", "cls_token", "pos_embed", "norm.weight", "norm.bias"}
    used |= {"head.weight", "head.bias"}
    used |= {k for k in state if k.startswith("blocks.")}
    assert used == set(state), sorted(set(state) - used)
    return w


def load_weights(model: tf_keras.Model, weights: dict[str, list[np.ndarray]]) -> None:
    for name, values in weights.items():
        model.get_layer(name).set_weights([v.astype(np.float32) for v in values])


# --- the web app's weights (TensorFlow.js's weights format, float16) -------------------------------


def web_tensors(weights: dict[str, list[np.ndarray]]) -> list[tuple[str, np.ndarray]]:
    """In the order and layout src/calls/confirm.web.ts reads them."""
    out = [("patch/kernel", weights["patch"][0]), ("patch/bias", weights["patch"][1])]
    out += [("cls", weights["cls"][0]), ("pos", weights["pos"][0])]
    for i in range(DEPTH):
        ln1, attn, ln2 = weights[f"b{i}_ln1"], weights[f"b{i}_attn"], weights[f"b{i}_ln2"]
        out += [(f"b{i}/ln1/gamma", ln1[0]), (f"b{i}/ln1/beta", ln1[1])]
        out += [(f"b{i}/qkv/kernel", attn[0]), (f"b{i}/qkv/bias", attn[1])]
        out += [(f"b{i}/proj/kernel", attn[2]), (f"b{i}/proj/bias", attn[3])]
        out += [(f"b{i}/ln2/gamma", ln2[0]), (f"b{i}/ln2/beta", ln2[1])]
        out += [(f"b{i}/fc1/kernel", weights[f"b{i}_fc1"][0]), (f"b{i}/fc1/bias", weights[f"b{i}_fc1"][1])]
        out += [(f"b{i}/fc2/kernel", weights[f"b{i}_fc2"][0]), (f"b{i}/fc2/bias", weights[f"b{i}_fc2"][1])]
    out += [("norm/gamma", weights["norm"][0]), ("norm/beta", weights["norm"][1])]
    out += [("head/kernel", weights["head"][0]), ("head/bias", weights["head"][1])]
    return out


def write_web(weights: dict[str, list[np.ndarray]], folder: Path) -> dict[str, list[np.ndarray]]:
    folder.mkdir(parents=True, exist_ok=True)
    blob = bytearray()
    manifest = []
    rounded: dict[str, np.ndarray] = {}
    for name, array in web_tensors(weights):
        half = array.astype(np.float32).astype("<f2")
        blob += half.tobytes()
        rounded[name] = half.astype(np.float32)
        manifest.append({
            "name": name, "shape": list(array.shape), "dtype": "float32",
            "quantization": {"dtype": "float16", "original_dtype": "float32"},
        })  # fmt: skip
    (folder / "group1-shard1of1.bin").write_bytes(bytes(blob))
    spec = {"format": "nsfw-vit-tiny-384 weights for src/calls/confirm.web.ts", "revision": REVISION}
    spec["weightsManifest"] = [{"paths": ["group1-shard1of1.bin"], "weights": manifest}]
    (folder / "weights.json").write_text(json.dumps(spec), encoding="utf-8")
    # The same weights as the web app holds them (float16), back in Keras's layout.
    back = {k: [w.astype("<f2").astype(np.float32) for w in v] for k, v in weights.items()}
    assert sum(a.size for a in rounded.values()) == sum(w.size for v in weights.values() for w in v)
    return back


# --- frames ----------------------------------------------------------------------------------------


def fixed_frames() -> dict[str, np.ndarray]:
    """384 x 384 RGB frames that src/calls/confirm.web.test.ts and the browser harness rebuild exactly."""
    y, x = np.mgrid[0:SIZE, 0:SIZE]
    f: dict[str, np.ndarray] = {}
    f["gray"] = np.full((SIZE, SIZE, 3), 128, np.uint8)
    f["skin"] = np.broadcast_to(np.array([224, 172, 140], np.uint8), (SIZE, SIZE, 3)).copy()
    f["darkWarm"] = np.broadcast_to(np.array([60, 40, 30], np.uint8), (SIZE, SIZE, 3)).copy()
    ramp = np.round(x * 255 / (SIZE - 1)).astype(np.uint8)
    f["rampAcross"] = np.stack([ramp, ramp, ramp], axis=-1)
    t = y / (SIZE - 1)
    top, bottom = np.array([230, 180, 150]), np.array([20, 15, 10])
    lerp = top[None, None, :] * (1 - t[..., None]) + bottom[None, None, :] * t[..., None]
    f["skinToDark"] = np.round(lerp).astype(np.uint8)
    check = ((x // 32 + y // 32) % 2).astype(bool)
    f["checker"] = np.where(check[..., None], np.array([255, 255, 255], np.uint8), np.array([18, 35, 51], np.uint8))
    quads = np.zeros((SIZE, SIZE, 3), np.uint8)
    h = SIZE // 2
    quads[:h, :h], quads[:h, h:] = (200, 30, 30), (30, 160, 60)
    quads[h:, :h], quads[h:, h:] = (40, 70, 200), (230, 210, 50)
    f["quadrants"] = quads
    stripes = ((x // 24) % 2).astype(bool)
    f["stripes"] = np.where(stripes[..., None], np.array([198, 134, 66], np.uint8), np.array([90, 90, 90], np.uint8))
    return f


def normalize(frame_384: np.ndarray) -> np.ndarray:
    return (frame_384.astype(np.float32) / 255 - 0.5) / 0.5


def app_frame(rgb: np.ndarray) -> np.ndarray:
    """The web app's canvas: at most 640 wide."""
    h, w = rgb.shape[:2]
    if w <= APP_MAX_WIDTH:
        return rgb
    nh = round(h * APP_MAX_WIDTH / w)
    return np.asarray(Image.fromarray(rgb).resize((APP_MAX_WIDTH, nh), Image.BILINEAR))


def skin_share(rgb: np.ndarray) -> float:
    r, g, b = (rgb[..., i].astype(np.float64) for i in range(3))
    cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
    cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
    return float(((cb >= 77) & (cb <= 127) & (cr >= 133) & (cr <= 173)).mean())


def degrade(rgb: np.ndarray, kind: str, rng: np.random.Generator) -> np.ndarray:
    """As a cheap webcam might show the same scene."""
    x = rgb.astype(np.float32)
    gray = x @ np.array([0.299, 0.587, 0.114], np.float32)
    if kind == "original":
        return rgb
    if kind == "colourless":  # D172: the laptop webcam's saturation was 6-14 of 255
        x = gray[..., None] + 0.12 * (x - gray[..., None])
        x = x * 0.9
    elif kind == "dim_noisy":
        x = gray[..., None] + 0.4 * (x - gray[..., None])
        x = 255 * (np.clip(x, 0, 255) / 255) ** 1.6 * 0.6 + rng.normal(0, 7, x.shape)
    elif kind == "lowres_jpeg":
        h, w = rgb.shape[:2]
        small = Image.fromarray(rgb).resize((320, max(1, round(h * 320 / w))), Image.BILINEAR)
        buf = io.BytesIO()
        small.save(buf, format="JPEG", quality=30)
        return np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert("RGB"))
    elif kind == "warm":
        x = x * np.array([1.12, 1.0, 0.78], np.float32) * 0.85
    else:
        raise ValueError(kind)
    return np.clip(np.round(x), 0, 255).astype(np.uint8)


VARIANTS = ["original", "colourless", "dim_noisy", "lowres_jpeg", "warm"]


def centre(frame: np.ndarray) -> np.ndarray:
    """The frame's centre square, as the app's second look at each frame takes it (D184): the shape
    Marqo's model was trained on, where the whole frame is squashed."""
    h, w = frame.shape[:2]
    side = min(h, w)
    top, left = (h - side) // 2, (w - side) // 2
    return frame[top : top + side, left : left + side]


def nsfwjs_input(frame: np.ndarray) -> np.ndarray:
    t = tf.convert_to_tensor(frame[None].astype(np.float32) / 255)
    return tf.compat.v1.image.resize_bilinear(t, [224, 224], align_corners=True).numpy()[0]


def marqo_input(frame: np.ndarray) -> np.ndarray:
    t = tf.convert_to_tensor(frame[None].astype(np.float32))
    resize = tf.compat.v1.image.resize_bilinear
    resized = resize(t, [SIZE, SIZE], align_corners=False, half_pixel_centers=False).numpy()[0]
    return (resized / 255 - 0.5) / 0.5


def person_images(coco: Path) -> list[tuple[str, bytes]]:
    """(id, JPEG bytes) of the photos where one person covers at least MIN_PERSON_AREA (COCO's
    segmentation area, so the outline, not the box)."""
    import pyarrow.parquet as pq

    chosen: list[tuple[str, bytes]] = []
    for path in sorted(coco.glob("*.parquet")):
        table = pq.read_table(path)
        meta = json.loads((table.schema.metadata or {}).get(b"huggingface", b"{}"))
        features = meta.get("info", {}).get("features", {})
        names = features.get("objects", {}).get("feature", {}).get("category", {}).get("names")
        if names is None:  # a sequence of structs, or a struct of sequences
            names = features.get("objects", {}).get("category", {}).get("feature", {}).get("names")
        person = names.index("person") if names else 0
        print(path.name, table.num_rows, "rows; columns", table.column_names, "; person =", person, flush=True)
        for row in table.to_pylist():
            objects = row["objects"]
            if isinstance(objects, dict):  # a struct of lists
                objects = [dict(zip(objects, values, strict=True)) for values in zip(*objects.values(), strict=True)]
            frame_area = row["width"] * row["height"]
            areas = [o["area"] for o in objects if o["category"] == person]
            if areas and max(areas) / frame_area >= MIN_PERSON_AREA:
                chosen.append((str(row["image_id"]), row["image"]["bytes"]))
            if len(chosen) >= MAX_PERSON_IMAGES:
                return chosen
    return chosen


# --- the run -----------------------------------------------------------------------------------------


def tflite_runner(model_bytes: bytes):
    interpreter = tf.lite.Interpreter(model_content=model_bytes)
    interpreter.allocate_tensors()
    (inp,) = interpreter.get_input_details()
    (outp,) = interpreter.get_output_details()
    assert list(inp["shape"]) == [1, SIZE, SIZE, 3] and inp["dtype"] == np.float32, inp
    assert list(outp["shape"]) == [1, 2], outp

    def run(frame: np.ndarray) -> np.ndarray:
        interpreter.set_tensor(inp["index"], frame[None].astype(np.float32))
        interpreter.invoke()
        return interpreter.get_tensor(outp["index"])[0].copy()

    return run


def tflite_bytes(model: tf_keras.Model, kind: str) -> bytes:
    fixed = keras_model(batch=1)
    fixed.set_weights(model.get_weights())
    converter = tf.lite.TFLiteConverter.from_keras_model(fixed)
    if kind == "float16":
        converter.optimizations = [tf.lite.Optimize.DEFAULT]
        converter.target_spec.supported_types = [tf.float16]
    return converter.convert()


def main() -> int:
    out = Path(sys.argv[1])
    coco = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    out.mkdir(parents=True, exist_ok=True)
    report: dict = {"revision": REVISION}

    data = fetch(WEIGHTS_URL)
    assert hashlib.sha256(data).hexdigest() == WEIGHTS_SHA256, "the weights aren't the pinned ones"
    config = json.loads(fetch(CONFIG_URL))
    assert config["architecture"] == "vit_tiny_patch16_384" and config["label_names"][NSFW] == "NSFW", config
    state = read_safetensors(data)
    report["parameters"] = int(sum(v.size for v in state.values()))

    reference = timm_model(state)
    weights = keras_weights(state)
    model = keras_model()
    load_weights(model, weights)

    # 1. Keras against timm: the fixed frames, plus noise.
    fixed = fixed_frames()
    rng = np.random.default_rng(174)
    checks = {name: normalize(f) for name, f in fixed.items()}
    for i in range(6):
        checks[f"noise {i}"] = normalize(rng.integers(0, 256, (SIZE, SIZE, 3), dtype=np.uint8))
    batch = np.stack(list(checks.values()))
    keras_out = model.predict(batch, verbose=0)
    timm_out = reference(batch)
    report["keras_vs_timm_max_diff"] = float(np.abs(keras_out - timm_out).max())
    print("keras vs timm", report["keras_vs_timm_max_diff"])
    assert report["keras_vs_timm_max_diff"] <= MAX_KERAS_DIFF, report["keras_vs_timm_max_diff"]

    # 2. TFLite (float16 weights if faithful, else float32).
    chosen = None
    for kind in ("float16", "float32"):
        model_bytes = tflite_bytes(model, kind)
        run = tflite_runner(model_bytes)
        diff = max(float(np.abs(run(frame) - k).max()) for frame, k in zip(batch, keras_out, strict=True))
        report[f"tflite_{kind}_vs_keras_max_diff"] = diff
        report[f"tflite_{kind}_bytes"] = len(model_bytes)
        print("tflite", kind, diff, len(model_bytes))
        if diff <= MAX_TFLITE_DIFF:
            chosen = (kind, model_bytes)
            break
    assert chosen, "no TFLite kind stayed close to Keras"
    (out / "nsfw_vit_tiny_384.tflite").write_bytes(chosen[1])
    report["tflite_chosen"] = chosen[0]
    report["tflite_sha256"] = hashlib.sha256(chosen[1]).hexdigest()

    # 3. The web app's weights (float16) and the numbers it must reproduce.
    halves = write_web(weights, out / "web")
    half_model = keras_model()
    load_weights(half_model, halves)
    web_out = half_model.predict(np.stack([normalize(f) for f in fixed.values()]), verbose=0)
    report["web_reference"] = {name: round(float(p[NSFW]), 5) for name, p in zip(fixed, web_out, strict=True)}
    report["web_float16_vs_keras_max_diff"] = float(np.abs(web_out - keras_out[: len(fixed)]).max())
    report["web_sha256"] = hashlib.sha256((out / "web" / "group1-shard1of1.bin").read_bytes()).hexdigest()
    print("web float16 vs keras", report["web_float16_vs_keras_max_diff"])

    # 4. False alarms on everyday photos of people.
    if coco is not None:
        nsfwjs = load_nsfwjs()
        images = person_images(coco)
        report["eval_images"] = len(images)
        rows = []
        started = time.time()
        rng = np.random.default_rng(1)
        for start in range(0, len(images), 16):
            group = images[start : start + 16]
            frames, keys = [], []
            for image_id, jpeg in group:
                rgb = np.asarray(Image.open(io.BytesIO(jpeg)).convert("RGB"))
                for variant in VARIANTS:
                    frames.append(app_frame(degrade(rgb, variant, rng)))
                    keys.append((image_id, variant))
            centres = [centre(f) for f in frames]
            n_out = nsfwjs.predict(np.stack([nsfwjs_input(f) for f in frames]), verbose=0)
            m_out = model.predict(np.stack([marqo_input(f) for f in frames]), verbose=0)
            nc_out = nsfwjs.predict(np.stack([nsfwjs_input(f) for f in centres]), verbose=0)
            mc_out = model.predict(np.stack([marqo_input(f) for f in centres]), verbose=0)
            for (image, variant), f, n, m, nc, mc in zip(keys, frames, n_out, m_out, nc_out, mc_out, strict=True):
                rows.append({
                    "image": image, "variant": variant,
                    "nsfwjs": round(float(min(1.0, n[1] + n[3])), 4), "sexy": round(float(n[4]), 4),
                    "marqo": round(float(m[NSFW]), 4), "skin": round(skin_share(f), 4),
                    "nsfwjsCentre": round(float(min(1.0, nc[1] + nc[3])), 4),
                    "marqoCentre": round(float(mc[NSFW]), 4),
                })  # fmt: skip
            if start % 320 == 0:
                print(f"{start + len(group)} / {len(images)} images, {time.time() - started:.0f} s", flush=True)
        report["eval"] = summarize(rows)
        (out / "eval_rows.json").write_text(json.dumps(rows), encoding="utf-8")

    (out / "report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write("```json\n" + json.dumps({k: v for k, v in report.items() if k != "eval"}, indent=1) + "\n```\n")
            if "eval" in report:
                f.write("```json\n" + json.dumps(report["eval"]["crossing"], indent=1) + "\n```\n")
    print(json.dumps({k: v for k, v in report.items() if k not in ("eval",)}, indent=1))
    return 0


def summarize(rows: list[dict]) -> dict:
    """Looks that would cross the line (with the skin rule), per variant and rule."""
    crossing: dict[str, dict[str, int]] = {}
    for variant in [*VARIANTS, "all"]:
        sel = [r for r in rows if variant == "all" or r["variant"] == variant]
        c: dict[str, int] = {"looks": len(sel)}
        for t in NSFWJS_THRESHOLDS:
            c[f"nsfwjs>={t}"] = sum(r["nsfwjs"] >= t and r["skin"] >= MIN_SKIN for r in sel)
        for t in MARQO_THRESHOLDS:
            c[f"marqo>={t}"] = sum(r["marqo"] >= t and r["skin"] >= MIN_SKIN for r in sel)
        for t1 in NSFWJS_THRESHOLDS:
            for t2 in MARQO_THRESHOLDS:
                c[f"both nsfwjs>={t1} marqo>={t2}"] = sum(
                    r["nsfwjs"] >= t1 and r["marqo"] >= t2 and r["skin"] >= MIN_SKIN for r in sel
                )
        # D184's rule (src/calls/checkRunner.ts): Marqo on the whole frame and its centre square, the higher
        # counting; sure on its own at 0.95, or at 0.75 with nsfwjs agreeing at 0.5; 5% skin.
        c["d184"] = sum(
            r["skin"] >= D184_SKIN
            and (
                max(r["marqo"], r.get("marqoCentre", 0)) >= D184_SURE
                or (max(r["marqo"], r.get("marqoCentre", 0)) >= D184_CONFIRM and r["nsfwjs"] >= D184_AGREE)
            )
            for r in sel
        )
        crossing[variant] = c
    top = {
        "nsfwjs": sorted(rows, key=lambda r: -r["nsfwjs"])[:25],
        "marqo": sorted(rows, key=lambda r: -r["marqo"])[:25],
        "both": sorted(rows, key=lambda r: -min(r["nsfwjs"], r["marqo"]))[:25],
    }
    return {"crossing": crossing, "top": top}


if __name__ == "__main__":
    sys.exit(main())
