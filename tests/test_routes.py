"""Tests for the Flask API."""

from tests.test_math_engine import DEFAULT_PARAMS


def test_index_renders(client):
    response = client.get("/")
    assert response.status_code == 200
    assert b"Fairness Metrics Visualizer" in response.data


def test_health(client):
    assert client.get("/api/health").get_json() == {"status": "healthy"}


def test_calculate_defaults(client):
    response = client.get("/api/calculate")
    assert response.status_code == 200
    data = response.get_json()
    for key in ("population_a", "population_b", "overall", "comparison"):
        assert key in data
    assert len(data["population_a"]["curves"]["positive"]["x"]) > 0


def test_calculate_compas_preset(client):
    response = client.get("/api/calculate?distribution_type=compas_violent")
    assert response.status_code == 200


def test_calculate_rejects_out_of_range_threshold(client):
    response = client.get("/api/calculate?threshold_a=150")
    assert response.status_code == 400


def test_calculate_rejects_invalid_prevalence(client):
    assert client.get("/api/calculate?pop_a_prevalence=1").status_code == 400


def test_calculate_rejects_non_numeric_input(client):
    response = client.get("/api/calculate?threshold_a=abc")
    assert response.status_code == 400
    assert "error" in response.get_json()


def test_optimize(client):
    response = client.post("/api/optimize", json={**DEFAULT_PARAMS, "constraint_equal": False})
    assert response.status_code == 200
    data = response.get_json()
    assert {"threshold_a", "threshold_b", "min_cost"} <= data.keys()


def test_optimize_requires_body(client):
    response = client.post("/api/optimize", json={})
    assert response.status_code == 400
