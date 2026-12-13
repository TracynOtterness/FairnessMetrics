/**
 * Main Application Entry Point
 * Orchestrates fetching data and updating visualizations
 */

document.addEventListener("DOMContentLoaded", () => {
  // Initialize Visualizations
  const bellCurveViz = new BellCurveViz("bell-curves-canvas");

  const confusionViz = new ConfusionMatrixViz(
    "confusion-matrix-a",
    "confusion-matrix-b",
    "metrics-a",
    "metrics-b"
  );

  const impossibilityViz = new ImpossibilityViz("impossibility-viz");

  // Main Update Function
  // All metrics are computed in the browser by FairnessEngine (a port of
  // app/math_engine.py), so the page also works as a static site.
  function updateDashboard(params) {
    try {
      const data = FairnessEngine.computeAllMetrics(params);

      // Update all visualizations
      bellCurveViz.update(data);
      confusionViz.update(data);
      impossibilityViz.update(data);
    } catch (error) {
      console.error("Error updating dashboard:", error);
    }
  }

  // Initialize Controls
  const controls = new Controls((params) => {
    // Use requestAnimationFrame to prevent UI blocking on rapid changes
    requestAnimationFrame(() => updateDashboard(params));
  });

  // Initial Load (COMPAS data is needed before the case-study presets work)
  FairnessEngine.loadEmpiricalData()
    .catch((error) => console.error("Error loading COMPAS data:", error))
    .finally(() => controls.triggerUpdate());
});
