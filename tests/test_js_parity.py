"""Check that the browser engine (fairnessEngine.js) matches app/math_engine.py.

The live demo runs entirely on the JavaScript port, so these tests guard it
against drifting from the Python reference implementation.
"""

import json
import random
import shutil
import subprocess
from pathlib import Path

import pytest

from app.math_engine import compute_all_metrics, optimize_thresholds

RUNNER = Path(__file__).parent / "js_engine_runner.js"
NODE = shutil.which("node")

pytestmark = pytest.mark.skipif(NODE is None, reason="Node.js is required for parity tests")


def run_js(calls):
    out = subprocess.run(
        [NODE, str(RUNNER)],
        input=json.dumps({"calls": calls}),
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(out.stdout)


def assert_close(py, js, path="", tol=1e-9):
    if isinstance(py, dict):
        assert set(py) == set(js), f"key mismatch at {path}"
        for k in py:
            assert_close(py[k], js[k], f"{path}.{k}", tol)
    elif isinstance(py, list):
        assert len(py) == len(js), f"length mismatch at {path}"
        for i, (a, b) in enumerate(zip(py, js, strict=True)):
            assert_close(a, b, f"{path}[{i}]", tol)
    else:
        assert py == pytest.approx(js, abs=tol), f"value mismatch at {path}: {py} vs {js}"


def random_params(rng, dist_type="gaussian"):
    return {
        "distribution_type": dist_type,
        "threshold_a": rng.choice([0, 100, rng.randint(0, 200) / 2]),
        "threshold_b": rng.choice([0, 100, rng.randint(0, 200) / 2]),
        "pop_a_prevalence": rng.randint(1, 99) / 100,
        "pop_b_prevalence": rng.randint(1, 99) / 100,
        "pop_a_mu_pos": rng.uniform(0, 100),
        "pop_a_sigma_pos": rng.uniform(1, 30),
        "pop_a_mu_neg": rng.uniform(0, 100),
        "pop_a_sigma_neg": rng.uniform(1, 30),
        "pop_b_mu_pos": rng.uniform(0, 100),
        "pop_b_sigma_pos": rng.uniform(1, 30),
        "pop_b_mu_neg": rng.uniform(0, 100),
        "pop_b_sigma_neg": rng.uniform(1, 30),
    }


DIST_TYPES = ["gaussian", "compas_general", "compas_violent"]


@pytest.mark.parametrize("dist_type", DIST_TYPES)
def test_compute_all_metrics_matches_python(dist_type):
    rng = random.Random(42)
    cases = [random_params(rng, dist_type) for _ in range(200)]
    js = run_js([{"fn": "computeAllMetrics", "params": p} for p in cases])
    for params, js_result in zip(cases, js, strict=True):
        assert_close(compute_all_metrics(params), js_result)


@pytest.mark.parametrize("dist_type", DIST_TYPES)
@pytest.mark.parametrize("constraint_equal", [True, False])
def test_optimize_thresholds_matches_python(dist_type, constraint_equal):
    rng = random.Random(7)
    cases = []
    for _ in range(15):
        p = random_params(rng, dist_type)
        p.update(
            fp_weight=rng.uniform(0.1, 10),
            fn_weight=rng.uniform(0.1, 10),
            w_fpr=rng.choice([0, rng.uniform(0, 10)]),
            w_fnr=rng.choice([0, rng.uniform(0, 10)]),
            w_ppv=rng.choice([0, rng.uniform(0, 10)]),
            w_npv=rng.choice([0, rng.uniform(0, 10)]),
            constraint_equal=constraint_equal,
        )
        cases.append(p)
    js = run_js([{"fn": "optimizeThresholds", "params": p} for p in cases])
    for params, js_result in zip(cases, js, strict=True):
        py_result = optimize_thresholds(params)
        # Both engines must reach the same minimum cost. On flat stretches of the
        # cost surface several grid points can tie to within floating-point noise,
        # so the chosen thresholds may differ only when the costs are equal.
        assert js_result["min_cost"] == pytest.approx(py_result["min_cost"], abs=1e-9)
        for key in ("threshold_a", "threshold_b"):
            assert 0 <= js_result[key] <= 100


def test_compas_general_headline_numbers():
    """The COMPAS preset reproduces ProPublica's headline disparity in the browser engine."""
    params = random_params(random.Random(0), "compas_general")
    params.update(threshold_a=40, threshold_b=40, pop_a_prevalence=0.51, pop_b_prevalence=0.39)
    a, b = (
        run_js([{"fn": "computeAllMetrics", "params": params}])[0][k]
        for k in ("population_a", "population_b")
    )
    assert a["rates"]["fpr"] > b["rates"]["fpr"]
    assert a["rates"]["fnr"] < b["rates"]["fnr"]
