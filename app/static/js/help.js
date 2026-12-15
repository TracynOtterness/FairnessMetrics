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
        <p>In this playground, every simulated person has a true <strong>risk score</strong> from 0 to 100. The tool tries to model that score by sorting people into 10 risk buckets. Anyone scoring <strong>above</strong> the threshold is flagged positive (for example, "high risk"). Everyone else is flagged negative.</p>
        <p class="help-note">The true score is imaginary. No real tool can measure it. See the glossary in About for the limits of this model.</p>
        <ul>
          <li><strong>Threshold A</strong> applies to Population A. <strong>Threshold B</strong> applies to Population B.</li>
          <li>Raising the threshold flags fewer people. That lowers the false alarm rate (FPR) but raises the miss rate (FNR). Lowering it does the opposite.</li>
          <li><strong>Lock Thresholds</strong> (on by default) makes both thresholds move together, so both groups use the same cutoff. Turn it off to set different cutoffs. The optimizer also turns it off when it picks different cutoffs.</li>
          <li>Click a number next to a slider label to type an exact value.</li>
        </ul>`,
    },

    optimize: {
      html: `
        <p><strong>Optimize Thresholds</strong> searches for the cutoffs with the lowest cost, using the current prevalences and distributions. It writes the result into Thresholds A and B. It never changes prevalence or distribution settings.</p>
        <ul>
          <li><strong>What it searches:</strong> cutoffs from 0 to 100 in steps of 0.5. With <strong>Enforce Equal Thresholds</strong> on (the default), it tries 201 cutoffs that apply to both groups. With it off, it tries every pair of A and B cutoffs, about 40,000 pairs.</li>
          <li><strong>Cost</strong> = FP Cost × pooled FPR + FN Cost × pooled FNR + equity penalties. <em>Pooled FPR</em> is the share of all truly negative people, from both groups, who get flagged. <em>Pooled FNR</em> is the share of all truly positive people, from both groups, who get missed. Each group counts in proportion to its size.</li>
          <li><strong>Ties:</strong> if two pairs have the same lowest cost, the first one found wins. That is the lower threshold.</li>
        </ul>
        <p><strong>Two views of fairness</strong></p>
        <p>People disagree about what "fair" should mean, and the optimizer can serve either view. Neither view is treated here as correct.</p>
        <p><strong>1. Equal treatment (equality).</strong> Everyone is judged by the same process and the same cutoff, regardless of group. Fairness means the rules do not change based on who a person is.</p>
        <ul>
          <li><strong>Settings:</strong> keep <strong>Enforce Equal Thresholds</strong> on and leave all four parity weights at 0. The optimizer then uses one shared cutoff and minimizes pooled error, without looking at group identity.</li>
          <li><strong>Strengths:</strong> one rule for everyone, easy to explain and to challenge, and no group-specific cutoffs.</li>
          <li><strong>Costs:</strong> a shared cutoff can leave the error rates unequal across groups, and pooled error counts larger groups more. The model's distributions and prevalences are inputs, so equal treatment does not by itself produce equal outcomes.</li>
        </ul>
        <p><strong>2. Equal outcomes (equity).</strong> Groups should bear comparable burdens of error, so that a gap between them is itself a harm to correct.</p>
        <ul>
          <li><strong>Settings:</strong> raise one or more of <strong>FPR Parity</strong> (equal false alarm rates), <strong>FNR Parity</strong> (equal miss rates), <strong>PPV Parity</strong> (equal precision), or <strong>NPV Parity</strong> (equal negative predictive value). Turning off <strong>Enforce Equal Thresholds</strong> lets the groups have different cutoffs, which the optimizer can use to shrink those gaps.</li>
          <li><strong>Strengths:</strong> it names the gap directly and targets it, so the people in each group are less likely to carry a larger share of the mistakes.</li>
          <li><strong>Costs:</strong> different cutoffs mean the groups are judged by different rules, which some people object to on their own. The four parity metrics generally cannot all be equal when base rates differ (see the Impossibility Theorem panel), so closing one gap can widen another. The parity weights are a judgment call.</li>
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
        <p>This chart shows how many people have each risk score, with one curve per population and outcome. The scores are simulated. Real risk tools like COMPAS only report buckets, and their scores are not a measured quantity.</p>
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
        <p>So you have to choose which comparison matters most for your question. The parity weights in Optimization are one way to make that trade-off explicit.</p>`,
    },

    glossary: {
      html: `
        <p><strong>Fairness is not one thing.</strong> People use the word for different ideas. This tool shows two common ones, and it does not decide which one is right:</p>
        <ul>
          <li><strong>Equal treatment (equality):</strong> everyone goes through the same process and the same cutoff.</li>
          <li><strong>Equal outcomes (equity):</strong> groups get comparable results, such as equal error rates or equal meaning of a flag.</li>
        </ul>
        <p>The Impossibility Theorem says that when base rates differ, you usually cannot satisfy all the equity metrics at once. Choosing which one to satisfy is a value judgment.</p>
        <p><strong>Which settings target which metric</strong></p>
        <ul>
          <li><strong>Lock Thresholds / Enforce Equal Thresholds:</strong> one shared cutoff for both groups. This is equal treatment. It does not guarantee equal error rates.</li>
          <li><strong>FPR Parity:</strong> equal false alarm rates. Someone who will not reoffend is equally likely to be flagged in either group.</li>
          <li><strong>FNR Parity:</strong> equal miss rates. Someone who will reoffend is equally likely to be missed in either group.</li>
          <li><strong>PPV Parity:</strong> equal precision. A flagged person has the same chance of being truly positive in either group. This is calibration.</li>
          <li><strong>NPV Parity:</strong> equal negative predictive value. An unflagged person has the same chance of being truly negative in either group.</li>
          <li><strong>FP Cost / FN Cost:</strong> how much each kind of error counts overall. They do not look at groups separately.</li>
        </ul>
        <p class="help-note"><strong>Limits of the model:</strong> the risk scores here are imaginary, generated from normal or empirical shapes. Real tools never observe a true score. They only see the features they were built on and the outcomes that followed, which can themselves reflect unequal policing or records. The numbers show trade-offs between definitions. They do not say which definition is right.</p>`,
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
