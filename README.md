# Fairness Metrics Visualizer

**An interactive tool that shows why no risk score can be "fair" by every definition at once, using the real COMPAS recidivism data.**

![Demo: loading COMPAS, sweeping the threshold, and optimizing for equal false positive rates](doc/images/demo.gif)

**▶ [Try the live demo](https://tracynotterness.github.io/FairnessMetrics/)** (runs in your browser, nothing to install)
· [Run it locally](#run-it-locally) in one command

---

## COMPAS in 30 seconds

COMPAS is a commercial risk score used in U.S. courts to predict whether a defendant will reoffend. In 2016, [ProPublica](https://www.propublica.org/article/machine-bias-risk-assessments-in-criminal-sentencing) analyzed scores for about 7,000 defendants in Broward County, Florida, and found a striking gap.

Click **Load COMPAS (General)** in this tool and you get the same picture from ProPublica's own data:

| Among defendants who... | Black defendants | White defendants |
|---|---|---|
| **did not** reoffend, share wrongly flagged high risk (false positive rate) | **45.7%** | **24.8%** |
| **did** reoffend, share wrongly rated low risk (false negative rate) | 28.0% | 47.0% |
| were flagged high risk, share who actually reoffended (precision / PPV) | **62.1%** | **57.7%** |

So the score is *biased*: Black defendants who never reoffended were flagged almost twice as often.

But the score is also *calibrated*: a "high risk" label means about the same thing for both groups (62% vs 58% went on to reoffend). The vendor's rebuttal rested on this measure.

**Both statements are true at the same time, and they have to be.** The two groups reoffend at different base rates in this data (51% vs 39%). When base rates differ, it is mathematically impossible for any imperfect score to have equal precision *and* equal error rates across groups ([Chouldechova 2017](#references); [Kleinberg, Mullainathan & Raghavan 2016](#references)). Fix one, and the other breaks.

This tool lets you watch that happen.

![COMPAS general recidivism loaded at a shared threshold](doc/images/compas-general.png)

### Try to fix it

Turn **FPR Parity** up to 10, uncheck **Enforce Equal Thresholds**, and click **Optimize Thresholds**. The optimizer picks a separate cutoff for each group so the false positive rates match at 32.9%. The precision gap promptly widens from 4.4 to 11.2 points (65.5% vs 54.3%).

![After optimizing for FPR parity: false positive rates match, precision diverges](doc/images/compas-fpr-parity.png)

There is no setting that zeroes every bar. That is the point.

---

## How to use it

### The equity sliders

The **Optimization** panel finds the threshold(s) that minimize a cost you define. That cost has two parts.

**Error costs** say how much you care about each kind of mistake overall:

| Slider | What it means |
|---|---|
| **False Positive Cost** (0.1–10) | Price of flagging someone who would not have reoffended (a false alarm). |
| **False Negative Cost** (0.1–10) | Price of clearing someone who did reoffend (a miss). |

**Equity penalties** say how much you want each group-level comparison to match. Each one adds a penalty proportional to the gap between the groups:

| Slider | Group comparison it pushes toward |
|---|---|
| **FPR Parity** (0–10) | Equal false positive rates: innocent people in each group are flagged equally often. ProPublica's criterion. |
| **FNR Parity** (0–10) | Equal false negative rates: people who will reoffend are missed equally often. |
| **PPV Parity** (0–10) | Equal precision ("calibration"): a high-risk label means the same thing in each group. The vendor's criterion. |
| **NPV Parity** (0–10) | Equal negative predictive value: a low-risk label means the same thing in each group. |

The optimizer minimizes:

```
cost = fp_cost × overall_FPR + fn_cost × overall_FNR
     + w_fpr × |FPR_A − FPR_B| + w_fnr × |FNR_A − FNR_B|
     + w_ppv × |PPV_A − PPV_B| + w_npv × |NPV_A − NPV_B|
```

using a vectorized NumPy grid search over every threshold from 0 to 100 in 0.5 steps (or every pair of thresholds, if **Enforce Equal Thresholds** is off). Turn up more than one parity slider and you can see the tension directly: the optimizer has to choose which gap to leave open.

### Other controls

- **Case Studies** loads the COMPAS general or violent recidivism data, or resets to a synthetic two-Gaussian model you can shape freely.
- **Classification Threshold** sets the score cutoff for each group by hand. **Lock Thresholds** keeps them equal.
- **Prevalence** and **Distribution Parameters** (synthetic mode only) set each group's base rate and the mean and spread of its risk scores.

### Reading the panels

- **Risk Score Distributions**: the score distribution of people who did and did not reoffend in each group, scaled by group size, with the threshold drawn on top. Click a legend item to hide that curve.
- **Confusion matrices**: true and false positives and negatives for each group and overall, scaled to 1,000 people per group, plus TPR, FPR, FNR, PPV and NPV.
- **Fairness Metric Comparison**: each metric side by side for both groups, with the gap. This is the impossibility theorem as a bar chart.

> **Try this first:** in synthetic mode, give both groups identical distributions and change only the prevalence sliders. The model is the same for everyone, yet the gaps appear anyway.

---

## About the COMPAS data

The COMPAS presets come from ProPublica's public [`compas-analysis`](https://github.com/propublica/compas-analysis) dataset (`compas-scores-two-years.csv` and its violent counterpart), filtered the same way ProPublica did. COMPAS gives each defendant a decile score from 1 to 10; the tool maps deciles onto the 0–100 axis and smooths them into a curve, so the default threshold of 40 roughly matches ProPublica's "medium or high risk" cutoff (decile 5 and up). `scripts/calculate_empirical.py` regenerates `app/static/data/compas_empirical.json` from the raw CSVs.

The figures above are computed from that smoothed curve and the groups' base rates. They land within about a point of ProPublica's published numbers (44.9% vs 23.5% false positive rate; 28.0% vs 47.7% false negative rate), not on them exactly.

---

## Run it locally

With Docker:

```bash
docker-compose up --build
```

Or with [uv](https://github.com/astral-sh/uv) (Python 3.11+):

```bash
uv run python run.py              # production-style (debug off)
FLASK_DEBUG=1 uv run python run.py  # auto-reload + debugger for local development
```

Then open <http://localhost:5000>.

### Tests and linting

```bash
uv sync --extra dev
uv run pytest
uv run ruff check . && uv run ruff format --check .
```

CI runs the same checks on every push and pull request.

### How the live demo works

The [live demo](https://tracynotterness.github.io/FairnessMetrics/) is a static build of the same page, hosted on GitHub Pages. All metrics and the threshold optimizer run in the browser through `app/static/js/fairnessEngine.js`, a JavaScript port of `app/math_engine.py`, so no Python server is needed. The Flask app serves the same page and keeps the API below for programmatic use.

- `tests/test_js_parity.py` runs both engines on hundreds of random inputs (Gaussian and both COMPAS presets) and fails if they disagree by more than 1e-9. It needs Node.js on the `PATH` and is skipped otherwise.
- `.github/workflows/pages.yml` runs the tests and publishes the site on every push to `master`.
- Preview the static build locally: `./scripts/build_static_site.sh && python -m http.server -d _site`.

---

### API

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/calculate` | All metrics for both groups, given distribution parameters and thresholds as query parameters. |
| `POST` | `/api/optimize` | Cost-minimizing thresholds, given distribution parameters plus `fp_weight`, `fn_weight`, `w_fpr`, `w_fnr`, `w_ppv`, `w_npv` and `constraint_equal` as JSON. |
| `GET` | `/api/health` | Returns `{"status": "healthy"}`. |

### Tech stack

| Layer | Technologies |
|---|---|
| **Backend** | Python ≥ 3.11, Flask ≥ 3.0, NumPy ≥ 1.26, SciPy ≥ 1.11 |
| **Frontend** | HTML5, Vanilla CSS, Vanilla JavaScript, Canvas API |
| **Package Manager** | [uv](https://github.com/astral-sh/uv) |
| **Linting / Formatting** | [Ruff](https://docs.astral.sh/ruff/) |
| **Containerization** | Docker + Docker Compose |

```
FairnessMetrics/
├── app/
│   ├── math_engine.py
│   ├── routes.py
│   ├── templates/index.html
│   └── static/
│       ├── data/compas_empirical.json  # COMPAS histograms (shared by Python and JS)
│       └── js/fairnessEngine.js        # Browser port of math_engine.py (powers the live demo)
├── scripts/                    # Rebuild the COMPAS data, fit Gaussians, build the static site
├── tests/                      # pytest suite: math engine, API, and JS/Python parity
├── doc/                        # Design notes and README images
├── Dockerfile
├── docker-compose.yml
├── pyproject.toml
└── run.py
```

---

## References

- Angwin, J., Larson, J., Mattu, S., & Kirchner, L. (2016). [Machine Bias](https://www.propublica.org/article/machine-bias-risk-assessments-in-criminal-sentencing). *ProPublica*. Methodology: [How We Analyzed the COMPAS Recidivism Algorithm](https://www.propublica.org/article/how-we-analyzed-the-compas-recidivism-algorithm). Data: [propublica/compas-analysis](https://github.com/propublica/compas-analysis).
- Chouldechova, A. (2017). Fair prediction with disparate impact: A study of bias in recidivism prediction instruments. *Big Data*, 5(2), 153–163. [arXiv:1610.07524](https://arxiv.org/abs/1610.07524).
- Kleinberg, J., Mullainathan, S., & Raghavan, M. (2017). Inherent trade-offs in the fair determination of risk scores. *Proceedings of ITCS 2017*. [arXiv:1609.05807](https://arxiv.org/abs/1609.05807).

## Educational Background

The **Impossibility Theorem of Fairness** (independently proven by Chouldechova 2017 and Kleinberg et al. 2016) states that when two groups have different base rates, a classifier cannot simultaneously satisfy:

- **Calibration** (equal PPV across groups), and
- **Error-rate parity** (equal FPR and FNR across groups)

…unless the classifier is perfect or the base rates are identical.

> 💡 **Try it**: set both populations to identical distributions, then change only the prevalence sliders. Watch the Fairness Metric Comparison panel show growing disparities even though the underlying risk-score model is the same for both groups.

The `scripts/fit_compas.py` utility demonstrates this concretely by fitting Gaussian parameters to the publicly reported FPR/FNR figures from the COMPAS recidivism study (ProPublica, 2016).

To rebuild the empirical COMPAS histograms used by the **Load COMPAS** buttons, clone [propublica/compas-analysis](https://github.com/propublica/compas-analysis) and run:

```bash
uv run python scripts/calculate_empirical.py path/to/compas-analysis
```

## License

[MIT](LICENSE) © Tracyn Otterness
