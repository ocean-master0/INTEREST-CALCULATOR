/* ============================================================
   Glass Filter — injects the SVG displacement filter ONCE
   ============================================================ */
(function () {
  "use strict";

  var FILTER_ID = "container-glass";

  function hasSupport() {
    if (typeof CSS === "undefined" || typeof CSS.supports !== "function") return false;
    try {
      return CSS.supports("backdrop-filter", "url(#" + FILTER_ID + ")");
    } catch (e) {
      return false;
    }
  }

  function inject() {
    if (document.getElementById(FILTER_ID)) return;
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.setAttribute("style", "position:absolute");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");

    var defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    var filter = document.createElementNS("http://www.w3.org/2000/svg", "filter");
    filter.setAttribute("id", FILTER_ID);
    filter.setAttribute("x", "0%");
    filter.setAttribute("y", "0%");
    filter.setAttribute("width", "100%");
    filter.setAttribute("height", "100%");
    filter.setAttribute("color-interpolation-filters", "sRGB");

    var turb = document.createElementNS("http://www.w3.org/2000/svg", "feTurbulence");
    turb.setAttribute("type", "fractalNoise");
    turb.setAttribute("baseFrequency", "0.05 0.05");
    turb.setAttribute("numOctaves", "1");
    turb.setAttribute("seed", "1");
    turb.setAttribute("result", "turbulence");

    var blur1 = document.createElementNS("http://www.w3.org/2000/svg", "feGaussianBlur");
    blur1.setAttribute("in", "turbulence");
    blur1.setAttribute("stdDeviation", "2");
    blur1.setAttribute("result", "blurredNoise");

    var disp = document.createElementNS("http://www.w3.org/2000/svg", "feDisplacementMap");
    disp.setAttribute("in", "SourceGraphic");
    disp.setAttribute("in2", "blurredNoise");
    disp.setAttribute("scale", "70");
    disp.setAttribute("xChannelSelector", "R");
    disp.setAttribute("yChannelSelector", "B");
    disp.setAttribute("result", "displaced");

    var blur2 = document.createElementNS("http://www.w3.org/2000/svg", "feGaussianBlur");
    blur2.setAttribute("in", "displaced");
    blur2.setAttribute("stdDeviation", "4");
    blur2.setAttribute("result", "finalBlur");

    var comp = document.createElementNS("http://www.w3.org/2000/svg", "feComposite");
    comp.setAttribute("in", "finalBlur");
    comp.setAttribute("in2", "finalBlur");
    comp.setAttribute("operator", "over");

    filter.appendChild(turb);
    filter.appendChild(blur1);
    filter.appendChild(disp);
    filter.appendChild(blur2);
    filter.appendChild(comp);
    defs.appendChild(filter);
    svg.appendChild(defs);

    if (document.body) {
      document.body.appendChild(svg);
    } else {
      document.addEventListener("DOMContentLoaded", function () {
        document.body.appendChild(svg);
      });
    }
  }

  function applySupport() {
    var support = hasSupport();
    var reduced = false;
    try {
      reduced = window.matchMedia("(prefers-reduced-transparency: reduce)").matches;
    } catch (e) {}
    var level = reduced ? "none" : (support ? "full" : "blur");
    document.documentElement.dataset.glass = level;
  }

  function init() {
    inject();
    applySupport();
    // re-apply on theme change (manual toggle may change backdrop)
    try {
      var mq = window.matchMedia("(prefers-color-scheme: dark)");
      mq.addEventListener("change", applySupport);
    } catch (e) {}
    try {
      var mq2 = window.matchMedia("(prefers-reduced-transparency: reduce)");
      mq2.addEventListener("change", applySupport);
    } catch (e) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.LiquidGlassFilter = { inject: inject, hasSupport: hasSupport, applySupport: applySupport };
})();