"""Tests for the fairness metric calculations."""

import pytest

from app.math_engine import (
    compute_all_metrics,
    compute_confusion_matrix,
    compute_empirical_rates,
    compute_predictive_values,
    compute_rates,
    load_empirical_data,
    optimize_thresholds,
)

DEFAULT_PARAMS = {
    "threshold_a": 50,
    "threshold_b": 50,
    "pop_a_mu_pos": 65,
    "pop_a_sigma_pos": 15,
    "pop_a_mu_neg": 35,
    "pop_a_sigma_neg": 15,
    "pop_a_prevalence": 0.30,
    "pop_b_mu_pos": 65,
    "pop_b_sigma_pos": 15,
    "pop_b_mu_neg": 35,
    "pop_b_sigma_neg": 15,
    "pop_b_prevalence": 0.50,
}


def test_rates_are_complementary():
    rates = compute_rates(65, 15, 35, 15, 50)
    assert rates["tpr"] + rates["fnr"] == pytest.approx(1.0)
    assert rates["fpr"] + rates["tnr"] == pytest.approx(1.0)


def test_symmetric_distributions_give_equal_error_rates():
    # Threshold halfway between symmetric curves: FPR == FNR.
    rates = compute_rates(65, 15, 35, 15, 50)
    assert rates["fpr"] == pytest.approx(rates["fnr"])
    assert rates["fpr"] == pytest.approx(0.1587, abs=1e-3)  # 1 - Phi(1)


def test_raising_threshold_trades_false_positives_for_false_negatives():
    low = compute_rates(65, 15, 35, 15, 40)
    high = compute_rates(65, 15, 35, 15, 60)
    assert high["fpr"] < low["fpr"]
    assert high["fnr"] > low["fnr"]


def test_predictive_values_match_bayes_rule():
    tpr, fpr, prevalence = 0.8, 0.2, 0.3
    pv = compute_predictive_values(tpr, fpr, 1 - fpr, 1 - tpr, prevalence)
    expected_ppv = (tpr * prevalence) / (tpr * prevalence + fpr * (1 - prevalence))
    assert pv["ppv"] == pytest.approx(expected_ppv)


def test_confusion_matrix_cells_sum_to_population():
    cm = compute_confusion_matrix(0.8, 0.2, 0.8, 0.2, 0.3)
    assert cm["tp"] + cm["fn"] + cm["fp"] + cm["tn"] == pytest.approx(cm["population_size"])


def test_impossibility_theorem():
    """Same score model, different base rates: error rates match but PPV cannot."""
    result = compute_all_metrics(DEFAULT_PARAMS)
    a, b = result["population_a"], result["population_b"]
    assert a["rates"]["fpr"] == pytest.approx(b["rates"]["fpr"])
    assert a["rates"]["fnr"] == pytest.approx(b["rates"]["fnr"])
    assert result["comparison"]["ppv_diff"] > 0.1


def test_empirical_rate_bounds():
    hist = load_empirical_data()["general"]["Caucasian"]["pos_hist"]
    assert compute_empirical_rates(hist, 0) == pytest.approx(1.0, abs=0.02)
    assert compute_empirical_rates(hist, 100) == pytest.approx(0.0, abs=0.02)


def test_compas_general_reproduces_propublica_disparity():
    """At the 'medium/high risk' cutoff, Black defendants who did not reoffend are
    flagged far more often, while those who did reoffend are missed less often."""
    params = {
        **DEFAULT_PARAMS,
        "distribution_type": "compas_general",
        "threshold_a": 40,
        "threshold_b": 40,
        "pop_a_prevalence": 0.51,
        "pop_b_prevalence": 0.39,
    }
    result = compute_all_metrics(params)
    black, white = result["population_a"], result["population_b"]
    assert black["rates"]["fpr"] == pytest.approx(0.457, abs=0.03)
    assert white["rates"]["fpr"] == pytest.approx(0.248, abs=0.03)
    assert black["rates"]["fnr"] == pytest.approx(0.28, abs=0.03)
    assert white["rates"]["fnr"] == pytest.approx(0.47, abs=0.03)
    # ...while precision is close between groups.
    assert result["comparison"]["ppv_diff"] < 0.06


def test_optimizer_respects_equal_threshold_constraint():
    result = optimize_thresholds({**DEFAULT_PARAMS, "constraint_equal": True})
    assert result["threshold_a"] == result["threshold_b"]
    assert 0 <= result["threshold_a"] <= 100


def test_optimizer_finds_midpoint_for_symmetric_equal_costs():
    params = {**DEFAULT_PARAMS, "pop_a_prevalence": 0.5, "constraint_equal": True}
    result = optimize_thresholds(params)
    assert result["threshold_a"] == pytest.approx(50, abs=0.5)


def test_higher_false_negative_cost_lowers_threshold():
    base = optimize_thresholds({**DEFAULT_PARAMS, "constraint_equal": True})
    fn_heavy = optimize_thresholds({**DEFAULT_PARAMS, "constraint_equal": True, "fn_weight": 5})
    assert fn_heavy["threshold_a"] < base["threshold_a"]
