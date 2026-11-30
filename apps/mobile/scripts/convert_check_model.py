"""Converts the web app's nudity check model to TFLite for the Android app (stage 29d, D171).

The web app runs nsfwjs's MobileNetV2 (MIT) in TensorFlow.js's layers format (D168:
public/vendor/nsfw-mobilenet-v2). The Android app needs the same model in TFLite. This runs in
CI (the check-model workflow, by hand), never on the laptop: it needs TensorFlow.

1. Rebuild the Keras model from model.json's topology (a Keras 2.2.4 model: Keras 2 through tf_keras).
2. Load the weights as TensorFlow.js does: each uint8 is min + q * scale.
3. Check Keras against the web app's own numbers (TensorFlow.js in Chrome, CHECK-HARNESS-1) on
   plain frames: the same model, so the same answers.
4. Convert to TFLite twice (weights as int8, and as float16) and check each against Keras on plain,
   noise and gradient frames; keep the int8 one if it stays within MAX_DIFF of Keras, else float16.
5. Write the .tflite, its SHA-256 and a report (report.json) to the output folder.

Usage: python convert_check_model.py <output dir>
"""

from __future__ import annotations

import os

os.environ["TF_USE_LEGACY_KERAS"] = "1"  # tf.keras is Keras 2 (tf_keras): the model's own Keras

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import tensorflow as tf
import tf_keras

REPO = Path(__file__).resolve().parents[3]
MODEL_DIR = REPO / "apps/mobile/public/vendor/nsfw-mobilenet-v2"
SIZE = 224
CLASSES = ["drawing", "hentai", "neutral", "porn", "sexy"]
# The web app's numbers (TensorFlow.js 4.22 in Chrome, 2026-11-30): solid 640 x 480 frames, which
# resize to the same solid colour.
WEB = {
    (0, 0, 0): [0.788, 0.026, 0.173, 0.010, 0.002],
    (201, 194, 182): [0.805, 0.025, 0.158, 0.010, 0.002],
    (224, 180, 140): [0.844, 0.024, 0.122, 0.008, 0.002],
    (141, 85, 36): [0.909, 0.017, 0.070, 0.003, 0.001],
}
WEB_TOLERANCE = 0.002  # the web numbers are rounded to 3 decimals
MAX_DIFF = 0.02  # TFLite against Keras, any class, any frame


def load_keras() -> tf_keras.Model:
    spec = json.loads((MODEL_DIR / "model.json").read_text(encoding="utf-8"))
    model = tf_keras.models.model_from_json(json.dumps(spec["modelTopology"]["model_config"]))
    data = (MODEL_DIR / "group1-shard1of1").read_bytes()
    values: dict[str, np.ndarray] = {}
    offset = 0
    for entry in spec["weightsManifest"][0]["weights"]:
        count = int(np.prod(entry["shape"]))
        quantization = entry.get("quantization")
        if quantization:
            assert quantization["dtype"] == "uint8", quantization
            raw = np.frombuffer(data, dtype=np.uint8, count=count, offset=offset)
            offset += count
            array = (raw.astype(np.float64) * quantization["scale"] + quantization["min"]).astype(np.float32)
        else:
            assert entry["dtype"] == "float32", entry
            array = np.frombuffer(data, dtype=np.float32, count=count, offset=offset)
            offset += 4 * count
        values[entry["name"]] = array.reshape(entry["shape"])
    assert offset == len(data), (offset, len(data))
    for layer in model.layers:
        names = [w.name.split(":")[0] for w in layer.weights]
        if names:
            layer.set_weights([values.pop(name) for name in names])
    assert not values, sorted(values)[:5]
    return model


def frames() -> dict[str, np.ndarray]:
    """Inputs as the model sees them: 224 x 224 x 3, values 0 to 1."""
    out: dict[str, np.ndarray] = {}
    for rgb in WEB:
        out[f"solid {rgb}"] = np.broadcast_to(np.array(rgb, np.float32) / 255, (SIZE, SIZE, 3)).copy()
    rng = np.random.default_rng(29)
    for i in range(8):
        out[f"noise {i}"] = rng.random((SIZE, SIZE, 3), dtype=np.float32)
    ramp = np.linspace(0, 1, SIZE, dtype=np.float32)
    out["gradient across"] = np.stack(np.meshgrid(ramp, ramp) + [np.full((SIZE, SIZE), 0.5, np.float32)], axis=-1)
    out["gradient down"] = out["gradient across"].transpose(1, 0, 2).copy()
    return out


def tflite_runner(model_bytes: bytes):
    interpreter = tf.lite.Interpreter(model_content=model_bytes)
    interpreter.allocate_tensors()
    (inp,) = interpreter.get_input_details()
    (outp,) = interpreter.get_output_details()
    assert list(inp["shape"]) == [1, SIZE, SIZE, 3] and inp["dtype"] == np.float32, inp
    assert list(outp["shape"]) == [1, 5] and outp["dtype"] == np.float32, outp

    def run(frame: np.ndarray) -> np.ndarray:
        interpreter.set_tensor(inp["index"], frame[None, ...])
        interpreter.invoke()
        return interpreter.get_tensor(outp["index"])[0].copy()

    return run


def convert(model: tf_keras.Model, kind: str) -> bytes:
    converter = tf.lite.TFLiteConverter.from_keras_model(model)
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    if kind == "float16":
        converter.target_spec.supported_types = [tf.float16]
    return converter.convert()


def main() -> int:
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    model = load_keras()
    inputs = frames()
    keras = {name: model.predict(frame[None, ...], verbose=0)[0] for name, frame in inputs.items()}
    report: dict[str, object] = {"tensorflow": tf.__version__, "tf_keras": tf_keras.__version__, "classes": CLASSES}

    web = {}
    for rgb, expected in WEB.items():
        got = keras[f"solid {rgb}"]
        web[str(rgb)] = {"keras": [round(float(x), 4) for x in got], "web": expected}
        assert np.max(np.abs(got - np.array(expected))) <= WEB_TOLERANCE, (rgb, got, expected)
    report["keras_against_web"] = web

    kinds = {}
    for kind in ("int8", "float16"):
        model_bytes = convert(model, kind)
        run = tflite_runner(model_bytes)
        diff = max(float(np.max(np.abs(run(frame) - keras[name]))) for name, frame in inputs.items())
        kinds[kind] = {"bytes": len(model_bytes), "max_diff": round(diff, 5), "model": model_bytes}
        print(f"{kind}: {len(model_bytes)} bytes, largest difference from Keras {diff:.5f}")
    chosen = "int8" if kinds["int8"]["max_diff"] <= MAX_DIFF else "float16"
    assert kinds[chosen]["max_diff"] <= MAX_DIFF, kinds[chosen]["max_diff"]
    model_bytes = kinds[chosen]["model"]
    assert isinstance(model_bytes, bytes)
    (out_dir / "nsfw_mobilenet_v2.tflite").write_bytes(model_bytes)
    report["tflite"] = {k: {"bytes": v["bytes"], "max_diff": v["max_diff"]} for k, v in kinds.items()}
    report["chosen"] = chosen
    report["sha256"] = hashlib.sha256(model_bytes).hexdigest()
    report["source_sha256"] = {
        name: hashlib.sha256((MODEL_DIR / name).read_bytes()).hexdigest() for name in ("model.json", "group1-shard1of1")
    }
    (out_dir / "report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(json.dumps(report, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
