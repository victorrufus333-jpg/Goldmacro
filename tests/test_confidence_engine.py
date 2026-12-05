#!/usr/bin/env python3
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from confidence_core import exact_confidence


def assert_close(actual, expected, tolerance=1e-9):
    assert math.isclose(actual, expected, rel_tol=tolerance, abs_tol=tolerance), (actual, expected)


def main():
    first = exact_confidence(15, 20)
    assert_close(first["hit_rate_pct"], 100 * (20 / 30))
    assert_close(first["conviction_pct"], 100 * (20 / 30 - 0.5) * 2)

    second = exact_confidence(6, 8)
    assert_close(second["hit_rate_pct"], 100 * (11 / 18))
    assert_close(second["conviction_pct"], (11 / 18 - 0.5) * 200 * 0.4)

    third = exact_confidence(3, 5)
    assert_close(third["hit_rate_pct"], 100 * (8 / 15))
    assert_close(third["conviction_pct"], (8 / 15 - 0.5) * 200 * 0.25)
    assert third["conviction_pct"] < 2.0

    print("TEST_VECTOR_15_OF_20", first)
    print("TEST_VECTOR_6_OF_8", second)
    print("TEST_VECTOR_3_OF_5", third)
    print("ALL_TASK2_TEST_VECTORS_PASS")


if __name__ == "__main__":
    main()
