// Reads {"calls": [{"fn": "computeAllMetrics"|"optimizeThresholds", "params": {...}}]}
// on stdin and prints the FairnessEngine results as a JSON array.
const fs = require("fs");
const path = require("path");
const engine = require(path.join(__dirname, "..", "app", "static", "js", "fairnessEngine.js"));

engine.setEmpiricalData(
  JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "app", "static", "data", "compas_empirical.json"), "utf8")
  )
);
const input = JSON.parse(fs.readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(input.calls.map((c) => engine[c.fn](c.params))));
