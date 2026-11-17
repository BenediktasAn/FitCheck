import base64
import binascii

import cv2
import numpy as np

_cascade: cv2.CascadeClassifier | None = None


def _detector() -> cv2.CascadeClassifier:
    global _cascade
    if _cascade is None:
        _cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    return _cascade


def decode_data_url(data_url: str) -> bytes:
    if "," not in data_url or not data_url.startswith("data:image/"):
        raise ValueError("Expected an image data URL")
    try:
        return base64.b64decode(data_url.split(",", 1)[1], validate=True)
    except binascii.Error as exc:
        raise ValueError("Invalid base64 image") from exc


def detect_presence(image_bytes: bytes) -> bool:
    buffer = np.frombuffer(image_bytes, dtype=np.uint8)
    frame = cv2.imdecode(buffer, cv2.IMREAD_GRAYSCALE)
    if frame is None:
        raise ValueError("Could not decode image")
    try:
        frame = cv2.equalizeHist(frame)
        faces = _detector().detectMultiScale(frame, scaleFactor=1.1, minNeighbors=5, minSize=(40, 40))
        return len(faces) > 0
    finally:
        del frame
        del buffer
