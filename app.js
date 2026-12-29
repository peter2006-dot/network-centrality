"use strict";

const data = window.classData;
const byId = new Map(data.nodes.map(node => [node.id, node]));
const communities = new Map();

const metrics = {
  indegree: { perceived: "popularity", unit: "人", label: "入度人数" },
  indegreeRank: { perceived: "rank", unit: "档", label: "入度十分位" },
  betweenness: { perceived: "rank", unit: "档", label: "介数十分位" },
  eigenvector: { perceived: "rank", unit: "档", label: "特征向量十分位" },
};
const colors = { high: "#ab413b", low: "#285e9b", exact: "#276f63", missing: "#7a8796" };
const state = { metric: "indegree", selected: [], community: null, selectionLabel: "" };
const historySteps = [];
const previousButton = document.querySelector("#previous");
let currentStep;
const network = document.querySelector("#network");
const scatter = document.querySelector("#scatter");
const communityChart = document.querySelector("#community-chart");
const picker = document.querySelector("#node-picker");
const detail = document.querySelector("#detail");
const svgNamespace = "http://www.w3.org/2000/svg";

function svg(tag, attributes = {}, content = "") {
  const element = document.createElementNS(svgNamespace, tag);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  if (content !== "") element.textContent = content;
  return element;
}

function html(tag, content = "", className = "") {
  const element = document.createElement(tag);
  element.textContent = content;
  if (className) element.className = className;
  return element;
}

function compare(node, metric = state.metric) {
  const perceived = node[metrics[metric].perceived];
  const actual = node[metric];
  if (perceived === null || actual === null) return { perceived, actual, difference: null };
  return { perceived, actual, difference: perceived - actual };
}

function differenceColor(difference) {
  if (difference === null) return colors.missing;
  if (difference > 0) return colors.high;
  if (difference < 0) return colors.low;
  return colors.exact;
}

function selectNodes(ids, community = null, label = "") {
  state.selected = ids;
  state.community = community;
  state.selectionLabel = label;
  render();
}

function svgButton(key, label, selected, onSelect) {
  const button = svg("g", {
    class: "svg-button", tabindex: "0", role: "button", "aria-label": label,
    "aria-pressed": selected, "data-focus-key": key,
  });
  button.append(svg("title", {}, label));
  button.addEventListener("click", onSelect);
  button.addEventListener("keydown", event => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      onSelect();
    }
  });
  return button;
}

// Separate nearby labels once per viewport shape. Selections never change coordinates.
const compact = matchMedia("(max-width: 700px)");
function networkPositions() {
  const [width, height] = compact.matches ? [444, 482] : [690, 398];
  network.setAttribute("viewBox", "0 0 " + width + " " + height);
  const points = data.nodes.map(n => [30 + n.x * (width - 60), 28 + n.y * (height - 56)]);
  for (let step = 0; step < 120; step++) {
    for (const [i, a] of points.entries()) {
      for (const b of points.slice(i + 1)) {
        const dx = a[0] - b[0], dy = a[1] - b[1];
        const distance = Math.hypot(dx, dy);
        if (distance >= 51) continue;
        const push = (51 - distance) / (2 * distance);
        a[0] += dx * push; a[1] += dy * push;
        b[0] -= dx * push; b[1] -= dy * push;
      }
      a[0] = Math.max(24, Math.min(width - 24, a[0]));
      a[1] = Math.max(24, Math.min(height - 24, a[1]));
    }
  }
  return new Map(data.nodes.map((n,i) => [n.id, points[i]]));
}
let position = networkPositions();
compact.addEventListener("change", () => { position = networkPositions(); render(); });
const palette = {high:"#ff9978", low:"#85c7ff", exact:"#63dfbf", missing:"#a2afbf"};
function category(n) {
  const d = compare(n).difference;
  return d === null ? "missing" : d === 0 ? "exact" : d > 0 ? "high" : "low";
}

function drawNetwork(selection) {
  network.replaceChildren();
  const communitySelected = state.community !== null;
  document.querySelector("#network-edge-label").textContent =
    !selection.size ? "全班 · 有向网络" : communitySelected ? "金色线为社区内部提名" : "金色线为相关提名";
  const definitions = svg("defs");
  const reverseEdges = new Set(data.edges.map(([source, target]) => target + "/" + source));
  for (const [id, color] of [["arrow-default", "#90afc8"], ["arrow-selected", "#ffda8b"]]) {
    const arrow = svg("marker", {
      id, viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 7, markerHeight: 7,
      markerUnits: "userSpaceOnUse", orient: "auto",
    });
    arrow.append(svg("path", { d: "M 0 0 L 8 4 L 0 8 z", fill: color }));
    definitions.append(arrow);
  }

  const adjacent = new Set();
  const quietEdges = svg("g");
  const activeEdges = svg("g");
  for (const [source, target] of data.edges) {
    const active = communitySelected
      ? selection.has(source) && selection.has(target)
      : selection.has(source) || selection.has(target);
    if (active) {
      adjacent.add(source);
      adjacent.add(target);
    }
    const [x1, y1] = position.get(source);
    const [x2, y2] = position.get(target);
    const distance = Math.hypot(x2 - x1, y2 - y1);
    if (distance < 14) continue;
    const dx = (x2 - x1) / distance;
    const dy = (y2 - y1) / distance;
    const bend = reverseEdges.has(source + "/" + target) ? Math.min(13, distance / 5) : 0;
    const path = svg("path", {
      d: `M ${x1 + dx * 16} ${y1 + dy * 16} Q ${(x1 + x2) / 2 - dy * bend} ${(y1 + y2) / 2 + dx * bend} ${x2 - dx * 18} ${y2 - dy * 18}`,
      class: "network-edge",
      fill: "none",
      stroke: active ? "#ffda8b" : "#90afc8",
      "stroke-width": active ? 2.2 : 1.05,
      "marker-end": active ? "url(#arrow-selected)" : "url(#arrow-default)",
      opacity: active ? 1 : selection.size ? 0.17 : 0.68,
      "data-source": source,
      "data-target": target,
      "data-active": active,
    });
    (active ? activeEdges : quietEdges).append(path);
  }
  network.append(definitions, quietEdges, activeEdges);


  for (const node of data.nodes) {
    const [x, y] = position.get(node.id);
    const selected = selection.has(node.id);
    const neighbor = adjacent.has(node.id);
    const visible = selected || neighbor || selection.size === 0;
    const group = svgButton("network-" + node.id, "节点 " + node.id + "，" + describe(node), selected, () => selectNodes([node.id]));
    group.setAttribute("data-node", node.id);
    group.setAttribute("transform", `translate(${x} ${y})`);
    group.append(svg("circle", { r: 19, fill: "transparent", class: "focus-ring" }));
    group.append(svg("circle", {
      r: 16,
      class: "point",
      fill: palette[category(node)],
      stroke: selected ? "#fff" : "#132c42",
      "stroke-width": selected ? 2.5 : 1.45,
      opacity: visible ? 1 : 0.38,
    }));
    group.append(svg("text", {y: 4.5, "text-anchor":"middle", class:"svg-label node-label",
      opacity: visible ? 1 : .72}, node.id));
    network.append(group);
  }
}

function drawScatter(selection) {
  scatter.replaceChildren();
  const metric = metrics[state.metric];
  const groups = new Map();
  for (const node of data.nodes) {
    const values = compare(node);
    if (values.difference === null) continue;
    const key = values.actual + "/" + values.perceived;
    if (!groups.has(key)) groups.set(key, { ...values, ids: [] });
    groups.get(key).ids.push(node.id);
  }
  const validCount = [...groups.values()].reduce((count, group) => count + group.ids.length, 0);
  const summary = `${validCount} / ${data.nodes.length} 人有可比较的自评。`;
  const selectedValid = [...groups.values()].reduce(
    (count, group) => count + group.ids.filter(id => selection.has(id)).length, 0,
  );
  document.querySelector("#scatter-summary").textContent = selection.size
    ? summary + `选中 ${selection.size} 人，其中 ${selectedValid} 人可比较。`
    : summary + "点选标记可联动网络。";
  document.querySelector("#scatter-count-label").textContent = selection.size
    ? "标记上的分数为选中 / 同位置总数"
    : "数字表示同位置节点数";

  const isCount = state.metric === "indegree";
  const min = isCount ? 0 : 1;
  const max = isCount ? Math.max(1, ...[...groups.values()].flatMap(group => [group.perceived, group.actual])) : 10;
  const left = 58;
  const top = 27;
  const span = 327;
  const px = value => left + (value - min) / (max - min) * span;
  const py = value => top + (max - value) / (max - min) * span;
  scatter.append(
    svg("path", { d: `M ${left} ${top} H ${left + span} L ${left} ${top + span} Z`, fill: "#fcf1ef" }),
    svg("path", { d: `M ${left} ${top + span} H ${left + span} V ${top} Z`, fill: "#edf4fc" }),
  );
  for (let value = min; value <= max; value += 1) {
    scatter.append(
      svg("path", {
        d: `M ${px(value)} ${top} V ${top + span} M ${left} ${py(value)} H ${left + span}`,
        stroke: "#ced9e5", "stroke-opacity": 0.72, fill: "none",
      }),
      svg("text", { x: px(value), y: top + span + 19, "text-anchor": "middle", class: "axis-tick" }, value),
      svg("text", { x: left - 12, y: py(value) + 4, "text-anchor": "end", class: "axis-tick" }, value),
    );
  }
  scatter.append(
    svg("path", { d: `M ${left} ${top} V ${top + span} H ${left + span}`, stroke: "#677b95", fill: "none" }),
    svg("path", {
      d: `M ${left} ${top + span} L ${left + span} ${top}`,
      stroke: "#6d8098", "stroke-width": 1.4, "stroke-dasharray": "5 5",
    }),
    svg("text", { x: left + 15, y: top - 10, class: "region-label" }, "上方高估"),
    svg("text", { x: left + span, y: 401, class: "region-label", "text-anchor": "end" }, "下方低估"),
    svg("text", { x: left + span / 2, y: 401, "text-anchor": "middle", class: "axis-title" }, `实际（${metric.unit}）`),
    svg("text", { transform: "translate(16 190) rotate(-90)", "text-anchor": "middle", class: "axis-title" }, `自评（${metric.unit}）`),
  );
  for (const [key, point] of groups) {
    const selectedCount = point.ids.filter(id => selection.has(id)).length;
    const selected = selectedCount > 0;
    const partial = selected && selectedCount < point.ids.length;
    const label = `实际 ${point.actual} ${metric.unit}，自评 ${point.perceived} ${metric.unit}，节点 ${point.ids.join("、")}`
      + (partial ? `，其中 ${selectedCount} 人选中` : "");
    const button = svgButton("scatter-" + key, label, selected, () => selectNodes(point.ids));
    button.setAttribute("transform", `translate(${px(point.actual)} ${py(point.perceived)})`);
    button.setAttribute("data-members", point.ids.join(","));
    button.setAttribute("data-selected-count", selectedCount);
    const radius = partial ? 13 : point.ids.length > 1 ? 11 : 7;
    if (selected) button.append(svg("circle", { r: radius + 3.2, fill: "none", stroke: "#112844", "stroke-width": 1.6 }));
    button.append(svg("circle", { r: radius + 3, fill: "transparent", class: "focus-ring" }));
    button.append(svg("circle", {
      r: radius, class: "point", stroke: "white", "stroke-width": 1.6,
      fill: differenceColor(point.difference), opacity: selection.size && !selected ? 0.38 : 1,
    }));
    if (point.ids.length > 1) {
      button.append(svg("text", {
        y: partial ? 3 : 4, "text-anchor": "middle",
        class: partial ? "svg-label group-count scatter-fraction" : "svg-label group-count",
        opacity: selection.size && !selected ? 0.55 : 1,
      }, partial ? `${selectedCount}/${point.ids.length}` : point.ids.length));
    }
    scatter.append(button);
  }
}

function signed(value) {
  if (value === null) return "—";
  if (value > 0) return "+" + value;
  if (value < 0) return "−" + Math.abs(value);
  return "0";
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((first, second) => first - second);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

function summarizeCommunities() {
  return [...communities].sort(([first], [second]) => first - second).map(([id, members]) => {
    const distribution = new Map();
    const differences = [];
    for (const nodeId of members) {
      const { difference } = compare(byId.get(nodeId));
      if (difference === null) continue;
      if (!distribution.has(difference)) distribution.set(difference, []);
      distribution.get(difference).push(nodeId);
      differences.push(difference);
    }
    const valid = differences.length;
    return { id, members, distribution, differences, valid, median: median(differences) };
  });
}

function drawCommunities(selection, groups) {
  const { unit } = metrics[state.metric];
  const maxDifference = state.metric === "indegree"
    ? Math.max(1, ...groups.flatMap(group => group.differences.map(Math.abs)))
    : 9;
  const tickStep = maxDifference >= 7 ? 3 : 1;
  const ticks = [0];
  for (let value = tickStep; value < maxDifference; value += tickStep) ticks.push(value, -value);
  ticks.push(-maxDifference, maxDifference);
  const position = value => ((value + maxDifference) / (maxDifference * 2)) * 100 + "%";

  const header = html("div", "", "community-line community-header");
  header.setAttribute("aria-hidden", "true");
  header.append(
    html("span", "社区"),
    html("span", `低估 ← 偏差（${unit}） → 高估`, "community-plot community-axis-heading"),
    html("span", "有效 / 总数"),
    html("span", "中位数"),
  );
  communityChart.replaceChildren(header);

  for (const group of groups) {
    const { id, members, distribution, valid, median } = group;
    const active = state.community === id;
    const selectedMembers = members.filter(nodeId => selection.has(nodeId)).length;
    const row = html("button", "", "community-line community-row");
    row.type = "button";
    row.dataset.community = id;
    row.dataset.focusKey = "community-" + id;
    row.dataset.related = selectedMembers > 0;
    row.setAttribute("aria-pressed", active);
    const breakdown = [...distribution].sort(([first], [second]) => first - second)
      .map(([difference, ids]) => `偏差 ${signed(difference)} ${unit}有 ${ids.length} 人`).join("，");
    row.setAttribute("aria-label",
      `社区 ${id}，有效 ${valid} 人，共 ${members.length} 人，中位数 ${signed(median)} ${unit}`
        + (selectedMembers && !active ? `，其中 ${selectedMembers} 人选中` : "")
        + (breakdown ? "。" + breakdown : ""),
    );
    row.addEventListener("click", () => {
      if (active) selectNodes([]);
      else selectNodes(members, id);
    });

    const plot = html("span", "", "community-plot");
    for (const tick of ticks) {
      const guide = html("span", "", tick === 0 ? "community-guide zero" : "community-guide");
      guide.style.left = position(tick);
      plot.append(guide);
    }
    for (const [difference, ids] of distribution) {
      const label = ids.length > 1 ? ids.length : "";
      const point = html("span", label, ids.length > 1 ? "community-dot multiple" : "community-dot");
      point.dataset.ids = ids.join(",");
      if (!active && ids.some(nodeId => selection.has(nodeId))) point.classList.add("related");
      point.style.left = position(difference);
      point.style.backgroundColor = differenceColor(difference);
      point.title = `偏差 ${signed(difference)} ${unit}，${ids.length} 人`;
      plot.append(point);
    }
    const sample = html("span", `${valid} / ${members.length}`, "community-sample");
    const middle = html("span", signed(median), "community-median");
    middle.style.color = differenceColor(median);
    row.append(html("span", "社区 " + id, "community-name"), plot, sample, middle);
    communityChart.append(row);
  }

  const axis = html("div", "", "community-line community-axis");
  axis.setAttribute("aria-hidden", "true");
  const tickLabels = html("span", "", "community-plot");
  for (const tick of ticks) {
    const label = html("span", signed(tick), "community-tick");
    label.style.left = position(tick);
    tickLabels.append(label);
  }
  axis.append(html("span"), tickLabels, html("span"), html("span"));
  communityChart.append(axis);
}

function nodeButton(id) {
  const button = html("button", id);
  button.type = "button";
  button.setAttribute("aria-label", "查看节点 " + id);
  button.addEventListener("click", () => {
    selectNodes([id]);
    detail.querySelector("h2").focus({ preventScroll:true });
    document.querySelector(".reading").scrollIntoView({block:"start"});
  });
  return button;
}

function heading(text) {
  const title = html("h2", text);
  title.id = "detail-title";
  title.tabIndex = -1;
  return title;
}

function relationship(label, ids) {
  const group = html("div", "", "relationship");
  group.append(html("span", label + "（" + ids.length + "）"));
  for (const id of ids) group.append(nodeButton(id));
  return group;
}

function drawDetail(groups) {
  detail.replaceChildren();
  if (state.community !== null) {
    const group = groups.find(item => item.id === state.community);
    const high = group.differences.filter(difference => difference > 0).length;
    const low = group.differences.filter(difference => difference < 0).length;
    const exact = group.valid - high - low;
    const { label, unit } = metrics[state.metric];
    const median = group.median === null ? "无可比较数据" : `中位数 ${signed(group.median)} ${unit}`;
    const list = html("div", "", "candidate-list");
    for (const id of group.members) list.append(nodeButton(id));
    detail.append(
      heading("社区 " + group.id),
      html("p", `${label} · ${group.valid} / ${group.members.length} 人可比较 · ${median}`, "detail-note"),
      html("p", `高估 ${high} 人，相符 ${exact} 人，低估 ${low} 人。点选成员查看提名关系。`, "detail-note"),
      list,
    );
    return;
  }
  if (state.selected.length === 0) {
    detail.append(
      heading("节点详情"),
      html("p", "选择一个节点或社区，查看自评与实际值的偏差。", "detail-note"),
    );
    return;
  }
  if (state.selected.length > 1) {
    if (state.selected.length === 2) {
      drawPair(state.selected.map(id => byId.get(id)));
      return;
    }
    const list = html("div", "", "candidate-list");
    for (const id of state.selected) list.append(nodeButton(id));
    detail.append(
      heading(state.selectionLabel || `已选 ${state.selected.length} 个节点`),
      html("p", "选一个编号查看提名关系。点“上一步”可回到这组成员。", "detail-note"), list,
    );
    return;
  }

  const id = state.selected[0];
  const node = byId.get(id);
  const { perceived, actual, difference } = compare(node);
  const metric = metrics[state.metric];
  const [incoming, outgoing] = [[], []];
  for (const [source, target] of data.edges) {
    if (target === id) incoming.push(source);
    if (source === id) outgoing.push(target);
  }
  const unitValue = value => value === null ? "缺失" : value + " " + metric.unit;
  let verdict = "缺少可比较数据";
  if (difference === 0) verdict = "相符（0）";
  if (difference > 0) verdict = "高估 " + unitValue(difference);
  if (difference < 0) verdict = "低估 " + unitValue(-difference);

  const title = html("div");
  const crossCount = outgoing.filter(target => byId.get(target).community !== node.community).length;
  title.append(
    heading("匿名节点 " + id),
    html("p", `社区 ${node.community} · ${metric.label} · 偏差 = 自评 − 实际`, "detail-note"),
    html("p", outgoing.length ? `跨社区发出提名 ${crossCount} / ${outgoing.length}` : "无发出提名", "detail-note"),
  );
  const stats = html("dl", "", "detail-metrics");
  for (const [label, value] of [["自评", unitValue(perceived)], ["实际", unitValue(actual)], ["偏差", verdict]]) {
    const field = html("div");
    const number = html("dd", value);
    if (label === "偏差") {
      number.style.color = differenceColor(difference);
      number.id = "detail-verdict";
    }
    field.append(html("dt", label), number);
    stats.append(field);
  }
  const relations = html("div", "", "relation-list");
  relations.append(
    relationship("收到提名", incoming.sort((a, b) => Number(a) - Number(b))),
    relationship("发出提名", outgoing.sort((a, b) => Number(a) - Number(b))),
  );
  const layout = html("div", "", "detail-layout");
  const controls = html("div", "", "node-actions");
  const peer = html("select");
  peer.id = "compare-picker";
  peer.setAttribute("aria-label", "与节点 " + id + " 并排对照");
  peer.add(new Option("和另一人对照…", ""));
  for (const other of data.nodes) {
    if (other.id !== id) peer.add(new Option("节点 " + other.id, other.id));
  }
  peer.onchange = () => {
    if (!peer.value) return;
    selectNodes([id, peer.value]);
    detail.querySelector("h2").focus({preventScroll:true});
  };
  const ranks = html("details","","node-ranks");
  ranks.append(html("summary","对照三项排名"));
  for (const key of ["indegreeRank", "betweenness", "eigenvector"]) {
    const values = compare(node,key);
    const line = html("button");
    line.append(html("span",metrics[key].label.replace("十分位","")),
      html("span","实际 " + values.actual + " 档"),
      html("strong",values.difference === null ? "缺自评" : signed(values.difference) + " 档"));
    line.lastChild.style.color = differenceColor(values.difference);
    line.setAttribute("aria-pressed",key === state.metric);
    line.onclick = () => {
      changeMetric(key);
      render();
      detail.querySelector(".node-ranks").open = true;
      detail.querySelector("[aria-pressed=true]").focus({preventScroll:true});
    };
    ranks.append(line);
  }
  ranks.append(html("p",node.rank === null ? "排名自评缺失，无法判断偏差。" :
    `排名自评固定为 ${node.rank} 档。末列为自评减实际，点击一行切换三图。`,"detail-note"));
  controls.append(peer,ranks);
  layout.append(title, stats, relations,controls);
  detail.append(layout);
}

function drawPair(nodes) {
  const {unit, label} = metrics[state.metric];
  detail.append(heading(state.selectionLabel || "双人对照"),
    html("p",label + " · 偏差 = 自评 − 实际。点击编号查看个人提名。","detail-note"));
  const table = html("table","","pair-details");
  const header = table.createTHead().insertRow();
  header.append(html("th","节点"));
  for (const n of nodes) {
    const cell = html("th");
    cell.scope = "col";
    cell.append(nodeButton(n.id));
    header.append(cell);
  }
  const body = table.createTBody();
  const values = nodes.map(n=>compare(n));
  const rows = [
    ["自评",values.map(v=>v.perceived === null ? "缺失" : v.perceived + " " + unit)],
    ["实际",values.map(v=>v.actual + " " + unit)],
    ["偏差",values.map(v=>v.difference === null ? "不可比" : signed(v.difference) + " " + unit)],
    ["社区",nodes.map(n=>"社区 " + n.community)],
    ["收到提名",nodes.map(n=>data.edges.filter(e=>e[1]===n.id).map(e=>e[0]).sort().join("、") || "无")]
  ];
  for (const [name, entries] of rows) {
    const row = body.insertRow();
    const th = html("th",name);
    th.scope = "row";
    row.append(th);
    entries.forEach((entry,i)=>{
      const td = row.insertCell();
      td.textContent = entry;
      if (name === "偏差") td.style.color = differenceColor(values[i].difference);
    });
  }
  detail.append(table);
}

// Save only the committed chart selection, never pointer previews or layout changes.
function rememberSelection() {
  const story = document.querySelector("#story");
  const step = {...state, seed:seedPicker.value, story:story.hidden ? null : story.dataset.storyId};
  if (currentStep && JSON.stringify(currentStep) !== JSON.stringify(step)) {
    historySteps.push(currentStep);
    if (historySteps.length > 40) historySteps.shift();
  }
  currentStep = step;
  previousButton.disabled = !historySteps.length;
}

function render() {
  const anchor = byId.get("369").community;
  const cohort = communities.get(anchor);
  const deltas = cohort.map(id => compare(byId.get(id)).difference).filter(v => v !== null);
  document.querySelector("#seed-note").textContent =
    "369 所在社区 " + anchor + " · " + (cohort.includes("428") ? "包含" : "不含") +
    " 428 · " + metrics[state.metric].label + "偏差中位数 " + signed(median(deltas)) +
    " " + metrics[state.metric].unit + "（有效 " + deltas.length + "/" + cohort.length + "）";
  const previousFocus = document.activeElement?.getAttribute("data-focus-key");
  const selection = new Set(state.selected);
  const groupSummaries = summarizeCommunities();
  drawNetwork(selection);
  drawScatter(selection);
  drawCommunities(selection, groupSummaries);
  drawDetail(groupSummaries);
  drawReading();
  rememberSelection();
  if (state.selected.length) {
    const back = html("a","返回三图与指标选择 ↑","return-link");
    back.href = "#explore";
    detail.append(back);
  }
  picker.options[0].textContent = state.community !== null
    ? "已选社区 " + state.community
    : state.selected.length > 1 ? `已选 ${state.selected.length} 个节点` : "全部节点";
  picker.value = state.selected.length === 1 ? state.selected[0] : "";
  document.querySelector("#clear-button").disabled = state.selected.length === 0;
  if (previousFocus) {
    for (const button of document.querySelectorAll("[data-focus-key]")) {
      if (button.getAttribute("data-focus-key") === previousFocus) {
        button.focus({ preventScroll: true });
        break;
      }
    }
  }
}

document.querySelector("#class-id").textContent = data.classId;
document.querySelector("#node-count").textContent = data.nodes.length;
document.querySelector("#edge-count").textContent = data.edges.length;
for (const node of data.nodes) {
  const option = html("option", node.id);
  option.value = node.id;
  picker.append(option);
}
picker.addEventListener("change", () => selectNodes(picker.value ? [picker.value] : []));
previousButton.addEventListener("click", () => {
  if (!historySteps.length) return;
  const {seed, metric, selected, community, selectionLabel, story} = historySteps.pop();
  currentStep = null;
  if (seedPicker.value !== seed) applyPartition(seed);
  showCase(story);
  changeMetric(metric);
  selectNodes(selected, community, selectionLabel);
  if (previousButton.disabled) picker.focus({preventScroll:true});
});
document.querySelector("#clear-button").addEventListener("click", () => {
  selectNodes([]);
  picker.focus();
});
function changeMetric(metric) {
  state.metric = metric;
  document.querySelector(`input[name="metric"][value="${metric}"]`).checked = true;
}

function cohortButton(text, ids, metric, label) {
  const button = html("button", text);
  button.type = "button";
  button.addEventListener("click", () => {
    changeMetric(metric);
    selectNodes(ids, null, label);
    detail.querySelector("h2").focus({preventScroll:true});
    document.querySelector(".toolbar").scrollIntoView({block:"start"});
  });
  return button;
}

function comparisonTable(containerId, labels, rows, note) {
  const table = html("table", "", "comparison-table");
  const header = table.createTHead().insertRow();
  for (const label of labels) {
    const cell = html("th", label);
    cell.scope = "col";
    header.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const [label, ...values] = row;
    const line = body.insertRow();
    const labelCell = html("th", label);
    labelCell.scope = "row";
    line.append(labelCell);
    for (const value of values) {
      const cell = line.insertCell();
      if (value instanceof HTMLElement) cell.append(value);
      else cell.textContent = value;
    }
  }
  document.querySelector(containerId).append(table, html("p", note, "detail-note"));
}

function drawComparisonTables() {
  const degreeGroups = new Map();
  const outgoing = new Map(data.nodes.map(node => [node.id, []]));
  for (const [source, target] of data.edges) outgoing.get(source).push(target);
  for (const node of data.nodes) {
    if (!degreeGroups.has(node.indegree)) degreeGroups.set(node.indegree, []);
    degreeGroups.get(node.indegree).push(node);
  }
  const degreeRows = [...degreeGroups].sort(([first], [second]) => first - second)
    .map(([degree, members]) => {
      const observations = members.filter(node => compare(node, "indegree").difference !== null);
      const values = observations.map(node => compare(node, "indegree").difference);
      const counts = [-1, 0, 1].map(sign => values.filter(value => Math.sign(value) === sign).length);
      const label = `实际入度 ${degree} 人`;
      return [
        label, `${values.length} / ${members.length}`, ...counts, signed(median(values)),
        values.length ? cohortButton("查看节点", observations.map(node => node.id), "indegree", label) : "—",
      ];
    });
  comparisonTable("#degree-groups", ["实际入度", "有效 / 总数", "低估", "相符", "高估", "中位数", "联动"],
    degreeRows, "偏差单位为人。点选一行的「查看节点」可在上方联动三图。");

  const rankMetrics = ["indegreeRank", "betweenness", "eigenvector"];
  const validRanks = data.nodes.filter(node => rankMetrics.every(metric => compare(node, metric).difference !== null));
  const metricsPairs = [["indegreeRank", "betweenness"], ["indegreeRank", "eigenvector"], ["betweenness", "eigenvector"]];
  const rankRows = metricsPairs.map(([first, second]) => {
    const label = `${metrics[first].label} / ${metrics[second].label}`;
    const flipped = [];
    let same = 0;
    for (const node of validRanks) {
      const a = Math.sign(compare(node, first).difference);
      const b = Math.sign(compare(node, second).difference);
      if (a === b) same += 1;
      if (a * b < 0) flipped.push(node.id);
    }
    return [
      label, validRanks.length, same, validRanks.length - same - flipped.length,
      flipped.length ? cohortButton(String(flipped.length), flipped, first, label + "偏差反转")
        : "0",
    ];
  });
  comparisonTable("#rank-pairs", ["比较指标", "共同样本", "同向或均相符", "仅一项相符", "正负反转"],
    rankRows, "三种指标使用同一份十分位自评。入度按班内并列平均名次换算为十分位。点反转人数可查看节点。");

  const cohorts = crossCohorts(outgoing, window.validation.seeds[seedPicker.value]);
  drawCrossCheck(outgoing);
  drawCrossRows(cohorts);
  drawMissingCheck();
}

function drawMissingCheck() {
  const rows = [];
  const missing = data.nodes.filter(n => n.rank == null);
  for (const [key, label, metric] of [["popularity","人数","indegree"],["rank","排名","betweenness"]]) {
    for (const absent of [false,true]) {
      const group = data.nodes.filter(n => (n[key] == null) === absent);
      const name = label + "自评" + (absent ? "缺失" : "有效");
      const mean = field => (group.reduce((s,n) => s+n[field],0)/group.length).toFixed(2);
      rows.push([name,cohortButton(group.length+" 人",group.map(n=>n.id),metric,name),
        mean("indegree"),mean("betweenness"),mean("eigenvector"),
        [...communities.keys()].sort((a,b)=>a-b).map(id=>group.filter(n=>n.community===id).length).join(" / ")]);
    }
  }
  comparisonTable("#missing-groups",["作答情况","查看成员","平均入度","平均介数档位","平均特征向量档位",
    "社区 1 至 "+communities.size+" 人数"],rows,
    "当前种子 "+seedPicker.value+"。两种自评分开统计，档位均值仅描述分布。点击人数查看成员，灰色代表缺失。");
  const flips = data.nodes.filter(n => n.rank != null &&
    (n.rank-n.betweenness)*(n.rank-n.eigenvector)<0).length;
  // Strict reversal requires an integer rating strictly between both ranks.
  const possible = missing.filter(n=>Math.abs(n.betweenness-n.eigenvector)>1);
  const excluded = missing.filter(n=>!possible.includes(n));
  const rate = count => (100*count/data.nodes.length).toFixed(1)+"%";
  const box = document.querySelector("#missing-groups");
  box.append(html("p",`介数与特征向量之间，已有 ${flips}/${data.nodes.length-missing.length} 人反转。若补齐排名自评，全班反转率的可能范围为 ${rate(flips)} 至 ${rate(flips+possible.length)}。`),
    html("p","自评必须严格落在两个实际档位之间。下列按钮只检查可行性，不填补自评，也不代表这些人实际发生了反转。","detail-note"));
  for (const [label,group] of [["可能反转",possible],["无法反转",excluded]]) {
    if(group.length) box.append(cohortButton(label+" "+group.length+" 人",group.map(n=>n.id),"betweenness",label+"（排名自评缺失）"));
  }
  box.append(html("p",excluded.map(n=>n.id+" 的介数和特征向量分别为 "+n.betweenness+" 档和 "+n.eigenvector+" 档").join("。")+"。","detail-note"));
}

function crossCohorts(outgoing, assignment) {
  const cohorts = new Map([[0, [[], []]]]);
  for (const node of data.nodes) {
    const targets = outgoing.get(node.id);
    if (!targets.length || compare(node, "betweenness").difference === null) continue;
    const hasCross = targets.some(target => assignment[target] !== assignment[node.id]);
    if (!cohorts.has(targets.length)) cohorts.set(targets.length, [[], []]);
    cohorts.get(0)[Number(hasCross)].push(node);
    cohorts.get(targets.length)[Number(hasCross)].push(node);
  }
  return cohorts;
}

function crossMedian(group) {
  return median(group.map(node => Math.abs(compare(node, "betweenness").difference)));
}

function drawCrossCheck(outgoing) {
  const box = document.querySelector("#cross-groups");
  const nav = html("div", "", "cross-seeds");
  nav.append(html("strong", "当前划分 · 种子 " + seedPicker.value));
  const patterns = new Map();
  for (const [seed, assignment] of Object.entries(window.validation.seeds)) {
    const groups = crossCohorts(outgoing, assignment);
    const key = groups.get(0)[1].map(n => n.id).sort().join(",");
    if (!patterns.has(key)) patterns.set(key, {seeds:[], groups});
    patterns.get(key).seeds.push(seed);
  }
  for (const {seeds} of patterns.values()) {
    const active = seeds.includes(seedPicker.value);
    const button = html("button", "种子 " + seeds[0] + "（" + seeds.length + " 次同组）");
    button.title = "跨社区组成员相同的种子：" + seeds.join("、");
    button.dataset.seed = seeds[0];
    button.setAttribute("aria-pressed", active);
    button.onclick = () => {
      applyPartition(seeds[0]);
      selectNodes([]);
      box.querySelector('[data-seed="' + seeds[0] + '"]').focus({preventScroll:true});
    };
    nav.append(button);
  }
  box.append(nav);
  const summary = html("div", "", "cross-result");
  summary.setAttribute("role", "status");
  let opposite = 0;
  const sizes = [];
  for (const {groups,seeds} of patterns.values()) {
    const gapFor = degree => {
      const [within, cross] = groups.get(degree) || [[], []];
      return within.length && cross.length ? crossMedian(cross) - crossMedian(within) : null;
    };
    if (gapFor(0) * gapFor(3) < 0) opposite += seeds.length;
    sizes.push(groups.get(3)?.[1].length ?? 0);
    const describeGap = degree => {
      if (gapFor(degree) === null) return "缺少可比样本";
      const [within, cross] = groups.get(degree);
      const gap = gapFor(degree);
      return signed(gap) + " 档（" + cross.length + " 人对 " + within.length + " 人）";
    };
    const line = html("div");
    if (seeds.includes(seedPicker.value)) line.className = "current-pattern";
    line.append(html("strong","种子 " + seeds[0] + " 对应分组"),html("span","全部 " + describeGap(0)),
      html("span","发出 3 条 " + describeGap(3)));
    summary.append(line);
  }
  box.append(html("p","介数排名绝对误差的中位数差值，按跨社区组减去仅社区内组计算。正值表示跨社区组误差更大。","detail-note"),summary,
    html("p",`同一批人重复划分 ${Object.keys(window.validation.seeds).length} 次，有 ${opposite} 次出现总体与发出 3 条提名时差异方向相反的情况。发出 3 条的跨社区组只有 ${Math.min(...sizes)} 至 ${Math.max(...sizes)} 人，不能据此推断因果。`,"detail-note"));
}

function drawCrossRows(cohorts) {
  const crossRows = [...cohorts].sort(([first], [second]) => first - second).map(([degree, groups]) => {
    const label = degree ? `发出 ${degree} 条提名` : "合计";
    return [label, ...groups.map((members, index) => {
      if (!members.length) return "0 人";
      const name = index === 0 ? "仅社区内" : "有跨社区提名";
      return cohortButton(`${members.length} 人 · 中位数 ${crossMedian(members)} 档`,
        members.map(node => node.id), "betweenness", `${label} · ${name}`);
    })];
  });
  comparisonTable("#cross-groups", ["发出提名数量", "仅社区内", "有跨社区提名"],
    crossRows, "结果为介数自评绝对偏差，缺少自评或无发出提名的成员不参与比较。");
}

for (const radio of document.querySelectorAll('input[name="metric"]')) {
  radio.addEventListener("change", () => {
    if (radio.checked) {
      state.metric = radio.value;
      render();
    }
  });
}
function applyPartition(seed) {
  seedPicker.value = seed;
  const assignments = window.validation.seeds[seed];
  communities.clear();
  for (const node of data.nodes) {
    node.community = assignments[node.id];
    if (!communities.has(node.community)) communities.set(node.community, []);
    communities.get(node.community).push(node.id);
  }
  for (const box of document.querySelectorAll(".comparisons .comparison-body")) box.replaceChildren();
  drawComparisonTables();
  drawPositions();
}
function setSeed(seed) {
  applyPartition(seed);
  const group = byId.get("369").community;
  changeMetric("indegree");
  selectNodes(communities.get(group), group);
}

function positionMembers(index) {
  return data.nodes.filter(n => n.betweenness !== null && Number(n.betweenness > 5) === index &&
    compare(n, "indegree").difference !== null);
}

const percent = (n, total) => total ? (100 * n / total).toFixed(1) + "%" : "—";
const sum = values => values.reduce((a, b) => a + b, 0);
function drawPositions() {
  const rows = [0, 1].map(index => {
    const members = positionMembers(index);
    const label = index ? "介数 6–10 档" : "介数 1–5 档";
    const counts = [-1, 0, 1].map(sign => members.filter(n =>
      Math.sign(compare(n, "indegree").difference) === sign).length);
    return [label, members.length, ...counts, percent(counts[1], members.length),
      cohortButton("查看节点", members.map(n => n.id), "indegree", label)];
  });
  comparisonTable("#position-groups", ["介数位置", "有效人数", "低估", "估准", "高估", "估准率", "联动"],
    rows, "按介数排名分组，用自评人数与入度完全相等衡量估准。分组与判断使用不同指标。两组的入度构成可能不同，不能由此推断因果。");
}

function drawValidation() {
  const mode = Number(document.querySelector("#measure").value);
  if (mode === 4) return drawStrata();
  if (mode === 3) return pairedRates();
  const rows = window.validation.classes.map(c => {
    const counts = mode ? c.position[mode - 1] : c.flips;
    const hits = mode ? counts[1] : counts[0] + counts[1];
    return {id: c.id, hits, total: sum(counts), rate: hits / sum(counts)};
  }).sort((a,b) => b.rate - a.rate);
  const focus = rows.find(r => r.id === data.classId);
  const others = rows.filter(r => r !== focus);
  const hits = sum(others.map(r => r.hits)), total = sum(others.map(r => r.total));
  const result = r => r.hits + "/" + r.total + " · " + percent(r.hits, r.total);
  document.querySelector("#finding").textContent = "班级 71　" + result(focus) +
    "　｜　其他十班　" + result({hits,total}) + (mode ?
      "。估准指自评提名人数与实际入度完全相同。" :
      "。同一份自评从高估变低估或从低估变高估才算反转，相符计入分母。");
  const bars = document.querySelector("#bars");
  bars.replaceChildren();
  for (const r of rows) {
    const line = html("div", "", r === focus ? "bar focus-class" : "bar");
    const track = html("div", "", "track");
    const fill = html("div");
    fill.style.width = r.rate * 100 + "%";
    track.append(fill);
    line.append(html("span", "班级 " + r.id), track, html("span", result(r)));
    bars.append(line);
  }
  const members = mode ? positionMembers(mode - 1).filter(n => n.indegree === n.popularity) :
    data.nodes.filter(n => compare(n, "betweenness").difference * compare(n, "eigenvector").difference < 0);
  const label = mode ? (mode === 1 ? "介数 1–5 档" : "介数 6–10 档") + "估准者" : "介数与特征向量偏差反转者";
  document.querySelector("#drill").replaceChildren(cohortButton("查看班级 71 的 " + members.length +
    " 名" + label + " ↑", members.map(n => n.id), mode ? "indegree" : "betweenness", label));
}

const seedPicker = document.querySelector("#seed");
for (const seed of Object.keys(window.validation.seeds)) seedPicker.add(new Option(seed, seed));
seedPicker.value = "71";
seedPicker.addEventListener("change", () => setSeed(seedPicker.value));
document.querySelector("#measure").addEventListener("change", drawValidation);
document.querySelector("#measure").value = "0";
setupExploration();
applyPartition("71");
changeMetric("indegree");
selectNodes([]);
drawValidation();
