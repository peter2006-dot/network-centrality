function describe(node) {
  const {actual, perceived, difference} = compare(node);
  const unit = metrics[state.metric].unit;
  return "实际 " + actual + unit + (difference === null ? "，缺少自评" :
    "，自评 " + perceived + unit + "，偏差 " + signed(difference) + unit);
}

const filterNames = {high:"高估", exact:"相符", low:"低估", missing:"缺失"};
const explanations = {
  indegree:"入度代表收到多少人的提名。用自评人数减去实际人数，正值表示高估。",
  indegreeRank:"按收到提名的人数排名，并列取平均名次。10 档最高，比较的是班内排名自评。",
  betweenness:"介数反映一个人处在他人之间最短路径上的程度。10 档最高，自评仍为班内排名。",
  eigenvector:"与中心成员相连会影响特征向量排名。10 档最高，切换指标时保留同一份排名自评。"
};

function drawReading() {
  const story = document.querySelector("#story");
  if (!story.hidden) {
    const match = [...story.querySelectorAll("[data-case]")].find(b => b.dataset.case === caseKey());
    story.hidden = !match;
    for (const b of story.querySelectorAll("[data-case]")) b.setAttribute("aria-pressed", b === match);
    if (match && story.dataset.storyId === "flip") {
      const {perceived,actual,difference} = compare(byId.get("409"));
      story.querySelector("span").textContent = `409 · 自评 ${perceived} 档，实际 ${actual} 档，偏差 ${signed(difference)} 档。切换指标，观察散点如何越过对角线。`;
    }
  }
  for (const entry of document.querySelectorAll("[data-story]")) {
    entry.setAttribute("aria-pressed", !story.hidden && entry.dataset.story === story.dataset.storyId);
  }
  const selected = state.selected.map(id => byId.get(id));
  const reading = document.querySelector("#reading");
  if (!selected.length) reading.textContent = explanations[state.metric];
  else if (selected.length === 1) {
    reading.textContent = "节点 " + selected[0].id + " · " + metrics[state.metric].label + "　" + describe(selected[0]);
  } else if (selected.length === 2 && state.community === null) {
    reading.textContent = metrics[state.metric].label + " · " +
      selected.map(n => {
        const {difference} = compare(n);
        return n.id + (difference === null ? " 缺少自评" : " 偏差 " + signed(difference) + " " + metrics[state.metric].unit);
      }).join("　/　");
  } else {
    const counts = Object.entries(filterNames).map(([key, name]) =>
      name + " " + selected.filter(n => category(n) === key).length);
    reading.textContent = "已选 " + selected.length + " 人　" + counts.join("  /  ");
  }
  for (const button of document.querySelectorAll("#filters button")) {
    const key = button.dataset.filter;
    const members = data.nodes.filter(n => category(n) === key);
    button.querySelector("b").textContent = members.length;
    button.disabled = members.length === 0;
    button.setAttribute("aria-pressed", members.length > 0 && members.length === selected.length &&
      selected.every(n => category(n) === key));
  }
  if (!selected.length) {
    detail.querySelector("h2").textContent = "全班偏差概览";
    detail.querySelector("p").textContent = metrics[state.metric].label + " · 点选图例可查看对应成员";
    const strip = html("div", "", "distribution");
    const list = html("div", "", "distribution-key");
    for (const [key, label] of Object.entries(filterNames)) {
      const count = data.nodes.filter(n => category(n) === key).length;
      const part = html("span");
      part.style.width = count / data.nodes.length * 100 + "%";
      part.style.background = colors[key];
      strip.append(part);
      const item = html("div",label);
      const value = html("strong",count);
      value.style.color = colors[key];
      item.append(value);
      list.append(item);
    }
    detail.append(strip,list,html("p","缺失成员保留在网络中，不计入偏差统计。","detail-note"));
  }
}

function setupExploration() {
  // Preview a node's counterpart without disturbing a pinned selection.
  for (const chart of [network, scatter]) {
    chart.addEventListener("pointerover", event => {
      if (event.pointerType !== "mouse") return;
      const item = event.target.closest(".svg-button");
      if (!item) return;
      const selector = item.dataset.node
        ? '[data-members]' : '[data-node]';
      const ids = (item.dataset.node || item.dataset.members).split(",");
      for (const other of document.querySelectorAll(selector)) {
        const members = (other.dataset.node || other.dataset.members).split(",");
        other.classList.toggle("preview", members.some(id => ids.includes(id)));
      }
      for (const point of communityChart.querySelectorAll("[data-ids]")) {
        point.classList.toggle("preview",point.dataset.ids.split(",").some(id=>ids.includes(id)));
      }
    });
    chart.addEventListener("pointerout", () => {
      for (const other of document.querySelectorAll(".preview")) other.classList.remove("preview");
    });
  }
  for (const [key,name] of Object.entries(filterNames)) {
    const button = html("button");
    button.dataset.filter = key;
    const swatch = html("i","","dot");
    swatch.style.background = palette[key];
    button.append(swatch,html("span",name),html("b"));
    button.onclick = () => {
      const active = button.getAttribute("aria-pressed") === "true";
      selectNodes(active ? [] : data.nodes.filter(n => category(n) === key).map(n => n.id),
        null, "按" + metrics[state.metric].label + "筛选的" + name + "组");
    };
    document.querySelector("#filters").append(button);
  }
  for (const entry of document.querySelectorAll("[data-story]")) {
    entry.onclick = () => {
      const box = showCase(entry.dataset.story);
      box.querySelector("button").click();
      if (!compact.matches) box.scrollIntoView({block:"nearest"});
    };
  }
}

function showCase(name) {
  const box = document.querySelector("#story");
  if (!name) {
    box.hidden = true;
    return;
  }
  const entry = document.querySelector('[data-story="' + name + '"]');
  const sameIds = data.nodes.filter(n => n.indegree === 3 && n.popularity != null).map(n => n.id);
  const stories = {
    flip:["409 的自评固定为 5 档。来回切换，观察散点如何越过对角线。", [
      ["介数", "betweenness", "409"], ["特征向量", "eigenvector", "409"]]],
    same:["同获 3 人提名，比较两人自评和入边来源。", [
      ["全部 " + sameIds.length + " 人","indegree",sameIds.join(",")],
      ["看 428","indegree","428"],["看 440","indegree","440"],["并排对照","indegree","428,440"]]],
    seed:["跟踪 369 所在社区。切换划分后，观察 428 是否仍在组内及中位数的变化。", [
      ["种子 71",null,"71"],["种子 72",null,"72"]]]
  };
  const [text, steps] = stories[name];
  box.hidden = false;
  box.dataset.storyId = entry.dataset.story;
  box.replaceChildren(html("span",text));
  for (const [label,metric,id] of steps) {
    const step = html("button",label);
    step.dataset.case = metric ? metric + "/" + id : "seed/" + id;
    step.onclick = () => {
      if (metric) {
        changeMetric(metric);
        const ids = id.split(",");
        selectNodes(ids, null, ids.length > 2 ? "同获 3 人提名的作答者" : "");
      }
      else setSeed(id);
      if (id === "428,440") detail.scrollIntoView({block:"center"});
      else if (compact.matches) document.querySelector(metric ? ".reading" : "#story").scrollIntoView();
      else if (!metric) document.querySelector(".secondary-grid").scrollIntoView({block:"nearest"});
    };
    box.append(step);
  }
  const close = html("button","结束案例");
  close.onclick = () => {
    box.hidden = true;
    if (seedPicker.value !== "71") applyPartition("71");
    changeMetric("indegree");
    selectNodes([]);
    entry.focus();
  };
  box.append(close);
  if (compact.matches && entry.dataset.story !== "seed") document.querySelector(".reading").after(box);
  else document.querySelector(".stories").after(box);
  return box;
}

function caseKey() {
  if (state.community === byId.get("369").community && state.metric === "indegree")
    return "seed/" + seedPicker.value;
  return state.metric + "/" + state.selected.join(",");
}

function pairedRates() {
  const bars = document.querySelector("#bars");
  bars.replaceChildren();
  const rows = window.validation.classes.map(c => {
    const rates = c.position.map(group => group[1] / sum(group));
    return {...c, rates, gap:rates[1]-rates[0]};
  }).sort((a,b) => b.gap - a.gap);
  document.querySelector("#finding").textContent = rows.filter(r => r.gap < 0).length +
    " 个班的低介数组估准率更高。差值为高组减低组。上行为介数 1–5 档，下行为 6–10 档。";
  for (const row of rows) {
    const line = html("div","","paired" + (row.id === data.classId ? " focus-class" : ""));
    line.append(html("strong","班级 " + row.id));
    const pair = html("div");
    row.position.forEach((counts,i) => {
      const track = html("div","","track");
      const fill = html("div");
      fill.style.width = row.rates[i] * 100 + "%";
      track.append(fill);
      const bar = html("div","","pair-row");
      bar.append(html("span",i ? "高组" : "低组"),track,
        html("span",counts[1] + "/" + sum(counts) + " · " + percent(counts[1], sum(counts))));
      pair.append(bar);
    });
    line.append(pair,html("b",(row.gap > 0 ? "+" : "") + (100*row.gap).toFixed(1) + " 个百分点"));
    bars.append(line);
  }
  const drill = document.querySelector("#drill");
  drill.replaceChildren();
  for (const i of [0,1]) {
    const label = "班级 71 · 介数" + (i ? "高组" : "低组");
    drill.append(cohortButton(label,positionMembers(i).map(n=>n.id),"indegree",label));
  }
}

function drawStrata() {
  const bars = document.querySelector("#bars");
  const drill = document.querySelector("#drill");
  bars.replaceChildren();
  drill.replaceChildren();
  const cutoff = html("select");
  cutoff.setAttribute("aria-label","每组最少人数");
  for (const min of [1,5,10]) cutoff.add(new Option("每组至少 " + min + " 人",min));
  const results = html("div","","comparison-body");
  results.id = "strata";
  bars.append(cutoff,results);
  function update() {
    const valid = window.validation.strata.filter(s => s.groups.every(g => sum(g) >= Number(cutoff.value)));
    const weight = s => sum(s.groups.flat());
    const n = sum(valid.map(weight));
    const weighted = [0,1].map(i => sum(valid.map(s => weight(s)*s.groups[i][1]/sum(s.groups[i])))/n);
    const gap = (weighted[1]-weighted[0])*100;
    document.querySelector("#finding").textContent = "11 个班合并 · 纳入 " + n + " 人。统一入度构成后，低介数组估准率 " +
      percent(weighted[0],1) + "，高介数组 " + percent(weighted[1],1) + "，高组减低组为 " + gap.toFixed(1) + " 个百分点。";
    results.replaceChildren();
    const rows = window.validation.strata.map(s => [
      s.degree + " 人", ...s.groups.map(g => sum(g) ? g[1]+"/"+sum(g)+" · "+percent(g[1],sum(g)) : "无样本"),
      valid.includes(s) ? percent(weight(s),n) : "排除"
    ]);
    comparisonTable("#strata",["实际入度","介数 1–5 档","介数 6–10 档","共同权重"], rows,
      "两组都达到人数门槛的入度层才纳入。按每层人数占纳入总人数的比例对两组分别加权。只平衡入度构成，未控制班级等其他差异，不能解释为因果关系。");
  }
  cutoff.onchange = update;
  update();
}
