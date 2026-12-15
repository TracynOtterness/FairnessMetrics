/**
 * Info popups
 * Adds an "i" button beside each panel heading (marked with data-help in
 * index.html). Clicking it opens one shared <dialog> with an explanation of
 * that panel. The text below is static and written by hand, so it is safe to
 * insert as HTML.
 *
 * Accessibility: the native dialog traps focus while open, closes on Escape,
 * and returns focus to the button that opened it.
 */

(function () {
  "use strict";

  const HELP = {
    threshold: {
      html: `
        <p>Each person gets a risk score from 0 to 100. Anyone scoring <strong>above</strong> the threshold is flagged positive (for example, "high risk"). Everyone else is flagged negative.</p>
        <ul>
          <li><strong>Threshold A</strong> applies to Population A. <strong>Threshold B</strong> applies to Population B.</li>
          <li>Raising the threshold flags fewer people. That lowers the false alarm rate (FPR) but raises the miss rate (FNR). Lowering it does the opposite.</li>
          <li><strong>Lock Thresholds</strong> (on by default) makes both thresholds move together, so both groups use the same cutoff. Turn it off to set different cutoffs. The optimizer also turns it off when it picks different cutoffs.</li>
          <li>Click a number next to a slider label to type an exact value.</li>
        </ul>`,
    },

    optimize: {
      html: `
        <p><strong>Optimize Thresholds</strong> searches for the cutoffs that give the lowest cost, using the current prevalences and distributions. It writes the result into Thresholds A and B. It never changes prevalence or distribution settings.</p>
        <ul>
          <li><strong>What it searches:</strong> cutoffs from 0 to 100 in steps of 0.5. With <strong>Enforce Equal Thresholds</strong> on (the default), it tries 201 cutoffs that apply to both groups. With it off, it tries every pair of A and B cutoffs, about 40,000 pairs.</li>
          <li><strong>Cost</strong> = FP Cost × pooled FPR + FN Cost × pooled FNR + equity penalties.
            <ul>
              <li><em>Pooled FPR</em> is the share of all truly negative people, from both groups combined, who get flagged. <em>Pooled FNR</em> is the share of all truly positive people, from both groups, who get missed. Each group counts in proportion to its size.</li>
              <li><em>Equity penalties</em> add, for each parity weight above zero, that weight × the gap between Population A and B on FPR, FNR, PPV, or NPV.</li>
            </ul>
          </li>
          <li>With the default weights (costs 1, parity 0), the optimizer only minimizes the combined error rates. It ignores fairness between groups. Raising a parity weight pushes it toward cutoffs where that metric matches across groups, even if total errors go up.</li>
          <li><strong>Ties:</strong> if two pairs have the same lowest cost, the first one found wins. That is the lower threshold.</li>
          <li><strong>Enforce Equal Thresholds</strong> decides whether both groups must share one cutoff. Separate cutoffs can close a gap on one metric, but they mean the groups are judged by different rules.</li>
        </ul>`,
    },

    cases: {
      html: `
        <p>The COMPAS case studies use real data from ProPublica's 2016 analysis of COMPAS, a recidivism risk tool used in US courts. The risk scores are decile scores (1 to 10), shown on the 0 to 100 axis.</p>
        <ul>
          <li><strong>Load COMPAS (General)</strong> uses people who were rearrested for any offense within two years. <strong>Load COMPAS (Violent)</strong> uses violent rearrests.</li>
          <li>Each preset sets each group's prevalence to its recidivism rate in the data and sets both thresholds to 40. The distribution sliders are disabled because the shapes come from the data.</li>
          <li><strong>What to look for:</strong> with one shared cutoff, African-American defendants who did not reoffend are flagged as false alarms far more often than white defendants who did not reoffend. White defendants who did reoffend are missed more often. PPV is similar for both groups. This is the Impossibility Theorem in action.</li>
          <li><strong>Reset to Gaussian (Custom)</strong> returns to the sliders so you can build your own populations.</li>
        </ul>`,
    },

    population: {
      html: `
        <p>Each population has its own base rate and risk score distributions.</p>
        <ul>
          <li><strong>Prevalence</strong> is the share of this group who are truly positive. At 0.30, 30 out of 100 people are truly positive and 70 are truly negative.</li>
          <li><strong>Distribution Parameters</strong> set two curves. The <em>Positive</em> curve shows risk scores for truly positive people. The <em>Negative</em> curve shows scores for truly negative people. μ (mu) is the average score and σ (sigma) is how spread out the scores are.</li>
          <li>The more the two curves overlap, the more mistakes any threshold makes. Narrower curves that are far apart make a more accurate classifier.</li>
          <li><strong>Try this:</strong> give both populations identical distributions but different prevalences. Use the same threshold for both. The error rates (FPR and FNR) match, but PPV does not.</li>
        </ul>`,
    },

    distributions: {
      html: `
        <p>This chart shows how many people have each risk score, with one curve per population and outcome.</p>
        <ul>
          <li>Each population has a positive curve (truly positive people) and a negative curve (truly negative people). The legend under the chart shows which color is which.</li>
          <li>The vertical line marks the classification threshold. Anyone to the right of it is flagged positive.</li>
          <li>The area under a positive curve to the right of the line is the share of truly positive people who are flagged (TPR). The area under a negative curve to the right of the line is the share of truly negative people who are flagged (FPR).</li>
          <li>When the threshold lines for A and B are apart, each group is judged by its own cutoff.</li>
        </ul>`,
    },

    confusion: {
      html: `
        <p>Each matrix counts what happened to 1,000 people in the population (the Overall matrix adds both populations, so 2,000 people).</p>
        <ul>
          <li><strong>True Positive:</strong> flagged positive, and truly positive.</li>
          <li><strong>False Positive:</strong> flagged positive, but truly negative (a false alarm).</li>
          <li><strong>False Negative:</strong> not flagged, but truly positive (a miss).</li>
          <li><strong>True Negative:</strong> not flagged, and truly negative.</li>
        </ul>
        <p><strong>The metrics under each matrix:</strong></p>
        <ul>
          <li><strong>PPV (precision):</strong> of the people flagged positive, the share who are truly positive. TP ÷ (TP + FP).</li>
          <li><strong>NPV (negative precision):</strong> of the people not flagged, the share who are truly negative. TN ÷ (TN + FN).</li>
          <li><strong>FPR (false alarm rate):</strong> of the truly negative people, the share who were flagged. FP ÷ (FP + TN).</li>
          <li><strong>FNR (miss rate):</strong> of the truly positive people, the share who were not flagged. FN ÷ (FN + TP).</li>
        </ul>
        <p>FPR and FNR depend only on the threshold and the distributions. PPV and NPV also depend on prevalence, which is why they change when the base rate changes.</p>`,
    },

    comparison: {
      html: `
        <p>Each pair of bars compares one metric for Population A and Population B. The Δ tag shows the gap in percentage points.</p>
        <p><strong>The Impossibility Theorem</strong> (Kleinberg, Mullainathan and Raghavan, 2016; Chouldechova, 2017) says that when base rates differ and the classifier is not perfect, you cannot make PPV, FPR, and FNR equal across groups all at once.</p>
        <p>The reason is this identity, which holds for each group:</p>
        <p class="help-formula">FPR = (p ÷ (1 − p)) × ((1 − PPV) ÷ PPV) × (1 − FNR)</p>
        <p>Here p is the group's prevalence. If prevalence differs, then equal PPV and equal FNR force FPR to differ. The only exceptions are equal base rates or a perfect classifier.</p>
        <p>So you have to choose which fairness goal matters most. The parity weights in Optimization are one way to make that trade-off explicit.</p>`,
    },
  };

  let dialog = null;
  let titleEl = null;
  let bodyEl = null;
  let lastTrigger = null;

  function buildDialog() {
    dialog = document.createElement("dialog");
    dialog.className = "help-dialog";
    dialog.setAttribute("aria-labelledby", "help-dialog-title");
    dialog.innerHTML = `
      <div class="help-header">
        <h2 id="help-dialog-title"></h2>
        <button type="button" class="help-close" aria-label="Close">×</button>
      </div>
      <div class="help-body"></div>`;
    document.body.appendChild(dialog);

    titleEl = dialog.querySelector("#help-dialog-title");
    bodyEl = dialog.querySelector(".help-body");

    dialog.querySelector(".help-close").addEventListener("click", closeDialog);
    // Clicking the dimmed backdrop closes the dialog. Clicks inside it have
    // the dialog's content box as target, not the dialog itself.
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) closeDialog();
    });
    dialog.addEventListener("close", () => {
      if (lastTrigger) lastTrigger.focus();
      lastTrigger = null;
    });
  }

  function closeDialog() {
    if (dialog && dialog.open) dialog.close();
  }

  function openDialog(heading, entry, button) {
    if (!dialog) buildDialog();
    lastTrigger = button;
    // Population headings change text in case-study mode, so read them now.
    titleEl.textContent = heading.textContent.trim();
    bodyEl.innerHTML = entry.html;
    bodyEl.scrollTop = 0;
    dialog.showModal();
  }

  function attach(heading, key) {
    const entry = HELP[key];
    if (!entry || !heading.parentNode) return;

    const row = document.createElement("div");
    row.className = "panel-heading";
    heading.parentNode.insertBefore(row, heading);
    row.appendChild(heading);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "info-btn";
    button.textContent = "i";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", `About ${heading.textContent.trim()}`);
    button.title = "What is this?";
    button.addEventListener("click", () => {
      button.setAttribute("aria-label", `About ${heading.textContent.trim()}`);
      openDialog(heading, entry, button);
    });
    row.appendChild(button);
  }

  function init() {
    document.querySelectorAll("[data-help]").forEach((heading) => {
      attach(heading, heading.dataset.help);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

})();
