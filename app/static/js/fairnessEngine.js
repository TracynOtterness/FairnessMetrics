/**
 * Fairness Engine (client-side)
 *
 * A JavaScript port of app/math_engine.py so the visualizer can run entirely in
 * the browser (e.g. on GitHub Pages) with no Python server. The output shapes
 * match the Flask API exactly: computeAllMetrics() mirrors /api/calculate and
 * optimizeThresholds() mirrors /api/optimize.
 *
 * tests/test_js_parity.py checks this file against the Python engine.
 */

(function (root) {
  "use strict";

  // ---------------------------------------------------------------------------
  // Numerical helpers
  // ---------------------------------------------------------------------------

  /** erf(x) via Maclaurin series; accurate to ~1e-15 for |x| < 3. */
  function erfSeries(x) {
    let sum = x;
    let term = x;
    const x2 = x * x;
    for (let n = 1; n < 200; n++) {
      term *= -x2 / n;
      const delta = term / (2 * n + 1);
      sum += delta;
      if (Math.abs(delta) < 1e-17 * Math.abs(sum)) break;
    }
    return (2 / Math.sqrt(Math.PI)) * sum;
  }

  /** erfc(x) for x >= 3 via Lentz's continued fraction. */
  function erfcContinuedFraction(x) {
    // erfc(x) = exp(-x^2)/sqrt(pi) * 1/(x + 1/2/(x + 1/(x + 3/2/(x + 2/(x + ...)))))
    const tiny = 1e-300;
    let f = x;
    let C = x;
    let D = 0;
    for (let n = 1; n < 500; n++) {
      const a = n / 2;
      D = x + a * D;
      if (Math.abs(D) < tiny) D = tiny;
      C = x + a / C;
      if (Math.abs(C) < tiny) C = tiny;
      D = 1 / D;
      const delta = C * D;
      f *= delta;
      if (Math.abs(delta - 1) < 1e-16) break;
    }
    return Math.exp(-x * x) / Math.sqrt(Math.PI) / f;
  }

  function erfc(x) {
    if (x < 0) return 2 - erfc(-x);
    if (x < 3) return 1 - erfSeries(x);
    return erfcContinuedFraction(x);
  }

  /** Normal CDF, equivalent to scipy.stats.norm.cdf(x, loc=mu, scale=sigma). */
  function normCdf(x, mu, sigma) {
    return 0.5 * erfc(-(x - mu) / (sigma * Math.SQRT2));
  }

  /** Normal PDF, equivalent to scipy.stats.norm.pdf(x, loc=mu, scale=sigma). */
  function normPdf(x, mu, sigma) {
    const z = (x - mu) / sigma;
    return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
  }

  /** numpy.linspace(start, stop, num). */
  function linspace(start, stop, num) {
    const out = new Array(num);
    const step = (stop - start) / (num - 1);
    for (let i = 0; i < num; i++) out[i] = start + i * step;
    out[num - 1] = stop;
    return out;
  }

  /** numpy.interp(x, xp, fp) for a single x; xp must be increasing. */
  function interp(x, xp, fp) {
    const n = xp.length;
    if (x <= xp[0]) return fp[0];
    if (x >= xp[n - 1]) return fp[n - 1];
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xp[mid] <= x) lo = mid;
      else hi = mid;
    }
    const slope = (fp[hi] - fp[lo]) / (xp[hi] - xp[lo]);
    return fp[lo] + slope * (x - xp[lo]);
  }

  /**
   * NumPy's pairwise summation (used by ndarray.sum), reproduced so that
   * areas match NumPy to the last bit and edge cases resolve the same way.
   */
  function pairwiseSum(a, start = 0, n = a.length) {
    if (n < 8) {
      let s = 0;
      for (let i = start; i < start + n; i++) s += a[i];
      return s;
    }
    if (n <= 128) {
      const r = a.slice(start, start + 8);
      let i = 8;
      for (; i < n - (n % 8); i += 8) {
        for (let k = 0; k < 8; k++) r[k] += a[start + i + k];
      }
      let s = (r[0] + r[1] + (r[2] + r[3])) + (r[4] + r[5] + (r[6] + r[7]));
      for (; i < n; i++) s += a[start + i];
      return s;
    }
    let n2 = Math.floor(n / 2);
    n2 -= n2 % 8;
    return pairwiseSum(a, start, n2) + pairwiseSum(a, start + n2, n - n2);
  }

  /** numpy.trapezoid(y, x). */
  function trapezoid(y, x) {
    const parts = new Array(x.length - 1);
    for (let i = 1; i < x.length; i++) {
      parts[i - 1] = ((x[i] - x[i - 1]) * (y[i] + y[i - 1])) / 2;
    }
    return pairwiseSum(parts);
  }

  /** scipy.integrate.cumulative_trapezoid(y, x, initial=0). */
  function cumulativeTrapezoid(y, x) {
    const out = new Array(x.length);
    out[0] = 0;
    for (let i = 1; i < x.length; i++) {
      out[i] = out[i - 1] + ((x[i] - x[i - 1]) * (y[i] + y[i - 1])) / 2;
    }
    return out;
  }

  /** Python's round() (round half to even). */
  function roundHalfEven(v) {
    const r = Math.round(v);
    if (Math.abs(v % 1) === 0.5 && r % 2 !== 0) return r - 1;
    return r;
  }

  const clip01 = (v) => Math.min(1, Math.max(0, v));

  // ---------------------------------------------------------------------------
  // Core metrics (ports of math_engine.py)
  // ---------------------------------------------------------------------------

  function computeRates(muPos, sigmaPos, muNeg, sigmaNeg, threshold) {
    const tpr = 1 - normCdf(threshold, muPos, sigmaPos);
    const fpr = 1 - normCdf(threshold, muNeg, sigmaNeg);
    return { tpr, fpr, tnr: 1 - fpr, fnr: 1 - tpr };
  }

  function computePredictiveValues(tpr, fpr, tnr, fnr, prevalence) {
    if (prevalence <= 0) return { ppv: 0, npv: 1 };
    if (prevalence >= 1) return { ppv: 1, npv: 0 };
    const ppvDen = tpr * prevalence + fpr * (1 - prevalence);
    const npvDen = tnr * (1 - prevalence) + fnr * prevalence;
    return {
      ppv: ppvDen > 0 ? (tpr * prevalence) / ppvDen : 0,
      npv: npvDen > 0 ? (tnr * (1 - prevalence)) / npvDen : 0,
    };
  }

  function computeConfusionMatrix(tpr, fpr, prevalence, populationSize = 1000) {
    const nPositive = Math.trunc(populationSize * prevalence);
    const nNegative = populationSize - nPositive;
    const tp = roundHalfEven(nPositive * tpr);
    const fp = roundHalfEven(nNegative * fpr);
    return {
      tp,
      fp,
      tn: nNegative - fp,
      fn: nPositive - tp,
      n_positive: nPositive,
      n_negative: nNegative,
      population_size: populationSize,
    };
  }

  function generateDistributionPoints(mu, sigma, xMin = 0, xMax = 100, numPoints = 200) {
    const x = linspace(xMin, xMax, numPoints);
    return { x, y: x.map((v) => normPdf(v, mu, sigma)) };
  }

  function generateEmpiricalDistributionPoints(hist) {
    const pairs = Object.keys(hist)
      .map((k) => [(parseInt(k, 10) - 0.5) * 10, hist[k]])
      .sort((a, b) => a[0] - b[0]);
    const centers = [-5.0, ...pairs.map((p) => p[0]), 105.0];
    const probs = [0.0, ...pairs.map((p) => p[1]), 0.0];
    const x = linspace(0, 100, 200);
    return { x, y: x.map((v) => interp(v, centers, probs)) };
  }

  function computeEmpiricalRate(hist, threshold) {
    const curve = generateEmpiricalDistributionPoints(hist);
    const x = curve.x;
    const total = trapezoid(curve.y, x);
    if (total <= 0) return 0;
    const yNorm = curve.y.map((v) => v / total);

    const xAbove = [];
    const yAbove = [];
    for (let i = 0; i < x.length; i++) {
      if (x[i] >= threshold) {
        xAbove.push(x[i]);
        yAbove.push(yNorm[i]);
      }
    }
    if (xAbove.length === 0) return 0;
    if (xAbove[0] > threshold) {
      xAbove.unshift(threshold);
      yAbove.unshift(interp(threshold, x, yNorm));
    }
    return clip01(trapezoid(yAbove, xAbove));
  }

  // ---------------------------------------------------------------------------
  // COMPAS empirical data
  // ---------------------------------------------------------------------------

  let empiricalData = null;

  function setEmpiricalData(data) {
    empiricalData = data;
  }

  async function loadEmpiricalData(url = "static/data/compas_empirical.json") {
    if (empiricalData) return empiricalData;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url}`);
    empiricalData = await response.json();
    return empiricalData;
  }

  function empiricalHistograms(distType) {
    if (!empiricalData) throw new Error("COMPAS data has not been loaded yet");
    const subset = distType === "compas_general" ? "general" : "violent";
    const d = empiricalData[subset];
    return {
      aPos: d["African-American"].pos_hist,
      aNeg: d["African-American"].neg_hist,
      bPos: d["Caucasian"].pos_hist,
      bNeg: d["Caucasian"].neg_hist,
    };
  }

  const isEmpirical = (t) => t === "compas_general" || t === "compas_violent";

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /** Port of compute_all_metrics(); returns the same JSON as /api/calculate. */
  function computeAllMetrics(params) {
    const thresholdA = params.threshold_a;
    const thresholdB = params.threshold_b;
    const distType = params.distribution_type || "gaussian";
    let ratesA, ratesB, curvesA, curvesB;

    if (isEmpirical(distType)) {
      const h = empiricalHistograms(distType);
      const tprA = computeEmpiricalRate(h.aPos, thresholdA);
      const fprA = computeEmpiricalRate(h.aNeg, thresholdA);
      const tprB = computeEmpiricalRate(h.bPos, thresholdB);
      const fprB = computeEmpiricalRate(h.bNeg, thresholdB);
      ratesA = { tpr: tprA, fpr: fprA, tnr: 1 - fprA, fnr: 1 - tprA };
      ratesB = { tpr: tprB, fpr: fprB, tnr: 1 - fprB, fnr: 1 - tprB };
      curvesA = {
        positive: generateEmpiricalDistributionPoints(h.aPos),
        negative: generateEmpiricalDistributionPoints(h.aNeg),
      };
      curvesB = {
        positive: generateEmpiricalDistributionPoints(h.bPos),
        negative: generateEmpiricalDistributionPoints(h.bNeg),
      };
    } else {
      const p = params;
      ratesA = computeRates(p.pop_a_mu_pos, p.pop_a_sigma_pos, p.pop_a_mu_neg, p.pop_a_sigma_neg, thresholdA);
      ratesB = computeRates(p.pop_b_mu_pos, p.pop_b_sigma_pos, p.pop_b_mu_neg, p.pop_b_sigma_neg, thresholdB);
      curvesA = {
        positive: generateDistributionPoints(p.pop_a_mu_pos, p.pop_a_sigma_pos),
        negative: generateDistributionPoints(p.pop_a_mu_neg, p.pop_a_sigma_neg),
      };
      curvesB = {
        positive: generateDistributionPoints(p.pop_b_mu_pos, p.pop_b_sigma_pos),
        negative: generateDistributionPoints(p.pop_b_mu_neg, p.pop_b_sigma_neg),
      };
    }

    const prevA = params.pop_a_prevalence;
    const prevB = params.pop_b_prevalence;
    const pvA = computePredictiveValues(ratesA.tpr, ratesA.fpr, ratesA.tnr, ratesA.fnr, prevA);
    const pvB = computePredictiveValues(ratesB.tpr, ratesB.fpr, ratesB.tnr, ratesB.fnr, prevB);
    const cmA = computeConfusionMatrix(ratesA.tpr, ratesA.fpr, prevA);
    const cmB = computeConfusionMatrix(ratesB.tpr, ratesB.fpr, prevB);

    const cmOverall = {};
    for (const k of ["tp", "fn", "fp", "tn", "n_positive", "n_negative", "population_size"]) {
      cmOverall[k] = cmA[k] + cmB[k];
    }
    const overallTpr = cmOverall.n_positive > 0 ? cmOverall.tp / cmOverall.n_positive : 0;
    const overallFpr = cmOverall.n_negative > 0 ? cmOverall.fp / cmOverall.n_negative : 0;
    const predPos = cmOverall.tp + cmOverall.fp;
    const predNeg = cmOverall.tn + cmOverall.fn;

    return {
      threshold_a: thresholdA,
      threshold_b: thresholdB,
      population_a: {
        rates: ratesA,
        predictive_values: pvA,
        confusion_matrix: cmA,
        curves: curvesA,
        prevalence: prevA,
      },
      population_b: {
        rates: ratesB,
        predictive_values: pvB,
        confusion_matrix: cmB,
        curves: curvesB,
        prevalence: prevB,
      },
      overall: {
        rates: { tpr: overallTpr, fpr: overallFpr, fnr: 1 - overallTpr, tnr: 1 - overallFpr },
        predictive_values: {
          ppv: predPos > 0 ? cmOverall.tp / predPos : 0,
          npv: predNeg > 0 ? cmOverall.tn / predNeg : 0,
        },
        confusion_matrix: cmOverall,
      },
      comparison: {
        ppv_diff: Math.abs(pvA.ppv - pvB.ppv),
        npv_diff: Math.abs(pvA.npv - pvB.npv),
        fpr_diff: Math.abs(ratesA.fpr - ratesB.fpr),
        fnr_diff: Math.abs(ratesA.fnr - ratesB.fnr),
        tpr_diff: Math.abs(ratesA.tpr - ratesB.tpr),
        tnr_diff: Math.abs(ratesA.tnr - ratesB.tnr),
      },
    };
  }

  /** Port of optimize_thresholds(); returns the same JSON as /api/optimize. */
  function optimizeThresholds(params) {
    const num = (v, d) => (v === undefined || v === null || Number.isNaN(v) ? d : v);
    const fpWeight = num(params.fp_weight, 1.0);
    const fnWeight = num(params.fn_weight, 1.0);
    const constraintEqual = params.constraint_equal === undefined ? true : params.constraint_equal;
    const wFpr = num(params.w_fpr, 0);
    const wFnr = num(params.w_fnr, 0);
    const wPpv = num(params.w_ppv, 0);
    const wNpv = num(params.w_npv, 0);
    const prevA = num(params.pop_a_prevalence, 0.5);
    const prevB = num(params.pop_b_prevalence, 0.5);
    const distType = params.distribution_type || "gaussian";

    const steps = [];
    for (let i = 0; i <= 200; i++) steps.push(i * 0.5);

    // Per-threshold FNR/FPR for each population, evaluated once per grid step.
    let fnrAt, fprAt;
    if (isEmpirical(distType)) {
      const h = empiricalHistograms(distType);
      const cdf = (hist) => {
        const curve = generateEmpiricalDistributionPoints(hist);
        const area = trapezoid(curve.y, curve.x);
        const y = area > 0 ? curve.y.map((v) => v / area) : curve.y;
        return { x: curve.x, c: cumulativeTrapezoid(y, curve.x) };
      };
      const aPos = cdf(h.aPos), aNeg = cdf(h.aNeg), bPos = cdf(h.bPos), bNeg = cdf(h.bNeg);
      fnrAt = {
        a: steps.map((t) => interp(t, aPos.x, aPos.c)),
        b: steps.map((t) => interp(t, bPos.x, bPos.c)),
      };
      fprAt = {
        a: steps.map((t) => 1 - interp(t, aNeg.x, aNeg.c)),
        b: steps.map((t) => 1 - interp(t, bNeg.x, bNeg.c)),
      };
    } else {
      const p = params;
      fnrAt = {
        a: steps.map((t) => normCdf(t, p.pop_a_mu_pos, p.pop_a_sigma_pos)),
        b: steps.map((t) => normCdf(t, p.pop_b_mu_pos, p.pop_b_sigma_pos)),
      };
      fprAt = {
        a: steps.map((t) => 1 - normCdf(t, p.pop_a_mu_neg, p.pop_a_sigma_neg)),
        b: steps.map((t) => 1 - normCdf(t, p.pop_b_mu_neg, p.pop_b_sigma_neg)),
      };
    }

    const ppv = (tpr, fpr, prev) => {
      const n = tpr * prev;
      const d = n + fpr * (1 - prev);
      return d !== 0 ? n / d : 0;
    };
    const npv = (tnr, fnr, prev) => {
      const n = tnr * (1 - prev);
      const d = n + fnr * prev;
      return d !== 0 ? n / d : 0;
    };

    const nPosA = prevA * 1000, nNegA = (1 - prevA) * 1000;
    const nPosB = prevB * 1000, nNegB = (1 - prevB) * 1000;

    const cost = (i, j) => {
      const fnrA = fnrAt.a[i], fprA = fprAt.a[i];
      const fnrB = fnrAt.b[j], fprB = fprAt.b[j];
      const overallFpr = (fprA * nNegA + fprB * nNegB) / (nNegA + nNegB);
      const overallFnr = (fnrA * nPosA + fnrB * nPosB) / (nPosA + nPosB);
      const normError = fpWeight * overallFpr + fnWeight * overallFnr;
      const equity =
        wFpr * Math.abs(fprA - fprB) +
        wFnr * Math.abs(fnrA - fnrB) +
        wPpv * Math.abs(ppv(1 - fnrA, fprA, prevA) - ppv(1 - fnrB, fprB, prevB)) +
        wNpv * Math.abs(npv(1 - fprA, fnrA, prevA) - npv(1 - fprB, fnrB, prevB));
      return normError + equity;
    };

    // Same iteration order as NumPy (meshgrid rows = B, cols = A) so ties
    // resolve to the same first minimum as np.argmin.
    let best = { threshold_a: 0, threshold_b: 0, min_cost: Infinity };
    if (constraintEqual) {
      for (let i = 0; i < steps.length; i++) {
        const c = cost(i, i);
        if (c < best.min_cost) best = { threshold_a: steps[i], threshold_b: steps[i], min_cost: c };
      }
    } else {
      for (let j = 0; j < steps.length; j++) {
        for (let i = 0; i < steps.length; i++) {
          const c = cost(i, j);
          if (c < best.min_cost) best = { threshold_a: steps[i], threshold_b: steps[j], min_cost: c };
        }
      }
    }
    return best;
  }

  const FairnessEngine = {
    computeAllMetrics,
    optimizeThresholds,
    loadEmpiricalData,
    setEmpiricalData,
    // Exposed for testing
    _internal: { normCdf, normPdf, erfc, interp, trapezoid, linspace, roundHalfEven },
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = FairnessEngine;
  } else {
    root.FairnessEngine = FairnessEngine;
  }
})(typeof window !== "undefined" ? window : globalThis);
