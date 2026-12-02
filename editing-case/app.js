(() => {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const number = new Intl.NumberFormat("zh-CN");
  const SVG_NS = "http://www.w3.org/2000/svg";
  const COLORS = {
    ink: "#f4eddd",
    surface: "#14150f",
    grid: "#2c2f24",
    axis: "#4a4c3d",
    muted: "#aaa493",
    faint: "#827e70",
    gold: "#c4913a",
    blue: "#2f80d0"
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  /* ---------- Header, scroll progress, adaptive tone ---------- */
  const header = $("#siteHeader");
  const progress = $("#scrollProgress");
  const toneSections = $$("[data-nav-tone]");
  let scrollQueued = false;

  const paintScroll = () => {
    scrollQueued = false;
    const y = window.scrollY;
    if (header) {
      header.classList.toggle("is-solid", y > 28);
      const probe = header.getBoundingClientRect().bottom - 18;
      let tone = "dark";
      for (const section of toneSections) {
        const rect = section.getBoundingClientRect();
        if (rect.top <= probe && rect.bottom > probe) {
          tone = section.dataset.navTone || "dark";
          break;
        }
      }
      header.dataset.tone = tone;
    }
    if (progress) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? clamp(y / max, 0, 1) : 0;
      progress.style.transform = `scaleX(${ratio})`;
    }
  };

  const requestScrollPaint = () => {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(paintScroll);
  };

  window.addEventListener("scroll", requestScrollPaint, { passive: true });
  window.addEventListener("resize", requestScrollPaint, { passive: true });
  paintScroll();

  /* ---------- Video player ---------- */
  const film = $("#film");
  const filmPlayer = $("#filmPlayer");
  const playFilm = $("#playFilm");

  if (film && filmPlayer && playFilm) {
    const markPlaying = () => {
      filmPlayer.classList.add("is-playing");
      film.controls = true;
    };

    playFilm.addEventListener("click", () => {
      film.controls = true;
      const playback = film.play();
      if (playback && typeof playback.catch === "function") {
        playback.catch(() => {
          film.controls = true;
          filmPlayer.classList.remove("is-playing");
        });
      } else {
        markPlaying();
      }
    });

    film.addEventListener("play", markPlaying);
    film.addEventListener("ended", () => {
      filmPlayer.classList.remove("is-playing");
      film.controls = false;
      film.currentTime = 0;
    });
  }

  /* ---------- SVG helpers ---------- */
  const svgNode = (tag, attributes = {}, text) => {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attributes).forEach(([key, value]) => {
      if (value !== undefined && value !== null) node.setAttribute(key, String(value));
    });
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const formatWan = value => {
    if (value >= 10000) {
      const amount = value / 10000;
      return `${amount >= 10 ? amount.toFixed(1).replace(/\.0$/, "") : amount.toFixed(1).replace(/\.0$/, "")}万`;
    }
    return number.format(value);
  };

  const formatPercent = value => {
    const rounded = Math.round(value * 100) / 100;
    return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(2).replace(/0$/, "")}%`;
  };

  const makeTooltip = (root, title, rows) => {
    const tooltip = $(".chart-tooltip", root);
    if (!tooltip) return;
    tooltip.replaceChildren();

    const label = document.createElement("span");
    label.className = "tooltip-label";
    label.textContent = title;
    tooltip.appendChild(label);

    rows.forEach(row => {
      const element = document.createElement("span");
      element.className = "tooltip-row";

      const name = document.createElement("span");
      name.className = "tooltip-name";
      const key = document.createElement("i");
      key.className = `tooltip-key${row.benchmark ? " is-benchmark" : ""}`;
      key.setAttribute("aria-hidden", "true");
      name.append(key, document.createTextNode(row.name));

      const value = document.createElement("span");
      value.className = "tooltip-value";
      value.textContent = row.value;

      element.append(name, value);
      tooltip.appendChild(element);
    });

    tooltip.hidden = false;
    return tooltip;
  };

  const positionTooltip = (tooltip, root, x) => {
    if (!tooltip) return;
    const width = tooltip.offsetWidth || 160;
    const innerWidth = root.clientWidth;
    tooltip.style.left = `${clamp(x - width / 2, 10, innerWidth - width - 10)}px`;
    tooltip.style.top = "10px";
  };

  const hideTooltip = root => {
    const tooltip = $(".chart-tooltip", root);
    if (tooltip) tooltip.hidden = true;
    const cross = $(".chart-crosshair", root);
    if (cross) cross.setAttribute("opacity", "0");
    $$(".chart-focus", root).forEach(dot => dot.setAttribute("opacity", "0"));
  };

  /* ---------- Growth chart ---------- */
  const initGrowthChart = () => {
    const root = $("#growthChart");
    if (!root || typeof growthData === "undefined") return;

    const data = growthData.map(([label, value]) => ({ label, value }));
    const tooltip = $(".chart-tooltip", root);
    let state = null;
    let focusedIndex = 1;
    let lastWidth = 0;

    const render = () => {
      const width = Math.max(280, Math.round(root.clientWidth));
      if (width < 120) return;
      const compact = width < 600;
      const height = compact ? 280 : 350;
      const margin = {
        top: compact ? 38 : 38,
        right: compact ? 14 : 24,
        bottom: 32,
        left: compact ? 40 : 50
      };
      const innerWidth = Math.max(1, width - margin.left - margin.right);
      const innerHeight = Math.max(1, height - margin.top - margin.bottom);
      const maxValue = 420000;
      const xScale = index => margin.left + (index / (data.length - 1)) * innerWidth;
      const yScale = value => margin.top + innerHeight - (value / maxValue) * innerHeight;
      const baseLine = margin.top + innerHeight;

      root.querySelectorAll("svg").forEach(node => node.remove());
      const svg = svgNode("svg", {
        viewBox: `0 0 ${width} ${height}`,
        width: "100%",
        height,
        role: "presentation",
        "aria-hidden": "true",
        focusable: "false"
      });
      svg.style.height = `${height}px`;
      root.style.height = `${height}px`;

      const defs = svgNode("defs");
      const gradient = svgNode("linearGradient", { id: "growth-fill", x1: "0", y1: "0", x2: "0", y2: "1" });
      gradient.append(
        svgNode("stop", { offset: "0%", "stop-color": COLORS.gold, "stop-opacity": "0.2" }),
        svgNode("stop", { offset: "100%", "stop-color": COLORS.gold, "stop-opacity": "0" })
      );
      defs.appendChild(gradient);
      svg.appendChild(defs);

      const yTicks = compact ? [0, 200000, 400000] : [0, 100000, 200000, 300000, 400000];
      const labelSize = compact ? 8 : 8.5;
      yTicks.forEach(value => {
        const y = yScale(value);
        svg.appendChild(svgNode("line", {
          x1: margin.left,
          x2: width - margin.right,
          y1: y,
          y2: y,
          stroke: COLORS.grid,
          "stroke-width": 1
        }));
        svg.appendChild(svgNode("text", {
          x: margin.left - 9,
          y: y + 3,
          fill: COLORS.muted,
          "font-family": "IBM Plex Mono, monospace",
          "font-size": labelSize,
          "text-anchor": "end"
        }, value === 0 ? "0" : `${value / 10000}万`));
      });

      const xTickIndexes = compact ? [0, 4, 8, 12, 14] : [0, 3, 6, 9, 12, 14];
      xTickIndexes.forEach(index => {
        const x = xScale(index);
        svg.appendChild(svgNode("text", {
          x,
          y: height - 11,
          fill: COLORS.muted,
          "font-family": "IBM Plex Mono, monospace",
          "font-size": labelSize,
          "text-anchor": index === 0 ? "start" : index === data.length - 1 ? "end" : "middle"
        }, data[index].label));
      });

      svg.appendChild(svgNode("line", {
        x1: margin.left,
        x2: width - margin.right,
        y1: baseLine,
        y2: baseLine,
        stroke: COLORS.axis,
        "stroke-width": 1
      }));

      const linePoints = data.map((point, index) => `${index === 0 ? "M" : "L"} ${xScale(index).toFixed(2)} ${yScale(point.value).toFixed(2)}`).join(" ");
      const areaPath = `${linePoints} L ${xScale(data.length - 1).toFixed(2)} ${baseLine} L ${xScale(0).toFixed(2)} ${baseLine} Z`;

      svg.appendChild(svgNode("path", {
        d: areaPath,
        fill: COLORS.gold,
        "fill-opacity": "0.1"
      }));
      svg.appendChild(svgNode("path", {
        d: linePoints,
        fill: "none",
        stroke: COLORS.gold,
        "stroke-width": 2,
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      }));

      const peakIndexes = compact ? [1, 12] : [1, 3, 12];
      const annotationLabels = {
        1: "首波 37.9万",
        3: "二次 11.1万",
        12: "尾波 12.1万"
      };
      peakIndexes.forEach(index => {
        const pointX = xScale(index);
        const pointY = yScale(data[index].value);
        svg.appendChild(svgNode("circle", {
          cx: pointX,
          cy: pointY,
          r: 4.5,
          fill: COLORS.gold,
          stroke: COLORS.surface,
          "stroke-width": 2
        }));
        svg.appendChild(svgNode("text", {
          x: index === data.length - 1 ? pointX - 8 : pointX + 8,
          y: Math.max(margin.top - 18, pointY - 11),
          fill: COLORS.ink,
          "font-family": "Noto Sans SC, sans-serif",
          "font-size": compact ? 8.5 : 9.5,
          "font-weight": 500,
          "text-anchor": index === data.length - 1 ? "end" : "start"
        }, annotationLabels[index]));
      });

      const crosshair = svgNode("line", {
        class: "chart-crosshair",
        x1: 0,
        x2: 0,
        y1: margin.top,
        y2: baseLine,
        stroke: COLORS.axis,
        "stroke-width": 1,
        opacity: 0
      });
      svg.appendChild(crosshair);

      const focusDot = svgNode("circle", {
        class: "chart-focus",
        r: 5,
        fill: COLORS.gold,
        stroke: COLORS.surface,
        "stroke-width": 2,
        opacity: 0
      });
      svg.appendChild(focusDot);
      root.insertBefore(svg, tooltip);

      state = { width, height, margin, innerWidth, innerHeight, xScale, yScale, crosshair, focusDot, baseLine };
    };

    const showIndex = index => {
      if (!state) return;
      focusedIndex = clamp(index, 0, data.length - 1);
      const point = data[focusedIndex];
      const x = state.xScale(focusedIndex);
      const y = state.yScale(point.value);
      state.crosshair.setAttribute("x1", x);
      state.crosshair.setAttribute("x2", x);
      state.crosshair.setAttribute("opacity", "1");
      state.focusDot.setAttribute("cx", x);
      state.focusDot.setAttribute("cy", y);
      state.focusDot.setAttribute("opacity", "1");

      const label = `${point.label} / 每日新增`;
      const tip = makeTooltip(root, label, [{ name: "播放量", value: `${formatWan(point.value)}` }]);
      positionTooltip(tip, root, x);
    };

    const pointerIndex = event => {
      if (!state) return 0;
      const rect = root.getBoundingClientRect();
      const relativeX = clamp(event.clientX - rect.left, state.margin.left, state.width - state.margin.right);
      return Math.round(((relativeX - state.margin.left) / state.innerWidth) * (data.length - 1));
    };

    root.addEventListener("pointermove", event => {
      if (event.pointerType === "touch") return;
      showIndex(pointerIndex(event));
    }, { passive: true });
    root.addEventListener("pointerleave", () => hideTooltip(root));
    root.addEventListener("focus", () => showIndex(focusedIndex));
    root.addEventListener("blur", () => hideTooltip(root));
    root.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      if (event.key === "Home") showIndex(0);
      else if (event.key === "End") showIndex(data.length - 1);
      else showIndex(focusedIndex + (event.key === "ArrowRight" ? 1 : -1));
    });

    const resizeObserver = new ResizeObserver(() => {
      if (Math.abs(root.clientWidth - lastWidth) <= 2) return;
      lastWidth = root.clientWidth;
      render();
    });
    resizeObserver.observe(root);
    lastWidth = root.clientWidth;
    render();

    const tableHost = $("#growthTable");
    if (tableHost) {
      const table = document.createElement("table");
      table.className = "data-table";
      const caption = document.createElement("caption");
      caption.textContent = "发布后 14 天 · 每日新增播放";
      table.appendChild(caption);
      const thead = document.createElement("thead");
      const headRow = document.createElement("tr");
      ["日期", "新增播放", "累计"].forEach(label => {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = label;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      const tbody = document.createElement("tbody");
      let cumulative = 0;
      data.forEach(point => {
        cumulative += point.value;
        const row = document.createElement("tr");
        const date = document.createElement("td");
        date.textContent = `2026.${point.label}`;
        const views = document.createElement("td");
        views.textContent = number.format(point.value);
        const total = document.createElement("td");
        total.textContent = number.format(cumulative);
        row.append(date, views, total);
        tbody.appendChild(row);
      });
      table.appendChild(tbody);
      const tfoot = document.createElement("tfoot");
      const totalRow = document.createElement("tr");
      const totalLabel = document.createElement("th");
      totalLabel.scope = "row";
      totalLabel.textContent = "14 天合计";
      const totalValue = document.createElement("td");
      totalValue.textContent = number.format(977715);
      const totalPartial = document.createElement("td");
      totalPartial.textContent = "—";
      totalRow.append(totalLabel, totalValue, totalPartial);
      tfoot.appendChild(totalRow);
      table.appendChild(tfoot);
      tableHost.appendChild(table);
    }
  };

  /* ---------- Retention chart ---------- */
  const initRetentionChart = () => {
    const root = $("#retentionChart");
    if (!root || typeof retentionData === "undefined") return;

    const data = retentionData.map(([label, current, benchmark], index) => ({
      label,
      second: index,
      current,
      benchmark
    }));
    const tooltip = $(".chart-tooltip", root);
    let state = null;
    let focusedIndex = 20;
    let lastWidth = 0;

    const render = () => {
      const width = Math.max(280, Math.round(root.clientWidth));
      if (width < 120) return;
      const compact = width < 600;
      const height = compact ? 286 : 350;
      const margin = {
        top: 38,
        right: compact ? 14 : 24,
        bottom: 32,
        left: compact ? 40 : 50
      };
      const innerWidth = Math.max(1, width - margin.left - margin.right);
      const innerHeight = Math.max(1, height - margin.top - margin.bottom);
      const xScale = second => margin.left + (second / 54) * innerWidth;
      const yScale = value => margin.top + innerHeight - (value / 100) * innerHeight;
      const baseLine = margin.top + innerHeight;
      const labelSize = compact ? 8 : 8.5;

      root.querySelectorAll("svg").forEach(node => node.remove());
      const svg = svgNode("svg", {
        viewBox: `0 0 ${width} ${height}`,
        width: "100%",
        height,
        role: "presentation",
        "aria-hidden": "true",
        focusable: "false"
      });
      svg.style.height = `${height}px`;
      root.style.height = `${height}px`;

      const yTicks = compact ? [0, 50, 100] : [0, 25, 50, 75, 100];
      yTicks.forEach(value => {
        const y = yScale(value);
        svg.appendChild(svgNode("line", {
          x1: margin.left,
          x2: width - margin.right,
          y1: y,
          y2: y,
          stroke: COLORS.grid,
          "stroke-width": 1
        }));
        svg.appendChild(svgNode("text", {
          x: margin.left - 9,
          y: y + 3,
          fill: COLORS.muted,
          "font-family": "IBM Plex Mono, monospace",
          "font-size": labelSize,
          "text-anchor": "end"
        }, `${value}%`));
      });

      svg.appendChild(svgNode("line", {
        x1: margin.left,
        x2: width - margin.right,
        y1: baseLine,
        y2: baseLine,
        stroke: COLORS.axis,
        "stroke-width": 1
      }));

      const timingLabels = compact
        ? [{ second: 0, anchor: "start" }, { second: 18, anchor: "middle" }, { second: 36, anchor: "middle" }, { second: 54, anchor: "end" }]
        : [{ second: 0, anchor: "start" }, { second: 15, anchor: "middle" }, { second: 30, anchor: "middle" }, { second: 45, anchor: "middle" }, { second: 54, anchor: "end" }];
      timingLabels.forEach(({ second, anchor }) => {
        const label = second === 54 ? "00:54" : `00:${String(second).padStart(2, "0")}`;
        svg.appendChild(svgNode("text", {
          x: xScale(second),
          y: height - 11,
          fill: COLORS.muted,
          "font-family": "IBM Plex Mono, monospace",
          "font-size": labelSize,
          "text-anchor": anchor
        }, label));
      });

      const pathFor = key => data.map((point, index) => `${index === 0 ? "M" : "L"} ${xScale(point.second).toFixed(2)} ${yScale(point[key]).toFixed(2)}`).join(" ");

      svg.appendChild(svgNode("path", {
        d: pathFor("current"),
        fill: "none",
        stroke: COLORS.gold,
        "stroke-width": 2,
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      }));
      svg.appendChild(svgNode("path", {
        d: pathFor("benchmark"),
        fill: "none",
        stroke: COLORS.blue,
        "stroke-width": 2,
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      }));

      const crosshair = svgNode("line", {
        class: "chart-crosshair",
        x1: 0,
        x2: 0,
        y1: margin.top,
        y2: baseLine,
        stroke: COLORS.axis,
        "stroke-width": 1,
        opacity: 0
      });
      svg.appendChild(crosshair);

      const currentFocus = svgNode("circle", {
        class: "chart-focus",
        r: 5,
        fill: COLORS.gold,
        stroke: COLORS.surface,
        "stroke-width": 2,
        opacity: 0
      });
      const benchmarkFocus = svgNode("circle", {
        class: "chart-focus",
        r: 5,
        fill: COLORS.blue,
        stroke: COLORS.surface,
        "stroke-width": 2,
        opacity: 0
      });
      svg.append(currentFocus, benchmarkFocus);
      root.insertBefore(svg, tooltip);

      const currentAt20 = data[20].current;
      const benchmarkAt20 = data[20].benchmark;
      const gap = currentAt20 - benchmarkAt20;
      svg.appendChild(svgNode("text", {
        x: xScale(20) + 8,
        y: (yScale(currentAt20) + yScale(benchmarkAt20)) / 2 + 3,
        fill: COLORS.ink,
        "font-family": "IBM Plex Mono, monospace",
        "font-size": compact ? 7.5 : 8.5,
        "text-anchor": "start"
      }, `+${gap.toFixed(2)}pt`));

      svg.appendChild(svgNode("line", {
        x1: xScale(30),
        x2: xScale(30),
        y1: margin.top,
        y2: baseLine,
        stroke: COLORS.axis,
        "stroke-width": 1,
        opacity: 0.8
      }));
      svg.appendChild(svgNode("text", {
        x: xScale(30) - 6,
        y: margin.top - 12,
        fill: COLORS.muted,
        "font-family": "IBM Plex Mono, monospace",
        "font-size": compact ? 7.5 : 8.5,
        "text-anchor": "end"
      }, "30s 反超"));

      const endCurrent = data[data.length - 1].current;
      const endBenchmark = data[data.length - 1].benchmark;
      svg.appendChild(svgNode("circle", {
        cx: xScale(54),
        cy: yScale(endCurrent),
        r: 4.5,
        fill: COLORS.gold,
        stroke: COLORS.surface,
        "stroke-width": 2
      }));
      svg.appendChild(svgNode("circle", {
        cx: xScale(54),
        cy: yScale(endBenchmark),
        r: 4.5,
        fill: COLORS.blue,
        stroke: COLORS.surface,
        "stroke-width": 2
      }));

      state = { width, height, margin, innerWidth, innerHeight, xScale, yScale, crosshair, currentFocus, benchmarkFocus };
    };

    const showIndex = index => {
      if (!state) return;
      focusedIndex = clamp(index, 0, data.length - 1);
      const point = data[focusedIndex];
      const x = state.xScale(point.second);
      state.crosshair.setAttribute("x1", x);
      state.crosshair.setAttribute("x2", x);
      state.crosshair.setAttribute("opacity", "1");
      state.currentFocus.setAttribute("cx", x);
      state.currentFocus.setAttribute("cy", state.yScale(point.current));
      state.currentFocus.setAttribute("opacity", "1");
      state.benchmarkFocus.setAttribute("cx", x);
      state.benchmarkFocus.setAttribute("cy", state.yScale(point.benchmark));
      state.benchmarkFocus.setAttribute("opacity", "1");

      const tip = makeTooltip(root, `${point.label} / 留存`, [
        { name: "本片", value: formatPercent(point.current) },
        { name: "同类作品", value: formatPercent(point.benchmark), benchmark: true }
      ]);
      positionTooltip(tip, root, x);
    };

    const pointerIndex = event => {
      if (!state) return 0;
      const rect = root.getBoundingClientRect();
      const relativeX = clamp(event.clientX - rect.left, state.margin.left, state.width - state.margin.right);
      return Math.round(((relativeX - state.margin.left) / state.innerWidth) * 54);
    };

    root.addEventListener("pointermove", event => {
      if (event.pointerType === "touch") return;
      showIndex(pointerIndex(event));
    }, { passive: true });
    root.addEventListener("pointerleave", () => hideTooltip(root));
    root.addEventListener("focus", () => showIndex(focusedIndex));
    root.addEventListener("blur", () => hideTooltip(root));
    root.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      if (event.key === "Home") showIndex(0);
      else if (event.key === "End") showIndex(data.length - 1);
      else showIndex(focusedIndex + (event.key === "ArrowRight" ? 1 : -1));
    });

    const resizeObserver = new ResizeObserver(() => {
      if (Math.abs(root.clientWidth - lastWidth) <= 2) return;
      lastWidth = root.clientWidth;
      render();
    });
    resizeObserver.observe(root);
    lastWidth = root.clientWidth;
    render();

    const tableHost = $("#retentionTable");
    if (tableHost) {
      const table = document.createElement("table");
      table.className = "data-table";
      const caption = document.createElement("caption");
      caption.textContent = "00:00 — 00:54 · 逐秒留存";
      table.appendChild(caption);
      const thead = document.createElement("thead");
      const headRow = document.createElement("tr");
      ["时间", "本片", "同类作品"].forEach(label => {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = label;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);
      const tbody = document.createElement("tbody");
      data.forEach(point => {
        const row = document.createElement("tr");
        const time = document.createElement("td");
        time.textContent = point.label;
        const current = document.createElement("td");
        current.textContent = formatPercent(point.current);
        const benchmark = document.createElement("td");
        benchmark.textContent = formatPercent(point.benchmark);
        row.append(time, current, benchmark);
        tbody.appendChild(row);
      });
      table.appendChild(tbody);
      tableHost.appendChild(table);
    }
  };

  initGrowthChart();
  initRetentionChart();
})();
