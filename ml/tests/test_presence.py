import base64

import cv2
import numpy as np
import pytest

from app.presence import decode_data_url, detect_presence


def to_data_url(frame: np.ndarray) -> str:
    ok, buf = cv2.imencode(".jpg", frame)
    assert ok
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()


def test_empty_frame_has_no_presence():
    frame = np.full((240, 320, 3), 128, dtype=np.uint8)
    assert detect_presence(decode_data_url(to_data_url(frame))) is False


def test_rejects_non_image_data_url():
    with pytest.raises(ValueError):
        decode_data_url("hello")


def test_rejects_corrupt_image():
    with pytest.raises(ValueError):
        detect_presence(b"not an image")
